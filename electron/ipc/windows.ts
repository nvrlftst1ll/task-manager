// ============================================================
// [START: Главное окно + кастомный title bar]
// Окно создаётся frameless (frame: false) — рамку рисует renderer
// (компонент TitleBar), а управление окном идёт по IPC.
// ============================================================
import { app, BrowserWindow, ipcMain, shell, type WebContents } from 'electron';
import path from 'node:path';

let mainWindow: BrowserWindow | null = null;

// ============================================================
// [START: Иконка приложения]
// Источник для сборщиков установщиков (ico/icns/AppImage) —
// build/icon.png (buildResources по умолчанию). Здесь решаем
// runtime-путь для окна: dev — исходник в build/, prod — ассет
// public/icon.png, скопированный Vite в dist/ и попавший в asar
// (dist/** в files конфигурации electron-builder).
// ============================================================

/**
 * Абсолютный путь к PNG-иконке приложения (окно на Linux/Windows).
 * На macOS опция icon у BrowserWindow игнорируется — иконка в доке
 * берётся из .icns, который electron-builder генерирует из build/icon.png.
 */
function resolveAppIconPath(): string {
  if (app.isPackaged) {
    // dist-electron/main.js → соседний dist/icon.png внутри asar
    return path.join(__dirname, '../dist/icon.png');
  }
  return path.join(app.getAppPath(), 'build', 'icon.png');
}
// ============================================================
// [END: Иконка приложения]
// ============================================================

/** Возвращает текущее главное окно (может быть null после закрытия). */
export function getMainWindow(): BrowserWindow | null {
  return mainWindow;
}

// ============================================================
// [START: Внешние ссылки из Markdown]
// Ссылки из Markdown-описаний задач (target="_blank") открываются
// в системном браузере: окно приложения само никогда не уходит
// на внешний адрес и не порождает дочерних окон. Внешними считаются
// только http/https-адреса с чужим origin; внутренняя навигация
// приложения (dev-сервер Vite на localhost:5173 в dev, file://
// с dist/index.html в prod) не затрагивается — сравнение идёт с
// текущим адресом webContents.
// ============================================================

/**
 * Проверяет, что адрес использует протокол http или https.
 * @param url адрес перехода/открытия окна
 */
function isHttpUrl(url: string): boolean {
  try {
    const protocol = new URL(url).protocol;
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Проверяет, что адрес — разрешённая внутренняя навигация приложения
 * (security-check SEC-007). Сравнение origin неприменимо для file://
 * (opaque origin «null» у любого локального файла — guard пропускал
 * бы ЛЮБОЙ file-адрес), поэтому разрешаем только точное совпадение
 * с текущим адресом окна.
 * @param url адрес перехода
 * @param contents webContents главного окна
 */
function isAllowedSelfNavigation(url: string, contents: WebContents): boolean {
  try {
    return new URL(url).href === new URL(contents.getURL()).href;
  } catch {
    return false;
  }
}

/**
 * Вешает на webContents защиту от внешней навигации:
 * setWindowOpenHandler — все window.open/target=_blank запрещены,
 * http/https открываются в системном браузере; will-navigate —
 * уход с origin приложения отменяется, http/https уходят в браузер,
 * остальные протоколы (file:, javascript: и пр.) просто блокируются.
 * @param contents webContents главного окна
 */
function secureExternalLinks(contents: WebContents): void {
  // Новых окон не создаём никогда; ссылку уводим в системный браузер
  contents.setWindowOpenHandler(({ url }) => {
    if (isHttpUrl(url)) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  contents.on('will-navigate', (event, url) => {
    // Внутренняя навигация приложения — только точное совпадение с
    // текущим адресом (см. isAllowedSelfNavigation: origin-сравнение
    // нерабочо для file://)
    if (isAllowedSelfNavigation(url, contents)) {
      return;
    }
    event.preventDefault();
    if (isHttpUrl(url)) {
      void shell.openExternal(url);
    }
  });
}
// ============================================================
// [END: Внешние ссылки из Markdown]
// ============================================================

/**
 * Создаёт главное окно приложения.
 * В dev-режиме загружает URL Vite-сервера (VITE_DEV_SERVER_URL),
 * в проде — собранный dist/index.html по file://.
 */
export function createMainWindow(): BrowserWindow {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 640,
    frame: false, // кастомный title bar в renderer
    show: false,
    // иконка окна/таскбара (Linux/Windows); macOS берёт её из .icns
    icon: resolveAppIconPath(),
    // тёмная заглушка: окно не мигает белым до применения темы
    backgroundColor: '#0f172a',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, // включён по умолчанию, но фиксируем явно
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // Показываем окно только когда оно готово — без «серого» мигания
  mainWindow.once('ready-to-show', () => mainWindow?.show());

  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  if (devServerUrl) {
    // security-check SEC-008: dev-URL только http(s) на loopback —
    // иначе скомпрометированное окружение подменит источник кода
    // (и заодно молча раскроет DevTools на чужой странице)
    const parsed = (() => {
      try {
        return new URL(devServerUrl);
      } catch {
        return null;
      }
    })();
    const isLoopback =
      parsed !== null &&
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1' || parsed.hostname === '[::1]');
    if (!isLoopback) {
      throw new Error(
        `[windows] VITE_DEV_SERVER_URL должен быть http(s)://localhost — получено: ${devServerUrl}`,
      );
    }
    void mainWindow.loadURL(devServerUrl);
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  } else {
    // dist-electron/main.js → соседний каталог dist/
    void mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  // Ссылки из Markdown-описаний открываются в системном браузере,
  // окно приложения остаётся на месте (см. блок «Внешние ссылки»)
  secureExternalLinks(mainWindow.webContents);

  // Рассылаем состояние окна для иконки «развернуть/восстановить»
  // и скрытия шапки в полноэкранном режиме (F11)
  const sendState = () => {
    mainWindow?.webContents.send('window:state', {
      maximized: mainWindow?.isMaximized() ?? false,
      fullscreen: mainWindow?.isFullScreen() ?? false,
    });
  };
  mainWindow.on('maximize', sendState);
  mainWindow.on('unmaximize', sendState);
  // F11: окно входит в полноэкранный режим и выходит из него —
  // renderer прячет шапку и показывает кнопку выхода
  mainWindow.on('enter-full-screen', sendState);
  mainWindow.on('leave-full-screen', sendState);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  return mainWindow;
}

/** Регистрирует IPC-каналы кнопок кастомного title bar. */
export function registerWindowIpc(): void {
  ipcMain.on('window:minimize', () => mainWindow?.minimize());
  ipcMain.on('window:toggle-maximize', () => {
    if (!mainWindow) return;
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
  });
  // Полноэкранный режим: кнопка .fullscreen-exit в renderer
  ipcMain.on('window:toggle-fullscreen', () => {
    if (!mainWindow) return;
    mainWindow.setFullScreen(!mainWindow.isFullScreen());
  });
  ipcMain.on('window:close', () => mainWindow?.close());
}
// ============================================================
// [END: Главное окно + кастомный title bar]
// ============================================================
