// ============================================================
// Живая проверка черновика незакрытой формы (v1.34.0, не входит
// в CI-набор). Репорт пользователя: «при случайном нажатии esc
// или выполнении комбинации — программа должна автоматически
// сохранять такую задачу с тегом "черновик"»:
//  1. Пустая форма + Esc — черновика нет (сохранять нечего)
//  2. Название+описание+свой тег + Esc — задача сохранена:
//     тост «Черновик сохранён», карточка в To Do с чипами
//     «идея» и «черновик», детали держат оба тега (дедуп)
//  3. Клик по фону окна (оверлей) — тот же путь onClose:
//     черновик сохраняется
//  4. Крестик закрытия — тот же путь: черновик сохраняется
//  5. Кнопка «Отмена» — осознанный отказ: черновика НЕ видно
//     (карточек столько же, тоста нет)
//  6. Описание без названия — название подставляется «Черновик»
//  7. Файл-продолжение (перелив 12 000) уезжает в черновик как
//     вложение — текст не теряется и при «случайном» закрытии
//  8. Повторный набор того же тега «черновик» вручную — дубля
//     нет (case-insensitive дедуп)
//  9. Пустая форма + крестик — черновика нет
// Запуск: DISPLAY=:99 CI=true node tests/e2e/verify-draft-autosave.mjs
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
    await emailField.fill(`verify-draft-${Date.now()}@test.local`);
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

  const openForm = async () => {
    await window.keyboard.press('Control+n');
    await window.getByRole('dialog', { name: 'Новая задача' }).waitFor({ timeout: 5000 });
  };
  const closeForm = () =>
    window
      .getByRole('dialog', { name: 'Новая задача' })
      .waitFor({ state: 'detached', timeout: 5000 });

  // 1. Пустая форма + Esc
  const cardsBefore = await window.locator('.task-card').count();
  await openForm();
  await window.keyboard.press('Escape');
  await closeForm();
  await new Promise((r) => setTimeout(r, 400));
  report(
    'пустая форма + Esc — черновика нет',
    (await window.locator('.task-card').count()) === cardsBefore,
    `${cardsBefore} → ${await window.locator('.task-card').count()}`,
  );

  // 9. Пустая форма + крестик
  await openForm();
  await window
    .getByRole('dialog', { name: 'Новая задача' })
    .getByRole('button', { name: 'Закрыть окно' })
    .click();
  await closeForm();
  await new Promise((r) => setTimeout(r, 400));
  report(
    'пустая форма + крестик — черновика нет',
    (await window.locator('.task-card').count()) === cardsBefore,
  );

  // 2. Контент + Esc → черновик
  const draftTitle = `verify-draft-${Date.now()}`;
  await openForm();
  await window.getByPlaceholder('Что нужно сделать?').fill(draftTitle);
  await window
    .getByPlaceholder('Детали, ссылки, критерии готовности…')
    .fill('Мысль, которую страшно потерять');
  await window.getByPlaceholder('Добавить тег…').fill('идея');
  await window.keyboard.press('Enter');
  await window.keyboard.press('Escape');
  await closeForm();
  report(
    'Esc с контентом — тост «Черновик сохранён»',
    await window
      .locator('.toast--success', { hasText: 'Черновик сохранён — тег «черновик»' })
      .isVisible()
      .catch(() => false),
  );
  const draftCard = window.locator('.task-card', { hasText: draftTitle });
  await draftCard.waitFor({ timeout: 5000 });
  report(
    'карточка черновика на доске с тегом «черновик»',
    (await draftCard.locator('.tag-chip', { hasText: 'черновик' }).count()) === 1,
  );
  report(
    'пользовательский тег «идея» сохранён',
    (await draftCard.locator('.tag-chip', { hasText: 'идея' }).count()) === 1,
  );

  // 8. Ручной тег «ЧЕРНОВИК» (верхний регистр) — дедуп без дубля
  const dedupeTitle = `verify-dedupe-${Date.now()}`;
  await openForm();
  await window.getByPlaceholder('Что нужно сделать?').fill(dedupeTitle);
  await window.getByPlaceholder('Добавить тег…').fill('ЧЕРНОВИК');
  await window.keyboard.press('Enter');
  await window.keyboard.press('Escape');
  await closeForm();
  const dedupeCard = window.locator('.task-card', { hasText: dedupeTitle });
  await dedupeCard.waitFor({ timeout: 5000 });
  const dedupeChips = await dedupeCard.locator('.tag-chip').count();
  report('ручной «ЧЕРНОВИК» не дублируется', dedupeChips === 1, `чипов: ${dedupeChips}`);

  // 3. Клик по оверлею (фон окна) — тот же onClose
  const overlayTitle = `verify-overlay-${Date.now()}`;
  await openForm();
  await window.getByPlaceholder('Что нужно сделать?').fill(overlayTitle);
  await window.mouse.click(40, 300); // левый край — вне модала
  await closeForm();
  const overlayCard = window.locator('.task-card', { hasText: overlayTitle });
  await overlayCard.waitFor({ timeout: 5000 });
  report('клик мимо окна — черновик сохранён', true);

  // 4. Крестик закрытия с контентом
  const xTitle = `verify-x-${Date.now()}`;
  await openForm();
  await window.getByPlaceholder('Что нужно сделать?').fill(xTitle);
  await window
    .getByRole('dialog', { name: 'Новая задача' })
    .getByRole('button', { name: 'Закрыть окно' })
    .click();
  await closeForm();
  const xCard = window.locator('.task-card', { hasText: xTitle });
  await xCard.waitFor({ timeout: 5000 });
  report('крестик с контентом — черновик сохранён', true);

  // 5. Кнопка «Отмена» — осознанный отказ
  const beforeCancel = await window.locator('.task-card').count();
  await openForm();
  await window.getByPlaceholder('Что нужно сделать?').fill(`verify-cancel-${Date.now()}`);
  await window
    .getByRole('dialog', { name: 'Новая задача' })
    .getByRole('button', { name: 'Отмена' })
    .click();
  await closeForm();
  await new Promise((r) => setTimeout(r, 400));
  report(
    '«Отмена» — черновик НЕ создаётся',
    (await window.locator('.task-card').count()) === beforeCancel,
    `${beforeCancel} → ${await window.locator('.task-card').count()}`,
  );

  // 6. Описание без названия — подстановка «Черновик»
  await openForm();
  await window
    .getByPlaceholder('Детали, ссылки, критерии готовности…')
    .fill('Только описание, без названия — verify fallback');
  await window.keyboard.press('Escape');
  await closeForm();
  const fallbackCard = window.locator('.task-card', {
    hasText: 'Только описание, без названия',
  });
  await fallbackCard.waitFor({ timeout: 5000 });
  report(
    'описание без названия — заголовок «Черновик»',
    (await fallbackCard.locator('.task-card__title').textContent()) === 'Черновик',
    `заголовок: ${await fallbackCard.locator('.task-card__title').textContent()}`,
  );

  // 7. Перелив 12 000 символов + Esc: файл-продолжение — вложение
  // черновика, текст не потерян
  await openForm();
  await window.getByPlaceholder('Что нужно сделать?').fill(`verify-spill-${Date.now()}`);
  const longText = `С${'м'.repeat(11998)}!`;
  await window
    .getByPlaceholder('Детали, ссылки, критерии готовности…')
    .fill(longText);
  await window
    .locator('.toast--info', { hasText: 'Описание-продолжение.txt' })
    .waitFor({ timeout: 5000 });
  await window.keyboard.press('Escape');
  await closeForm();
  await new Promise((r) => setTimeout(r, 800));
  const spillCard = window.locator('.task-card', { hasText: `verify-spill-` }).first();
  await spillCard.waitFor({ timeout: 5000 });
  await spillCard.first().click();
  const details = window.getByRole('dialog', { name: 'Детали задачи' });
  await details.locator('.detail__desc').waitFor({ timeout: 5000 });
  const spillAttachment = await details
    .locator('.attachments__item', { hasText: 'Описание-продолжение.txt' })
    .count();
  report(
    'перелив уехал в черновик вложением',
    spillAttachment > 0,
    `вложений с именем: ${spillAttachment}`,
  );
  await window.keyboard.press('Escape');
  await details.waitFor({ state: 'detached', timeout: 5000 });
} finally {
  await app.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.filter((r) => r.ok).length}/${results.length} проверок прошли`);
if (failed.length > 0) process.exit(1);
