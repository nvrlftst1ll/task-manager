// ============================================================
// Живая проверка защиты правок при редактировании (v1.35.0, не
// входит в CI-набор). Репорт пользователя: «добавь защиту от
// случайной потери и во время редактирования уже существовавшей
// задачи». Автоприменение правок опасно (полусделанные изменения
// перезаписали бы исходные данные), поэтому «случайные» пути
// (Esc / клик мимо / крестик) спрашивают диалогом:
//  1. Правки + Esc → диалог «Несохранённые изменения»; форма
//     жива под ним
//  2. «Продолжить редактирование» — назад к форме, правки целы
//  3. Esc в диалоге = «Продолжить» (форма не закрывается)
//  4. Диалог → «Сохранить» — правки применены, тост обновления
//  5. Правки + клик мимо окна / крестик — тот же диалог
//  6. Диалог → «Выйти без сохранения» — исходный текст цел
//  7. Без правок Esc/крестик закрывают форму сразу (диалога нет)
//  8. «Отмена» с правками — осознанный отказ: без диалога
//  9. Черновик создания не сломан (регресс v1.34.0): Esc в
//     форме создания с контентом сохраняет черновик
// Запуск: DISPLAY=:99 CI=true node tests/e2e/verify-edit-guard.mjs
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
    await emailField.fill(`verify-guard-${Date.now()}@test.local`);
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

  // Задача с описанием
  const title = `verify-guard-${Date.now()}`;
  await window.keyboard.press('Control+n');
  await window.getByPlaceholder('Что нужно сделать?').fill(title);
  await window
    .getByPlaceholder('Детали, ссылки, критерии готовности…')
    .fill('Исходная версия');
  await window
    .getByRole('dialog', { name: 'Новая задача' })
    .getByRole('button', { name: 'Создать задачу' })
    .click();
  const card = window.locator('.task-card', { hasText: title });
  await card.waitFor({ timeout: 5000 });

  const openEdit = async () => {
    await card.first().click();
    const details = window.getByRole('dialog', { name: 'Детали задачи' });
    await details.getByRole('button', { name: 'Редактировать' }).click();
    return window.getByRole('dialog', { name: 'Редактирование задачи' });
  };
  const guard = window.getByRole('dialog', { name: 'Несохранённые изменения' });
  const editForm = window.getByRole('dialog', { name: 'Редактирование задачи' });
  const descField = editForm.getByPlaceholder('Детали, ссылки, критерии готовности…');

  // 1. Правки + Esc → диалог, форма жива
  await openEdit();
  await descField.fill('Правки, которые страшно потерять');
  await window.keyboard.press('Escape');
  await guard.waitFor({ timeout: 5000 });
  report('правки + Esc → диалог несохранённых изменений', await guard.isVisible());
  report('форма жива под диалогом', await editForm.isVisible());

  // 2. «Продолжить редактирование» — правки целы
  await guard.getByRole('button', { name: 'Продолжить редактирование' }).click();
  await guard.waitFor({ state: 'detached', timeout: 5000 });
  report(
    '«Продолжить» вернуло форму с правками',
    (await descField.inputValue()) === 'Правки, которые страшно потерять',
    `поле: ${await descField.inputValue()}`,
  );

  // 3. Esc в диалоге = продолжить (не закрывает форму)
  await window.keyboard.press('Escape');
  await guard.waitFor({ timeout: 5000 });
  await window.keyboard.press('Escape');
  await guard.waitFor({ state: 'detached', timeout: 5000 });
  report('Esc в диалоге = «Продолжить»', (await editForm.count()) === 1 && (await guard.count()) === 0);

  // 4. Диалог → «Сохранить»: правки применены
  await window.keyboard.press('Escape');
  await guard.waitFor({ timeout: 5000 });
  await guard.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await editForm.waitFor({ state: 'detached', timeout: 5000 });
  report(
    '«Сохранить» из диалога применил правки',
    await window
      .locator('.toast--success', { hasText: 'Изменения сохранены' })
      .isVisible()
      .catch(() => false),
  );

  // 5. Клик мимо окна и крестик — тот же диалог
  await card.first().click();
  const details = window.getByRole('dialog', { name: 'Детали задачи' });
  await details.getByRole('button', { name: 'Редактировать' }).click();
  await editForm.waitFor({ timeout: 5000 });
  await descField.fill('Правки поверх — клик мимо');
  await window.mouse.click(40, 300);
  await guard.waitFor({ timeout: 5000 });
  report('клик мимо окна → диалог', await guard.isVisible());
  await guard.getByRole('button', { name: 'Продолжить редактирование' }).click();
  await guard.waitFor({ state: 'detached', timeout: 5000 });
  await editForm
    .getByRole('button', { name: 'Закрыть окно' })
    .click();
  await guard.waitFor({ timeout: 5000 });
  report('крестик → диалог', await guard.isVisible());

  // 6. «Выйти без сохранения» — исходный текст цел
  await guard.getByRole('button', { name: 'Выйти без сохранения' }).click();
  await editForm.waitFor({ state: 'detached', timeout: 5000 });
  await card.first().click();
  await details.locator('.detail__desc').waitFor({ timeout: 5000 });
  const detailText = await details.locator('.detail__desc').textContent();
  report(
    '«Выйти без сохранения» сохранил исходный текст',
    detailText === 'Правки, которые страшно потерять',
    `в деталях: ${detailText}`,
  );
  await window.keyboard.press('Escape');
  await details.waitFor({ state: 'detached', timeout: 5000 });

  // 7. Без правок: Esc и крестик закрывают сразу
  await openEdit();
  await window.keyboard.press('Escape');
  await editForm.waitFor({ state: 'detached', timeout: 5000 });
  report('без правок Esc закрывает без диалога', (await guard.count()) === 0);
  await openEdit();
  await editForm.getByRole('button', { name: 'Закрыть окно' }).click();
  await editForm.waitFor({ state: 'detached', timeout: 5000 });
  report('без правок крестик закрывает без диалога', (await guard.count()) === 0);

  // 8. «Отмена» с правками — осознанный отказ
  await openEdit();
  await descField.fill('Правки перед отменой');
  await editForm.getByRole('button', { name: 'Отмена' }).click();
  await editForm.waitFor({ state: 'detached', timeout: 5000 });
  report('«Отмена» с правками — без диалога', (await guard.count()) === 0);
  await card.first().click();
  await details.locator('.detail__desc').waitFor({ timeout: 5000 });
  const afterCancel = await details.locator('.detail__desc').textContent();
  report('после «Отмены» текст не изменился', afterCancel === 'Правки, которые страшно потерять');
  await window.keyboard.press('Escape');
  await details.waitFor({ state: 'detached', timeout: 5000 });

  // 9. Регресс: черновик создания (v1.34.0) работает как прежде
  const cardsBefore = await window.locator('.task-card').count();
  await window.keyboard.press('Control+n');
  await window
    .getByRole('dialog', { name: 'Новая задача' })
    .getByPlaceholder('Что нужно сделать?')
    .fill(`verify-guard-draft-${Date.now()}`);
  await window.keyboard.press('Escape');
  await window
    .getByRole('dialog', { name: 'Новая задача' })
    .waitFor({ state: 'detached', timeout: 5000 });
  await new Promise((r) => setTimeout(r, 400));
  report(
    'регресс: черновик создания по-прежнему сохраняется',
    (await window.locator('.task-card').count()) === cardsBefore + 1,
    `${cardsBefore} → ${await window.locator('.task-card').count()}`,
  );
} finally {
  await app.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.filter((r) => r.ok).length}/${results.length} проверок прошли`);
if (failed.length > 0) process.exit(1);
