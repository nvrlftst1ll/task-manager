// ============================================================
// [START: Чистая логика архива — группировка по тегам]
// Чистые функции без побочных эффектов: используются окном архива
// (ArchiveModal), секцией массовой архивации в меню «⋮» столбца
// (TaskColumn) и unit-тестами. Здесь нет ни DOM, ни хранилищ.
// ============================================================
import type { Language, Task } from '../types';

/** Группа архива: один тег (null = «Без тегов») и его задачи. */
export interface ArchivedTagGroup {
  /** Тег группы либо null для группы «Без тегов». */
  tag: string | null;
  /** Число задач в группе. */
  count: number;
  /** Задачи группы: по моменту архивации, новые сверху. */
  tasks: Task[];
}

/** Тег с числом задач (для пунктов секции массовой архивации в меню столбца). */
export interface TagCount {
  tag: string;
  count: number;
}

/**
 * Сравнивает архивные задачи для сортировки «новые выше»
 * (по archivedAt, при равенстве — по алфавиту названия).
 * @param a первая задача
 * @param b вторая задача
 */
function byArchivedAtDesc(a: Task, b: Task): number {
  const aTime = Date.parse(a.archivedAt ?? a.createdAt);
  const bTime = Date.parse(b.archivedAt ?? b.createdAt);
  if (aTime === bTime) return a.title.localeCompare(b.title, 'ru');
  return bTime - aTime;
}

/**
 * Группирует архивные задачи по схожим тегам. Задача с несколькими
 * тегами попадает в КАЖДУЮ свою группу — так в архиве находятся
 * «похожие» задачи. Строка поиска фильтрует по названию и тегам
 * (без учёта регистра). Группы сортируются: по числу задач по
 * убыванию, затем по алфавиту тега; группа «Без тегов» (tag = null)
 * — всегда последняя. Внутри группы задачи — по archivedAt, новые
 * сверху.
 * @param archived архивные задачи (как из tasks.listArchived)
 * @param query строка поиска по названию/тегам ('' = показать все)
 * @returns отсортированные группы архива
 */
export function groupArchivedByTags(archived: Task[], query: string): ArchivedTagGroup[] {
  const normalized = query.trim().toLowerCase();
  const matching =
    normalized === ''
      ? archived
      : archived.filter((task) => {
          const haystack = [task.title, ...task.tags].join(' ').toLowerCase();
          return haystack.includes(normalized);
        });

  const tagged = new Map<string, Task[]>();
  const untagged: Task[] = [];

  for (const task of matching) {
    if (task.tags.length === 0) {
      untagged.push(task);
      continue;
    }
    // Set страхует от теоретических дублей тега у одной задачи
    for (const tag of new Set(task.tags)) {
      const bucket = tagged.get(tag);
      if (bucket) bucket.push(task);
      else tagged.set(tag, [task]);
    }
  }

  const groups: ArchivedTagGroup[] = [...tagged.entries()]
    .map(([tag, tasks]) => ({
      tag,
      count: tasks.length,
      tasks: [...tasks].sort(byArchivedAtDesc),
    }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'ru'));

  if (untagged.length > 0) {
    groups.push({
      tag: null,
      count: untagged.length,
      tasks: [...untagged].sort(byArchivedAtDesc),
    });
  }

  return groups;
}

/**
 * Собирает теги задач с количеством задач по каждому тегу (для
 * пунктов секции «Архивировать выполненные» в меню столбца).
 * Теги отсортированы по алфавиту; повторы у одной задачи
 * не учитываются.
 * @param tasks исходный список задач (например, задачи столбца)
 */
export function collectTagCounts(tasks: Task[]): TagCount[] {
  const counts = new Map<string, number>();
  for (const task of tasks) {
    for (const tag of new Set(task.tags)) {
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => a.tag.localeCompare(b.tag, 'ru'));
}

/**
 * Русская плюрализация слова «задача»: 1 задача, 2 задачи, 5 задач.
 * @param n число задач
 * @returns слово в нужной форме
 */
function pluralTasksRu(n: number): string {
  const abs = Math.abs(n) % 100;
  const lastDigit = abs % 10;
  if (abs > 10 && abs < 20) return 'задач';
  if (lastDigit > 1 && lastDigit < 5) return 'задачи';
  if (lastDigit === 1) return 'задача';
  return 'задач';
}

/**
 * Английская плюрализация слова «task»: 1 task, 2 tasks.
 * @param n число задач
 * @returns слово в нужной форме
 */
export function pluralTasksEn(n: number): string {
  return Math.abs(n) === 1 ? 'task' : 'tasks';
}

/**
 * Плюрализация слова «задача» по языку интерфейса: русские формы
 * (1 задача, 2 задачи, 5 задач) либо английские (task/tasks).
 * @param n число задач
 * @param language язык интерфейса (по умолчанию «русский»)
 * @returns слово в нужной форме
 */
export function pluralizeTasks(n: number, language: Language = 'ru'): string {
  return language === 'en' ? pluralTasksEn(n) : pluralTasksRu(n);
}
// ============================================================
// [END: Чистая логика архива — группировка по тегам]
// ============================================================
