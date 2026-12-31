// ============================================================
// Живая проверка эффектов фона приложения v1.28.0 (не входит в
// CI-набор): вкладка «Фон» редактора тем получила секцию
// «Эффекты фона» — прозрачность и размытие фона приложения.
//  1. Вкладка «Фон»: секция эффектов + слайдеры
//     «Прозрачность фона»/«Размытие фона» (как у столбцов/сайдбара)
//  2. Живой предпросмотр: --bg-surface (rgba), --bg-blur
//     (backdrop-filter на .app-shell), альфа в стопах --bg-gradient
//  3. Сохранение + активация: переменные на <html> переживают
//     снятие preview
//  4. Повторное открытие редактора: слайдеры восстанавливают
//     сохранённые значения
// v1.29.0: то же значение blur с 0→>0 и обратно переключает и
// НАСТОЯЩЕЕ гауссово размытие рабочего стола за окном (IPC
// 'window:set-bg-blur' → DWM ACCENT_ENABLE_BLURBEHIND) — на Linux
// (Xvfb) канал неактивен, проверяются CSS-переменные и проводка
// IPC без ошибок; сам DWM-вызов живёт на Windows 10.
// v1.30.0: размытие на Windows рисует Composition-клипом скруглён-
// ного прямоугольника (haze, радиус окна; сила — слайдеру) — углы
// окна за дугой не заливаются; на Linux путь по-прежнему неактивен.
// v1.30.1: форма размытия — настройка blurShape ('compat' дефолт /
// 'rounded', ERR-030): проверяется проводка настройки через IPC+
// SQLite и тихое игнорирование window:set-blur-shape на не-Win10.
// v1.30.3: синхронизация области размытия при live-resize (ERR-031)
// — burst ресайзов setBounds из главного процесса не роняет окно/
// проводку (слушатели 'resize'/'resized' → syncBackgroundBlurOnResize;
// на Linux DWM-вызов неактивен, проверяется живучесть проводки).
// Запуск: DISPLAY=:99 CI=true node tests/e2e/verify-bg-effects.mjs
// ============================================================
import { _electron as electron } from 'playwright';
import { expect } from '@playwright/test';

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

const app = await electron.launch({ args: ['.', ...CI_ARGS] });
const page = await mainWindow(app);
try {
  await page.waitForLoadState('domcontentloaded');
  // --- Регистрация (идемпотентно) ---
  const emailInput = page.locator('input[type="email"]');
  if (await emailInput.count()) {
    await page.getByRole('tab', { name: 'Регистрация' }).click();
    await emailInput.fill(`v1280-${Date.now()}@test.local`);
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

  // --- Настройки → редактор новой темы ---
  await page.getByRole('button', { name: 'Настройки' }).click();
  const dialog = page.getByRole('dialog', { name: 'Настройки' });
  await dialog.waitFor({ state: 'visible', timeout: 5000 });

  // Самовосстановление (как в e2e-спеках): удаляем свои темы от
  // прошлых прогонов — иначе имя клона коллизирует и снимок текущего
  // оформления стартует с эффектами прошлой активной темы
  while ((await dialog.locator('.ct-card').count()) > 0) {
    await dialog.locator('.ct-card').first().getByRole('button', { name: 'Удалить тему?' }).click();
    const confirm = page.getByRole('dialog', { name: 'Удалить тему?' });
    await confirm.getByRole('button', { name: 'Удалить', exact: true }).click();
    await expect.poll(() => dialog.locator('.ct-card').count()).toBeLessThan(1);
  }

  const themeName = `Фон-стекло ${Date.now()}`;
  const createBtn = page.getByRole('button', { name: 'Создать тему' });
  await createBtn.scrollIntoViewIfNeeded();
  await createBtn.click();
  const editor = page.getByRole('dialog', { name: 'Новая тема' });
  await editor.waitFor({ state: 'visible', timeout: 5000 });
  await editor.getByLabel('Название').fill(themeName);

  // 1. Вкладка «Фон»: секция «Эффекты фона» со слайдерами
  await editor.getByRole('tab', { name: 'Фон' }).click();
  const fieldLabels = await editor.locator('.field__label').allTextContents();
  report('вкладка «Фон»: секция «Эффекты фона»', fieldLabels.includes('Эффекты фона'), fieldLabels.join(' / '));
  const bgSliders = await editor.locator('.ct-effects .ct-slider__head span:first-child').allTextContents();
  report(
    'вкладка «Фон»: слайдеры прозрачности/размытия',
    JSON.stringify(bgSliders) === JSON.stringify(['Прозрачность фона', 'Размытие фона']),
    bgSliders.join(' / '),
  );
  const bgHint = await editor.locator('.settings__hint').first().textContent();
  report(
    'подсказка эффектов фона (Windows 10)',
    (bgHint ?? '').includes('Windows 10'),
    (bgHint ?? '').slice(0, 60),
  );

  // Дефолтные значения слайдеров: 100% / 0px — нейтральные
  const opacitySlider = editor.getByLabel('Прозрачность фона');
  const blurSlider = editor.getByLabel('Размытие фона');
  report('прозрачность по умолчанию 100%', (await opacitySlider.inputValue()) === '100');
  report('размытие по умолчанию 0', (await blurSlider.inputValue()) === '0');

  // 2. Настройка: прозрачность 50%, размытие 12px + градиент
  await opacitySlider.fill('50');
  await blurSlider.fill('12');
  await editor.locator('.ct-gradient__head input[type="checkbox"]').check();
  await page.waitForTimeout(400);
  await editor.screenshot({ path: 'test-results/v1280-tab-background-configured.png' });

  // Живой предпросмотр: переменные на <html> и компьютед .app-shell
  const previewVars = await page.evaluate(() => {
    const s = getComputedStyle(document.documentElement);
    const shell = getComputedStyle(document.querySelector('.app-shell'));
    return {
      surface: s.getPropertyValue('--bg-surface').trim(),
      blur: s.getPropertyValue('--bg-blur').trim(),
      gradient: s.getPropertyValue('--bg-gradient').trim().slice(0, 80),
      shellBg: shell.backgroundColor,
      shellBlur: shell.backdropFilter,
    };
  });
  report(
    'предпросмотр: --bg-surface полупрозрачный',
    previewVars.surface === 'rgba(241, 245, 249, 0.5)',
    previewVars.surface,
  );
  report('предпросмотр: --bg-blur', previewVars.blur === 'blur(12px)', previewVars.blur);
  report(
    'предпросмотр: стопы градиента с альфой 0.5',
    previewVars.gradient ===
      'linear-gradient(135deg, rgba(241, 245, 249, 0.5), rgba(174, 176, 179, 0.5))',
    previewVars.gradient,
  );
  report(
    '.app-shell: фон rgba(…, 0.5)',
    previewVars.shellBg === 'rgba(241, 245, 249, 0.5)',
    previewVars.shellBg,
  );
  report('.app-shell: backdrop-filter', previewVars.shellBlur === 'blur(12px)', previewVars.shellBlur);

  // 3. Сохранение и активация
  await editor.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await editor.waitFor({ state: 'detached', timeout: 5000 });
  await dialog.locator('.ct-card', { hasText: themeName }).first().scrollIntoViewIfNeeded();
  await dialog.locator('.ct-card', { hasText: themeName }).first().click();
  await page.waitForTimeout(500);

  const activeVars = await page.evaluate(() => {
    const s = getComputedStyle(document.documentElement);
    return {
      profile: document.documentElement.dataset.profile,
      surface: s.getPropertyValue('--bg-surface').trim(),
      blur: s.getPropertyValue('--bg-blur').trim(),
    };
  });
  report('активная тема: data-profile=custom', activeVars.profile === 'custom', activeVars.profile);
  report(
    'активная тема: --bg-surface сохранён',
    activeVars.surface === 'rgba(241, 245, 249, 0.5)',
    activeVars.surface,
  );
  report('активная тема: --bg-blur сохранён', activeVars.blur === 'blur(12px)', activeVars.blur);

  // Скриншот доски со «стеклянным» фоном
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'test-results/v1280-board-bg-glass.png' });

  // 4. Повторное открытие редактора: сохранённые значения на месте
  await page.getByRole('button', { name: 'Настройки' }).click();
  await dialog.waitFor({ state: 'visible', timeout: 5000 });
  await dialog
    .locator('.ct-card', { hasText: themeName })
    .first()
    .getByRole('button', { name: 'Редактирование темы' })
    .click();
  const editEditor = page.getByRole('dialog', { name: 'Редактирование темы' });
  await editEditor.waitFor({ state: 'visible', timeout: 5000 });
  await editEditor.getByRole('tab', { name: 'Фон' }).click();
  report(
    'редактирование: прозрачность 50%',
    (await editEditor.getByLabel('Прозрачность фона').inputValue()) === '50',
  );
  report(
    'редактирование: размытие 12px',
    (await editEditor.getByLabel('Размытие фона').inputValue()) === '12',
  );
  const gradOn = await editEditor.locator('.ct-gradient__head input[type="checkbox"]').isChecked();
  report('редактирование: градиент фона включён', gradOn);

  // 5. v1.30.1: форма размытия фона (blurShape) — настройка
  // переживает IPC+SQLite; на Linux селектор в UI скрыт (win32),
  // IPC window:set-blur-shape тихо игнорируется без ошибок
  const shapeApi = await page.evaluate(async () => {
    const api = window.taskApi;
    if (!api) throw new Error('taskApi недоступен');
    const initial = await api.settings.getAll();
    if (initial.blurShape !== 'compat') throw new Error(`дефолт не compat: ${String(initial.blurShape)}`);
    await api.settings.set({ blurShape: 'rounded' });
    api.window?.setBackgroundBlurShape?.('rounded'); // не-Win10: тихо игнорируется
    const after = await api.settings.getAll();
    await api.settings.set({ blurShape: 'compat' });
    api.window?.setBackgroundBlurShape?.('compat');
    const restored = await api.settings.getAll();
    return { after: after.blurShape, restored: restored.blurShape };
  });
  report('blurShape: дефолт compat, запись rounded → compat', shapeApi.after === 'rounded' && shapeApi.restored === 'compat', JSON.stringify(shapeApi));
  const shapeSectionVisible = await page
    .getByRole('heading', { name: 'Размытие фона окна' })
    .isVisible({ timeout: 1000 })
    .catch(() => false);
  report('селектор формы размытия скрыт на не-Windows', !shapeSectionVisible);

  // 6. v1.30.3 (ERR-031): burst ресайзов из главного процесса —
  // слушатели resize/resized дёргают syncBackgroundBlurOnResize;
  // окно обязано остаться живым, тема и IPC — нетронутыми
  const consoleErrors = [];
  const onPageError = (error) => consoleErrors.push(String(error));
  page.on('pageerror', onPageError);
  const burst = await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((w) =>
      w.webContents.getURL().includes('index.html'),
    );
    if (!win) return 0;
    const [x, y] = win.getPosition();
    const [w0, h0] = win.getSize();
    let n = 0;
    for (let i = 1; i <= 12; i += 1) {
      win.setBounds({ x, y, width: w0 + i * 12, height: h0 + (i % 2) * 8 });
      n += 1;
    }
    win.setBounds({ x, y, width: w0, height: h0 });
    return n;
  });
  page.off('pageerror', onPageError);
  const alive = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length > 0);
  const varsAfter = await page.evaluate(() => {
    const s = getComputedStyle(document.documentElement);
    return { blur: s.getPropertyValue('--bg-blur').trim(), surface: s.getPropertyValue('--bg-surface').trim() };
  });
  report(
    'burst ресайзов: окно живо, эффекты темы не сброшены',
    burst === 12 && alive && varsAfter.blur === 'blur(12px)' && consoleErrors.length === 0,
    `burst=${burst}, blur=${varsAfter.blur}, pageerrors=${consoleErrors.length}`,
  );

  console.log(`\nИтог: ${results.filter((r) => r.ok).length}/${results.length} проверок пройдено`);
  if (results.some((r) => !r.ok)) process.exitCode = 1;
} catch (error) {
  console.error('FAIL — скрипт упал:', error);
  process.exitCode = 1;
} finally {
  await app.close();
}
