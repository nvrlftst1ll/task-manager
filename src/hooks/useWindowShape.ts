// ============================================================
// [START: Скруглённые углы окна]
// Управляет классом window-rounded на <html> (v1.23.0): его подхватывают
// правила в global.css — радиус на html/body (его наследует окантовка
// body::after) и отдельно на .app-shell, который красит фон приложения
// и обрезает контент (v1.23.1: фон переехал с body — распространение
// фона body на канвас закрашивало углы целиком, без обрезки по
// border-radius); contain: paint на body клипает fixed-слои и порталы
// модалок по скруглённому боксу. Класс активен, только когда main-процесс
// создал прозрачное окно (Windows 10 — там у frameless-окон прямые
// углы; Win11/macOS скругляет система, Linux остаётся с прямыми) и окно
// не развёрнуто: в maximized/fullscreen радиус снимается, иначе по
// краям развёрнутого окна оставались бы прозрачные вырезы.
//
// Состояние приходит из main: window.getState (invoke) при монтировании
// — класс применяется до первого paint, без мигания прямых углов; далее
// события window:state (maximize/unmaximize/enter/leave-full-screen).
// В браузерном фолбэке window-контроллера нет — эффект бездействует.
// ============================================================
import { useEffect } from 'react';
import { getTaskApi } from '../lib/api';
import type { WindowState } from '../types';

/** Вешает/снимает класс скругления по состоянию окна. */
function applyWindowShape(state: WindowState): void {
  document.documentElement.classList.toggle(
    'window-rounded',
    state.rounded && !state.maximized && !state.fullscreen,
  );
}

/**
 * Синхронизирует скруглённые углы окна с его состоянием.
 * Вызывается один раз в корне App рядом с useTheme/useHotkeys.
 */
export function useWindowShape(): void {
  useEffect(() => {
    const api = getTaskApi();
    // Браузерный фолбэк: window-контроллера нет, углы не скругляются
    if (!api.window?.onStateChange) return;

    void api.window.getState().then(applyWindowShape);
    const unsubscribe = api.window.onStateChange(applyWindowShape);
    return () => unsubscribe();
  }, []);
}
// ============================================================
// [END: Скруглённые углы окна]
// ============================================================
