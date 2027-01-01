// ============================================================
// Живая проверка контекстного меню правки текста (v1.38.0, не
// входит в CI-набор). Репорт пользователя: «Контекстное меню
// должно появляться при работе с текстом, например если выделить
// название задачи или область из поля описания задачи, при
// нажатии правой кнопки мыши должно появиться привычное
// контекстное меню для редактирования текста». Нативное меню —
// уровень ОС, DOM его не видит: шаблоны инспектируются в
// main-процессе (подмена Menu.buildFromTemplate с записью).
// Сценарии:
//  1. Пустое поле поиска: полный набор правки (undo/redo | cut/
//     copy/paste | selectAll), всё недоступно, подписи RU
//  2. Заголовок формы с выделением: вырезать/копировать/выделить доступны
//  3. Область в поле описания (textarea) с выделением: меню правки
//  4. ВЫДЕЛЕННОЕ НАЗВАНИЕ ЗАДАЧИ НА КАРТОЧКЕ: меню текста
//     («Копировать»), тематическое меню карточки НЕ открылось
//  5. Карточка без выделения: наше меню карточки, нативного нет
//  6. Фон доски / столбец / доска в сайдбаре: свои меню, нативного нет
//  7. Заголовок в окне деталей (не-редактируемый) с выделением: «Копировать»
//  8. Область рендера Markdown в деталях: «Копировать»
//  9. Смена языка на EN: подписи Undo/Cut/Copy/Paste/Select All;
//     возврат RU — подписи русские
// 10. Клик мимо выделения: selectionText пуст — main ничего не строит
// Запуск: DISPLAY=:99 CI=true node tests/e2e/verify-text-menu.mjs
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
    await emailField.fill(`verify-textmenu-${Date.now()}@test.local`);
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

  // Настройки глобальны и переживают перезапуск: прогон в общем
  // окружении мог остаться в английском — нормализуем в RU, иначе
  // русские плейсхолдеры/подписи не найдутся (сценарий 9 всегда
  // возвращает RU, но упавший прогон мог оставить EN)
  const lang = await window.evaluate(async () =>
    window.taskApi ? (await window.taskApi.settings.getAll()).language : 'ru',
  );
  if (lang !== 'ru') {
    await window.evaluate(async () => {
      await window.taskApi.settings.set({ language: 'ru' });
    });
    await window.reload();
    await window.waitForLoadState('domcontentloaded');
    await new Promise((r) => setTimeout(r, 600));
  }

  await signInAndOnboard(window);

  // Подмена Menu.buildFromTemplate в main: запись шаблонов в
  // globalThis (ссылка перечитывается на каждом вызове — reset
  // подменяет массив), popup остаётся настоящим
  await app.evaluate(({ Menu }) => {
    const orig = Menu.buildFromTemplate;
    Menu.buildFromTemplate = (template) => {
      const holder = globalThis;
      const log = holder.__menuLog ?? [];
      log.push(
        template.map((item) => ({
          role: item.role,
          label: item.label,
          enabled: item.enabled,
          type: item.type,
        })),
      );
      holder.__menuLog = log;
      return orig.call(Menu, template);
    };
  });
  const readLog = () => app.evaluate(() => globalThis.__menuLog ?? []);
  const resetLog = () =>
    app.evaluate(() => {
      globalThis.__menuLog = [];
    });
  const rolesOf = (tpl) => tpl.map((item) => item.role ?? item.type);
  const itemOf = (tpl, role) => tpl.find((item) => item.role === role);
  const settle = () => new Promise((r) => setTimeout(r, 300));

  // 1. Пустое поле поиска — полный набор правки, всё недоступно
  await window.getByPlaceholder(/Поиск по названию/).click({ button: 'right' });
  await settle();
  let log = await readLog();
  let ok = log.length === 1;
  if (ok) {
    const tpl = log[0];
    ok =
      rolesOf(tpl).join(',') === 'undo,redo,separator,cut,copy,paste,separator,selectAll' &&
      tpl.every((item) => item.type === 'separator' || item.enabled === false) &&
      itemOf(tpl, 'copy').label === 'Копировать';
  }
  report('1. пустое поле поиска: полный набор правки RU, всё недоступно', ok);
  await resetLog();

  // 2. Заголовок формы с выделением — вырезать/копировать/выделить доступны
  await window.keyboard.press('Control+n');
  await window.getByRole('dialog', { name: 'Новая задача' }).waitFor({ timeout: 5000 });
  const titleField = window.getByPlaceholder('Что нужно сделать?');
  await titleField.fill('Проверяем меню правки текста');
  await titleField.selectText();
  await titleField.click({ button: 'right' });
  await settle();
  log = await readLog();
  ok =
    log.length === 1 &&
    itemOf(log[0], 'cut')?.enabled === true &&
    itemOf(log[0], 'copy')?.enabled === true &&
    itemOf(log[0], 'selectAll')?.enabled === true;
  report('2. заголовок формы с выделением: вырезать/копировать/выделить доступны', ok);
  await window.keyboard.press('Escape');
  await window
    .getByRole('dialog', { name: 'Новая задача' })
    .waitFor({ state: 'detached', timeout: 5000 });
  await resetLog();

  // 3. Область в поле описания (textarea) — меню правки
  await window.keyboard.press('Control+n');
  await window.getByRole('dialog', { name: 'Новая задача' }).waitFor({ timeout: 5000 });
  const descField = window.getByPlaceholder('Детали, ссылки, критерии готовности…');
  await titleField.fill('Меню в описании');
  await descField.fill('Первая строка описания\nВторая строка описания');
  await descField.selectText();
  await descField.click({ button: 'right' });
  await settle();
  log = await readLog();
  ok =
    log.length === 1 &&
    rolesOf(log[0]).includes('paste') &&
    itemOf(log[0], 'copy')?.enabled === true;
  report('3. область в поле описания (textarea): меню правки', ok);
  await window.keyboard.press('Escape');
  await window
    .getByRole('dialog', { name: 'Новая задача' })
    .waitFor({ state: 'detached', timeout: 5000 });
  await resetLog();

  // 4. Выделенное название задачи НА КАРТОЧКЕ — меню текста, не карточки
  const cardTitle = window.locator('.task-card').first().locator('h4');
  await window.evaluate(() => {
    const title = document.querySelector('.task-card h4');
    if (title === null) throw new Error('нет заголовка карточки');
    const range = document.createRange();
    range.selectNodeContents(title);
    const selection = document.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  });
  await cardTitle.click({ button: 'right' });
  await settle();
  const customNotOpen = (await window.locator('.ctx-menu').count()) === 0;
  log = await readLog();
  ok =
    customNotOpen &&
    log.length === 1 &&
    log[0].length === 1 &&
    log[0][0].role === 'copy' &&
    log[0][0].label === 'Копировать' &&
    log[0][0].enabled === true;
  report('4. выделенное название на карточке: нативное «Копировать», меню карточки нет', ok);
  // закрыть нативный popup (клик мимо) и снять выделение
  await window.evaluate(() => document.getSelection()?.removeAllRanges());
  await window.mouse.click(640, 700);
  await resetLog();

  // 5. Карточка без выделения — наше меню, нативного нет
  await window.locator('.task-card').first().click({ button: 'right' });
  const customVisible = await window.locator('.ctx-menu').isVisible({ timeout: 3000 });
  log = await readLog();
  report('5. карточка без выделения: наше меню, нативного нет', customVisible && log.length === 0);
  await window.keyboard.press('Escape');
  await window.locator('.ctx-menu').waitFor({ state: 'detached', timeout: 3000 });
  await resetLog();

  // 6. Фон доски, столбец, доска сайдбара — свои меню, нативного нет
  // (клик в свободное место доски — плитка «Добавить столбец»:
  // столбцы перехватывают клики по своей площади)
  await window.locator('.board-add').click({ button: 'right' });
  const boardMenu = await window
    .locator('.ctx-menu', { hasText: 'Добавить столбец' })
    .isVisible({ timeout: 3000 });
  log = await readLog();
  report('6а. фон доски: меню создания, нативного нет', boardMenu && log.length === 0);
  await window.keyboard.press('Escape');
  await window.locator('.ctx-menu').waitFor({ state: 'detached', timeout: 3000 });
  await resetLog();

  await window.locator('.board-col__head').first().click({ button: 'right' });
  const columnMenu = await window
    .locator('.ctx-menu', { hasText: 'Переименовать' })
    .isVisible({ timeout: 3000 });
  log = await readLog();
  report('6б. столбец: меню столбца, нативного нет', columnMenu && log.length === 0);
  await window.keyboard.press('Escape');
  await window.locator('.ctx-menu').waitFor({ state: 'detached', timeout: 3000 });
  await resetLog();

  await window.locator('.sidebar-board').first().click({ button: 'right' });
  const sidebarMenu = await window
    .locator('.ctx-menu', { hasText: 'Переименовать' })
    .isVisible({ timeout: 3000 });
  log = await readLog();
  report('6в. доска сайдбара: своё меню, нативного нет', sidebarMenu && log.length === 0);
  await window.keyboard.press('Escape');
  await window.locator('.ctx-menu').waitFor({ state: 'detached', timeout: 3000 });
  await resetLog();

  // 7. Заголовок в окне деталей (не-редактируемый) с выделением
  await window.locator('.task-card').first().click();
  const details = window.getByRole('dialog', { name: 'Детали задачи' });
  await details.waitFor({ timeout: 5000 });
  await window.evaluate(() => {
    const title = document.querySelector('.detail__title');
    if (title === null) throw new Error('нет заголовка деталей');
    const range = document.createRange();
    range.selectNodeContents(title);
    const selection = document.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  });
  await window.locator('.detail__title').click({ button: 'right' });
  await settle();
  log = await readLog();
  ok = log.length === 1 && log[0][0]?.role === 'copy' && log[0][0]?.label === 'Копировать';
  report('7. заголовок в деталях (не-редактируемый) с выделением: «Копировать»', ok);
  await window.mouse.click(640, 700);
  await resetLog();

  // 8. Область рендера Markdown в деталях: у демо-задачи есть описание
  const descBlock = details.locator('.detail__desc, .markdown').first();
  if (await descBlock.isVisible().catch(() => false)) {
    await window.evaluate(() => {
      const block = document.querySelector('.detail__desc .markdown, .markdown');
      if (block === null) throw new Error('нет блока описания');
      const range = document.createRange();
      range.selectNodeContents(block);
      const selection = document.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
    });
    await descBlock.click({ button: 'right' });
    await settle();
    log = await readLog();
    ok = log.length === 1 && log[0][0]?.role === 'copy';
    report('8. область Markdown-описания в деталях: «Копировать»', ok);
    await window.mouse.click(640, 700);
  } else {
    report(
      '8. область Markdown-описания в деталях: «Копировать»',
      false,
      'блок описания не найден',
    );
  }
  await resetLog();

  // 9. Смена языка EN: подписи нативного меню — английские
  await window.keyboard.press('Escape');
  await details.waitFor({ state: 'detached', timeout: 5000 });
  await window.getByRole('button', { name: 'Настройки' }).click();
  const settings = window.getByRole('dialog', { name: 'Настройки' });
  await settings.waitFor({ timeout: 5000 });
  await settings.getByRole('tab', { name: 'Внешний вид' }).click();
  await settings.getByRole('radio', { name: 'English' }).click();
  await window.keyboard.press('Escape');
  await settings.waitFor({ state: 'detached', timeout: 5000 });
  await window.waitForTimeout(400);
  // Язык сменился — и плейсхолдер поиска теперь английский
  await window.getByPlaceholder(/Search by title/).click({ button: 'right' });
  await settle();
  log = await readLog();
  ok =
    log.length === 1 &&
    itemOf(log[0], 'copy')?.label === 'Copy' &&
    itemOf(log[0], 'selectAll')?.label === 'Select All';
  report('9. язык EN: подписи Copy/Select All', ok);
  await resetLog();

  // Возврат RU: интерфейс сейчас английский — и заголовок модала
  // настроек тоже (подпись русского радио — «Русский» в обоих
  // словарях)
  await window.getByRole('button', { name: 'Settings' }).click();
  const settingsEn = window.getByRole('dialog', { name: 'Settings' });
  await settingsEn.waitFor({ timeout: 5000 });
  await settingsEn.getByRole('tab', { name: 'Appearance' }).click();
  await settingsEn.getByRole('radio', { name: 'Русский' }).click();
  await window.keyboard.press('Escape');
  await settings.waitFor({ state: 'detached', timeout: 5000 });
  await window.waitForTimeout(400);
  await window.getByPlaceholder(/Поиск по названию/).click({ button: 'right' });
  await settle();
  log = await readLog();
  ok = log.length === 1 && itemOf(log[0], 'copy')?.label === 'Копировать';
  report('10. возврат RU: подписи снова русские', ok);
  await window.mouse.click(640, 700);
} finally {
  await app.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.filter((r) => r.ok).length}/${results.length} проверок прошли`);
if (failed.length > 0) process.exit(1);
