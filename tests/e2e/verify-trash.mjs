// ============================================================
// Живая проверка корзины удалённых элементов (v1.37.0, не входит
// в CI-набор). Задача пользователя: «добавь корзину для удалённых
// досок/задач/папок со сроком хранения 30 дней (по умолчанию).
// В настройках вкладка "Данные" переключает срок хранения —
// удалять безвозвратно/7 дней/14 дней/30 дней/6 месяцев/12 месяцев.
// У каждого профиля своя корзина». Сценарии:
//  1. Удаление задачи через контекстное меню — диалог обещает
//     корзину (не «безвозвратно»), тост подтверждает
//  2. Окно корзины из сайдбара: метка вида «Задача», дата
//     удаления, «осталось: N дн.», бейдж на кнопке
//  3. «Удалить навсегда» — вложенный диалог, строка уходит,
//     элемент исчезает из хранилища
//  4. «Очистить корзину» — подтверждение, тост с числом
//  5. Папка уезжает в корзину с поддеревом (доска и её задача
//     видны в корзине), восстановление возвращает всё на место
//  6. Вкладка «Данные»: селектор срока хранит «30 дней» по
//     умолчанию; «Удалять безвозвратно» удаляет мимо корзины
//  7. Возврат срока к дефолту (гигиена окружения)
// Запуск: DISPLAY=:99 CI=true node tests/e2e/verify-trash.mjs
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
    await emailField.fill(`verify-trash-${Date.now()}@test.local`);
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

  // 1-2. Задача → контекстное меню → «Удалить» → корзина
  await window.keyboard.press('Control+n');
  await window.getByRole('dialog', { name: 'Новая задача' }).waitFor({ timeout: 5000 });
  const uniqueTitle = `verify-trash-${Date.now()}`;
  await window.getByPlaceholder('Что нужно сделать?').fill(uniqueTitle);
  await window
    .getByRole('dialog', { name: 'Новая задача' })
    .getByRole('button', { name: 'Создать задачу' })
    .click();
  const card = window.locator('.task-card', { hasText: uniqueTitle });
  await card.waitFor({ timeout: 5000 });

  await card.first().click({ button: 'right' });
  const ctx = window.locator('.ctx-menu');
  await ctx.waitFor({ timeout: 5000 });
  await ctx.getByRole('menuitem', { name: 'Удалить', exact: true }).click();
  const confirmDialog = window.getByRole('dialog', { name: 'Удалить задачу?' });
  const promiseSoftText = confirmDialog.getByText('перемещена в корзину').isVisible();
  report(
    'диалог удаления обещает корзину при дефолтном сроке',
    await promiseSoftText,
    (await promiseSoftText) ? 'текст «перемещена в корзину»' : 'текст безвозврата',
  );
  await confirmDialog.getByRole('button', { name: 'Удалить' }).click();
  const softToast = window.locator('.toast--success', { hasText: 'Задача перемещена в корзину' });
  await softToast.waitFor({ timeout: 5000 });
  report('тост «Задача перемещена в корзину»', true);
  await card.waitFor({ state: 'detached', timeout: 5000 });

  // Бейдж и окно корзины
  const trashButton = window.getByRole('button', { name: /Открыть корзину/ });
  const badgeVisible = await trashButton.locator('.sidebar-item__badge').isVisible();
  report('бейдж корзины на кнопке сайдбара', badgeVisible);
  await trashButton.click();
  const trashDialog = window.getByRole('dialog', { name: 'Корзина' });
  await trashDialog.waitFor({ timeout: 5000 });
  const row = trashDialog.locator('.archive__row', { hasText: uniqueTitle });
  await row.waitFor({ timeout: 5000 });
  const hasKind = await row.getByText('Задача', { exact: true }).isVisible();
  const hasDays = await row.getByText(/осталось: \d+/).isVisible();
  const hasDate = await row.getByText(/удалено: /).isVisible();
  report('строка: метка вида «Задача»', hasKind);
  report('строка: подпись «осталось: N дн.»', hasDays);
  report('строка: дата удаления', hasDate);

  // 3. «Удалить навсегда» — вложенный диалог
  await row.getByRole('button', { name: `Удалить «${uniqueTitle}» навсегда` }).click();
  const purgeDialog = window.getByRole('dialog', { name: 'Удалить навсегда?' });
  await purgeDialog.waitFor({ timeout: 5000 });
  await purgeDialog.getByRole('button', { name: 'Удалить навсегда' }).click();
  const purgeToast = window.locator('.toast--success', { hasText: 'Удалено навсегда' });
  await purgeToast.waitFor({ timeout: 5000 });
  await row.waitFor({ state: 'detached', timeout: 5000 });
  report('«Удалить навсегда»: тост и строка ушла', true);

  // 5. Папка с поддеревом: доска внутри (селектор «Папка» в форме)
  // + задача на этой доске
  await window.keyboard.press('Escape');
  await trashDialog.waitFor({ state: 'detached', timeout: 5000 });
  const folderStamp = Date.now();
  const folderName = `verify-папка-${folderStamp}`;
  const boardName = `verify-доска-${folderStamp}`;
  await window.getByRole('button', { name: 'Новая папка' }).click();
  const folderDialog = window.getByRole('dialog', { name: 'Новая папка' });
  await folderDialog.waitFor({ timeout: 5000 });
  await folderDialog.getByPlaceholder('например, Работа').fill(folderName);
  await folderDialog.getByRole('button', { name: 'Создать' }).click();
  await folderDialog.waitFor({ state: 'detached', timeout: 5000 });
  const folderRow = window.locator('.sidebar-folder', { hasText: folderName });
  await folderRow.waitFor({ timeout: 5000 });

  // доска сразу внутри папки: селектор «Папка» формы создания доски
  await window.getByRole('button', { name: 'Новая доска' }).click();
  const boardDialog = window.getByRole('dialog', { name: 'Новая доска' });
  await boardDialog.waitFor({ timeout: 5000 });
  await boardDialog.getByPlaceholder('например, Спринт 12').fill(boardName);
  await boardDialog.getByRole('button', { name: 'Папка' }).click();
  await window.getByRole('option', { name: folderName }).click();
  await boardDialog.getByRole('button', { name: 'Создать' }).click();
  await boardDialog.waitFor({ state: 'detached', timeout: 5000 });

  // делаем доску активной кликом по строке (папка могла остаться
  // свёрнутой — раскрываем при необходимости), иначе Ctrl+N создал
  // бы задачу на прежней активной доске
  const boardRow = window.locator('.sidebar-board', { hasText: boardName }).first();
  if (!(await boardRow.isVisible().catch(() => false))) {
    await folderRow.click(); // раскрыть свёрнутую папку
  }
  await boardRow.click();

  // задача на этой доске
  await window.keyboard.press('Control+n');
  await window.getByRole('dialog', { name: 'Новая задача' }).waitFor({ timeout: 5000 });
  const subtreeTask = `verify-в-папке-${folderStamp}`;
  await window.getByPlaceholder('Что нужно сделать?').fill(subtreeTask);
  await window
    .getByRole('dialog', { name: 'Новая задача' })
    .getByRole('button', { name: 'Создать задачу' })
    .click();
  await window.locator('.task-card', { hasText: subtreeTask }).waitFor({ timeout: 5000 });

  // удаляем ПАПКУ через контекстное меню сайдбара
  await folderRow.click({ button: 'right' });
  await ctx.getByRole('menuitem', { name: 'Удалить', exact: true }).click();
  const folderConfirm = window.getByRole('dialog', { name: 'Удалить папку' });
  await folderConfirm.waitFor({ timeout: 5000 });
  const subtreePromise = folderConfirm.getByText('переместятся в корзину целиком').isVisible();
  report(
    'диалог удаления папки обещает корзину для поддерева',
    await subtreePromise,
    'текст «переместятся в корзину целиком»',
  );
  await folderConfirm.getByRole('button', { name: 'Удалить' }).click();
  const folderToast = window.locator('.toast--success', { hasText: 'Папка перемещена в корзину' });
  await folderToast.waitFor({ timeout: 5000 });
  await folderRow.waitFor({ state: 'detached', timeout: 5000 });

  // корзина держит поддерево: папка, доска, задача
  await trashButton.click();
  await trashDialog.waitFor({ timeout: 5000 });
  const folderEntry = trashDialog.locator('.archive__row', { hasText: folderName });
  const boardEntry = trashDialog.locator('.archive__row', { hasText: boardName });
  const taskEntry = trashDialog.locator('.archive__row', { hasText: subtreeTask });
  await folderEntry.waitFor({ timeout: 5000 });
  const subtreeInTrash = (await boardEntry.isVisible()) && (await taskEntry.isVisible());
  report('поддерево в корзине: доска и задача вместе с папкой', subtreeInTrash);

  // восстановление папки возвращает всё
  await folderEntry.getByRole('button', { name: `Восстановить «${folderName}»` }).click();
  const restoreToast = window.locator('.toast--success', { hasText: 'Восстановлено из корзины' });
  await restoreToast.waitFor({ timeout: 5000 });
  // папка видна в сайдбаре уже сквозь окно корзины; кликать доску
  // можно только после закрытия окна (оверлей модала ловит клики)
  await window.locator('.sidebar-folder', { hasText: folderName }).waitFor({ timeout: 5000 });
  await window.keyboard.press('Escape');
  await trashDialog.waitFor({ state: 'detached', timeout: 5000 });
  await window.locator('.sidebar-board', { hasText: boardName }).first().click();
  await window.locator('.task-card', { hasText: subtreeTask }).waitFor({ timeout: 5000 });
  report('восстановление папки вернуло доску в сайдбар и задачу на доску', true);

  // 4. «Очистить корзину» (после удаления ещё одной задачи)
  await window.keyboard.press('Control+n');
  await window.getByRole('dialog', { name: 'Новая задача' }).waitFor({ timeout: 5000 });
  const sweepTitle = `verify-очистка-${Date.now()}`;
  await window.getByPlaceholder('Что нужно сделать?').fill(sweepTitle);
  await window
    .getByRole('dialog', { name: 'Новая задача' })
    .getByRole('button', { name: 'Создать задачу' })
    .click();
  const sweepCard = window.locator('.task-card', { hasText: sweepTitle });
  await sweepCard.waitFor({ timeout: 5000 });
  await sweepCard.first().click({ button: 'right' });
  await ctx.getByRole('menuitem', { name: 'Удалить', exact: true }).click();
  const sweepConfirm = window.getByRole('dialog', { name: 'Удалить задачу?' });
  await sweepConfirm.waitFor({ timeout: 5000 });
  await sweepConfirm.getByRole('button', { name: 'Удалить' }).click();
  await sweepCard.waitFor({ state: 'detached', timeout: 5000 });

  await trashButton.click();
  await trashDialog.waitFor({ timeout: 5000 });
  await trashDialog.getByRole('button', { name: 'Очистить корзину' }).click();
  const emptyConfirm = window.getByRole('dialog', { name: 'Очистить корзину?' });
  await emptyConfirm.waitFor({ timeout: 5000 });
  const emptyTextOk = await emptyConfirm.getByText(/будут удалены безвозвратно/).isVisible();
  report('подтверждение очистки предупреждает о безвозвратности', emptyTextOk);
  await emptyConfirm.getByRole('button', { name: 'Очистить корзину' }).click();
  const emptyToast = window.locator('.toast--success', { hasText: 'Корзина очищена' });
  await emptyToast.waitFor({ timeout: 5000 });
  const emptyState = await trashDialog.getByText('Корзина пуста').isVisible();
  report('после очистки — пустое состояние окна', emptyState);
  await window.keyboard.press('Escape');
  await trashDialog.waitFor({ state: 'detached', timeout: 5000 });

  // 6. Вкладка «Данные»: дефолт 30 дней, «безвозвратно» — мимо корзины
  await window.getByRole('button', { name: 'Настройки' }).click();
  const settings = window.getByRole('dialog', { name: 'Настройки' });
  await settings.waitFor({ timeout: 5000 });
  await settings.getByRole('tab', { name: 'Данные' }).click();
  const retentionSelect = settings.getByRole('button', {
    name: 'Срок хранения удалённых элементов',
  });
  const default30 = await retentionSelect.textContent();
  report('селектор срока: дефолт «30 дней»', (default30 ?? '').includes('30 дней'), default30);
  await retentionSelect.click();
  await window.getByRole('option', { name: 'Удалять безвозвратно' }).click();
  const offNow = await retentionSelect.textContent();
  report('переключение на «Удалять безвозвратно»', (offNow ?? '').includes('Удалять безвозвратно'));
  const offHint = await settings.getByText('стираются сразу').isVisible();
  report('подсказка режима «безвозвратно»', offHint);
  await window.keyboard.press('Escape');
  await settings.waitFor({ state: 'detached', timeout: 5000 });

  await window.keyboard.press('Control+n');
  await window.getByRole('dialog', { name: 'Новая задача' }).waitFor({ timeout: 5000 });
  const offTitle = `verify-без-возврата-${Date.now()}`;
  await window.getByPlaceholder('Что нужно сделать?').fill(offTitle);
  await window
    .getByRole('dialog', { name: 'Новая задача' })
    .getByRole('button', { name: 'Создать задачу' })
    .click();
  const offCard = window.locator('.task-card', { hasText: offTitle });
  await offCard.waitFor({ timeout: 5000 });
  await offCard.first().click({ button: 'right' });
  await ctx.getByRole('menuitem', { name: 'Удалить', exact: true }).click();
  const offConfirm = window.getByRole('dialog', { name: 'Удалить задачу?' });
  await offConfirm.waitFor({ timeout: 5000 });
  const hardTextOk = await offConfirm.getByText('удалена безвозвратно').isVisible();
  report('при «безвозвратно» диалог честно предупреждает', hardTextOk);
  await offConfirm.getByRole('button', { name: 'Удалить' }).click();
  const hardToast = window.locator('.toast--success', { hasText: 'Задача удалена' });
  await hardToast.waitFor({ timeout: 5000 });
  await offCard.waitFor({ state: 'detached', timeout: 5000 });

  await trashButton.click();
  await trashDialog.waitFor({ timeout: 5000 });
  const stillEmpty = await trashDialog.getByText('Корзина пуста').isVisible();
  report('задача при «безвозвратно» не попала в корзину', stillEmpty);
  await window.keyboard.press('Escape');
  await trashDialog.waitFor({ state: 'detached', timeout: 5000 });

  // 7. Гигиена: возвращаем дефолтный срок
  await window.getByRole('button', { name: 'Настройки' }).click();
  await settings.waitFor({ timeout: 5000 });
  await settings.getByRole('tab', { name: 'Данные' }).click();
  await retentionSelect.click();
  await window.getByRole('option', { name: '30 дней' }).click();
  const back30 = await retentionSelect.textContent();
  report('срок возвращён к «30 дней»', (back30 ?? '').includes('30 дней'));
  await window.keyboard.press('Escape');
  await settings.waitFor({ state: 'detached', timeout: 5000 });
} finally {
  await app.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.filter((r) => r.ok).length}/${results.length} проверок прошли`);
if (failed.length > 0) process.exit(1);
