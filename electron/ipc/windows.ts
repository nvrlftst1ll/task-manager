// ============================================================
// [START: Главное окно + кастомный title bar]
// Окно создаётся frameless (frame: false) — рамку рисует renderer
// (компонент TitleBar), а управление окном идёт по IPC.
// ============================================================
import { app, BrowserWindow, ipcMain, screen, shell, type WebContents } from 'electron';
import os from 'node:os';
import path from 'node:path';
import { getDb } from './database';
import { createAppBgEffectsReader, createThemePaletteReader } from './themePalette';
import { createSettingsReader } from './settings';
import {
  applyNativeBackgroundBlur,
  backgroundBlurRendersRect,
  normalizeBackgroundBlur,
  reapplyNativeBackgroundBlur,
  setBackgroundBlurShape,
  syncBackgroundBlurOnResize,
} from './windowBlur';
import type { BlurShape } from '../../src/types';
import { DEFAULT_APP_PALETTE, type AppPalette } from '../../src/lib/appPalette';

let mainWindow: BrowserWindow | null = null;

// ==========================================
// [START: Экран заставки и показ главного окна]
// Главное окно создаётся скрытым (show: false) и показывается
// только после готовности renderer-приложения: пока React грузит
// начальные данные, пользователь видит отдельное окно заставки
// (public/splash.html; с v1.25.0 — 80% от размера главного окна).
// Заставка закрывается, а главное
// окно показывается по IPC-сигналу 'app-ready' из renderer
// (эффект в App.tsx после начальной загрузки), но не раньше
// SPLASH_MIN_MS от старта заставки. Аварийный таймаут
// SPLASH_TIMEOUT_MS показывает окно даже без сигнала;
// did-fail-load главного окна раскрывает его тоже. Флаг revealed
// делает reveal идемпотентным (несколько источников вызова).
// ==========================================

/**
 * Фон окна до первого пейнта по умолчанию (фолбэк чтения палитры):
 * равен --bg тёмной темы (global.css). С v1.25.0 окна красятся
 * цветом ТЕКУЩЕГО оформления — см. windowPalette() ниже.
 */
const WINDOW_BACKGROUND = '#0f172a';
/** Минимальное время показа заставки, мс. */
const SPLASH_MIN_MS = 1000;
/** Аварийный таймаут: если 'app-ready' не пришёл, показываем окно всё равно. */
const SPLASH_TIMEOUT_MS = 15_000;
/** Минимальный размер окна заставки (пол для 80% от главного окна). */
const SPLASH_MIN_WIDTH = 460;
const SPLASH_MIN_HEIGHT = 300;

/**
 * Пауза после загрузки страницы заставки до старта загрузки главного
 * окна (v1.26.1): входная анимация заставки (350 мс) успевает пройти
 * спокойный участок на незагруженной системе, а тяжёлый первый рендер
 * приложения (парсинг бандла, стеклянные поверхности с backdrop-filter)
 * больше не конкурирует с ней за CPU/GPU.
 */
const SPLASH_HEADSTART_MS = 150;

/**
 * Аварийный порог ожидания готовности заставки (v1.26.1): статическая
 * страница обязана загрузиться мгновенно; если что-то пошло не так —
 * гейт открывается принудительно, запуск приложения не блокируется.
 */
const MAIN_LOAD_GATE_TIMEOUT_MS = 800;

/**
 * Задержка закрытия заставки после показа главного окна (v1.26.1):
 * показ окна и исчезновение alwaysOnTop-слоя заставки — два тяжёлых
 * compositor-перехода; в одном тике они роняли кадр в момент, который
 * пользователь видит первым. Теперь каждый получает свой кадр.
 */
const SPLASH_CLOSE_DELAY_MS = 120;

/**
 * Читатель палитры текущего оформления (настройки + активная
 * пользовательская тема из БД). Сам по себе не трогает БД —
 * соединение открывается только при вызове (уже после getDb()
 * в bootstrap, циклического импорта с database.ts нет).
 */
const readThemePalette = createThemePaletteReader(getDb);

/**
 * Читатель эффектов фона активной темы (v1.29.0): blur > 0 — окно
 * создаётся с уже включённым гауссовым DWM-размытием рабочего
 * стола (до первого пейнта renderer'а). Не бросает исключений.
 */
const readAppBgEffects = createAppBgEffectsReader(getDb);

/**
 * Читатель настроек для формы размытия фона (v1.30.1): blurShape
 * живёт в таблице настроек; читается один раз при создании окна,
 * дальше значение прилетает IPC 'window:set-blur-shape'.
 */
const readSettingsForBlur = createSettingsReader(getDb);

/**
 * Палитра текущего оформления (v1.25.0): фон окна до первого
 * пейнта и цвета заставки теперь цвет ТЕМЫ приложения, а не
 * фиксированный тёмный слейт. Читатель не бросает исключений,
 * но подстраховываемся и на случай ошибки самого вызова: фон
 * фолбэка жёстко закреплён за WINDOW_BACKGROUND (прежним цветом
 * окон), чтобы дефолт не «уехал» при будущих правках палитры.
 * @returns палитра (дефолтная тёмная при любой ошибке чтения)
 */
function windowPalette(): AppPalette {
  try {
    return readThemePalette();
  } catch {
    return { ...DEFAULT_APP_PALETTE, bg: WINDOW_BACKGROUND };
  }
}

// ==========================================
// [START: Скруглённые углы окна]
// ==========================================

/**
 * Порог сборки Windows 11 (10.0.22000): начиная с неё DWM сам
 * скругляет углы frameless-окон и даёт системную тень — прозрачность
 * со CSS-радиусом там не нужна и лишь отнимала бы тень.
 */
const WINDOWS_11_BUILD = 22_000;

/**
 * Скругление через CSS (v1.23.0/1.23.1): единственная платформа с прямыми
 * углами у frameless-окон — Windows 10. Там main создаёт окно
 * прозрачным (transparent: true), а радиус рисует renderer: класс
 * window-rounded на <html> (хук useWindowShape) + правила в
 * global.css; в maximized/fullscreen класс снимается — развёрнутое
 * окно заполняет экран без прозрачных вырезов по краям. v1.23.1:
 * фон приложения красит .app-shell, а body/html прозрачны — фон body
 * по правилу распространения CSS Background поднимается на канвас
 * и красит окно целиком, без обрезки по border-radius («остатки
 * фона» в углах). macOS скругляет frameless системно
 * (roundedCorners: true), Windows 11 — через DWM. Linux остаётся с
 * прямыми углами: без композитора прозрачность отображается чёрным
 * (Xvfb в e2e), а ресайз прозрачного окна на многих WM не работает.
 */
const WINDOW_CSS_ROUNDED =
  process.platform === 'win32' &&
  Number.parseInt(os.release().split('.')[2] ?? '0', 10) < WINDOWS_11_BUILD;
// ==========================================
// [END: Скруглённые углы окна]
// ==========================================

/** Подписчики 'app-ready' (выстреливают вместе с reveal окна). */
const appReadyListeners: Array<() => void> = [];

// ==========================================
// [START: Разгон запуска — очередь загрузки окон (v1.26.1)]
// Репорт пользователя: при запуске подвисали анимации заставки и
// появления главного окна. Причина: bootstrap создавал главное окно
// с НЕМЕДЛЕННОЙ загрузкой страницы — парсинг бандла и первый рендер
// доски шли параллельно входной анимации заставки, нагружая CPU/GPU
// в самые видимые 350 мс. Теперь окно создаётся сразу (его находит
// Playwright по факту создания), но загрузка его страницы ждёт
// готовности заставки: did-finish-load статической splash-страницы
// + SPLASH_HEADSTART_MS. Гейт одноразовый; сбой или таймаут заставки
// открывают его принудительно.
// ==========================================
let resolveMainLoadGate: (() => void) | null = null;
const mainLoadGate: Promise<void> = new Promise((resolve) => {
  resolveMainLoadGate = resolve;
});

/** Одноразовое открытие гейта загрузки главного окна. */
function openMainLoadGate(): void {
  resolveMainLoadGate?.();
  resolveMainLoadGate = null;
}
// ==========================================
// [END: Разгон запуска — очередь загрузки окон (v1.26.1)]
// ==========================================

/**
 * Подписка на событие готовности renderer (v1.22.0): слушатель
 * вызывается в момент обработки 'app-ready'. Использует наблюдатель
 * дедлайнов — повторная доставка недавних уведомлений в подписанное
 * приложение. Регистрация возможна в любой момент до события.
 * @param cb обработчик без аргументов
 */
export function onAppReady(cb: () => void): void {
  appReadyListeners.push(cb);
}

let splashWindow: BrowserWindow | null = null;
/** Date.now() в момент создания окна заставки — старт отсчёта минимума. */
let splashStartedAt = 0;
let splashFallbackTimer: ReturnType<typeof setTimeout> | null = null;
/** true после первого показа главного окна: повторные reveal игнорируются. */
let revealed = false;
// ==========================================
// [END: Экран заставки и показ главного окна — константы]
// ==========================================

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
 * Возвращает проверенный URL dev-сервера либо null (прод-сборка).
 * security-check SEC-008: dev-URL только http(s) на loopback —
 * иначе скомпрометированное окружение подменит источник кода
 * (и заодно молча раскроет DevTools на чужой странице).
 * @throws Error если VITE_DEV_SERVER_URL задан, но не loopback http(s)
 */
function resolveDevServerUrl(): string | null {
  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  if (!devServerUrl) return null;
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
    (parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === '[::1]');
  if (!isLoopback) {
    throw new Error(
      `[windows] VITE_DEV_SERVER_URL должен быть http(s)://localhost — получено: ${devServerUrl}`,
    );
  }
  return devServerUrl;
}

/**
 * Загружает страницу renderer ('index.html' приложения или
 * 'splash.html' заставки): dev — с Vite-сервера (файлы public/
 * отдаются по корневому пути), прод — из dist/ по file://
 * (base './' у Vite критичен для file://). Опциональный query
 * (v1.25.0) добавляет URL-параметры — так заставка получает цвета
 * текущей темы (bg/accent/fg/mode); решётка в hex кодируется
 * в %23 и URLSearchParams, и loadFile-опцией автоматически.
 * @param win целевое окно
 * @param page имя html-файла в корне renderer
 * @param query опциональные URL-параметры страницы
 * @returns URL dev-сервера (dev-режим) либо null (прод)
 */
function loadRendererPage(
  win: BrowserWindow,
  page: string,
  query?: Record<string, string>,
): string | null {
  const devServerUrl = resolveDevServerUrl();
  if (devServerUrl) {
    // new URL корректно склеивает и 'http://host', и 'http://host/'
    const url = new URL(page, devServerUrl);
    if (query !== undefined) {
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(query)) params.set(key, value);
      url.search = params.toString();
    }
    void win.loadURL(url.href);
  } else if (query !== undefined) {
    // dist-electron/main.js → соседний каталог dist/; query —
    // штатная опция loadFile (кодируется так же, как выше)
    void win.loadFile(path.join(__dirname, '../dist', page), { query });
  } else {
    void win.loadFile(path.join(__dirname, '../dist', page));
  }
  return devServerUrl;
}

/**
 * Создаёт главное окно приложения.
 * В dev-режиме загружает URL Vite-сервера (VITE_DEV_SERVER_URL),
 * в проде — собранный dist/index.html по file://.
 * @param options.waitForSplash (v1.26.1, стартовый запуск) — отложить
 *   загрузку страницы до готовности заставки: её входная анимация
 *   проходит без конкуренции за CPU/GPU. Без флага (пересоздание окна
 * по activate на macOS) страница грузится сразу — заставки уже нет.
 */
export function createMainWindow(options: { waitForSplash?: boolean } = {}): BrowserWindow {
  // Фон окна до первого пейнта — цвет текущей темы (v1.25.0):
  // и у главного окна, и у заставки один источник, вспышек между
  // «показ окна → пейнт страницы» нет при любом оформлении
  const palette = windowPalette();

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 640,
    frame: false, // кастомный title bar в renderer
    show: false,
    // иконка окна/таскбара (Linux/Windows); macOS берёт её из .icns
    icon: resolveAppIconPath(),
    // Скруглённые углы окна (v1.23.0/1.23.1). Windows 10 — прозрачное окно:
    // углы рисует CSS (класс window-rounded, см. useWindowShape и
    // global.css): фон красит .app-shell (body/html прозрачны),
    // contain: paint на body клипает порталы модалок. Win11/macOS —
    // системное скругление frameless-окон (+ тень), Linux — прямые
    // углы. Прозрачное окно не может иметь непрозрачный backgroundColor —
    // его задаёт только вторая ветка: с v1.25.0 это цвет текущей темы
    // (WINDOW_BACKGROUND остаётся фолбэком чтения палитры)
    ...(WINDOW_CSS_ROUNDED
      ? { transparent: true }
      : { backgroundColor: palette.bg, roundedCorners: true }),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, // включён по умолчанию, но фиксируем явно
      nodeIntegration: false,
      sandbox: true,
      // v1.39.0: встроенный PDF-просмотрщик Chromium (окно
      // просмотра pdf-вложений — iframe с data:-URL)
      plugins: true,
    },
  });

  // v1.29.0/v1.30.0/v1.30.1: гауссово размытие за окном активной
  // темы (репорт «не работает размытие прозрачного фона»): CSS
  // backdrop-filter на .app-shell размывает только пиксели самого
  // окна — за полупрозрачным фоном нужно размытие РАБОЧЕГО СТОЛА,
  // его рисует ОС. v1.30.1 (ERR-030, «блюр снова слетел»): форма
  // размытия — настройка blurShape: 'compat' (дефолт) — прямо-
  // угольная DWM-политика v1.29.1, подтверждённо работающая на
  // Windows 10 (окно при включённом размытии — прямые углы, без
  // клиньев по построению); 'rounded' — Composition-клип дуги
  // (haze, v1.30.0) с фолбэком на тот же прямоугольник. При
  // создании окна применяем форму и эффекты активной темы сразу
  // (до первого пейнта), дальше значением управляет IPC
  // 'window:set-bg-blur' из useTheme (живой предпросмотр
  // редактора, смена/снятие темы)
  if (WINDOW_CSS_ROUNDED) {
    let blurShape: BlurShape = 'compat';
    try {
      blurShape = readSettingsForBlur().blurShape;
    } catch {
      // БД ещё не готова/повреждена — форма остаётся дефолтной
    }
    setBackgroundBlurShape(mainWindow, blurShape);
    const bgEffects = readAppBgEffects();
    if (bgEffects !== null && bgEffects.blur > 0) {
      applyNativeBackgroundBlur(mainWindow, bgEffects.blur);
    }
  }

  // Показываем окно, когда оно готово, — без «серого» мигания.
  // Пока активна заставка, показ отложен: окно раскрывает
  // revealMainWindow() по 'app-ready' (секция «Окно заставки»).
  // Без заставки (её нет или она уже закрыта — например,
  // пересоздание окна по activate на macOS) показываем сразу,
  // как раньше.
  mainWindow.once('ready-to-show', () => {
    if (!splashWindow) mainWindow?.show();
  });

  const startLoading = (): void => {
    // Окно могли закрыть, пока гейт открывался (крайний случай) —
    // грузить страницу в разрушенное окно не нужно
    if (mainWindow === null || mainWindow.isDestroyed()) return;
    // Страница приложения; в dev — Detached DevTools
    // (проверка dev-URL — SEC-008 — внутри resolveDevServerUrl)
    if (loadRendererPage(mainWindow, 'index.html')) {
      mainWindow.webContents.openDevTools({ mode: 'detach' });
    }
  };

  if (options.waitForSplash) {
    // Разгон запуска (v1.26.1): страницу грузим после загрузки заставки
    // (+пауза на старт её входной анимации). Аварийный таймер страхует
    // от зависшей заставки: статическая страница грузится мгновенно,
    // MAIN_LOAD_GATE_TIMEOUT_MS — щедрый порог
    setTimeout(openMainLoadGate, MAIN_LOAD_GATE_TIMEOUT_MS);
    void mainLoadGate.then(startLoading);
  } else {
    startLoading();
  }

  // Защита от «зависшего скрытого окна»: если страница не загрузилась,
  // показываем окно принудительно (и закрываем заставку) — иначе
  // приложение выглядело бы зависшим: тёмный экран без интерфейса.
  // isMainFrame: ошибки субфреймов не должны раскрывать окно раньше
  mainWindow.webContents.on(
    'did-fail-load',
    (_event, _errorCode, _errorDescription, _validatedURL, isMainFrame) => {
      if (isMainFrame) revealMainWindow();
    },
  );

  // Ссылки из Markdown-описаний открываются в системном браузере,
  // окно приложения остаётся на месте (см. блок «Внешние ссылки»)
  secureExternalLinks(mainWindow.webContents);

  // Рассылаем состояние окна для иконки «развернуть/восстановить»,
  // скрытия шапки в полноэкранном режиме (F11) и скруглённых углов
  // (v1.23.0: rounded сообщает renderer, что окно прозрачное и
  // нужен класс window-rounded; в maximized/fullscreen он снимается;
  // v1.30.1: rounded ДИНАМИЧЕСКИЙ — снимается и при прямоугольной
  // DWM-заливке размытия, см. windowRoundedNow).
  // v1.29.1/v1.30.0: размытие переживает не все смены состояния окна —
  // после разворачивания/полного экрана/восстановления заказываем
  // его заново (reapply идемпотентен и молчит без blur); v1.30.0:
  // reapply же точечно обновляет радиус haze — развёрнутое/полно-
  // экранное окно квадратное (класс window-rounded снят), радиус 0
  const sendState = () => {
    broadcastWindowState();
    reapplyNativeBackgroundBlur(mainWindow);
  };
  mainWindow.on('maximize', sendState);
  mainWindow.on('unmaximize', sendState);
  mainWindow.on('restore', sendState);
  // F11: окно входит в полноэкранный режим и выходит из него —
  // renderer прячет шапку и показывает кнопку выхода
  mainWindow.on('enter-full-screen', sendState);
  mainWindow.on('leave-full-screen', sendState);

  // v1.30.3 (ERR-031, репорт с видео «прозрачная часть не успевает
  // подстраиваться под окно при быстром растягивании»): область
  // DWM-размытия compat-режима привязана к границам окна в момент
  // применения — при live-resize она оставалась на СТАРЫХ границах,
  // и новые края окна просвечивали неразмытым рабочим столом ещё
  // несколько секунд ПОСЛЕ растягивания. Пере-применяем размытие по
  // ходу ресайза (syncBackgroundBlurOnResize троттлит до кадра и
  // добивает отложенным хвостом): 'resize' сыпется во время
  // растягивания, 'resized' — финальное событие в конце. Состояние
  // окна (rounded) от ресайза не зависит — broadcastWindowState
  // здесь не нужен, renderer не заливается сообщениями.
  mainWindow.on('resize', () => {
    syncBackgroundBlurOnResize(mainWindow);
  });
  mainWindow.on('resized', () => {
    syncBackgroundBlurOnResize(mainWindow);
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  return mainWindow;
}

// ==========================================
// [START: Окно заставки + reveal главного окна]
// ==========================================

/**
 * Создаёт окно заставки: по центру, без рамки, всегда поверх,
 * не в таскбаре, не ресайзится. Показывается на 'ready-to-show'
 * (backgroundColor совпадает с фоном страницы public/splash.html —
 * вспышки до первого пейнта нет). Здесь же стартуют отсчёт
 * минимума (splashStartedAt) и аварийный таймаут.
 *
 * Размер (v1.25.0, запрос пользователя): 80% от главного окна —
 * оно уже создано (bootstrap: createMainWindow → createSplashWindow).
 * Без главного окна — 80% от его дефолтных 1280×800 = 1024×640;
 * дальше зажимаем в рабочую область экрана (заставка не должна
 * вылезать за пределы монитора) и не даём упасть ниже 460×300
 * (минимально читаемый размер прежней заставки).
 */
export function createSplashWindow(): BrowserWindow {
  splashStartedAt = Date.now();

  // Палитра текущей темы: фон окна (до первого пейнта) и query-параметры
  // страницы заставки (она красится ими же)
  const palette = windowPalette();

  // 80% от габаритов главного окна с зажимом в рабочую область
  const mainBounds = getMainWindow()?.getBounds();
  const workArea = screen.getPrimaryDisplay().workAreaSize;
  const width = Math.max(
    SPLASH_MIN_WIDTH,
    Math.min(Math.round((mainBounds?.width ?? 1280) * 0.8), workArea.width),
  );
  const height = Math.max(
    SPLASH_MIN_HEIGHT,
    Math.min(Math.round((mainBounds?.height ?? 800) * 0.8), workArea.height),
  );

  splashWindow = new BrowserWindow({
    width,
    height,
    frame: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    center: true,
    show: false,
    // Скругление заставки — как у главного окна (v1.23.0): Win10 —
    // прозрачное окно, радиус и фон в самом splash.html (bg из query);
    // Win11/macOS — система, Linux — прямые углы
    ...(WINDOW_CSS_ROUNDED ? { transparent: true } : { backgroundColor: palette.bg }),
    webPreferences: {
      // Статической странице не нужен ни preload, ни какой-либо API:
      // песочница и изоляция контекста остаются включёнными по умолчанию
    },
  });

  splashWindow.once('ready-to-show', () => {
    splashWindow?.show();
  });
  splashWindow.on('closed', () => {
    splashWindow = null;
  });

  // Цвета текущей темы страница заставки получает query-параметрами
  // (решётка hex уходит в %23 — кодирует и URLSearchParams, и loadFile)
  loadRendererPage(splashWindow, 'splash.html', {
    bg: palette.bg,
    accent: palette.accent,
    fg: palette.fg,
    mode: palette.mode,
  });

  // Разгон запуска (v1.26.1): как только статическая заставка загрузилась,
  // открываем гейт загрузки главного окна — с паузой на старт её входной
  // анимации (SPLASH_HEADSTART_MS). did-fail-load тоже открывает гейт:
  // сбой декоративного экрана не должен блокировать запуск приложения
  splashWindow.webContents.once('did-finish-load', () => {
    setTimeout(openMainLoadGate, SPLASH_HEADSTART_MS);
  });
  splashWindow.webContents.once('did-fail-load', () => openMainLoadGate());

  // Аварийный fallback: если renderer не пришлёт 'app-ready'
  // (ошибка загрузки, зависание) — показать окно всё равно
  splashFallbackTimer = setTimeout(revealMainWindow, SPLASH_TIMEOUT_MS);

  return splashWindow;
}

/**
 * Показывает главное окно, фокусирует его и закрывает заставку.
 * Идемпотентна: повторные вызовы ('app-ready', аварийный таймаут,
 * did-fail-load, second-instance) игнорируются по флагу revealed —
 * reveal не срабатывает повторно.
 */
export function revealMainWindow(): void {
  if (revealed) return;
  revealed = true;

  if (splashFallbackTimer !== null) {
    clearTimeout(splashFallbackTimer);
    splashFallbackTimer = null;
  }

  const win = getMainWindow();
  if (win && !win.isDestroyed()) {
    win.show();
    win.focus();
  }

  // v1.26.1: заставка закрывается НЕ одним тиком с показом главного окна.
  // Раньше show() и close() срабатывали вместе, и DWM за один кадр делал
  // оба перехода — появление прозрачного окна поверх рабочего стола и
  // разрушение alwaysOnTop-слоя заставки: первый видимый кадр приложения
  // мог «подвиснуть». Теперь показ отрабатывает первым (заставка всё ещё
  // закрывает окно собой — переход невидим), и лишь следующим тиком
  // уходит: каждый переход получает свой кадр. closeSplashWindow
  // идемпотентна, а revealed гарантирует однократность таймера.
  setTimeout(closeSplashWindow, SPLASH_CLOSE_DELAY_MS);
}

/** Закрывает окно заставки, если оно ещё живо. */
function closeSplashWindow(): void {
  if (!splashWindow) return;
  const splash = splashWindow;
  splashWindow = null;
  if (!splash.isDestroyed()) splash.close();
}
// ==========================================
// [END: Окно заставки + reveal главного окна]
// ==========================================

/**
 * Динамический флаг rounded для window:state (v1.30.1): углы
 * скругляются CSS-ом, только когда платформа это умеет (Win10) И
 * за окном НЕ красит прямоугольная DWM-заливка размытия —
 * (compat-режим либо haze-фолбэк с включённым размытием): в этих
 * случаях заливка прямоугольная и окно переводится в прямые
 * углы, чтобы форма окна совпадала с формой размытия (клинья в
 * угловых вырезах невозможны по построению). Развёрнутое/полно-
 * экранное окно квадратное всегда.
 */
function windowRoundedNow(win: BrowserWindow | null): boolean {
  if (win === null || win.isDestroyed()) return false;
  return (
    WINDOW_CSS_ROUNDED && !backgroundBlurRendersRect() && !win.isMaximized() && !win.isFullScreen()
  );
}

/**
 * Рассылает текущее состояние окна в renderer (window:state):
 * иконка «развернуть/восстановить», скрытие шапки в полном экране
 * и класс скругления углов (динамический rounded, v1.30.1).
 * Вызывается и из слушателей состояний окна, и после смен формы/
 * включения-выключения размытия — renderer перестраивает класс
 * window-rounded без перезапуска.
 */
function broadcastWindowState(): void {
  const win = getMainWindow();
  if (win === null || win.isDestroyed()) return;
  win.webContents.send('window:state', {
    maximized: win.isMaximized(),
    fullscreen: win.isFullScreen(),
    rounded: windowRoundedNow(win),
  });
}

/** Регистрирует IPC-каналы кнопок кастомного title bar. */
export function registerWindowIpc(): void {
  // Начальное состояние окна (v1.23.0): useWindowShape запрашивает
  // его при монтировании — класс window-rounded применяется до
  // первого paint прозрачного окна, без мигания прямых углов
  ipcMain.handle('window:get-state', () => {
    const win = getMainWindow();
    return {
      maximized: win?.isMaximized() ?? false,
      fullscreen: win?.isFullScreen() ?? false,
      // v1.30.1: динамический флаг (прямоугольная заливка размытия
      // снимает скругление) — useWindowShape строит класс по нему
      rounded: windowRoundedNow(win ?? null),
    };
  });

  // Renderer готов (эффект в App.tsx после начальной загрузки
  // данных): закрываем заставку и показываем окно. ipcMain.once:
  // повторные вызовы appReady() (двойной эффект StrictMode)
  // не создают новых подписок и безвредны.
  ipcMain.once('app-ready', () => {
    // Заставка держится не меньше SPLASH_MIN_MS: если renderer
    // был готов быстрее, досылаем остаток задержки
    const delay = Math.max(0, SPLASH_MIN_MS - (Date.now() - splashStartedAt));
    setTimeout(revealMainWindow, delay);
    // v1.22.0: renderer смонтирован и подписался — доносим ему
    // уведомления, пришедшиеся на загрузку страницы
    for (const listener of appReadyListeners.splice(0)) listener();
  });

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

  // v1.29.0/v1.30.0: гауссово размытие рабочего стола за полупрозрач-
  // ным фоном (v1.30.0 — Composition со скруглённым клипом, фолбэк —
  // DWM ACCENT_ENABLE_BLURBEHIND, Windows 10 — прозрачное окно):
  // useTheme присылает blur активной темы/живого предпросмотра при
  // каждом применении темы (v1.30.0 — значение слайдера управляет
  // силой размытия). На непрозрачном окне (Win11/macOS/Linux)
  // канал молча игнорируется — под непрозрачными пикселями окна
  // размытию нечего показывать
  ipcMain.on('window:set-bg-blur', (_event, blurPx: unknown) => {
    if (!WINDOW_CSS_ROUNDED) return;
    applyNativeBackgroundBlur(mainWindow, normalizeBackgroundBlur(blurPx));
    // v1.30.1: включение/выключение меняет форму заливки —
    // rounded-флаг пересчитывается, renderer перестраивает класс
    broadcastWindowState();
  });

  // v1.30.1: форма размытия фона окна (ERR-030) — настройка
  // blurShape из настроек приложения: 'compat' (дефолт) —
  // прямоугольная DWM-политика v1.29.1, окно при включённом
  // размытии с прямыми углами; 'rounded' — Composition-размытие
  // формы окна (haze v1.30.0). Настройки шлют значение при
  // смене; стартовое значение читается при создании окна выше.
  // На непрозрачном окне (Win11/macOS/Linux) канал молча
  // игнорируется, как и set-bg-blur
  ipcMain.on('window:set-blur-shape', (_event, shape: unknown) => {
    if (!WINDOW_CSS_ROUNDED) return;
    setBackgroundBlurShape(mainWindow, shape);
    broadcastWindowState();
  });
}
// ============================================================
// [END: Главное окно + кастомный title bar]
// ============================================================
