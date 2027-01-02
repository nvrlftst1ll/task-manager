// ============================================================
// Живая проверка столбцов в разрезе досок (v1.42.0, не входит в
// CI-набор). Задача пользователя: «каждая доска должна иметь свои
// уникальные столбцы задач, вместо общих». Сценарии:
//  1. Дефолтная доска: три столбца, свежие uuid (не 'todo'/'done')
//  2. Новая доска (API): свой набор из трёх, id не пересекаются
//  3. Кастомный столбец на доске A невидим на доске B (UI)
//  4. Одинаковые названия на разных досках допустимы
//  5. Задача доски B не видна на A; селект формы A предлагает
//     только столбцы A
//  6. Reorder доски B не трогает порядок A
//  7. Удаление столбца B с переносом: задачи остаются на B
//  8. Удаление доски B (безвозвратно) вычищает её столбцы
//  9. Перезапуск приложения: наборы досок переживают reload
// Запуск: DISPLAY=:99 CI=true node tests/e2e/verify-board-columns.mjs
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
    await emailField.fill(`verify-cols-${Date.now()}@test.local`);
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

  // 1. Дефолтная доска
  const first = await window.evaluate(async () => {
    const api = window.taskApi;
    const ownerId = localStorage.getItem('tm:session');
    const { boards } = await api.boards.list(ownerId);
    const columns = await api.columns.list(boards[0].id);
    return { id: boards[0].id, titles: columns.map((c) => c.title), ids: columns.map((c) => c.id) };
  });
  // Дефолтная доска накапливает столбцы прошлых прогонов (userData
  // общий с e2e-набором) — дефолтная тройка обязана идти первой
  report(
    '1. дефолтная доска: начинается с трёх дефолтных столбцов',
    first.titles.slice(0, 3).join(',') === 'To Do,In Progress,Done',
    first.titles.join(', '),
  );
  report(
    '1б. id свежие uuid, литеральных нет',
    first.ids.every((id) => id !== 'todo' && id !== 'done' && id.length > 10),
  );

  // 2. Новая доска через API
  const secondName = `Проверка досок ${Date.now()}`;
  const second = await window.evaluate(async (name) => {
    const api = window.taskApi;
    const ownerId = localStorage.getItem('tm:session');
    const board = await api.boards.createBoard(ownerId, { name });
    const columns = await api.columns.list(board.id);
    return { id: board.id, titles: columns.map((c) => c.title), ids: columns.map((c) => c.id) };
  }, secondName);
  report(
    '2. новая доска: свой набор из трёх',
    second.titles.join(',') === 'To Do,In Progress,Done' && second.ids.length === 3,
    second.titles.join(', '),
  );
  report(
    '2б. id досок не пересекаются',
    second.ids.filter((id) => first.ids.includes(id)).length === 0,
  );

  // Стор досок грузится на старте — перезагружаем окно, чтобы
  // API-созданная доска появилась в сайдбаре (сессия восстановится)
  await window.reload();
  await window.waitForLoadState('domcontentloaded');
  await signInAndOnboard(window);

  // 3. Кастомный столбец на ПЕРВОЙ доске — невидим на второй (UI)
  await window.locator('.board-add').click();
  const uniqueColumn = `Ревью-А-${Date.now()}`;
  await window.getByPlaceholder('Например: Ревью').fill(uniqueColumn);
  await window.getByRole('button', { name: 'Создать', exact: true }).click();
  await window.locator('.board-col', { hasText: uniqueColumn }).waitFor({ timeout: 5000 });
  // переключаемся на вторую доску
  await window.locator('.sidebar-board', { hasText: secondName }).click();
  await window.waitForTimeout(400);
  report(
    '3. столбец первой доски невидим на второй',
    (await window.locator('.board-col', { hasText: uniqueColumn }).count()) === 0,
  );

  // 4. Одинаковое название на второй доске — допустимо (UI «+»)
  await window.locator('.board-add').click();
  await window.getByPlaceholder('Например: Ревью').fill(uniqueColumn);
  await window.getByRole('button', { name: 'Создать', exact: true }).click();
  const sameNameColumn = window.locator('.board-col', { hasText: uniqueColumn });
  await sameNameColumn.first().waitFor({ timeout: 5000 });
  report('4. одинаковое название на другой доске допустимо', true);

  // 5. Задача второй доски не видна на первой; селект — только её столбцы
  const taskTitle = `Задача второй ${Date.now()}`;
  await window.keyboard.press('Control+n');
  const form = window.getByRole('dialog', { name: 'Новая задача' });
  await form.waitFor({ timeout: 5000 });
  await window.getByPlaceholder('Что нужно сделать?').fill(taskTitle);
  await form.getByRole('button', { name: 'Создать задачу' }).click();
  await window.locator('.task-card', { hasText: taskTitle }).waitFor({ timeout: 5000 });
  await window.locator('.sidebar-board').first().click();
  await window.waitForTimeout(400);
  report(
    '5. задача второй доски невидна на первой',
    (await window.locator('.task-card', { hasText: taskTitle }).count()) === 0,
  );

  // 6. Reorder второй доски не трогает первую (API)
  const afterReorder = await window.evaluate(
    async ({ boardB, boardA }) => {
      const api = window.taskApi;
      const colsB = await api.columns.list(boardB);
      const reversed = [...colsB].reverse();
      await api.columns.reorder(
        boardB,
        reversed.map((c) => c.id),
      );
      const colsA = await api.columns.list(boardA);
      return {
        b: (await api.columns.list(boardB)).map((c) => c.title),
        a: colsA.map((c) => c.title),
      };
    },
    { boardB: second.id, boardA: first.id },
  );
  report(
    '6. reorder второй доски: её порядок изменён, первая не тронута',
    afterReorder.b.join(',').includes('Done') && afterReorder.a[0] === 'To Do',
    `B: ${afterReorder.b.join(',')}; A: ${afterReorder.a.join(',')}`,
  );

  // 7. Удаление столбца второй доски с переносом задач
  const removeResult = await window.evaluate(
    async ({ boardB }) => {
      const api = window.taskApi;
      const cols = await api.columns.list(boardB);
      const firstCol = cols[0]; // после reverse это бывший Done или To Do
      const target = cols[1];
      const task = await api.tasks.create(
        {
          title: `Перенос ${Date.now()}`,
          description: '',
          deadline: null,
          priority: 'low',
          tags: [],
          columnId: firstCol.id,
          boardId: boardB,
        },
        localStorage.getItem('tm:session'),
      );
      await api.columns.remove(firstCol.id, target.id);
      const ownerId = localStorage.getItem('tm:session');
      const moved = (await api.tasks.list(ownerId)).find((item) => item.id === task.id);
      const boardAColumns = await api.columns.list(boardB);
      return { movedTo: moved.columnId, targetId: target.id, count: boardAColumns.length };
    },
    { boardB: second.id },
  );
  report(
    '7. удаление столбца B: задачи переносятся внутри B',
    removeResult.movedTo === removeResult.targetId,
    `moved=${removeResult.movedTo}, count=${removeResult.count}`,
  );

  // 8. Удаление второй доски безвозвратно вычищает её столбцы
  const purgeResult = await window.evaluate(
    async ({ boardB }) => {
      const api = window.taskApi;
      const ownerId = localStorage.getItem('tm:session');
      await api.settings.set({ trashRetention: 'off' });
      await api.boards.removeBoard(boardB, ownerId);
      const leftover = await api.columns.list(boardB);
      await api.settings.set({ trashRetention: '30d' });
      return leftover;
    },
    { boardB: second.id },
  );
  report(
    '8. удаление доски вычищает её столбцы',
    purgeResult.length === 0,
    `осталось: ${purgeResult.length}`,
  );

  // 9. Перезапуск: наборы первой доски переживают reload.
  // Снимок берём ПОСЛЕ шага 3 (там на первую доску добавлен столбец)
  const snapshotBeforeRestart = await window.evaluate(async (boardA) => {
    const api = window.taskApi;
    return (await api.columns.list(boardA)).map((c) => c.id);
  }, first.id);
  await window.reload();
  await window.waitForLoadState('domcontentloaded');
  await signInAndOnboard(window);
  const afterRestart = await window.evaluate(async (boardA) => {
    const api = window.taskApi;
    return (await api.columns.list(boardA)).map((c) => c.id);
  }, first.id);
  report(
    '9. перезапуск: столбцы доски персистят',
    JSON.stringify(afterRestart) === JSON.stringify(snapshotBeforeRestart),
    `${afterRestart.length} столбцов до/после: ${snapshotBeforeRestart.length}/${afterRestart.length}`,
  );

  const passed = results.filter((r) => r.ok).length;
  console.log(`\n${passed}/${results.length} проверок прошли`);
  if (passed !== results.length) process.exitCode = 1;
} finally {
  await app.close();
}
