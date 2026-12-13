// ============================================================
// [START: Дерево папок сайдбара (v1.26.2)]
// Чистые функции над плоским списком папок: путь до папки
// (метки в меню и селектах при вложенности) и проверка «папка
// лежит внутри другой» — защита от переноса папки внутрь
// собственного потомка (циклов в дереве).
// ============================================================
import type { BoardFolder } from '../types';

/** Разделитель пути папки в подписях меню/селектов. */
const PATH_SEPARATOR = ' / ';

/**
 * Путь до папки от верхнего уровня: имена предков через « / »
 * («Работа / 2025 / Q1»). Используется в меню переноса доски и
 * селекте папки диалога создания доски, чтобы при вложенности
 * одноимённые папки разных уровней были различимы.
 * @param folders все папки владельца (плоский список)
 * @param folderId id папки
 */
export function folderPath(folders: BoardFolder[], folderId: string): string {
  const names: string[] = [];
  let current: string | null = folderId;
  for (let guard = 0; guard < 100 && current !== null; guard += 1) {
    const folder = folders.find((candidate) => candidate.id === current);
    if (!folder) break;
    names.unshift(folder.name);
    current = folder.parentId ?? null;
  }
  return names.length > 0 ? names.join(PATH_SEPARATOR) : '';
}

/**
 * Проверяет, лежит ли папка folderId внутри ancestorId (по цепочке
 * parentId вверх до корня); ancestorId === folderId не считается
 * вложенностью. Страховочный guard — от циклов в повреждённых данных.
 * @param folders все папки владельца
 * @param folderId проверяемая папка
 * @param ancestorId предполагаемый предок
 */
export function isFolderInside(
  folders: BoardFolder[],
  folderId: string,
  ancestorId: string,
): boolean {
  let current: string | null = folderId;
  for (let guard = 0; guard < 100 && current !== null; guard += 1) {
    if (current === ancestorId) return true;
    const folder = folders.find((candidate) => candidate.id === current);
    if (!folder) return false;
    current = folder.parentId ?? null;
  }
  return false;
}
// ============================================================
// [END: Дерево папок сайдбара]
// ============================================================
