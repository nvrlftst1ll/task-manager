// ============================================================
// [START: Нативное гауссово размытие за окном (v1.29.0/v1.29.1)]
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
// Решение: DWM-политика ACCENT_* через SetWindowCompositionAttribute
// (user32) — ОС рисует за окном гауссово размытый рабочий стол
// (ядро размытия acrylic/glass-эффектов Windows — свёртка по
// Гауссу), а полупрозрачный .app-shell поверх подмешивает цвет
// темы. Неофициальный, но канонический вызов — тот же путь у
// window-vibrancy (Tauri), TranslucentTB и acrylic-надстроек
// Electron; радиус размытия выбирает ОС, слайдер «Размытие фона»
// управляет вкл/выкл (0 = выключено).
//
// v1.29.1 — два фатальных бага проводки v1.29.0 (репорт «фон
// вообще не размывается»):
//  1) HWND маршалился адресом буфера, а не значением хэндла.
//     win.getNativeWindowHandle() возвращает Buffer С БАЙТАМИ HWND,
//     а koffi при передаче Buffer в параметр-указатель подставляет
//     адрес ДАННЫХ буфера (&buf[0]) — SetWindowCompositionAttribute
//     получал мусорный «хэндл» (адрес кучи Node), вызов проваливался
//     и НИКАКАЯ политика не применялась — при любом состоянии.
//     Зеркальный ABI-тест v1.29.0 (gcc .so на Linux) проверял
//     вложенный объект в поле-указателе WCA — но hwnd-аргумент
//     принимал «какой-то указатель» и ошибку не ловил.
//  2) Константы ACCENT_STATE были из 0-варианта нумерации
//     (BLURBEHIND=3, DISABLED=0). В канонической нумерации
//     (window-vibrancy, канонические C#-гисты SWCA) BLURBEHIND=4,
//     DISABLED=1, а состояние 3 — TRANSPARENTGRADIENT: с нулевым
//     GradientColor он не даёт вообще ничего. В дикой природе
//     встречаются ОБЕ нумерации, поэтому ниже состояние 4 на вкл
//     (в канонической — BLURBEHIND, в 0-варианте — ACRYLICBLURBEHIND,
//     оба — видимое гауссово размытие) и двухшаговое выключение,
//     устойчивое к обеим интерпретациям.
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
type SetCompositionAttribute = (hwnd: bigint, data: WindowCompositionAttribData) => number;

interface BlurFFI {
  set: SetCompositionAttribute;
}

/** Кэш загрузки FFI: undefined — не пробовали, null — недоступен. */
let blurFFI: BlurFFI | null | undefined;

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

/** Последнее применённое состояние (гашение повторных DWM-вызовов). */
let lastApplied: { windowId: number; enabled: boolean } | null = null;

/** Последнее запрошенное размытие (для reapply после смен состояния окна). */
let lastBlurPx: number | null = null;

/**
 * Читает HWND из буфера Electron как целое значение (v1.29.1):
 * буфер содержит машинное представление хэндла — 8 байт на x64.
 */
function readHwnd(hwnd: Buffer): bigint {
  return hwnd.readBigUInt64LE(0);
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

/**
 * Включает/выключает гауссово размытие рабочего стола за окном
 * (DWM-политика через SetWindowCompositionAttribute). Вызывающий
 * обязан сам убедиться, что окно прозрачно (Windows 10,
 * transparent: true) — за непрозрачным окном размытию нечего
 * показывать.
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
  lastBlurPx = enabled ? Math.trunc(blurPx) : 0;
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
  lastApplied = applied ? { windowId, enabled } : null;
}

/**
 * Повторно применяет последнее размытие (v1.29.1). DWM-политика
 * переживает не все смены состояния окна (разворачивание,
 * полноэкранный режим, восстановление после сворачивания —
 * известные сценарии потери политики, с ними борется TranslucentTB),
 * после них заказываем размытие заново. Вызывается из слушателей
 * состояния окна в windows.ts.
 */
export function reapplyNativeBackgroundBlur(win: BrowserWindow | null): void {
  if (lastBlurPx === null || lastBlurPx <= 0) return;
  if (win === null || win.isDestroyed()) return;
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
// [END: Нативное гауссово размытие за окном (v1.29.0/v1.29.1)]
// ============================================================
