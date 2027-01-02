// ============================================================
// [START: ЭТАП 1 - Точка входа main-процесса]
// Обязанности: single-instance блокировка, инициализация БД,
// регистрация IPC, создание окна и меню, запуск наблюдателя
// дедлайнов, корректное закрытие ресурсов при выходе.
// ============================================================
import { app, BrowserWindow } from 'electron';
import {
  closeDb,
  getDb,
  getTaskRepository,
  purgeTrashAtStartup,
  registerDatabaseIpc,
} from './ipc/database';
import { registerExportIpc } from './ipc/export';
import { createSettingsReader, registerSettingsIpc } from './ipc/settings';
import { registerCustomThemesIpc } from './ipc/customThemes';
import { createDeadlineWatcher, type DeadlineWatcher } from './ipc/notifications';
import { buildAppMenu } from './ipc/menu';
import { setupInputContextMenu } from './ipc/contextMenu';
import { registerFilesIpc } from './ipc/files';
import {
  createMainWindow,
  createSplashWindow,
  getMainWindow,
  onAppReady,
  registerWindowIpc,
  revealMainWindow,
} from './ipc/windows';

// ==========================================
// [START: ЭТАП 1.1 - Single instance lock]
// Второй запуск приложения не создаёт новое окно,
// а фокусирует уже открытое.
// ==========================================
const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    // Повторный запуск фокусирует уже открытое окно. Если заставка
    // ещё на экране — revealMainWindow закрывает её (идемпотентен:
    // уже раскрытое окно повторно не трогает)
    revealMainWindow();
    getMainWindow()?.focus();
  });
  void app.whenReady().then(bootstrap);
}
// ==========================================
// [END: ЭТАП 1.1 - Single instance lock]
// ==========================================

let watcher: DeadlineWatcher | null = null;

// ==========================================
// [START: ЭТАП 1.1.1 - CI-режим (headless)]
// На CI e2e-тесты запускаются в виртуальном дисплее (xvfb) без GPU.
// Аппаратное ускорение отключаем ДО готовности приложения, иначе
// Electron может не отрисовать окно и Playwright зависнет.
// Локально переменная CI не задана — поведение не меняется.
// ==========================================
if (process.env.CI) {
  app.disableHardwareAcceleration();
}
// ==========================================
// [END: ЭТАП 1.1.1 - CI-режим (headless)]
// ==========================================

/**
 * Инициализация приложения после готовности Electron.
 * Порядок важен: БД и IPC — до окна, чтобы renderer при старте
 * сразу смог читать данные.
 */
function bootstrap(): void {
  // ==========================================
  // [START: ЭТАП 1.2 - БД и IPC-каналы]
  // ==========================================
  getDb(); // создаём соединение и схему заранее
  // v1.37.0: чистка корзин по сроку хранения — просроченное
  // удаляется ещё до первого обращения renderer к данным
  purgeTrashAtStartup();
  registerWindowIpc();

  const repository = getTaskRepository();
  const readSettings = createSettingsReader(getDb);

  registerDatabaseIpc({
    // наблюдатель сбрасывает память уведомлений по изменённой задаче
    onTaskMutated: (taskId) => watcher?.forget(taskId),
    // смена активного профиля: уведомления — только о его задачах
    onOwnerChange: (ownerId) => watcher?.setOwner(ownerId),
    // сброс данных (deleteAll): память уведомлений очищается целиком
    onTasksCleared: () => watcher?.forgetAll(),
  });
  registerSettingsIpc({ getDb });
  registerCustomThemesIpc({ getDb });
  // Экспорт задач/досок в zip (v1.25.0): диалог сохранения — модальный
  // к главному окну, поэтомуgetWindow указывает на него
  registerExportIpc({ getDb, getWindow: getMainWindow });
  // ==========================================
  // [END: ЭТАП 1.2 - БД и IPC-каналы]
  // ==========================================

  // ==========================================
  // [START: ЭТАП 1.3 - Окно, заставка, меню, наблюдатель дедлайнов]
  // Главное окно создаётся ПЕРВЫМ (скрытым — show:false в windows.ts):
  // его страница грузится параллельно с заставкой, а e2e-тесты
  // (Playwright firstWindow) получают именно его, а не окно заставки.
  // Заставка вторым: пока renderer грузит данные, она закрывает экран;
  // раскрывает главное окно revealMainWindow() по 'app-ready'.
  // ==========================================
  // v1.26.1 (репорт: анимации запуска подвисали): страница главного
  // окна грузится теперь ОЧЕРЕДЬ за заставкой (waitForSplash) — окно
  // создаётся сразу (Playwright находит его по факту создания), но
  // loadURL ждёт did-finish-load заставки + паузу: входная анимация
  // заставки проходит без конкуренции за CPU/GPU с первым рендером
  // приложения, а общее время запуска почти не растёт (минимум
  // заставки и так 1000 мс)
  const win = createMainWindow({ waitForSplash: true });
  createSplashWindow();
  buildAppMenu(win);
  // Контекстное меню полей ввода (v1.33.0): язык читается из
  // настроек на каждом правом клике — смена применяется сразу
  setupInputContextMenu(win, () => readSettings().language);
  // v1.39.0: чтение локальных файлов по пути из описания задачи
  // (клик по пути в окне просмотра)
  registerFilesIpc();

  watcher = createDeadlineWatcher({
    repository,
    getSettings: readSettings,
    getWindow: getMainWindow,
  });
  watcher.start();
  // v1.22.0: повторная доставка дедлайн-уведомлений по 'app-ready' —
  // первый тик стартует вместе с окном, до подписки renderer
  onAppReady(() => watcher?.replayPending());
  // ==========================================
  // [END: ЭТАП 1.3 - Окно, заставка, меню, наблюдатель дедлайнов]
  // ==========================================
}

// macOS: все окна закрыты — приложение остаётся жить в доке
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// macOS: клик по иконке в доке пересоздаёт окно
app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
});

// Финальная очистка ресурсов перед выходом
app.on('will-quit', () => {
  watcher?.stop();
  closeDb();
});
// ============================================================
// [END: ЭТАП 1 - Точка входа main-процесса]
// ============================================================
