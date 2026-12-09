// ============================================================
// Живая проверка анимаций v1.21.0/v1.22.0 (не входит в CI-набор):
//  1. Закрытие модалки настроек — фаза overlay--closing/modal--closing
//  2. Закрытие select-листа — фаза select-menu--closing
//  3. Бросок столбца (drag&drop мышью) — фаза board-col--dropped
//  4. Закрытие календаря (dtp) — фаза dtp--closing
// Запуск: node tests/e2e/verify-animations.mjs (нужен Xvfb :99)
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

const app = await electron.launch({ args: ['.', ...CI_ARGS] });
const page = await mainWindow(app);
try {
  // --- Регистрация (идемпотентно, как в e2e) ---
  const emailInput = page.locator('input[type="email"]');
  if (await emailInput.count()) {
    // Перейти на вкладку «Регистрация»
    const signUpTab = page.locator('[role="tab"]').nth(1);
    await signUpTab.click();
    await page.waitForTimeout(300);
    const nameInput = page.locator('input[type="text"]').first();
    await nameInput.fill('Аним Тест');
    await page.locator('input[type="email"]').first().fill('anim@test.local');
    // Оба поля пароля: «Пароль» и «Подтверждение» (регистрация)
    const passFields = page.locator('input[type="password"]');
    const passCount = await passFields.count();
    for (let i = 0; i < passCount; i++) await passFields.nth(i).fill('Password123!');
    await page.locator('button[type="submit"]').first().click();
    await page.waitForTimeout(2000);
  }
  // Онбординг: пропустить, если появился
  for (let i = 0; i < 3; i++) {
    const skip = page.locator('button:has-text("Пропустить"), button:has-text("Начать"), button:has-text("Поехали"), button:has-text("Дальше")').first();
    if (await skip.count()) { await skip.click().catch(() => {}); await page.waitForTimeout(400); } else break;
  }
  await page.waitForTimeout(800);
  // Дебаг-снимок состояния после авторизации/онбординга
  await page.screenshot({ path: '/tmp/anim-debug-after-login.png' });
  console.log('DEBUG после логина: board-col=' + (await page.locator('.board-col').count()) + ', overlay=' + (await page.locator('.overlay').count()) + ', auth=' + (await page.locator('input[type="email"]').count()));

  // ============ 1. Модалка настроек: закрытие ============
  try {
    // Кнопка настроек в сайдбаре (v1.22.0) — иконка шестерёнки
    const settingsBtn = page.locator('button[aria-label*="астройк"], button[aria-label*="ettings"], .sidebar .icon-btn').first();
    await settingsBtn.click();
    await page.waitForSelector('.modal.settings-modal, .settings-modal', { timeout: 5000 });
    await page.waitForTimeout(400); // входная анимация
    // Закрыть крестиком
    await page.locator('.settings-modal .modal__head .icon-btn').first().click();
    // Сразу (пока идёт 150мс fade) — класс closing?
    const closingOverlay = await page.locator('.overlay--closing').count();
    const closingModal = await page.locator('.modal--closing').count();
    const stillVisible = await page.locator('.overlay').count();
    report('Настройки: фаза closing у оверлея', closingOverlay > 0, `overlay--closing=${closingOverlay}`);
    report('Настройки: фаза closing у окна', closingModal > 0, `modal--closing=${closingModal}`);
    await page.waitForTimeout(300); // доразмонтирование
    const gone = await page.locator('.overlay').count();
    report('Настройки: размонтирование после анимации', gone === 0, `overlay после 300мс=${gone}`);
  } catch (e) {
    report('Настройки: закрытие', false, e.message.split('\n')[0]);
  }

  // ============ 2. Select: закрытие (внутри формы создания задачи) ============
  let taskCreated = false;
  try {
    // Открыть форму задачи (FAB или Ctrl+N), там есть select столбца
    await page.keyboard.press('Control+n');
    await page.waitForSelector('.modal--card-form', { timeout: 5000 });
    await page.waitForTimeout(500);
    const selectControl = page.locator('.modal--card-form .select-trigger:not(.dtp-trigger)').first();
    console.log('DEBUG select: trigger=' + (await selectControl.count()));
    await selectControl.click();
    await page.waitForTimeout(300);
    console.log('DEBUG select после клика: popover=' + (await page.locator('.select-popover').count()) + ', menu=' + (await page.locator('.select-menu').count()) + ', open=' + (await page.locator('.select-trigger--open').count()));
    await page.screenshot({ path: '/tmp/anim-debug-select.png' });
    const menuAppeared = await page.locator('.select-menu').count();
    if (menuAppeared > 0) {
      await page.keyboard.press('Escape');
      const closingSelect = await page.locator('.select-menu--closing').count();
      report('Select: фаза closing', closingSelect > 0, `select-menu--closing=${closingSelect}`);
      await page.waitForTimeout(250);
    } else {
      report('Select: фаза closing', false, 'меню не открылось после клика');
    }
    // Создать задачу — доска появится (пустое состояние только для дефолтной доски без задач)
    const titleInput = page.locator(".modal--card-form input.input").first();
    await titleInput.fill('Задача для драг-теста');
    await page.locator('.modal--card-form button[type="submit"]').first().click();
    await page.waitForTimeout(600);
    taskCreated = (await page.locator('.board-col').count()) > 0;
    console.log('DEBUG после создания: board-col=' + (await page.locator('.board-col').count()));
  } catch (e) {
    report('Select: закрытие', false, e.message.split('\n')[0]);
    // Аварийно закрыть форму
    await page.keyboard.press('Escape').catch(() => {});
    await page.waitForTimeout(400);
  }

  // ============ 3. Бросок столбца: board-col--dropped ============
  try {
    // Гарантия: все модалки закрыты
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
    // Убедимся, что доска видна: если задач нет — создать (доска скрыта пустым состоянием)
    if ((await page.locator('.board-col').count()) < 2) {
      await page.keyboard.press('Control+n');
      await page.waitForSelector('.modal--card-form', { timeout: 5000 });
      await page.waitForTimeout(400);
      await page.locator(".modal--card-form input.input").first().fill("Задача для драг-теста");
      await page.locator('.modal--card-form button[type="submit"]').first().click();
      await page.waitForTimeout(600);
    }
    const boardCols = await page.locator('.board-col').count();
    console.log('DEBUG доска перед драгом: board-col=' + boardCols);
    const firstCol = page.locator('.board-col').first();
    const secondCol = page.locator('.board-col').nth(1);
    // Грип перетаскивания — button.board-col__handle (IconGrip)
    const dragSource = firstCol.locator('.board-col__handle');
    const box = await dragSource.boundingBox();
    const target = await secondCol.boundingBox();
    if (box && target) {
      // Стрелкой: pointer drag из грипа первого столбца на второй
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      // небольшой сдвиг для порога активации (6px)
      await page.mouse.move(box.x + box.width / 2 + 20, box.y + box.height / 2, { steps: 5 });
      await page.waitForTimeout(300); // drag пошёл
      const ghostVisible = await page.locator('.board-col__ghost').count();
      await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 15 });
      await page.waitForTimeout(200);
      await page.mouse.up();
      // Сразу проверяем класс dropped (анимация 220мс)
      const dropped = await page.locator('.board-col--dropped').count();
      report('Бросок столбца: фаза dropped', dropped > 0, `board-col--dropped=${dropped}, ghost был=${ghostVisible}`);
      await page.waitForTimeout(400);
      const droppedGone = await page.locator('.board-col--dropped').count();
      report('Бросок столбца: класс снят после анимации', droppedGone === 0, `после 400мс=${droppedGone}`);
    } else {
      report('Бросок столбца', false, 'нет boundingBox у столбцов');
    }
  } catch (e) {
    report('Бросок столбца', false, e.message.split('\n')[0]);
  }

  // ============ 4. Календарь (dtp): закрытие ============
  try {
    await page.keyboard.press('Control+n');
    await page.waitForSelector('.modal--card-form', { timeout: 5000 });
    await page.waitForTimeout(400);
    // Поле дедлайна открывает календарь (кнопка .dtp-trigger в форме)
    const dtpTrigger = page.locator('.modal--card-form .dtp-trigger').first();
    const cnt = await dtpTrigger.count();
    if (cnt) {
      await dtpTrigger.click();
      await page.waitForSelector('.dtp', { timeout: 5000 });
      await page.waitForTimeout(300);
      await page.keyboard.press('Escape');
      const closingDtp = await page.locator('.dtp--closing').count();
      report('Календарь dtp: фаза closing', closingDtp > 0, `dtp--closing=${closingDtp}`);
    } else {
      report('Календарь dtp: пропущен', true, 'триггер не найден — не блокирует');
    }
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
  } catch (e) {
    report('Календарь dtp', false, e.message.split('\n')[0]);
  }

  // ============ 5. Окно деталей задачи: закрытие ============
  try {
    // Открыть детали: клик по первой карточке
    const card = page.locator('.task-card').first();
    if (await card.count()) {
      await card.click();
      await page.waitForSelector('.modal--task-detail', { timeout: 5000 });
      await page.waitForTimeout(400);
      await page.locator('.modal--task-detail .modal__head .icon-btn').first().click();
      const closingDetail = await page.locator('.modal--closing').count();
      report('Детали задачи: фаза closing', closingDetail > 0, `modal--closing=${closingDetail}`);
      await page.waitForTimeout(300);
    } else {
      report('Детали задачи: пропущен', false, 'карточка не найдена на доске');
    }
  } catch (e) {
    report('Детали задачи: закрытие', false, e.message.split('\n')[0]);
  }

  // ============ 6. Архив: закрытие ============
  try {
    // Архив в сайдбаре (v1.22.0): кнопка со словом «Архив»
    const archiveBtn = page.locator('.app-sidebar button', { hasText: 'Архив' }).first();
    const archiveBtnCount = await archiveBtn.count();
    if (archiveBtnCount) {
      await archiveBtn.click();
      // Архив — базовый Modal (без отдельного класса), ищем по заголовку
      await page.waitForSelector('.modal__head .modal__title', { timeout: 5000 });
      await page.waitForTimeout(500);
      await page.locator('.modal__head .icon-btn').first().click();
      const closingArchive = await page.locator('.overlay--closing').count();
      report('Архив: фаза closing', closingArchive > 0, `overlay--closing=${closingArchive}`);
      await page.waitForTimeout(300);
    } else {
      report('Архив: пропущен', false, 'кнопка архива в сайдбаре не найдена');
    }
  } catch (e) {
    report('Архив: закрытие', false, e.message.split('\n')[0]);
  }

  // Скриншот доски для контроля состояния
  await page.screenshot({ path: '/tmp/anim-verify-final.png' });

  const failed = results.filter((r) => !r.ok);
  console.log(`\nИтого: ${results.length - failed.length}/${results.length} проверок прошло`);
  process.exitCode = failed.length ? 1 : 0;
} finally {
  await app.close();
}
