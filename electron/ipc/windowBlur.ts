// ============================================================
// [START: Нативное гауссово размытие за окном (v1.29.0–v1.30.0)]
// Репорт пользователя: «не работает размытие прозрачного фона»,
// повторный репорт: «фон вообще не размывается, хотя в настройках
// я выставил параметр на максимум». Размытие фона приложения
// (v1.28.0) делалось CSS backdrop-filter на .app-shell — но
// бэкдроп CSS-элемента состоит только из пикселей САМОГО окна:
// под .app-shell в прозрачном окне Windows 10 не нарисовано ничего,
// и backdrop-filter размывал пустоту. Размыть то, что ПРОСВЕЧИВАЕТ
// сквозь полупрозрачный фон — рабочий стол за прозрачным окном, —
// CSS не умеет в принципе: это доступно только системному
// композитору.
//
// v1.29.0 — DWM-политика ACCENT_* через SetWindowCompositionAttribute
// (user32): ОС рисует за окном гауссово размытый рабочий стол, а
// полупрозрачный .app-shell поверх подмешивает цвет темы.
//
// v1.29.1 — два фатальных бага проводки v1.29.0:
//  1) HWND маршалился адресом буфера, а не значением хэндла
//     (readBigUInt64LE — значение хэндла как uint64);
//  2) константы ACCENT_STATE были из смещённой нумерации —
//     состояние 4 даёт видимое размытие в обеих встречающихся
//     нумерациях (BLURBEHIND/ACRYLICBLURBEHIND), выключение
//     двухшаговое.
//
// v1.30.0 (репорт «поправь скругление углов при включённом
// размытии», ERR-029): SetWindowCompositionAttribute красит
// размытие ПРЯМОУГОЛЬНИКОМ на всё окно — региона/клипа у него
// нет (подтверждено мейнтейнерами window-vibrancy: «the blur
// can't be clipped to rounded corners on Win10»). Окно на Win10
// прозрачно и скруглено CSS-радиусом 20px — за дугой в углах
// проступали клинья размытого рабочего стола вместо чистого
// стола. Теперь размытие рисует Windows.UI.Composition:
// vendored haze.dll (npm-пакет haze-blur, MIT, spectrvm1337)
// через koffi — HostBackdropBrush в спрайт-визуале Desktop-
// WindowTarget ПОД контентом окна, разрезанный геометрическим
// клипом скруглённого прямоугольника: радиус равен радиусу окна
// (20px, синхронно с global.css), сила размытия — слайдеру
// «Размытие фона» (0–30px, теперь значение реально управляет
// силой, а не только вкл/выкл), тинт — 0: цвет подмешивает
// полупрозрачный фон темы поверх, как и раньше. Haze сам
// переживает ресайз/DPI/свёртывание и рестарт DWM, при
// разворачивании/полноэкранном радиус переводится в 0 (класс
// window-rounded в эти состояния снимается — окно квадратное).
// SWCA-политика v1.29.x остаётся фолбэком: haze_supported() == 0
// (Windows < 1809) или DLL не загрузился — старое прямоугольное
// размытие вместо его отсутствия.
//
// FFI через koffi (готовые бинарные пакеты @koromix/koffi-*,
// без node-gyp — Linux-CI ставится без сборки). Всё обёрнуто в
// try/catch: на macOS/Linux и при любой ошибке вызов тихо
// пропускается — приложение продолжает работать как без
// нативного размытия (CSS-переменные остаются как есть).
// Поддерживается только x64 Windows: поставка приложения x64,
// на ia32 у user32 stdcall-конвенция (koffi по умолчанию cdecl —
// рассинхрон стека), на arm64 не тестировалось.
// ============================================================
import type { BrowserWindow } from 'electron';
import { COLUMN_BLUR_RANGE } from '../../src/lib/validation';

/**
 * Радиус скругления окна (v1.30.0): литерал 20px синхронизирован
 * с global.css — пара html.window-rounded/body и .app-shell
 * (v1.23.2). Рассинхрон дал бы либо клинья размытия за дугой,
 * либо срезанное размытие. Haze единицы — CSS px, масштабируются
 * DPI окна — совпадает с единицами CSS-радиуса.
 */
const WINDOW_RADIUS_PX = 20;

/** WCA_ACCENT_POLICY — атрибут WINDOWCOMPOSITIONATTRIBDATA (0x13). */
const WCA_ACCENT_POLICY = 19;
/** Канонический ACCENT_DISABLED (нумерация window-vibrancy). */
const ACCENT_DISABLED = 1;
/** Состояние 4: BLURBEHIND (каноническая нумерация) / ACRYLICBLURBEHIND (0-вариант). */
const ACCENT_BLUR_STATE = 4;
/** Флаги политики: 2 — как в канонических реализациях (window-vibrancy). */
const ACCENT_FLAGS = 2;
/** sizeof(ACCENT_POLICY) — 4×int32, совпадает на всех разрядностях. */
const ACCENT_POLICY_SIZE = 16;
/**
 * Тинт политики: AABBGGRR с альфой 1/255 — визуально нейтрален.
 * BLURBEHIND его игнорирует; acrylic с полностью прозрачным тинтом
 * (альфа 0) на части сборок не рендерится — поэтому минимум 1.
 */
const CLEAR_TINT = 0x01_00_00_00;

/** С-структура ACCENT_POLICY (маршалинг koffi — по ссылке). */
interface AccentPolicy {
  AccentState: number;
  AccentFlags: number;
  GradientColor: number;
  AnimationId: number;
}

/** С-структура WINDOWCOMPOSITIONATTRIBDATA (Data — указатель на ACCENT_POLICY). */
interface WindowCompositionAttribData {
  Attribute: number;
  Data: AccentPolicy;
  SizeOfData: number;
}

/** Загруженный вызов SetWindowCompositionAttribute. */
type SetCompositionAttribute = (hwnd: bigint, data: WindowCompositionAttribData) => number;

interface BlurFFI {
  set: SetCompositionAttribute;
}

/** Минимальное лицо vendored haze-blur (electron/native/haze-blur). */
interface HazeStyle {
  /** Радиус углов, CSS px (0 — прямоугольник). */
  radius?: number;
  /** Сила гауссова размытия, CSS px. */
  strength?: number;
  /** Доля тинта поверх размытия (0 — чистое размытие). */
  tint?: number;
  tintColor?: [number, number, number];
  saturation?: number;
}

interface HazeHandle {
  setStyle(style: HazeStyle): void;
  animateTo(style: HazeStyle, ms: number): void;
  isAttached(): boolean;
  detach(): void;
}

interface HazeModule {
  supported(): boolean;
  attach(win: BrowserWindow, style?: HazeStyle): HazeHandle;
}

/** Кэш загрузки SWCA-FFI: undefined — не пробовали, null — недоступен. */
let blurFFI: BlurFFI | null | undefined;

/** Кэш загрузки haze-модуля: undefined — не пробовали, null — недоступен. */
let hazeModule: HazeModule | null | undefined;

/** Живой haze-хэндл окна (null — не приживлён). */
let attachedHaze: { windowId: number; handle: HazeHandle } | null = null;

/**
 * Лениво загружает user32!SetWindowCompositionAttribute через koffi.
 * Возвращает null на любой ошибке (не-Windows/x32, нет koffi, нет
 * библиотеки) — вызовы размытия просто не выполняются.
 */
function loadBlurFFI(): BlurFFI | null {
  if (blurFFI !== undefined) return blurFFI;
  blurFFI = null;
  if (process.platform !== 'win32' || process.arch !== 'x64') return blurFFI;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const koffi = require('koffi') as typeof import('koffi');
    const user32 = koffi.load('user32.dll');
    // Структуры ABI (x64): ACCENT_POLICY 16 байт; WCA — int32 + паддинг
    // до указателя + ptr (8 байт) + uint32 + хвостовой паддинг = 24
    const accentPolicy = koffi.struct('ACCENT_POLICY', {
      AccentState: 'int32',
      AccentFlags: 'int32',
      GradientColor: 'uint32',
      AnimationId: 'int32',
    });
    const wcaData = koffi.struct('WINDOWCOMPOSITIONATTRIBDATA', {
      Attribute: 'int32',
      Data: koffi.pointer(accentPolicy),
      SizeOfData: 'uint32',
    });
    // Первый параметр — HWND как ЦЕЛОЕ указательного размера (фикс
    // v1.29.1): значение читается из буфера хэндла и передаётся
    // uint64. На Microsoft x64 целое и указатель идут в одном
    // регистре (RCX) бит-в-бит — корректно и для объявленного в C
    // как void* аргумента. На x64 calling convention единый —
    // stdcall-пометка нужна только на x86, которого в поставке нет
    const setWindowCompositionAttribute = user32.func(
      'SetWindowCompositionAttribute',
      'int',
      ['uint64_t', koffi.pointer(wcaData)],
    );
    blurFFI = {
      set: (hwnd, data) => setWindowCompositionAttribute(hwnd, data) as number,
    };
  } catch (error) {
    // Нет koffi/библиотеки/функции — размытие недоступно, не падаем
    console.error('[window-blur] DWM-размытие недоступно:', error);
    blurFFI = null;
  }
  return blurFFI;
}

/**
 * Лениво загружает vendored haze-blur (v1.30.0): electron/native/
 * haze-blur (file:-зависимость, при npm install — node_modules/
 * haze-blur). Пакет тянет koffi (уже зависимость приложения) и
 * бинарь haze.dll под x64 Windows; на не-Windows require не
 * выполняется вовсе — модуль живёт за платформенным гейтом.
 * supported() ложен на сборках < Windows 10 1809 — там остаётся
 * SWCA-фолбэк.
 */
function loadHazeModule(): HazeModule | null {
  if (hazeModule !== undefined) return hazeModule;
  hazeModule = null;
  if (process.platform !== 'win32' || process.arch !== 'x64') return hazeModule;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const haze = require('haze-blur') as HazeModule;
    if (typeof haze.supported === 'function' && !haze.supported()) {
      // Windows 10 старше 1809 — Composition HostBackdrop недоступен
      return hazeModule;
    }
    hazeModule = haze;
  } catch (error) {
    console.error('[window-blur] haze (скруглённое размытие) недоступен, фолбэк — SWCA:', error);
    hazeModule = null;
  }
  return hazeModule;
}

/**
 * Читает HWND из буфера Electron как целое значение (v1.29.1):
 * буфер содержит машинное представление хэндла — 8 байт на x64.
 */
function readHwnd(hwnd: Buffer): bigint {
  return hwnd.readBigUInt64LE(0);
}

/**
 * Полный стиль haze (v1.30.0): resolve() пакета достраивает стиль
 * от пресета, поэтому передаём ВСЕ поля явно — частичный setStyle
 * сбросил бы силу размытия к пресетной. Тинт 0: цвет поверх
 * размытия подмешивает полупрозрачный фон темы (.app-shell),
 * как это было у SWCA-размытия v1.29.
 */
function hazeStyle(strengthPx: number, rounded: boolean): HazeStyle {
  return {
    radius: rounded ? WINDOW_RADIUS_PX : 0,
    strength: strengthPx,
    tint: 0,
    tintColor: [0, 0, 0],
    saturation: 1,
  };
}

/**
 * Приживляет haze к окну либо обновляет стиль уже приживлённого
 * (живой предпросмотр редактора тем — сила по слайдеру). False —
 * haze недоступен или не прижился: вызывающий уйдёт в SWCA-фолбэк.
 * @param win целевое окно
 * @param strengthPx сила размытия (слайдер 0–30)
 * @param rounded true — углы скруглены (обычное окно); false —
 *   развёрнутое/полноэкранное, радиус 0
 */
function applyHaze(win: BrowserWindow, strengthPx: number, rounded: boolean): boolean {
  const haze = loadHazeModule();
  if (haze === null) return false;
  const style = hazeStyle(strengthPx, rounded);
  if (attachedHaze !== null && attachedHaze.windowId === win.id) {
    if (attachedHaze.handle.isAttached()) {
      // повторное применение — обновляем стиль, без нового attach
      attachedHaze.handle.setStyle(style);
      return true;
    }
    attachedHaze = null; // окно успело закрыться — приживляем заново
  }
  try {
    const handle = haze.attach(win, style);
    attachedHaze = { windowId: win.id, handle };
    return true;
  } catch (error) {
    console.error('[window-blur] haze.attach не удался:', error);
    attachedHaze = null;
    return false;
  }
}

/** Снимает haze с окна (размытие выкл — blur = 0). */
function detachHaze(): void {
  if (attachedHaze === null) return;
  try {
    attachedHaze.handle.detach();
  } catch (error) {
    console.error('[window-blur] ошибка снятия haze:', error);
  }
  attachedHaze = null;
}

/**
 * Один вызов SWCA с политикой; false — вызов не прошёл/кинул.
 */
function applyPolicy(
  ffi: BlurFFI,
  win: BrowserWindow,
  policy: AccentPolicy,
): boolean {
  const data: WindowCompositionAttribData = {
    Attribute: WCA_ACCENT_POLICY,
    Data: policy,
    SizeOfData: ACCENT_POLICY_SIZE,
  };
  try {
    ffi.set(readHwnd(win.getNativeWindowHandle()), data);
    return true;
  } catch (error) {
    console.error('[window-blur] ошибка применения DWM-политики:', error);
    return false;
  }
}

/** Последнее применённое состояние (гашение повторных вызовов). */
let lastApplied: { windowId: number; enabled: boolean; blurPx: number } | null = null;

/** Последнее запрошенное размытие (для reapply после смен состояния окна). */
let lastBlurPx: number | null = null;

/**
 * Включает/выключает гауссово размытие рабочего стола за окном
 * (v1.30.0 — haze со скруглёнными углами; фолбэк — DWM-политика
 * через SetWindowCompositionAttribute). Вызывающий обязан сам
 * убедиться, что окно прозрачно (Windows 10, transparent: true) —
 * за непрозрачным окном размытию нечего показывать.
 * @param win целевое окно (null/закрытое — игнор)
 * @param blurPx величина размытия темы; >0 — включить (сила), 0 — выключить
 */
export function applyNativeBackgroundBlur(win: BrowserWindow | null, blurPx: number): void {
  if (win === null || win.isDestroyed()) return;
  const enabled = Number.isFinite(blurPx) && blurPx > 0;
  const strengthPx = enabled ? Math.max(1, Math.trunc(blurPx)) : 0;
  const windowId = win.id;
  if (
    lastApplied !== null &&
    lastApplied.windowId === windowId &&
    lastApplied.enabled === enabled &&
    lastApplied.blurPx === strengthPx
  ) {
    return; // состояние окна не изменилось — вызовы зря не дёргаем
  }
  lastBlurPx = strengthPx;

  if (enabled) {
    // v1.30.0: сначала haze — скруглённое гауссово размытие, радиус
    // окна разворачивается в 0 в maximized/fullscreen (класс
    // window-rounded в renderer там снят — окно квадратное)
    const rounded = !win.isMaximized() && !win.isFullScreen();
    if (applyHaze(win, strengthPx, rounded)) {
      lastApplied = { windowId, enabled: true, blurPx: strengthPx };
      return;
    }
  } else {
    detachHaze();
  }

  // SWCA-фолбэк (v1.29.x): haze недоступен — прямоугольное размытие
  const ffi = loadBlurFFI();
  if (ffi === null) return;
  let applied = false;
  if (enabled) {
    // Состояние 4 — гауссово размытие в ОБЕИХ нумерациях ACCENT_STATE:
    // каноническая (window-vibrancy/C#-гисты) — ACCENT_ENABLE_BLURBEHIND
    // (чистое размытие, тинт игнорируется), 0-вариант —
    // ACCENT_ENABLE_ACRYLICBLURBEHIND (acrylic: размытие + тинт; с
    // нейтральным тинтом 1/255 — практически чистое размытие).
    // В v1.29.0 сюда писалась тройка из 0-варианта — в канонической
    // нумерации это TRANSPARENTGRADIENT, с нулевым GradientColor
    // не дающий ничего (репорт «фон вообще не размывается»).
    applied = applyPolicy(ffi, win, {
      AccentState: ACCENT_BLUR_STATE,
      AccentFlags: ACCENT_FLAGS,
      GradientColor: CLEAR_TINT,
      AnimationId: 0,
    });
    if (!applied) {
      console.error('[window-blur] DWM-политика размытия не принята');
    }
  } else {
    // Выключение — два шага, устойчивых к обеим нумерациям:
    //   1) ACCENT_DISABLED канонической нумерации (=1); в 0-варианте
    //      это GRADIENT — с тинтом 1/255 один невидимый кадр;
    //   2) ACCENT_DISABLED 0-варианта (=0); каноническая нумерация
    //      состояние 0 отвергает — политика уже снята шагом 1.
    applyPolicy(ffi, win, {
      AccentState: ACCENT_DISABLED,
      AccentFlags: ACCENT_FLAGS,
      GradientColor: CLEAR_TINT,
      AnimationId: 0,
    });
    applied = applyPolicy(ffi, win, {
      AccentState: 0,
      AccentFlags: ACCENT_FLAGS,
      GradientColor: 0,
      AnimationId: 0,
    });
  }
  // При неудаче кэш не обновляем — следующий IPC попробует снова
  lastApplied = applied ? { windowId, enabled, blurPx: strengthPx } : null;
}

/**
 * Повторно применяет последнее размытие (v1.29.1/v1.30.0). Для haze
 * меняется радиус: развёрнутое/полноэкранное окно квадратное (CSS
 * снимает window-rounded) — радиус 0, восстановленное — 20px. Haze
 * переживает ресайз/DPI/свёртывание/рестарт DWM сам; SWCA-политика
 * переживает не все смены состояния окна — после них заказываем
 * размытие заново. Вызывается из слушателей состояния окна в
 * windows.ts.
 */
export function reapplyNativeBackgroundBlur(win: BrowserWindow | null): void {
  if (lastBlurPx === null || lastBlurPx <= 0) return;
  if (win === null || win.isDestroyed()) return;
  if (attachedHaze !== null && attachedHaze.windowId === win.id && attachedHaze.handle.isAttached()) {
    // haze уже на окне: точечно обновляем радиус под форму окна
    attachedHaze.handle.setStyle(hazeStyle(lastBlurPx, !win.isMaximized() && !win.isFullScreen()));
    return;
  }
  lastApplied = null; // форсируем реальный повторный вызов DWM
  applyNativeBackgroundBlur(win, lastBlurPx);
}

/**
 * Нормализует значение размытия из IPC (граница слайдера 0–30):
 * нечисловое/NaN → 0, дробное → целое, вне диапазона → зажим.
 * @param value сырое значение из renderer
 * @returns blur в 0..30
 */
export function normalizeBackgroundBlur(value: unknown): number {
  const raw = typeof value === 'number' && Number.isFinite(value) ? Math.trunc(value) : 0;
  return Math.min(Math.max(raw, COLUMN_BLUR_RANGE.min), COLUMN_BLUR_RANGE.max);
}
// ============================================================
// [END: Нативное гауссово размытие за окном (v1.29.0–v1.30.0)]
// ============================================================
