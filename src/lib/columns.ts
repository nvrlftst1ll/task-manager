// ============================================================
// [START: Чистая логика порядка столбцов доски]
// Функции без побочных эффектов: используются канбан-доской
// (KanbanBoard/TaskColumn) для оптимистичного перестроения
// порядка столбцов, обоими бэкендами (SQLite-репозиторий и
// localStorage-адаптер) для валидации reorder и unit-тестами.
// Здесь нет ни DOM, ни хранилищ — модуль импортируется и
// main-процессом, и renderer'ом.
// ============================================================

/**
 * Переставляет элемент массива с позиции from на позицию to
 * (семантика arrayMove из @dnd-kit/sortable, реализована локально,
 * чтобы lib-модуль не тянул UI-зависимости в main-процесс).
 * @param array исходный массив (не мутируется)
 * @param from индекс перемещаемого элемента
 * @param to целевой индекс
 * @returns новый массив с переставленным элементом
 */
function arrayMove<T>(array: readonly T[], from: number, to: number): T[] {
  const next = [...array];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

/**
 * Переставляет столбец dragId на место столбца overId (итог drag &
 * drop столбцов). Если один из id неизвестен или id совпадают,
 * возвращается исходный массив (тот же ссылочный объект) —
 * компонент по этому факту пропускает сохранение порядка.
 * @param columns столбцы в текущем порядке
 * @param dragId id перетаскиваемого столбца
 * @param overId id столбца, над которым отпустили
 * @returns новый порядок либо исходная ссылка при no-op
 */
export function moveColumn<T extends { id: string }>(
  columns: T[],
  dragId: string,
  overId: string,
): T[] {
  const from = columns.findIndex((column) => column.id === dragId);
  const to = columns.findIndex((column) => column.id === overId);
  if (from === -1 || to === -1 || from === to) return columns;
  return arrayMove(columns, from, to);
}

/**
 * Извлекает id столбцов в текущем порядке — payload для
 * columns.reorder(orderedIds).
 * @param columns столбцы в новом порядке
 * @returns список id в том же порядке
 */
export function orderedIdsFrom(columns: { id: string }[]): string[] {
  return columns.map((column) => column.id);
}

/**
 * Проверяет список id для reorder: он обязан быть точной
 * перестановкой id ВСЕХ существующих столбцов (без пропусков,
 * лишних и дублей). Используется обоими бэкендами до записи
 * позиций, поэтому ошибка выбрасывается здесь, а не в каждом
 * хранилище по отдельности.
 * @param orderedIds id столбцов в новом порядке
 * @param existing все существующие столбцы
 * @throws Error при неполном списке, неизвестном id или дубле
 */
export function assertReorderIds(
  orderedIds: readonly string[],
  existing: readonly { id: string }[],
): void {
  const existingIds = new Set(existing.map((column) => column.id));
  // Разная длина = пропущен столбец или передан лишний id
  if (orderedIds.length !== existingIds.size) {
    throw new Error('Список столбцов для сортировки неполон');
  }
  const seen = new Set<string>();
  for (const id of orderedIds) {
    if (!existingIds.has(id)) throw new Error('Столбец не найден');
    if (seen.has(id)) throw new Error('Дубликат столбца в списке сортировки');
    seen.add(id);
  }
}
// ============================================================
// [END: Чистая логика порядка столбцов доски]
// ============================================================
