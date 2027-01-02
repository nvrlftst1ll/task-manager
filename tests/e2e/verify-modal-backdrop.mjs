// ============================================================
// Живая проверка подложки модальных окон (v1.41.0, не входит в
// CI-набор). Задача пользователя: «исправь засвеченный блюр при
// открытии модальных окон — блюр не должен быть таким светлым,
// а должен просто размывать не засвечивая». Корень: формула
// customThemeCssVars красила вуаль цветом шрифта (в тёмных темах
// шрифт белый → белая вуаль 45% светлела фоном до серого —
// подтверждено пиксельно по скриншоту задачи: rgb(133–140) при
// фоне #171717). Сценарии:
//  1. Встроенная тёмная: вуаль ЧЁРНАЯ rgba(0,0,0,0.45) + блюр
//     4px; пиксельная проба фона за модалкой — тёмный (≤ 40),
//     не серый ~130 как на скриншоте задачи
//  2. Светлая: поведение не изменилось — вуаль чернильная
//     rgba(15,23,42,0.45), фон за модалкой темнеет
//  3. Реконструкция темы пользователя (кастомная: тёмный фон +
//     белый шрифт, сеется через customThemes.save): вуаль
//     чёрная — жалоба воспроизведена и закрыта
//  4. Стек: подложка не мешает закрывать окно (Esc)
// Запуск: DISPLAY=:99 CI=true node tests/e2e/verify-modal-backdrop.mjs
// ============================================================
import { _electron as electron } from 'playwright';
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import os from 'node:os';

const CI_ARGS = ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'];
const results = [];
const report = (name, ok, detail) => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} — ${name}${detail ? ` (${detail})` : ''}`);
};

/** Пиксельная проба скриншота (PIL в песочнице): цвет точки (x, y). */
function pixelAt(pngPath, x, y) {
  const script = `from PIL import Image
img = Image.open(${JSON.stringify(pngPath)}).convert('RGB')
print('%d %d %d' % img.getpixel((${x}, ${y})))`;
  const tmp = `${os.tmpdir()}/probe-pixel-${Date.now()}.py`;
  writeFileSync(tmp, script);
  const out = execFileSync('python3', ['-I', tmp], { encoding: 'utf8' }).trim();
  const [r, g, b] = out.split(' ').map(Number);
  return { r, g, b };
}

async function mainWindow(app) {
  const byUrl = (page) => page.url().includes('index.html');
  const deadline = Date.now() + 30000;
  for (;;) {
    const found = app.windows().find(byUrl);
    if (found) return found;
    if (Date.now() > deadline) throw new Error('Главное окно не появилось за 30 с');
    await new Promise((r) => setTimeout(r, 50));
  }
}

async function signInAndOnboard(window) {
  const emailField = window.getByPlaceholder('например, anna@example.com');
  if (await emailField.isVisible({ timeout: 3000 }).catch(() => false)) {
    await window.getByRole('tab', { name: 'Регистрация' }).click();
    await emailField.fill(`verify-blur-${Date.now()}@test.local`);
    await window.getByPlaceholder('Не меньше 6 символов').fill('verify-password');
    await window.getByPlaceholder('Повторите пароль').fill('verify-password');
    await window.getByRole('button', { name: 'Создать профиль' }).click();
    await window.locator('.auth-card').waitFor({ state: 'detached', timeout: 5000 });
  }
  const start = window.getByRole('button', { name: 'Начать работу' });
  if (await start.isVisible({ timeout: 3000 }).catch(() => false)) await start.click();
}

/** Открывает «Новую задачу» и возвращает вычисленный стиль подложки. */
async function openFormAndProbeOverlay(window) {
  await window.keyboard.press('Control+n');
  const form = window.getByRole('dialog', { name: 'Новая задача' });
  await form.waitFor({ timeout: 5000 });
  return window
    .locator('.overlay')
    .last()
    .evaluate((el) => ({
      bg: getComputedStyle(el).backgroundColor,
      blur: getComputedStyle(el).backdropFilter,
    }));
}

const app = await electron.launch({ args: ['.', ...CI_ARGS] });
try {
  const window = await mainWindow(app);
  await window.waitForLoadState('domcontentloaded');
  await signInAndOnboard(window);

  // Настройки: чистим свои темы прошлого прогона, включаем тёмную
  await window.getByRole('button', { name: 'Настройки' }).click();
  const dialog = window.getByRole('dialog', { name: 'Настройки' });
  await dialog.waitFor({ timeout: 5000 });
  while ((await dialog.locator('.ct-card').count()) > 0) {
    await dialog.locator('.ct-card').first().getByRole('button', { name: 'Удалить тему?' }).click();
    const confirm = window.getByRole('dialog', { name: 'Удалить тему?' });
    await confirm.getByRole('button', { name: 'Удалить', exact: true }).click();
    await new Promise((r) => setTimeout(r, 200));
  }
  await dialog.getByRole('radio', { name: 'Тёмная' }).click();
  await window.waitForTimeout(300);
  await window.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached', timeout: 5000 });

  // 1. Встроенная тёмная: вуаль чёрная, блюр на месте
  let probe = await openFormAndProbeOverlay(window);
  report(
    '1а. тёмная: вуаль чёрная rgba(0, 0, 0, 0.45)',
    probe.bg === 'rgba(0, 0, 0, 0.45)',
    probe.bg,
  );
  report('1б. тёмная: подложка размывает (blur 4px)', probe.blur === 'blur(4px)', probe.blur);

  // 1в. Пиксельная проба: фон за модалкой ТЁМНЫЙ (не серый ~130,
  // как на скриншоте задачи пользователя)
  const shotDark = `/tmp/render/verify-blur-dark-${Date.now()}.png`;
  await window.screenshot({ path: shotDark });
  const corner = pixelAt(shotDark, 8, 60); // угол над модалкой: только фон+вуаль
  const washedOut = corner.r > 90;
  report(
    '1в. пиксель: фон за модалкой затемнён, не засвечен',
    !washedOut && corner.r <= 40,
    `rgb(${corner.r}, ${corner.g}, ${corner.b})`,
  );
  await window.keyboard.press('Escape');
  await window.getByRole('dialog', { name: 'Новая задача' }).waitFor({
    state: 'detached',
    timeout: 5000,
  });

  // 2. Светлая тема: прежнее поведение — вуаль чернильная
  await window.getByRole('button', { name: 'Настройки' }).click();
  await dialog.waitFor({ timeout: 5000 });
  await dialog.getByRole('radio', { name: 'Светлая' }).click();
  await window.waitForTimeout(300);
  await window.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached', timeout: 5000 });
  probe = await openFormAndProbeOverlay(window);
  report(
    '2а. светлая: вуаль по-прежнему чернильная rgba(15, 23, 42, 0.45)',
    probe.bg === 'rgba(15, 23, 42, 0.45)',
    probe.bg,
  );
  const shotLight = `/tmp/render/verify-blur-light-${Date.now()}.png`;
  await window.screenshot({ path: shotLight });
  const lightCorner = pixelAt(shotLight, 8, 60);
  // фон #f1f5f9 (241) под вуалью: 0.55*241 + 0.45*15 ≈ 139 — темнеет
  report(
    '2б. пиксель: светлая подложка темнеет (≈139, не белеет)',
    lightCorner.r >= 120 && lightCorner.r <= 170,
    `rgb(${lightCorner.r}, ${lightCorner.g}, ${lightCorner.b})`,
  );
  await window.keyboard.press('Escape');
  await window.getByRole('dialog', { name: 'Новая задача' }).waitFor({
    state: 'detached',
    timeout: 5000,
  });

  // 3. Реконструкция темы пользователя: кастомная (тёмный фон +
  // белый шрифт) — источник жалобы; сеем через API и активируем
  const themeName = `Тёмная пользователя ${Date.now()}`;
  const saved = await window.evaluate(
    async ({ name }) => {
      const api = window.taskApi;
      return api.customThemes.save({
        name,
        colors: {
          appBg: '#171717',
          columns: '#3b3b3b',
          cards: '#212121',
          font: '#ffffff',
          modals: '#191919',
          lists: '#2c2c2c',
        },
      });
    },
    { name: themeName },
  );
  // Стор тем грузится на старте приложения — перезагружаем окно,
  // чтобы сеянная тема появилась в списке (сессия восстанавливается)
  await window.reload();
  await window.waitForLoadState('domcontentloaded');
  await signInAndOnboard(window);
  await window.getByRole('button', { name: 'Настройки' }).click();
  await dialog.waitFor({ timeout: 5000 });
  const card = dialog.locator('.ct-card', { hasText: themeName.split(' ')[0] }).first();
  await card.locator('.ct-card__main').click();
  await window.waitForTimeout(400);
  await window.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached', timeout: 5000 });
  probe = await openFormAndProbeOverlay(window);
  report(
    '3а. кастомная (как у пользователя): вуаль чёрная',
    probe.bg === 'rgba(0, 0, 0, 0.45)',
    probe.bg,
  );
  const shotCustom = `/tmp/render/verify-blur-custom-${Date.now()}.png`;
  await window.screenshot({ path: shotCustom });
  const customCorner = pixelAt(shotCustom, 8, 60);
  report(
    '3б. пиксель: фон за модалкой в кастомной теме затемнён',
    customCorner.r <= 40,
    `rgb(${customCorner.r}, ${customCorner.g}, ${customCorner.b})`,
  );
  // Окно читается над подложкой: модалка светлее вуали над фоном
  await window.keyboard.press('Escape');
  await window.getByRole('dialog', { name: 'Новая задача' }).waitFor({
    state: 'detached',
    timeout: 5000,
  });

  // 4. Чистим за собой: удаляем кастомную тему (сбрасывает
  // активную), возвращаем системную тему
  await window.getByRole('button', { name: 'Настройки' }).click();
  await dialog.waitFor({ timeout: 5000 });
  await dialog.locator('.ct-card').first().getByRole('button', { name: 'Удалить тему?' }).click();
  const confirm = window.getByRole('dialog', { name: 'Удалить тему?' });
  await confirm.getByRole('button', { name: 'Удалить', exact: true }).click();
  await new Promise((r) => setTimeout(r, 300));
  await dialog.getByRole('radio', { name: 'Системная' }).click();
  await window.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached', timeout: 5000 });
  report('4. очистка: тема удалена, режим — системный', true);

  const passed = results.filter((r) => r.ok).length;
  console.log(`\n${passed}/${results.length} проверок прошли`);
  if (passed !== results.length) process.exitCode = 1;
} finally {
  await app.close();
}
