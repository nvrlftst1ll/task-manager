// ============================================================
// [START: Скриншоты для readme-users.md (v1.26.3)]
// Запускает собранное приложение под Xvfb, регистрирует демо-
// профиль, наполняет доски/папки/задачи через window.taskApi,
// переключает темы оформления и снимает «сырые» скриншоты окна
// в test-results/readme/ для последующей пост-обработки
// (скругление + градиентный фон) в readme-users.md.
// Запуск: npm run build && DISPLAY=:99 node tests/e2e/readme-shots.mjs
// ============================================================
import { mkdirSync, rmSync } from 'node:fs';
import { _electron as electron } from 'playwright';

const OUT = 'test-results/readme';
const USER_DATA = '/tmp/tm-readme-userdata';

rmSync(USER_DATA, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

const email = 'anna@taskmanager.app';
const password = 'e2e-password';

async function main() {
  const app = await electron.launch({
    args: [
      '.',
      '--no-sandbox',
      '--disable-gpu',
      '--disable-dev-shm-usage',
      `--user-data-dir=${USER_DATA}`,
    ],
  });

  let window = await findMainWindow(app);
  await window.waitForLoadState('domcontentloaded');
  await registerProfile(window);

  // ↑ размеры окна побольше — доска дышит, колонки свободнее
  await app.evaluate(
    ({ BrowserWindow }, { w, h }) => {
      const win = BrowserWindow.getAllWindows().find((x) =>
        x.webContents.getURL().includes('index.html'),
      );
      win?.setSize(w, h);
      win?.center();
    },
    { w: 1480, h: 920 },
  );

  // ---- Наполнение данных через IPC-мост ----
  const seed = await window.evaluate(async () => {
    const api = window.taskApi;
    const ownerId = localStorage.getItem('tm:session');
    const folderWork = await api.boards.createFolder(ownerId, { name: 'Работа' });
    await api.boards.createFolder(ownerId, { name: 'Личное' });
    const folderProjects = await api.boards.createFolder(ownerId, {
      name: 'Проекты',
      parentId: folderWork.id,
    });
    const release = await api.boards.createBoard(ownerId, {
      name: 'Релиз v1.27',
      folderId: folderProjects.id,
    });
    await api.boards.createBoard(ownerId, { name: 'Входящие', folderId: folderWork.id });
    // v1.42.0: у каждой доски свой набор столбцов — берём доску «Релиз»
    const releaseColumns = await api.columns.list(release.id);
    const col = {
      todo: releaseColumns[0].id,
      prog: releaseColumns[1].id,
      done: releaseColumns[2].id,
    };

    const iso = (days) => new Date(Date.now() + days * 86400000).toISOString();
    const mk = (task) => api.tasks.create(task, ownerId);

    await mk({
      title: 'Кастомные темы: градиенты сайдбара',
      description: [
        'Вкладка «Сайдбар» в редакторе тем: цвет, прозрачность,',
        'размытие и градиент. Скриншот согласования:',
        '',
        '![Метрики](attachment:PENDING)',
        '',
        '- [x] Цвет фона сайдбара',
        '- [x] Прозрачность 30%',
        '- [ ] Размытие 24px',
      ].join('\n'),
      deadline: iso(1),
      priority: 'high',
      tags: ['дизайн'],
      columnId: col.prog,
      boardId: release.id,
    });
    await mk({
      title: 'Спроектировать экран онбординга',
      description: 'Три шага: профиль → первая доска → демо-задачи.',
      deadline: iso(2),
      priority: 'high',
      tags: ['дизайн'],
      columnId: col.todo,
      boardId: release.id,
    });
    await mk({
      title: 'Собрать метрики запуска',
      description: 'Дашборд: регистрации, retention, доски за неделю.',
      deadline: iso(4),
      priority: 'medium',
      tags: ['аналитика'],
      columnId: col.todo,
      boardId: release.id,
    });
    await mk({
      title: 'Ревью PR #42: экспорт в zip',
      description: 'Проверить манифест и кодировку имён файлов.',
      deadline: iso(0),
      priority: 'medium',
      tags: ['код', 'релиз'],
      columnId: col.prog,
      boardId: release.id,
    });
    await mk({
      title: 'Настроить CI под Playwright',
      description: '',
      priority: 'low',
      tags: ['инфра'],
      columnId: col.done,
      boardId: release.id,
    });
    await mk({
      title: 'Финальная проверка чеклиста релиза',
      description: '',
      deadline: iso(-1),
      priority: 'high',
      tags: ['релиз'],
      columnId: col.done,
      boardId: release.id,
    });
    return { ownerId, boardId: release.id };
  }, null);

  // Вложение: мини-«дашборд» на canvas → PNG → BLOB, привязка к задаче
  await window.evaluate(async ({ ownerId, boardId }) => {
    const api = window.taskApi;
    const tasks = await api.tasks.list(ownerId, boardId);
    const target = tasks.find((t) => t.title.includes('Кастомные темы'));

    const canvas = document.createElement('canvas');
    canvas.width = 720;
    canvas.height = 400;
    const ctx = canvas.getContext('2d');
    const bg = ctx.createLinearGradient(0, 0, 720, 400);
    bg.addColorStop(0, '#ffe9de');
    bg.addColorStop(1, '#ffd7c7');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 720, 400);
    ctx.fillStyle = '#1c1917';
    ctx.font = '600 22px system-ui';
    ctx.fillText('Метрики запуска · неделя 50', 28, 44);
    const bars = [
      [40, 190],
      [110, 120],
      [180, 240],
      [250, 160],
      [320, 280],
      [390, 210],
      [460, 320],
    ];
    bars.forEach(([x, h], i) => {
      ctx.fillStyle = i === bars.length - 1 ? '#f4a37b' : '#e7c4b2';
      ctx.beginPath();
      ctx.roundRect(x, 340 - h, 46, h, 8);
      ctx.fill();
    });
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    const data = new Uint8Array(await blob.arrayBuffer());

    const attId = (target.description.match(/attachment:([\w-]+)/) || [])[1] || 'att-shot';
    await api.attachments.add(target.id, {
      id: attId,
      name: 'metriki-nedeli.png',
      mime: 'image/png',
      data,
    });
    await api.tasks.update(target.id, { description: target.description }, ownerId);
  }, seed);

  // Перезагрузка: сторы вычитывают наполненные доски
  await window.reload();
  await window.waitForLoadState('domcontentloaded');
  await window.waitForTimeout(1500);
  window = await findMainWindow(app);

  // Раскрыть дерево папок сайдбара
  for (const name of ['Работа', 'Проекты']) {
    await window.locator('.sidebar-folder__toggle', { hasText: name }).first().click();
    await window.waitForTimeout(250);
  }
  await window.locator('.sidebar-board__button', { hasText: 'Релиз v1.27' }).first().click();
  await window.waitForTimeout(700);

  // ---- Тема «Розовое золото» ----
  await setProfile(window, 'Розовое золото');
  await window.waitForTimeout(700);
  await window.screenshot({ path: `${OUT}/raw-hero.png` });

  // ---- Окно деталей задачи (80% окна) ----
  await window.locator('.task-card__title', { hasText: 'Кастомные темы' }).first().click();
  await window.waitForTimeout(1000);
  await window.screenshot({ path: `${OUT}/raw-task-window.png` });
  await window.keyboard.press('Escape');
  await window.waitForTimeout(500);

  // ---- Редактор тем (клон «Розового золота» с эффектами) ----
  await openSettings(window);
  const settings = window.getByRole('dialog', { name: 'Настройки' });
  await settings.getByRole('button', { name: 'Создать тему' }).click();
  await window.waitForTimeout(800);
  // вкладка «Сайдбар»: цвет, прозрачность, размытие, градиент
  const editor = window.getByRole('dialog', { name: 'Новая тема' });
  await editor.getByRole('tab', { name: 'Сайдбар' }).click();
  await window.waitForTimeout(700);
  await window.screenshot({ path: `${OUT}/raw-theme-editor.png` });
  // редактор закрывается одним Esc (без диалога подтверждения)
  await window.keyboard.press('Escape');
  await window.waitForTimeout(600);

  // ---- Сетка тем в настройках (диалог ещё открыт) ----
  await settings.locator('.settings-pane').evaluate((el) => {
    el.scrollTop = el.scrollHeight * 0.4;
  });
  await window.waitForTimeout(500);
  await window.screenshot({ path: `${OUT}/raw-settings-themes.png` });
  await window.keyboard.press('Escape');
  await window.waitForTimeout(500);

  // ---- Тёмная тема: профиль «Океан» ----
  const settings2 = await openSettings(window);
  await settings2.getByRole('radio', { name: 'Тёмная' }).click();
  await settings2.getByRole('radio', { name: 'Океан' }).click();
  await window.waitForTimeout(600);
  await window.keyboard.press('Escape');
  await window.waitForTimeout(900);
  await window.screenshot({ path: `${OUT}/raw-board-dark.png` });

  await app.close();
  console.log(`OK: raw screenshots -> ${OUT}`);
}

async function findMainWindow(app) {
  const byUrl = (page) => page.url().includes('index.html');
  const deadline = Date.now() + 30000;
  for (;;) {
    const found = app.windows().find(byUrl);
    if (found) return found;
    if (Date.now() > deadline) throw new Error('Главное окно не появилось за 30 с');
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

async function registerProfile(win) {
  const emailField = win.getByPlaceholder('например, anna@example.com');
  if (await emailField.isVisible({ timeout: 4000 }).catch(() => false)) {
    await win.getByRole('tab', { name: 'Регистрация' }).click();
    await emailField.fill(email);
    await win.getByPlaceholder('Не меньше 6 символов').fill(password);
    await win.getByPlaceholder('Повторите пароль').fill(password);
    await win.getByRole('button', { name: 'Создать профиль' }).click();
    await win.locator('.auth-card').waitFor({ state: 'detached', timeout: 5000 });
  }
  const startButton = win.getByRole('button', { name: 'Начать работу' });
  if (await startButton.isVisible({ timeout: 4000 }).catch(() => false)) {
    await startButton.click();
  }
  // Никнейм «Анна» в профиле
  try {
    await win.waitForTimeout(600);
    await win.locator('.sidebar-profile').first().click();
    await win.waitForTimeout(500);
    await win.getByRole('menuitem', { name: 'Редактировать профиль' }).click();
    const profileDialog = win.getByRole('dialog', { name: 'Профиль' });
    await profileDialog.waitFor({ state: 'visible', timeout: 4000 });
    const input = profileDialog.locator('input.input').first();
    await input.fill('Анна');
    await profileDialog.getByRole('button', { name: 'Сохранить' }).click();
    await win.waitForTimeout(700);
  } catch (error) {
    console.log('nickname skip:', error.message.split('\n')[0]);
  }
}

async function openSettings(win) {
  await win.getByRole('button', { name: 'Настройки' }).click();
  const dialog = win.getByRole('dialog', { name: 'Настройки' });
  await dialog.waitFor({ state: 'visible', timeout: 5000 });
  await dialog
    .getByRole('tab', { name: 'Внешний вид' })
    .click()
    .catch(() => {});
  await win.waitForTimeout(500);
  return dialog;
}

async function setProfile(win, name) {
  const dialog = await openSettings(win);
  await dialog.getByRole('radio', { name }).click();
  await win.waitForTimeout(600);
  await win.keyboard.press('Escape');
  await win.waitForTimeout(500);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
