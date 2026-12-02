// ============================================================
// [START: Чистая логика прокрутки доски колесом мыши]
// Предикаты без DOM-зависимостей: принимают только числовые поля
// скролл-контейнера (реальный элемент или его снимок в тесте).
// Используются KanbanBoard для решения «не мешать вертикальному
// скроллу задач, а досягаемость по вертикали исчерпана —
// перенаправить колесо в горизонтальную прокрутку столбцов».
// Модуль импортируется renderer'ом; main-процессу не нужен.
// ============================================================

/** Числовая проекция скролл-контейнера (достаточно полей Element). */
export interface ScrollBox {
  scrollTop: number;
  scrollHeight: number;
  clientHeight: number;
}

/** Горизонтальная проекция (доска). */
export interface ScrollStrip {
  scrollLeft: number;
  scrollWidth: number;
  clientWidth: number;
}

/**
 * Может ли контейнер промотиться по вертикали в направлении delta
 * (delta > 0 — вниз, delta < 0 — вверх). false, если переполнения
 * нет или курсор уже упёрся в край с этой стороны — дальше скроллить
 * некуда и колесо можно перенаправить доске.
 * @param box числовые поля скролл-контейнера
 * @param delta вертикальная дельта колеса (deltaY)
 */
export function canScrollVertically(box: ScrollBox, delta: number): boolean {
  if (delta === 0) return false;
  const overflow = box.scrollHeight - box.clientHeight;
  if (overflow <= 0) return false;
  if (delta < 0) return box.scrollTop > 0;
  return box.scrollTop < overflow;
}

/**
 * Может ли доска промотиться по горизонтали в направлении delta
 * (delta > 0 — вправо, delta < 0 — влево). false — когда столбцы
 * помещаются без скролла или доска уже у края.
 * @param strip числовые поля доски
 * @param delta горизонтальная дельта (сумма deltaX и deltaY при
 *              перенаправлении вертикального колеса)
 */
export function canScrollHorizontally(strip: ScrollStrip, delta: number): boolean {
  if (delta === 0) return false;
  const overflow = strip.scrollWidth - strip.clientWidth;
  if (overflow <= 0) return false;
  if (delta < 0) return strip.scrollLeft > 0;
  return strip.scrollLeft < overflow;
}

/**
 * Суммарная дельта горизонтальной прокрутки для перенаправления
 * колеса: вертикальная дельта плюс собственно горизонтальная
 * (тачпад-жест может нести обе составляющие).
 * @param deltaY вертикальная дельта
 * @param deltaX горизонтальная дельта
 */
export function horizontalDeltaFrom(deltaY: number, deltaX: number): number {
  return deltaY + deltaX;
}
// ============================================================
// [END: Чистая логика прокрутки доски колесом мыши]
// ============================================================
