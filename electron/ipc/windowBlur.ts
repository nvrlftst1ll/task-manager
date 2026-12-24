// ============================================================
// [START: Нативное гауссово размытие за окном (v1.29.0)]
// Репорт пользователя: «не работает размытие прозрачного фона».
// Размытие фона приложения (v1.28.0) делалось CSS backdrop-filter
// на .app-shell — но бэкдроп CSS-элемента состоит только из
// пикселей САМОГО окна: под .app-shell в прозрачном окне Windows 10
// не нарисовано ничего, и backdrop-filter размывал пустоту —
// видимого эффекта не было ни в предпросмотре, ни в применённой
// теме. Размыть то, что ПРОСВЕЧИВАЕТ сквозь полупрозрачный фон —
// рабочий стол за прозрачным окном, — CSS не умеет в принципе:
// это доступно только системному композитору.
//
// Решение: DWM-политика ACCENT_ENABLE_BLURBEHIND через
// SetWindowCompositionAttribute (user32) — ОС рисует за окном
// гауссово размытый рабочий стол (то самое «размытие по Гауссу»:
// ядро размытия acrylic/glass в Windows — свёртка по Гауссу),
// а полупрозрачный .app-shell поверх подмешивает цвет темы.
// Неофициальный, но канонический вызов — тот же путь у
// window-vibrancy (Tauri) и acrylic-надстроек Electron; радиус
// размытия выбирает ОС, слайдер «Размытие фона» управляет
// вкл/выкл (0 = выключено).
//
// FFI через koffi (готовые бинарные пакеты @koromix/koffi-*,
// без node-gyp — Linux-CI ставится без сборки). Всё обёрнуто в
// try/catch: на macOS/Linux и при любой ошибке вызов тихо
// пропускается — приложение продолжает работать как без
// нативного размытия (CSS-переменные остаются как есть).
// ============================================================
import type { BrowserWindow } from 'electron';
import { COLUMN_BLUR_RANGE } from '../../src/lib/validation';

/** WCA_ACCENT_POLICY — атрибут WINDOWCOMPOSITIONATTRIBDATA (0x13). */
const WCA_ACCENT_POLICY = 19;
/** ACCENT_DISABLED — снять политику с окна (размытие выкл). */
const ACCENT_DISABLED = 0;
/** ACCENT_ENABLE_BLURBEHIND — гауссово размытие рабочего стола за окном. */
const ACCENT_ENABLE_BLURBEHIND = 3;
/** Флаги политики: 2 — как в канонических реализациях (window-vibrancy). */
const ACCENT_FLAGS = 2;
/** sizeof(ACCENT_POLICY) — 4×int32, совпадает на всех разрядностях. */
const ACCENT_POLICY_SIZE = 16;

/** C-структура ACCENT_POLICY (маршалинг koffi — по ссылке). */
interface AccentPolicy {
  AccentState: number;
  AccentFlags: number;
  GradientColor: number;
  AnimationId: number;
}

/** C-структура WINDOWCOMPOSITIONATTRIBDATA (Data — указатель на ACCENT_POLICY). */
interface WindowCompositionAttribData {
  Attribute: number;
  Data: AccentPolicy;
  SizeOfData: number;
}

/** Загруженный вызов SetWindowCompositionAttribute. */
type SetCompositionAttribute = (hwnd: Buffer, data: WindowCompositionAttribData) => number;

interface BlurFFI {
  set: SetCompositionAttribute;
}

/** Кэш загрузки FFI: undefined — не пробовали, null — недоступен. */
let blurFFI: BlurFFI | null | undefined;

/**
 * Лениво загружает user32!SetWindowCompositionAttribute через koffi.
 * Возвращает null на любой ошибке (не-Windows, нет koffi, нет
 * библиотеки) — вызовы размытия просто не выполняются.
 */
function loadBlurFFI(): BlurFFI | null {
  if (blurFFI !== undefined) return blurFFI;
  blurFFI = null;
  if (process.platform !== 'win32') return blurFFI;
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
    // На x64 calling convention единый (Microsoft x64) — stdcall-пометка
    // нужна только на x86, которого в поставке нет
    const setWindowCompositionAttribute = user32.func(
      'SetWindowCompositionAttribute',
      'int',
      ['void *', koffi.pointer(wcaData)],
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

/** Последнее применённое состояние (гашение повторных DWM-вызовов). */
let lastApplied: { windowId: number; enabled: boolean } | null = null;

/**
 * Включает/выключает гауссово размытие рабочего стола за окном
 * (DWM ACCENT_ENABLE_BLURBEHIND). Вызывающий обязан сам убедиться,
 * что окно прозрачно (Windows 10, transparent: true) — за
 * непрозрачным окном размытию нечего показывать.
 * @param win целевое окно (null/закрытое — игнор)
 * @param blurPx величина размытия темы; >0 — включить, 0 — выключить
 */
export function applyNativeBackgroundBlur(win: BrowserWindow | null, blurPx: number): void {
  const ffi = loadBlurFFI();
  if (ffi === null || win === null || win.isDestroyed()) return;
  const enabled = Number.isFinite(blurPx) && blurPx > 0;
  const windowId = win.id;
  if (lastApplied !== null && lastApplied.windowId === windowId && lastApplied.enabled === enabled) {
    return; // состояние окна не изменилось — DWM зря не дёргаем
  }
  try {
    const policy: AccentPolicy = {
      AccentState: enabled ? ACCENT_ENABLE_BLURBEHIND : ACCENT_DISABLED,
      AccentFlags: ACCENT_FLAGS,
      GradientColor: 0, // BLURBEHIND без подложки-цвета: тон задаёт .app-shell
      AnimationId: 0,
    };
    const data: WindowCompositionAttribData = {
      Attribute: WCA_ACCENT_POLICY,
      Data: policy,
      SizeOfData: ACCENT_POLICY_SIZE,
    };
    // HWND как Buffer — koffi маршалит void* напрямую
    ffi.set(win.getNativeWindowHandle(), data);
    lastApplied = { windowId, enabled };
  } catch (error) {
    console.error('[window-blur] ошибка применения DWM-политики:', error);
  }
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
// [END: Нативное гауссово размытие за окном (v1.29.0)]
// ============================================================
