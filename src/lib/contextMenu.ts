// ============================================================
// [START: Позиционирование контекстного меню (v1.33.0)]
// Чистая геометрия открытия меню по правой кнопке мыши: левый
// верхний угол — у курсора (как в ОС), у края окна меню
// прижимается внутрь: по горизонтали — сдвигом влево, по
// вертикали — раскрытием ВВЕРХ от курсора. Функция не знает о
// DOM — размеры/вьюпорт приходят параметрами, поэтому покрывается
// unit-тестами и фаззингом (прецедент lib/fab.ts).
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
  const baseX = Math.min(
    Math.max(cursorX, margin),
    Math.max(margin, viewportWidth - margin),
  );
  const baseY = Math.min(
    Math.max(cursorY, margin),
    Math.max(margin, viewportHeight - margin),
  );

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
// ============================================================
// [END: Позиционирование контекстного меню]
// ============================================================
