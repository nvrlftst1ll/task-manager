// ============================================================
// [START: Позиционирование и приоритеты контекстного меню (v1.33.0)]
// Чистая геометрия открытия меню по правой кнопке мыши: левый
// верхний угол — у курсора (как в ОС), у края окна меню
// прижимается внутрь: по горизонтали — сдвигом влево, по
// вертикали — раскрытием ВВЕРХ от курсора. Функция не знает о
// DOM — размеры/вьюпорт приходят параметрами, поэтому покрывается
// unit-тестами и фаззингом (прецедент lib/fab.ts).
//
// v1.38.0: приоритет текстового выделения (запрос: «контекстное
// меню должно появляться при работе с текстом — если выделить
// название задачи или область описания, правый клик даёт
// привычное меню правки»). Правый клик ВНУТРИ непустого выделения
// открывает нативное меню текста (Копировать — main-процесс
// Electron; в браузерном фолбэке — меню браузера), а не тематическое
// меню цели. Чистое ядро shouldPreferTextMenu (unit + fuzz) +
// тонкий DOM-клей textMenuProbe (selection.containsNode).
// ============================================================

/** Отступ меню от краёв вьюпорта, px. */
export const CONTEXT_MENU_VIEWPORT_MARGIN = 8;

/** Зазор между курсором и верхним краем меню при раскрытии вниз, px. */
export const CONTEXT_MENU_CURSOR_GAP = 4;

/** Итоговая фиксированная позиция меню (координаты вьюпорта). */
export interface ContextMenuPosition {
  left: number;
  top: number;
}

/**
 * Вписывает контекстное меню в вьюпорт от точки курсора.
 * Базовое положение — левый край у курсора, верх на GAP ниже
 * курсора; если справа/снизу не помещается — прижимается к
 * соответствующему краю (по вертикали предпочитается раскрытие
 * вверх от курсора). Курсор вне вьюпорта (синтетические события)
 * сначала приводится в видимую область. Меню больше вьюпорта
 * ложится в верхний левый угол с отступом (клиппинг компенсирует
 * внутренний скролл контейнера).
 * @param cursorX x курсора в координатах вьюпорта
 * @param cursorY y курсора в координатах вьюпорта
 * @param width фактическая ширина меню, px
 * @param height фактическая высота меню, px
 * @param viewportWidth ширина вьюпорта, px
 * @param viewportHeight высота вьюпорта, px
 * @returns позиция left/top (округлена до целых)
 */
export function placeContextMenu(
  cursorX: number,
  cursorY: number,
  width: number,
  height: number,
  viewportWidth: number,
  viewportHeight: number,
): ContextMenuPosition {
  // Курсор за пределами вьюпорта (синтетический contextmenu от
  // клавиши Menu/Shift+F10, отрицательные координаты) — приводим
  // к видимой области с отступом: меню всегда стартует внутри
  // окна (находка фаззинга, ERR-033)
  const margin = CONTEXT_MENU_VIEWPORT_MARGIN;
  const baseX = Math.min(Math.max(cursorX, margin), Math.max(margin, viewportWidth - margin));
  const baseY = Math.min(Math.max(cursorY, margin), Math.max(margin, viewportHeight - margin));

  // Горизонталь: левый край у курсора; не помещается справа —
  // прижимаем правый край к окну (курсор оказывается над меню)
  let left = baseX;
  const maxLeft = viewportWidth - margin - width;
  if (left > maxLeft) {
    left = Math.max(margin, maxLeft);
  }

  // Вертикаль: раскрываем ВНИЗ от курсора; у нижнего края —
  // вверх (низ меню на GAP выше курсора); меню выше вьюпорта —
  // верхний край с отступом (дальше скроллит сам контейнер)
  let top = baseY + CONTEXT_MENU_CURSOR_GAP;
  const maxTop = viewportHeight - margin - height;
  if (top > maxTop) {
    top = Math.max(margin, baseY - CONTEXT_MENU_CURSOR_GAP - height);
  }

  return { left: Math.round(left), top: Math.round(top) };
}
// ------------------------------------------------------------
// Приоритет текстового выделения (v1.38.0)
// ------------------------------------------------------------

/** Снимок состояния выделения для решения о текстовом меню. */
export interface TextMenuProbe {
  /** Текст текущего выделения (Selection.toString()). */
  selectionText: string;
  /** Участвует ли узел клика в выделении (containsNode partial). */
  targetInSelection: boolean;
}

/**
 * Решает, должен ли правый клик открыть нативное меню текста, а
 * не тематическое меню цели: выделение непусто (после trim —
 * клик по «пустому» выделению из одних пробелов ничего не значит)
 * и узел клика участвует в нём (клик ВНУТРИ выделения — как
 * Chromium: правый клик мимо выделения даёт меню элемента, клик
 * по выделению — меню текста).
 * @param probe снимок выделения и цели клика
 */
export function shouldPreferTextMenu(probe: TextMenuProbe): boolean {
  return probe.selectionText.trim() !== '' && probe.targetInSelection;
}

/**
 * Собирает снимок выделения для клика (DOM-клей над чистым
 * shouldPreferTextMenu): текст выделения + участие узла клика.
 * В окружениях без Selection API (unit-тесты, node) — null.
 * containsNode в try/catch: у выделения из чужого документа
 * (iframe) метод бросает — трактуем как «не участвует».
 * @param target узел/элемент клика (event.target)
 */
export function textMenuProbe(target: EventTarget | null): TextMenuProbe | null {
  if (typeof document === 'undefined') return null;
  const selection = document.getSelection();
  if (selection === null) return null;
  const inSelection =
    target instanceof Node
      ? (() => {
          try {
            return selection.containsNode(target, true);
          } catch {
            return false;
          }
        })()
      : false;
  return { selectionText: selection.toString(), targetInSelection: inSelection };
}

/**
 * Полный путь клика: собран ли для него случай «меню текста»
 * (выделение непусто и клик внутри него). Единая точка для
 * обработчиков правого клика: раньше preventDefault — позже
 * нативное меню откроет main-процесс.
 * @param target узел/элемент клика (event.target)
 */
export function prefersTextMenu(target: EventTarget | null): boolean {
  const probe = textMenuProbe(target);
  return probe !== null && shouldPreferTextMenu(probe);
}
// ============================================================
// [END: Позиционирование и приоритеты контекстного меню]
// ============================================================
