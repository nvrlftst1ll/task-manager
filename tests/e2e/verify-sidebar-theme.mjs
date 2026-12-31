// ============================================================
// Живая проверка редактора тем v1.24.0 (не входит в CI-набор):
//  1. Вкладки редактора: Основа / Фон / Столбцы / Сайдбар / Детали
//  2. Настройки сайдбара: цвет-слот «Авто», прозрачность, размытие,
//     градиент — живой предпросмотр применяется к .app-sidebar
//  3. Сохранение темы + активация: sidebar-surface/sidebar-blur
//     на <html>, CSS-переменные совпадают с ожидаемыми
//  4. Скриншоты всех вкладок и доски с кастомным сайдбаром
// Запуск: DISPLAY=:99 CI=true node tests/e2e/verify-sidebar-theme.mjs
// ============================================================
import { _electron as electron } from 'playwright';

const CI_ARGS = ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'];
const results = [];
// Имя темы — уникально на прогон: библиотека своих тем глобальна
// (одна БД на все запуски приложения), повторный прогон с тем же
// именем упирается в валидацию «Тема уже существует» на «Сохранить»
const themeName = `Сайдбар-стекло ${Date.now() % 10000}`;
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
    await emailInput.fill(`v1240-${Date.now()}@test.local`);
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

  // Открыть редактор: кнопка «Создать тему» (ниже сетки своих тем)
  const createBtn = page.getByRole('button', { name: 'Создать тему' });
  await createBtn.scrollIntoViewIfNeeded();
  await createBtn.click();
  const editor = page.getByRole('dialog', { name: 'Новая тема' });
  await editor.waitFor({ state: 'visible', timeout: 5000 });
  await editor.getByLabel('Название').fill(themeName);

  // 0. v1.32.0: окно редактора — 80% окна приложения (после входной
  //    анимации modal-in 0.18s со scale(0.98)) и поделено пополам:
  //    слева панель редактора, справа сцена живого предпросмотра
  await page.waitForTimeout(400);
  const vp = await page.evaluate(() => ({ w: innerWidth, h: innerHeight }));
  const eb = await editor.boundingBox();
  report(
    'окно 80% приложения',
    eb && Math.abs(eb.width - vp.w * 0.8) < 8 && Math.abs(eb.height - vp.h * 0.8) < 8,
    eb ? `${Math.round(eb.width)}×${Math.round(eb.height)} из ${vp.w}×${vp.h}` : 'нет',
  );
  const hasPane = await editor.locator('.ct-editor-pane').isVisible();
  const hasPreview = await editor.locator('.ct-preview-pane').isVisible();
  report('половины: панель редактора + предпросмотр', hasPane && hasPreview, 'ct-editor-pane / ct-preview-pane');
  const sceneBits = await editor
    .locator('.ctp__titlebar, .ctp__sidebar, .ctp__dialog, .ctp__toast, .ctp .task-card')
    .count();
  report('сцена: шапка/сайдбар/попап/тост/карточки', sceneBits === 7, `${sceneBits} элементов`);
  await editor.screenshot({ path: 'test-results/v1320-editor-preview.png' });

  // 1. Вкладки на месте и в правильном порядке
  const tabNames = await editor.locator('.ct-tab').allTextContents();
  report(
    'вкладки редактора',
    JSON.stringify(tabNames) === JSON.stringify(['Основа', 'Фон', 'Столбцы', 'Сайдбар', 'Детали']),
    tabNames.join(' / '),
  );
  const tablistRole = await editor.locator('.ct-tabs').getAttribute('role');
  report('role=tablist у ленты вкладок', tablistRole === 'tablist', `role=${tablistRole}`);
  const selectedBase = await editor.getByRole('tab', { name: 'Основа' }).getAttribute('aria-selected');
  report('при открытии активна «Основа»', selectedBase === 'true', `aria-selected=${selectedBase}`);

  // На «Основе» — 4 цвета (appBg и columns ушли в свои вкладки)
  const baseRows = await editor.locator('.ct-rows .ct-row__label').allTextContents();
  report(
    'вкладка «Основа»: карточки/шрифт/модалки/списки',
    JSON.stringify(baseRows) ===
      JSON.stringify(['Карточки', 'Шрифт', 'Модальные окна', 'Списки']),
    baseRows.join(' / '),
  );
  await editor.screenshot({ path: 'test-results/v1240-tab-base.png' });

  // 2. Вкладка «Фон»: цвет + градиент рядом
  await editor.getByRole('tab', { name: 'Фон' }).click();
  const bgRows = await editor.locator('.ct-rows .ct-row__label').allTextContents();
  report('вкладка «Фон»: строка фона', bgRows.includes('Фон приложения'), bgRows.join(' / '));
  const bgGradHead = await editor.locator('.ct-gradient__head span').first().textContent();
  report('вкладка «Фон»: карточка градиента', bgGradHead === 'Градиент фона', bgGradHead);
  await editor.screenshot({ path: 'test-results/v1240-tab-background.png' });

  // Включить градиент фона: карточка разворачивает второй цвет + угол
  await editor.locator('.ct-gradient__head input[type="checkbox"]').check();
  await page.waitForTimeout(200);
  const bgGradientOn = await editor
    .locator('.ct-gradient__head input[type="checkbox"]')
    .isChecked();
  report('градиент фона включается', bgGradientOn);
  const bgGradBody = await editor.locator('.ct-gradient__body .ct-row__label').allTextContents();
  report('градиент фона: второй цвет и угол', bgGradBody.includes('Второй цвет'), bgGradBody.join(' / '));

  // 3. Вкладка «Столбцы»: цвет + эффекты + градиент
  await editor.getByRole('tab', { name: 'Столбцы' }).click();
  const colRows = await editor.locator('.ct-rows .ct-row__label').allTextContents();
  report('вкладка «Столбцы»: строка столбцов', colRows.includes('Столбцы задач'), colRows.join(' / '));
  const colSliders = await editor.locator('.ct-effects .ct-slider__head span:first-child').allTextContents();
  report(
    'вкладка «Столбцы»: слайдеры эффектов',
    JSON.stringify(colSliders) === JSON.stringify(['Прозрачность фона', 'Размытие фона']),
    colSliders.join(' / '),
  );
  await editor.screenshot({ path: 'test-results/v1240-tab-columns.png' });

  // 4. Вкладка «Сайдбар»: слот «Авто» + эффекты + градиент
  await editor.getByRole('tab', { name: 'Сайдбар' }).click();
  const sbRows = await editor.locator('.ct-rows .ct-row__label').allTextContents();
  report('вкладка «Сайдбар»: строка фона сайдбара', sbRows.includes('Фон сайдбара'), sbRows.join(' / '));
  const sbAuto = await editor.locator('.ct-rows .ct-row__hex--auto').first().textContent();
  report('слот сайдбара в «Авто» (цвет карточек)', (sbAuto ?? '').startsWith('Авто'), sbAuto);
  const sbSliders = await editor.locator('.ct-effects .ct-slider__head span:first-child').allTextContents();
  report(
    'вкладка «Сайдбар»: слайдеры прозрачности/размытия',
    JSON.stringify(sbSliders) === JSON.stringify(['Прозрачность фона', 'Размытие фона']),
    sbSliders.join(' / '),
  );
  await editor.screenshot({ path: 'test-results/v1240-tab-sidebar.png' });

  // Настроить: непрозрачность 60%, размытие 8px, градиент включён
  await editor.locator('.ct-effects input[type="range"]').nth(0).fill('60');
  await editor.locator('.ct-effects input[type="range"]').nth(1).fill('8');
  await editor.locator('.ct-gradient__head input[type="checkbox"]').check();
  await page.waitForTimeout(300);
  await editor.screenshot({ path: 'test-results/v1240-tab-sidebar-configured.png' });

  // Живой предпросмотр: сайдбар уже полупрозрачный с градиентом
  const previewSurface = await page.evaluate(() => {
    const el = document.querySelector('.app-sidebar');
    return el ? getComputedStyle(el).backgroundImage.slice(0, 60) : 'NO_SIDEBAR';
  });
  report(
    'предпросмотр: сайдбар с градиентом',
    previewSurface.startsWith('linear-gradient'),
    previewSurface,
  );
  const previewBlur = await page.evaluate(() => {
    const el = document.querySelector('.app-sidebar');
    return el ? getComputedStyle(el).backdropFilter : 'NO_SIDEBAR';
  });
  report('предпросмотр: размытие сайдбара', previewBlur === 'blur(8px)', previewBlur);

  // 5. Вкладка «Детали»: три группы слотов
  await editor.getByRole('tab', { name: 'Детали' }).click();
  const detailGroups = await editor.locator('.field__label').allTextContents();
  const expectedGroups = ['Окна', 'Кнопки и обводки', 'Уведомления и шапка'];
  report(
    'вкладка «Детали»: группы слотов',
    expectedGroups.every((g) => detailGroups.includes(g)),
    detailGroups.join(' / '),
  );
  await editor.screenshot({ path: 'test-results/v1240-tab-details.png' });

  // 6. Сохранение и активация
  await editor.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await editor.waitFor({ state: 'detached', timeout: 5000 });
  await dialog
    .locator('.ct-card', { hasText: themeName })
    .first()
    .scrollIntoViewIfNeeded();
  await dialog.locator('.ct-card', { hasText: themeName }).first().click();
  await page.waitForTimeout(500);

  // Активная тема: переменные сайдбара на <html>
  const activeVars = await page.evaluate(() => {
    const s = getComputedStyle(document.documentElement);
    return {
      profile: document.documentElement.dataset.profile,
      surface: s.getPropertyValue('--sidebar-surface').trim().slice(0, 60),
      blur: s.getPropertyValue('--sidebar-blur').trim(),
      bg: s.getPropertyValue('--sidebar-bg').trim(),
    };
  });
  report('активная тема: data-profile=custom', activeVars.profile === 'custom', activeVars.profile);
  report(
    'активная тема: --sidebar-surface градиент',
    activeVars.surface.startsWith('linear-gradient'),
    activeVars.surface,
  );
  report('активная тема: --sidebar-blur', activeVars.blur === 'blur(8px)', activeVars.blur);
  report('активная тема: --sidebar-bg = карточки (Авто)', activeVars.bg === '#ffffff', activeVars.bg);

  // Скриншот доски с кастомным сайдбаром (за модалкой настроек)
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'test-results/v1240-board-sidebar-glass.png' });

  // Компьютед-стили сайдбара в покое
  const restStyle = await page.evaluate(() => {
    const el = document.querySelector('.app-sidebar');
    const cs = getComputedStyle(el);
    return { image: cs.backgroundImage.slice(0, 40), blur: cs.backdropFilter, width: cs.width };
  });
  report('сайдбар: градиент применён', restStyle.image.startsWith('linear-gradient'), restStyle.image);
  report('сайдбар: backdrop-filter', restStyle.blur === 'blur(8px)', restStyle.blur);

  console.log(`\nИтог: ${results.filter((r) => r.ok).length}/${results.length} проверок пройдено`);
  if (results.some((r) => !r.ok)) process.exitCode = 1;
} catch (error) {
  console.error('FAIL — скрипт упал:', error);
  process.exitCode = 1;
} finally {
  await app.close();
}
