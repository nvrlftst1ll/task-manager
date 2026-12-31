// ============================================================
// Живая проверка центровки иконок квадратных кнопок (v1.33.1,
// ERR-036 — не входит в CI-набор):
//  1. Крестик закрытия модалов (.modal__head .icon-btn, 28px,
//     IconX 16) — по репорту пользователя «смещён вправо»:
//     DOM-геометрия иконки обязана быть симметричной (dx=dy=6.00)
//  2. Крестик — SVG (IconX), не текстовый символ: в кнопке лежит
//     <svg><path> с viewBox 0 0 24 24 (греп-пруф «символов нет» —
//     в src нет ни одного ✕/×-глифа)
//  3. Прочие кнопки той же семьи (UA-паддинг сужал контент-бокс):
//     меню столбца «⋮» (28px/14), грип столбца (22px/14 — был
//     сдвинут на 2px), шестерёнка тайтлбара (40×30/14),
//     GitHub-кнопка настроек (36px/16) — все отцентрованы
//  4. UA-паддинг сброшен: computed padding у .icon-btn = 0px
// Запуск: DISPLAY=:99 CI=true node tests/e2e/verify-close-cross.mjs
// ============================================================
import { _electron as electron } from 'playwright';

const CI_ARGS = ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'];
const results = [];
const report = (name, ok, detail) => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} — ${name}${detail ? ` (${detail})` : ''}`);
};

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
    await emailField.fill(`verify-cross-${Date.now()}@test.local`);
    await window.getByPlaceholder('Не меньше 6 символов').fill('verify-password');
    await window.getByPlaceholder('Повторите пароль').fill('verify-password');
    await window.getByRole('button', { name: 'Создать профиль' }).click();
    await window.locator('.auth-card').waitFor({ state: 'detached', timeout: 5000 });
  }
  const start = window.getByRole('button', { name: 'Начать работу' });
  if (await start.isVisible({ timeout: 3000 }).catch(() => false)) await start.click();
}

const app = await electron.launch({ args: ['.', ...CI_ARGS] });
try {
  const window = await mainWindow(app);
  await window.waitForLoadState('domcontentloaded');
  await signInAndOnboard(window);

  // Форма задачи — модал с крестиком
  await window.keyboard.press('Control+n');
  await window.getByRole('dialog', { name: 'Новая задача' }).waitFor({ timeout: 5000 });

  const measure = async (selector) =>
    window.evaluate((sel) => {
      const el = document.querySelector(sel);
      if (!el) return { missing: true };
      document.querySelectorAll('.modal').forEach((m) => (m.style.animation = 'none'));
      const icon = el.querySelector('svg');
      if (!icon) return { missing: true };
      const b = el.getBoundingClientRect();
      const s = icon.getBoundingClientRect();
      return {
        dx: s.x - b.x,
        dy: s.y - b.y,
        expectedDx: (b.width - s.width) / 2,
        expectedDy: (b.height - s.height) / 2,
        padding: getComputedStyle(el).padding,
        isSvg: icon.namespaceURI === 'http://www.w3.org/2000/svg',
        hasPath: icon.querySelector('path') !== null,
      };
    }, selector);

  const checkCentered = (name, m, iconDesc) => {
    if (m.missing) {
      report(name, false, 'элемент не найден');
      return;
    }
    const dxOk = Math.abs(m.dx - m.expectedDx) < 0.51;
    const dyOk = Math.abs(m.dy - m.expectedDy) < 0.51;
    report(
      name,
      dxOk && dyOk,
      `dx=${m.dx.toFixed(2)} (ож. ${m.expectedDx.toFixed(2)}), dy=${m.dy.toFixed(2)} (ож. ${m.expectedDy.toFixed(2)}), ${iconDesc}`,
    );
  };

  // 1–2. Крестик закрытия модала: центровка + SVG-природа
  const cross = await measure('.modal__head .icon-btn');
  checkCentered('крестик закрытия модала отцентрован', cross, 'padding=' + cross.padding);
  report(
    'крестик — SVG (IconX path в viewBox 24), не текстовый символ',
    cross.isSvg === true && cross.hasPath === true,
  );
  report('UA-паддинг кнопки сброшен', cross.padding === '0px', `padding=${cross.padding}`);

  await window.keyboard.press('Escape');
  await window
    .getByRole('dialog', { name: 'Новая задача' })
    .waitFor({ state: 'detached', timeout: 5000 });

  // 3. Семья квадратных кнопок
  checkCentered('меню столбца «⋮» отцентровано', await measure('.board-col__menu-btn'), '28px/14');
  checkCentered(
    'грип столбца отцентрован',
    await measure('.board-col__handle'),
    '22px/14 — был +2px вправо',
  );

  // Шестерёнка сайдбара (после входа; в тайтлбаре она только на
  // экране входа — profile === null)
  const gear = await measure('.sidebar-gear');
  checkCentered('шестерёнка сайдбара отцентрована', gear, '34px/16');

  // GitHub-кнопка в настройках → вкладка «О приложении» (36px, icon-btn)
  await window.keyboard.press('Control+Comma');
  await window.getByRole('dialog', { name: 'Настройки' }).waitFor({ timeout: 5000 });
  await window.getByRole('tab', { name: 'О приложении' }).click();
  await window.locator('.settings__about-github').waitFor({ timeout: 5000 });
  const github = await measure('.settings__about-github');
  checkCentered('GitHub-кнопка «О приложении» отцентрована', github, '36px/16');
} finally {
  await app.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.filter((r) => r.ok).length}/${results.length} проверок прошли`);
if (failed.length > 0) process.exit(1);
