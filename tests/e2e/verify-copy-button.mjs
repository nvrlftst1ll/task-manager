// ============================================================
// Живая проверка кнопки копирования описания v1.31.1 + v1.32.1
// (не входит в CI-набор):
//  1. Кнопка «Скопировать описание» стоит ПОД ПРАВЫМ НИЖНИМ углом
//     поля описания: правый край совпадает с правым краем textarea
//     (допуск 2px), зазор снизу — один гэп .field (≈8px)
//  2. При пустом описании отключена, после ввода — активна
//  3. В режиме предпросмотра остаётся на месте и работает
//  4. Клик кладёт в системный буфер обмена ровно текст поля,
//     включая излишек за лимитом 10000 (перелив v1.31.0):
//     вставка 12 000 символов копируется обратно целиком
//  5. Ряд подсказок (счётчик/Markdown) остаётся ПОД кнопкой —
//     кнопка прижата к углу поля, а не к концу блока
//  6. v1.32.1 — в деталях задачи кнопка стоит под правым нижним
//     углом БЛОКА описания (.detail__desc) и кладёт в буфер
//     исходный Markdown-текст поля (с маркерами, не рендер)
// Запуск: DISPLAY=:99 CI=true node tests/e2e/verify-copy-button.mjs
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
    await emailField.fill(`verify-copy-${Date.now()}@test.local`);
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

  // Форма задачи с описанием
  await window.keyboard.press('Control+n');
  await window.getByPlaceholder('Что нужно сделать?').waitFor({ timeout: 5000 });
  await window.getByPlaceholder('Что нужно сделать?').fill(`verify-copy-${Date.now()}`);

  const textarea = window.locator('#task-form-description');
  const button = window.getByRole('button', { name: 'Скопировать описание' });

  // 1. Пустое описание — кнопка отключена
  report(
    'кнопка видна и отключена при пустом описании',
    (await button.isVisible()) && !(await button.isEnabled()),
    `visible=${await button.isVisible()}, enabled=${await button.isEnabled()}`,
  );

  const description = `Проверка кнопки копирования ${Date.now()}`;
  await textarea.fill(description);
  report('после ввода текста кнопка активна', await button.isEnabled());

  // 2. Геометрия: под правым нижним углом поля
  const ta = await textarea.boundingBox();
  const btn = await button.boundingBox();
  const rightDelta = Math.abs(ta.x + ta.width - (btn.x + btn.width));
  const belowGap = btn.y - (ta.y + ta.height);
  report(
    'правый край кнопки совпадает с правым краем поля',
    rightDelta <= 2,
    `дельта ${rightDelta.toFixed(1)}px (допуск 2px)`,
  );
  report(
    'кнопка стоит под полем (один гэп .field)',
    belowGap >= 4 && belowGap <= 16,
    `зазор ${belowGap.toFixed(1)}px`,
  );

  // 3. Кнопка выше подсказок — прижата к углу поля, не к концу блока
  const counter = window.getByText(/^Символов: /);
  const counterBox = await counter.boundingBox();
  report(
    'подсказки (счётчик) осталась ПОД кнопкой',
    counterBox !== null && counterBox.y >= btn.y + btn.height - 1,
    `счётчик y=${counterBox ? counterBox.y.toFixed(0) : 'нет'} против кнопки y2=${(btn.y + btn.height).toFixed(0)}`,
  );

  // 4. Клик — системный буфер из главного процесса получает текст поля
  await button.click();
  const clipboard1 = await app.evaluate(({ clipboard }) => clipboard.readText());
  report('клик кладёт в буфер ровно текст описания', clipboard1 === description);

  // 5. Перелив за лимит: 12 000 символов копируются обратно целиком
  const longText = `Л${'а'.repeat(11998)}!`;
  await textarea.fill(longText);
  await window
    .locator('.toast--info', { hasText: 'Описание-продолжение.txt' })
    .waitFor({ timeout: 5000 });
  await button.click();
  const clipboard2 = await app.evaluate(({ clipboard }) => clipboard.readText());
  report(
    'перелив 12 000 символов копируется целиком',
    clipboard2 === longText,
    `буфер ${clipboard2.length} символов`,
  );

  // 6. В предпросмотре кнопка под правым нижним углом БЛОКА предпросмотра
  // (высота блока в предпросмотре отличается от 8-строчного textarea —
  // кнопка законно следует за полем; инвариант — правый край и «под»)
  await window.getByRole('tab', { name: 'Предпросмотр' }).click();
  const previewBox = await window.locator('#description-tabpanel .desc-preview').boundingBox();
  const btnPreview = await button.boundingBox();
  const rightDeltaPreview = Math.abs(
    previewBox.x + previewBox.width - (btnPreview.x + btnPreview.width),
  );
  const belowGapPreview = btnPreview.y - (previewBox.y + previewBox.height);
  report(
    'в предпросмотре правый край кнопки совпадает с правым краем блока',
    rightDeltaPreview <= 2,
    `дельта ${rightDeltaPreview.toFixed(1)}px (допуск 2px)`,
  );
  report(
    'в предпросмотре кнопка стоит под блоком',
    belowGapPreview >= 4 && belowGapPreview <= 16,
    `зазор ${belowGapPreview.toFixed(1)}px`,
  );
  await button.click();
  const clipboard3 = await app.evaluate(({ clipboard }) => clipboard.readText());
  report('из предпросмотра копирование работает', clipboard3 === longText);

  // 7. Детали задачи (v1.32.1): та же кнопка под правым нижним углом
  // БЛОКА описания (.detail__desc); в буфер уходит исходный
  // Markdown-текст поля — с маркерами ** и чек-листами, не рендер
  await window.keyboard.press('Escape'); // закрываем форму с длинным текстом
  await window.keyboard.press('Control+n');
  const detailTitle = `verify-copy-detail-${Date.now()}`;
  await window.getByPlaceholder('Что нужно сделать?').fill(detailTitle);
  const detailDescription = `Вылет **в 9:00**\n\n- [ ] посадочные\n- [x] паспорт`;
  await window.getByPlaceholder('Детали, ссылки, критерии готовности…').fill(detailDescription);
  await window
    .getByRole('dialog', { name: 'Новая задача' })
    .getByRole('button', { name: 'Создать задачу' })
    .click();
  await window.locator('.task-card', { hasText: detailTitle }).first().click();
  const detailDialog = window.getByRole('dialog', { name: 'Детали задачи' });
  await detailDialog.locator('.detail__desc').waitFor({ timeout: 5000 });
  const detailButton = detailDialog.getByRole('button', { name: 'Скопировать описание' });
  report('в деталях кнопка видна', await detailButton.isVisible());

  const descBox = await detailDialog.locator('.detail__desc').boundingBox();
  const detailBtn = await detailButton.boundingBox();
  const rightDeltaDetail = Math.abs(descBox.x + descBox.width - (detailBtn.x + detailBtn.width));
  const belowGapDetail = detailBtn.y - (descBox.y + descBox.height);
  report(
    'в деталях правый край кнопки совпадает с правым краем блока описания',
    rightDeltaDetail <= 2,
    `дельта ${rightDeltaDetail.toFixed(1)}px (допуск 2px)`,
  );
  report(
    'в деталях кнопка стоит под блоком описания',
    // Зазор = flex-gap .field (--space-2, 4px) — тот же ритм, что у
    // блока предпросмотра в форме (textarea в редакторе добавляет
    // свой margin, блок — нет); допуск снизу 2px покрывает
    // субпиксельное округление (3.9px на дробной высоте блока)
    belowGapDetail >= 2 && belowGapDetail <= 16,
    `зазор ${belowGapDetail.toFixed(1)}px`,
  );

  await detailButton.click();
  const clipboard4 = await app.evaluate(({ clipboard }) => clipboard.readText());
  report(
    'из деталей буфер получает исходный Markdown-текст',
    clipboard4 === detailDescription,
    `буфер ${clipboard4.length} символов`,
  );

  // 8. Задача без описания: блока и кнопки в деталях нет —
  // копировать нечего, кнопка не рендерится
  await window.keyboard.press('Escape');
  await window.keyboard.press('Control+n');
  const noDescTitle = `verify-copy-nodesc-${Date.now()}`;
  await window.getByPlaceholder('Что нужно сделать?').fill(noDescTitle);
  await window
    .getByRole('dialog', { name: 'Новая задача' })
    .getByRole('button', { name: 'Создать задачу' })
    .click();
  await window.locator('.task-card', { hasText: noDescTitle }).first().click();
  const noDescDialog = window.getByRole('dialog', { name: 'Детали задачи' });
  await noDescDialog.waitFor({ timeout: 5000 });
  report(
    'без описания кнопки в деталях нет',
    (await noDescDialog.getByRole('button', { name: 'Скопировать описание' }).count()) === 0,
  );
} finally {
  await app.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.filter((r) => r.ok).length}/${results.length} проверок прошли`);
if (failed.length > 0) process.exit(1);
