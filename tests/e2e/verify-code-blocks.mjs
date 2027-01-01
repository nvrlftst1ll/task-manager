// ============================================================
// Живая проверка код-блоков Markdown (v1.36.0, не входит в
// CI-набор). Задача-репорт: «В текстовые блоки добавь кнопку
// копирования содержимого… Также у таких блоков если указан
// формат — добавь его при отображении… добавь возможность
// ставить табуляцию (кнопкой tab)»:
//  1. Блок с меткой фенса: шапка с меткой «jsx» (как написана)
//     и кнопкой копирования; метка без языка у блока «```»
//  2. Клик копирует ИСХОДНЫЙ код (переводы строк/табы без
//     искажений) — буфер читается из главного процесса
//  3. Иконка на 1,4 с меняется на галку после успеха
//  4. Пустой блок «```» — кнопка отключена
//  5. Геометрия: шапка над кодом, кнопка в правом краю шапки
//  6. Tab в редакторе вставляет '\t' на месте курсора; Shift+Tab
//     по-прежнему уводит фокус (фокус-трап модала не сломан)
//  7. Копирование в предпросмотре формы не отправляет форму
//  8. Инлайн-код (`код`) НЕ получает шапку/кнопку
// Запуск: DISPLAY=:99 CI=true node tests/e2e/verify-code-blocks.mjs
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
    await emailField.fill(`verify-code-${Date.now()}@test.local`);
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

  const jsxCode = 'export const App = () => {\n\treturn <h1>Header</h1>;\n}';
  const description = [
    'Пример кода:',
    '',
    '```jsx',
    jsxCode,
    '```',
    '',
    '```',
    'plain block',
    '```',
    '',
    '```',
    '```',
    '',
    'Инлайн `код` без блока.',
  ].join('\n');
  const title = `verify-code-${Date.now()}`;
  await window.keyboard.press('Control+n');
  await window.getByPlaceholder('Что нужно сделать?').fill(title);
  await window.getByPlaceholder('Детали, ссылки, критерии готовности…').fill(description);
  await window
    .getByRole('dialog', { name: 'Новая задача' })
    .getByRole('button', { name: 'Создать задачу' })
    .click();
  const card = window.locator('.task-card', { hasText: title });
  await card.waitFor({ timeout: 5000 });

  // Детали: три блока (jsx, plain, пустой) + инлайн-код без шапки
  await card.first().click();
  const details = window.getByRole('dialog', { name: 'Детали задачи' });
  await details.locator('.markdown__codeblock').first().waitFor({ timeout: 5000 });
  const blocks = details.locator('.markdown__codeblock');
  report('блоков с шапкой: 3', (await blocks.count()) === 3, `найдено: ${await blocks.count()}`);
  report(
    'метка языка «jsx» — как в фенсе',
    (await blocks.first().locator('.markdown__codeblock-lang').textContent()) === 'jsx',
    `метка: ${await blocks.first().locator('.markdown__codeblock-lang').textContent()}`,
  );
  report(
    'блок «```» без метки — метки нет',
    (await blocks.nth(1).locator('.markdown__codeblock-lang').count()) === 0,
  );
  report(
    'пустой блок — кнопка отключена (копировать нечего)',
    !(await blocks.nth(2).locator('.markdown__codeblock-copy').isEnabled()),
  );
  report(
    'инлайн-код без шапки/кнопки',
    await window.evaluate(() => {
      const all = Array.from(document.querySelectorAll('.markdown__code'));
      const inlineOnly = all.filter((el) => el.closest('.markdown__pre') === null);
      const withButton = all.filter((el) => el.querySelector('.markdown__codeblock-copy') !== null);
      return inlineOnly.length === 1 && withButton.length === 0;
    }),
    'инлайн `код` — span без кнопки; span внутри блоков кнопке не мешают',
  );

  // 2. Копирование: буфер = исходный код блока
  await blocks.first().locator('.markdown__codeblock-copy').click();
  const clipboard1 = await app.evaluate(({ clipboard }) => clipboard.readText());
  report(
    'копирование кладёт исходный код (табы/переводы строк целы)',
    clipboard1 === jsxCode,
    `буфер ${clipboard1.length} символов, ${clipboard1.includes('\t') ? 'таб на месте' : 'ТАБ ПОТЕРЯН'}`,
  );
  report(
    'тост успеха показан',
    await window
      .locator('.toast--success', { hasText: 'Код блока скопирован в буфер обмена' })
      .isVisible()
      .catch(() => false),
  );

  // 3. Иконка сменилась на галку (path другой)
  const paths = await window.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll('.markdown__codeblock-copy'));
    return buttons.map((b) => b.querySelector('svg path')?.getAttribute('d'));
  });
  report(
    'иконка первой кнопки — галка после успеха',
    typeof paths[0] === 'string' && paths[0] !== paths[1],
    `d первой: ${(paths[0] || '').slice(0, 24)}…`,
  );

  // 5. Геометрия: шапка над кодом, кнопка у правого края шапки
  const geom = await window.evaluate(() => {
    const block = document.querySelector('.markdown__codeblock');
    const head = block.querySelector('.markdown__codeblock-head');
    const btn = block.querySelector('.markdown__codeblock-copy');
    const pre = block.querySelector('.markdown__pre');
    const hb = head.getBoundingClientRect();
    const bb = btn.getBoundingClientRect();
    const pb = pre.getBoundingClientRect();
    return {
      headAbovePre: hb.bottom <= pb.top + 1,
      btnAtRightEdge: Math.abs(hb.right - bb.right) <= 12,
      btnInsideHead: bb.top >= hb.top && bb.bottom <= hb.bottom,
    };
  });
  report(
    'геометрия: шапка над кодом, кнопка справа в шапке',
    geom.headAbovePre && geom.btnAtRightEdge && geom.btnInsideHead,
    JSON.stringify(geom),
  );
  await window.keyboard.press('Escape');
  await details.waitFor({ state: 'detached', timeout: 5000 });

  // 6. Tab в редакторе: вставка '\t' + фокус в поле
  await card.first().click();
  await details.getByRole('button', { name: 'Редактировать' }).click();
  const editForm = window.getByRole('dialog', { name: 'Редактирование задачи' });
  const descField = editForm.getByPlaceholder('Детали, ссылки, критерии готовности…');
  await editForm.waitFor({ timeout: 5000 });
  await descField.click();
  await descField.press('Control+End');
  await descField.press('Tab');
  await descField.type('x');
  const value = await descField.inputValue();
  report('Tab вставил табуляцию в позиции курсора', value.endsWith('\tx'), `хвост: ${JSON.stringify(value.slice(-4))}`);
  report(
    'фокус остался в поле (трап не перехватил Tab)',
    (await window.evaluate(() => document.activeElement?.id)) === 'task-form-description',
  );
  // Shift+Tab по-прежнему работает как фокус-навигация
  await descField.press('Shift+Tab');
  report(
    'Shift+Tab уводит фокус из поля (трап жив)',
    (await window.evaluate(() => document.activeElement?.id)) !== 'task-form-description',
  );

  // 7. Предпросмотр: копирование не отправляет форму
  await descField.focus();
  await editForm.getByRole('tab', { name: 'Предпросмотр' }).click();
  await editForm.locator('.markdown__codeblock-copy').first().click();
  await new Promise((r) => setTimeout(r, 300));
  report(
    'копирование в предпросмотре не закрыло форму',
    (await editForm.count()) === 1,
    `форма: ${await editForm.count()}`,
  );
} finally {
  await app.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.filter((r) => r.ok).length}/${results.length} проверок прошли`);
if (failed.length > 0) process.exit(1);
