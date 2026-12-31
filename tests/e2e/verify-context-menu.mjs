// ============================================================
// Живая проверка контекстных меню v1.33.0 (не входит в CI-набор):
//  1. Правый клик по карточке — меню в точке курсора (левый край
//     у курсора, верх на 4px ниже), пункты деталей/редактирования/
//     экспорта/удаления; «В архив» в To Do нет
//  2. «Редактировать» из меню открывает форму с заполненным
//     названием задачи
//  3. Правый клик по столбцу — то же тело, что у «⋮»: действия +
//     6 свотчей цвета + секция архивации; свотч «Свой цвет»
//     разворачивает пикер ПРЯМО В меню (тело извлечено в
//     ColumnMenuBody), меню вырастает и остаётся в вьюпорте
//  4. Правый клик по доске сайдбара — пункты мини-меню;
//     «Переименовать» открывает диалог переименования доски
//  5. Правый клик по фону доски — «Новая задача»/«Добавить
//     столбец»; «Добавить столбец» открывает форму столбца
//  6. Узкое окно 700×500: меню у правого края вписывается в
//     вьюпорт (placeContextMenu: прижатие вправо/раскрытие вверх)
//  7. Esc закрывает меню; правый клик по тайтлбару (без своего
//     меню) ничего не открывает — системное Chromium-меню подавлено
//  8. Правый клик по полю поиска не открывает .ctx-menu — поля
//     ввода обслуживает нативное меню правки main-процесса
//     (содержимое — уровень ОС, руками)
// Запуск: DISPLAY=:99 CI=true node tests/e2e/verify-context-menu.mjs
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
    await emailField.fill(`verify-ctx-${Date.now()}@test.local`);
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

  // Задача для проверок
  const title = `verify-ctx-${Date.now()}`;
  await window.keyboard.press('Control+n');
  await window.getByPlaceholder('Что нужно сделать?').fill(title);
  await window
    .getByRole('dialog', { name: 'Новая задача' })
    .getByRole('button', { name: 'Создать задачу' })
    .click();
  const card = window.locator('.task-card', { hasText: title });
  await card.waitFor({ timeout: 5000 });
  const ctx = window.locator('.ctx-menu');

  // 1. Карточка: меню в точке курсора
  const cardBox = await card.first().boundingBox();
  const cursor1 = { x: cardBox.x + 30, y: cardBox.y + 8 };
  await window.mouse.click(cursor1.x, cursor1.y, { button: 'right' });
  await ctx.waitFor({ timeout: 5000 });
  let menuBox = await ctx.boundingBox();
  report(
    'меню карточки: левый край у курсора',
    Math.abs(menuBox.x - cursor1.x) <= 2,
    `дельта ${(menuBox.x - cursor1.x).toFixed(1)}px`,
  );
  report(
    'меню карточки: верх на зазоре ниже курсора',
    menuBox.y >= cursor1.y + 2 && menuBox.y <= cursor1.y + 10,
    `верх ${menuBox.y.toFixed(0)} против курсора ${cursor1.y.toFixed(0)}`,
  );
  for (const label of ['Открыть детали', 'Редактировать', 'Экспорт', 'Удалить']) {
    report(
      `пункт «${label}» на месте`,
      await ctx.getByRole('menuitem', { name: label }).isVisible(),
    );
  }
  report(
    '«В архив» в To Do нет',
    (await ctx.getByRole('menuitem', { name: 'В архив' }).count()) === 0,
  );

  // 2. «Редактировать» открывает форму с названием задачи
  await ctx.getByRole('menuitem', { name: 'Редактировать' }).click();
  const editForm = window.getByRole('dialog', { name: 'Редактирование задачи' });
  await editForm.waitFor({ timeout: 5000 });
  report(
    '«Редактировать» открывает форму с названием',
    (await editForm.getByPlaceholder('Что нужно сделать?').inputValue()) === title,
  );
  await window.keyboard.press('Escape');
  await editForm.waitFor({ state: 'detached', timeout: 5000 });

  // 3. Столбец: тело меню «⋮» — действия, свотчи, архивация;
  // «Свой цвет» разворачивает пикер внутри меню
  const headBox = await window.locator('.board-col__head').first().boundingBox();
  await window.mouse.click(headBox.x + 80, headBox.y + 10, { button: 'right' });
  await ctx.waitFor({ timeout: 5000 });
  report(
    'пункт «Переименовать» столбца на месте',
    await ctx.getByRole('menuitem', { name: 'Переименовать' }).isVisible(),
  );
  report('секция цвета: 6 свотчей', (await ctx.locator('.board-col__swatch').count()) === 6);
  const heightBefore = (await ctx.boundingBox()).height;
  await ctx.locator('.board-col__swatch--custom').click();
  await ctx.locator('.board-col__color-picker').waitFor({ timeout: 5000 });
  const grownBox = await ctx.boundingBox();
  report(
    'пикер «Свой цвет» разворачивается в меню',
    grownBox.height > heightBefore + 40,
    `${heightBefore.toFixed(0)} → ${grownBox.height.toFixed(0)}px`,
  );
  report(
    'выросшее меню остаётся в вьюпорте',
    grownBox.y >= 0 &&
      grownBox.y + grownBox.height <= 800 &&
      grownBox.x >= 0 &&
      grownBox.x + grownBox.width <= 1280,
    `y ${grownBox.y.toFixed(0)}..${(grownBox.y + grownBox.height).toFixed(0)} из 800`,
  );
  await window.keyboard.press('Escape');
  await ctx.waitFor({ state: 'detached', timeout: 5000 });

  // 4. Доска в сайдбаре: пункты мини-меню, переименование
  const boardRow = window.locator('.sidebar-board').first();
  await boardRow.click({ button: 'right' });
  await ctx.waitFor({ timeout: 5000 });
  report(
    'меню доски: «Переименовать» на месте',
    await ctx.getByRole('menuitem', { name: 'Переименовать' }).isVisible(),
  );
  await ctx.getByRole('menuitem', { name: 'Переименовать' }).click();
  const renameBoard = window.getByRole('dialog', { name: 'Переименовать доску' });
  await renameBoard.waitFor({ timeout: 5000 });
  report('«Переименовать» открывает диалог доски', await renameBoard.isVisible());
  await window.keyboard.press('Escape');
  await renameBoard.waitFor({ state: 'detached', timeout: 5000 });

  // 5. Фон доски: меню создания, «Добавить столбец»
  const addTile = window.locator('.board-add');
  await addTile.click({ button: 'right' });
  await ctx.waitFor({ timeout: 5000 });
  report(
    'меню фона: «Новая задача» на месте',
    await ctx.getByRole('menuitem', { name: 'Новая задача' }).isVisible(),
  );
  await ctx.getByRole('menuitem', { name: 'Добавить столбец' }).click();
  const columnForm = window.getByRole('dialog', { name: 'Новый столбец' });
  await columnForm.waitFor({ timeout: 5000 });
  report('«Добавить столбец» открывает форму столбца', await columnForm.isVisible());
  await window.keyboard.press('Escape');
  await columnForm.waitFor({ state: 'detached', timeout: 5000 });

  // 6. Минимальное окно: меню у правого края вписывается в вьюпорт.
  // У окна системный минимум (windows.ts: minWidth 960, minHeight
  // 640) — запрошенный 700×500 клампится; за правдой ходим в
  // фактический innerWidth/innerHeight. Кликаем правой по плитке
  // «Добавить столбец», проскролленной к правому краю доски:
  // курсор у края, меню обязано прижаться правым краем к окну
  await app.evaluate(
    ({ BrowserWindow }, { w, h }) => {
      const win = BrowserWindow.getAllWindows().find((x) =>
        x.webContents.getURL().includes('index.html'),
      );
      win?.setSize(w, h);
    },
    { w: 700, h: 500 },
  );
  await window.evaluate(() => {
    const board = document.querySelector('.board');
    if (board instanceof HTMLElement) board.scrollLeft = board.scrollWidth;
  });
  await new Promise((r) => setTimeout(r, 300));
  const viewport = await window.evaluate(() => ({
    w: window.innerWidth,
    h: window.innerHeight,
  }));
  const tileBox = await window.locator('.board-add').boundingBox();
  await window.mouse.click(tileBox.x + tileBox.width / 2, tileBox.y + 20, { button: 'right' });
  await ctx.waitFor({ timeout: 5000 });
  menuBox = await ctx.boundingBox();
  report(
    `минимальное окно ${viewport.w}×${viewport.h}: меню у правого края целиком в вьюпорте`,
    menuBox.x >= 0 &&
      menuBox.x + menuBox.width <= viewport.w &&
      menuBox.y >= 0 &&
      menuBox.y + menuBox.height <= viewport.h,
    `x ${menuBox.x.toFixed(0)}..${(menuBox.x + menuBox.width).toFixed(0)} из ${viewport.w}, y ${menuBox.y.toFixed(0)}..${(menuBox.y + menuBox.height).toFixed(0)} из ${viewport.h}`,
  );
  // курсор был у правого края: меню обязано прижаться правым краем
  report(
    'у правого края меню прижато к окну (не вылезает за курсор)',
    Math.abs(menuBox.x + menuBox.width - (viewport.w - 8)) <= 2,
    `правый край меню ${(menuBox.x + menuBox.width).toFixed(0)} против ${viewport.w - 8}`,
  );
  await window.keyboard.press('Escape');
  await ctx.waitFor({ state: 'detached', timeout: 5000 });
  // возвращаем рабочие размеры и прокрутку доски для следующих шагов
  await window.evaluate(() => {
    const board = document.querySelector('.board');
    if (board instanceof HTMLElement) board.scrollLeft = 0;
  });
  await app.evaluate(
    ({ BrowserWindow }, { w, h }) => {
      const win = BrowserWindow.getAllWindows().find((x) =>
        x.webContents.getURL().includes('index.html'),
      );
      win?.setSize(w, h);
    },
    { w: 1280, h: 800 },
  );

  // 7. Esc закрыл; правый клик по тайтлбару (нет своего меню) —
  // ничего не открывается, системное Chromium-меню подавлено
  report('Esc закрыл меню (узел размонтирован)', (await ctx.count()) === 0);
  const titlebar = window.locator('.titlebar');
  await titlebar.click({ position: { x: 200, y: 10 }, button: 'right' });
  await new Promise((r) => setTimeout(r, 400));
  report('правый клик по тайтлбару не открывает меню', (await ctx.count()) === 0);

  // 8. Поле поиска: наше меню не открывается — нативное меню
  // правки (main-процесс) живёт на уровне ОС. Последняя проверка:
  // нативный popup в xvfb держит ввод до закрытия приложения
  await window
    .getByPlaceholder('Поиск по названию, описанию, тегам…  (Ctrl+F)')
    .click({ button: 'right' });
  await new Promise((r) => setTimeout(r, 400));
  report('поле ввода: .ctx-menu не открывается', (await ctx.count()) === 0);
} finally {
  await app.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.filter((r) => r.ok).length}/${results.length} проверок прошли`);
if (failed.length > 0) process.exit(1);
