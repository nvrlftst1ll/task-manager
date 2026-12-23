// ============================================================
// Живая проверка шрифтов v1.27.0 (не входит в CI-набор):
//  1. Селектор «Шрифт интерфейса» содержит 11 семейств,
//     включая новые OpenMono / Product Sans / IBM Plex Sans /
//     YouTube Marquee, названия набраны самими шрифтами
//  2. Выбор каждого нового семейства применяет токен --font-sans
//     на <html> (стек из реестра FONT_STACKS)
//  3. Шрифты реально загружаются: document.fonts.check для
//     латиницы и кириллицы (YouTube Marquee — только латиница,
//     кириллица по фолбэку стека)
//  4. Скриншоты селектора с открытым списком и доски в каждом шрифте
// Запуск: DISPLAY=:99 CI=true node tests/e2e/verify-fonts.mjs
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

/** Ожидаемая последовательность подписей селектора (реестр FONT_FAMILIES). */
const EXPECTED_OPTIONS = [
  'Системный',
  'Segoe UI',
  'Roboto',
  'Inter',
  'SF Pro',
  'Monaspace Neon',
  'JetBrains Mono',
  'OpenMono',
  'Product Sans',
  'IBM Plex Sans',
  'YouTube Marquee',
];

/** Новые семейства: стек из реестра, CSS-family для fonts.check, кириллица. */
const NEW_FONTS = [
  { label: 'OpenMono', stackStart: 'OpenMono', cssFamily: 'OpenMono', cyr: true },
  { label: 'Product Sans', stackStart: "'Product Sans'", cssFamily: '"Product Sans"', cyr: true },
  {
    label: 'IBM Plex Sans',
    stackStart: "'IBM Plex Sans Variable'",
    cssFamily: '"IBM Plex Sans Variable"',
    cyr: true,
  },
  { label: 'YouTube Marquee', stackStart: "'YouTube Marquee'", cssFamily: '"YouTube Marquee"', cyr: false },
];

const app = await electron.launch({ args: ['.', ...CI_ARGS] });
const page = await mainWindow(app);
try {
  await page.waitForLoadState('domcontentloaded');
  // --- Регистрация (идемпотентно) ---
  const emailInput = page.locator('input[type="email"]');
  if (await emailInput.count()) {
    await page.getByRole('tab', { name: 'Регистрация' }).click();
    await emailInput.fill(`v1270-${Date.now()}@test.local`);
    await page.getByPlaceholder('Не меньше 6 символов').fill('e2e-password');
    await page.getByPlaceholder('Повторите пароль').fill('e2e-password');
    await page.getByRole('button', { name: 'Создать профиль' }).click();
    await page.locator('.auth-card').waitFor({ state: 'detached', timeout: 5000 });
  }
  const startButton = page.getByRole('button', { name: 'Начать работу' });
  if (await startButton.isVisible({ timeout: 2000 }).catch(() => false)) {
    await startButton.click();
  }
  await page.waitForTimeout(400);

  // --- Настройки ---
  await page.getByRole('button', { name: 'Настройки' }).click();
  const dialog = page.getByRole('dialog', { name: 'Настройки' });
  await dialog.waitFor({ state: 'visible', timeout: 5000 });
  const fontTrigger = page.getByRole('button', { name: 'Шрифт интерфейса' });
  await fontTrigger.scrollIntoViewIfNeeded();

  // 1. Открыть селектор шрифта и сверить список из 11 семейств
  await fontTrigger.click();
  const listbox = page.getByRole('listbox', { name: 'Шрифт интерфейса' });
  await listbox.waitFor({ state: 'visible', timeout: 5000 });
  const optionTexts = await listbox.getByRole('option').allTextContents();
  report(
    'селектор: 11 семейств в порядке реестра',
    JSON.stringify(optionTexts) === JSON.stringify(EXPECTED_OPTIONS),
    optionTexts.join(' / '),
  );
  await page.screenshot({ path: 'test-results/v1270-fonts-selector.png' });
  await page.keyboard.press('Escape'); // закрыть поповер, настройки остаются
  await page.waitForTimeout(300);

  // 2-3. Каждое новое семейство: UI-выбор → --font-sans → загрузка файла
  for (const font of NEW_FONTS) {
    await fontTrigger.click();
    await listbox.waitFor({ state: 'visible', timeout: 5000 });
    await listbox.getByRole('option', { name: font.label }).click();
    await page.waitForTimeout(600); // оптимистичный стор + IPC + применение токена
    const token = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--font-sans').trim(),
    );
    report(
      `${font.label}: --font-sans применён`,
      token.startsWith(font.stackStart),
      token.slice(0, 60),
    );
    const checks = await page.evaluate((cssFamily) => {
      const latin = document.fonts.check(`16px ${cssFamily}`, 'Ag');
      const cyrillic = document.fonts.check(`16px ${cssFamily}`, 'Аб');
      return { latin, cyrillic };
    }, font.cssFamily);
    report(`${font.label}: файл загружен (latin)`, checks.latin === true, `check=${checks.latin}`);
    // document.fonts.check для отсутствующего глифа возвращает true (системный
    // фолбэк не требует загрузки), поэтому кириллицу проверяем только там,
    // где она есть в срезах (OpenMono/Product Sans/IBM Plex — latin+cyrillic)
    if (font.cyr) {
      report(`${font.label}: кириллица в шрифте`, checks.cyrillic === true, `check=${checks.cyrillic}`);
    } else {
      const stack = await page.evaluate(() =>
        getComputedStyle(document.documentElement).getPropertyValue('--font-sans').trim(),
      );
      report(
        `${font.label}: кириллица по фолбэку стека (Segoe UI)`,
        stack.includes("'Segoe UI'"),
        stack.slice(0, 60),
      );
    }
    // Закрыть настройки → чистый скриншот доски в этом шрифте
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
    await page.screenshot({
      path: `test-results/v1270-board-${font.label.replace(/\s+/g, '-').toLowerCase()}.png`,
    });
    // Открыть настройки снова для следующего шрифта
    await page.getByRole('button', { name: 'Настройки' }).click();
    await dialog.waitFor({ state: 'visible', timeout: 5000 });
    await fontTrigger.scrollIntoViewIfNeeded();
  }

  // 4. Превью названий (последний шрифт активен): открытый список
  await fontTrigger.click();
  await listbox.waitFor({ state: 'visible', timeout: 5000 });
  await page.screenshot({ path: 'test-results/v1270-fonts-preview.png' });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);

  // 5. Вернуть системный шрифт (чистим следы для других прогонов)
  await fontTrigger.click();
  await listbox.waitFor({ state: 'visible', timeout: 5000 });
  await listbox.getByRole('option', { name: 'Системный' }).click();
  await page.waitForTimeout(300);
  const tokenBack = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--font-sans').trim(),
  );
  report(
    'возврат на системный',
    tokenBack.replace(/"/g, "'").startsWith("'Segoe UI'"),
    tokenBack.slice(0, 40),
  );

  console.log(`\nИтог: ${results.filter((r) => r.ok).length}/${results.length} проверок пройдено`);
  if (results.some((r) => !r.ok)) process.exitCode = 1;
} catch (error) {
  console.error('FAIL — скрипт упал:', error);
  process.exitCode = 1;
} finally {
  await app.close();
}
