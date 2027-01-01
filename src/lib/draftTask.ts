// ============================================================
// [START: Защита ввода формы задачи от потери (v1.34.0–v1.35.0)]
// Чистая логика двух механизмов:
//  1. Черновик (v1.34.0): форма СОЗДАНИЯ задачи, закрытая без
//     сабмита (Esc, клик мимо окна, крестик — «случайные» пути по
//     репорту пользователя), не теряет введённое — задача
//     сохраняется автоматически с тегом «черновик»/«draft».
//  2. Несохранённые правки (v1.35.0): форма РЕДАКТИРОВАНИЯ с
//     изменёнными полями при «случайном» закрытии спрашивает
//     диалогом — автоприменение правок опасно (полусделанные
//     изменения перезаписали бы исходные данные), поэтому
//     ничего не теряется и не применяется без явного выбора
//     (hasUnsavedEdits — детект).
// Хелперы не знают о DOM/сторе (прецедент lib/fab.ts): значения
// формы приходят параметрами, поэтому покрываются unit-тестами и
// фаззингом. Гарантия прохождения серверной валидации
// (assertTaskInput): непустое название ≤ MAX_TITLE_LENGTH
// (fallback-подстановка + обрезка), валидная дата (мусор
// отбрасывается — toTaskInput кидал бы RangeError), теги
// ≤ MAX_TAGS_COUNT с case-insensitive дедупликацией (зеркало
// normalizeTags).
// ============================================================
import type { Task } from '../types';
import { isoToLocalInput } from './format';
import {
  MAX_DESCRIPTION_LENGTH,
  MAX_TAGS_COUNT,
  MAX_TITLE_LENGTH,
  type TaskFormValues,
} from './validation';

/**
 * Есть ли в форме контент, ради которого стоит сохранять черновик:
 * непустое название, непустое описание или хотя бы одно вложение
 * (файл-продолжение описания тоже попадает сюда — он в pending).
 * Пустую форму закрываем без следов.
 * @param title поле «Название» (сырое, с пробелами)
 * @param description поле «Описание» (обрезано лимитом формы)
 * @param pendingCount число несохранённых вложений формы
 */
export function hasDraftContent(title: string, description: string, pendingCount: number): boolean {
  return title.trim() !== '' || description.trim() !== '' || pendingCount > 0;
}

/**
 * Название для черновика: введённое (с обрезкой пробелов), а при
 * пустом/пробельном поле — fallback («Черновик»). Сверхдлинное
 * название обрезается до серверного лимита — черновик обязан
 * пройти assertTaskInput в отличие от формы, подсвечивающей ошибку.
 * @param title поле «Название» (сырое)
 * @param fallback локализованная подстановка для пустого названия
 */
export function draftTitle(title: string, fallback: string): string {
  const trimmed = title.trim();
  if (trimmed === '') return fallback;
  return trimmed.length > MAX_TITLE_LENGTH ? trimmed.slice(0, MAX_TITLE_LENGTH) : trimmed;
}

/**
 * Добавляет тег черновика к пользовательским: без дублей
 * (case-insensitive — «Черновик» и «черновик» один тег, зеркало
 * серверной normalizeTags) и без превышения лимита — если все
 * 10 мест заняты пользовательскими тегами, задача сохраняется
 * без тега черновика (пользовательские теги не вытесняем).
 * @param tags теги, введённые в форме
 * @param draftTag локализованный тег черновика («черновик»/«draft»)
 * @param max лимит тегов (по умолчанию серверный MAX_TAGS_COUNT)
 */
export function withDraftTag(
  tags: ReadonlyArray<string>,
  draftTag: string,
  max = MAX_TAGS_COUNT,
): string[] {
  const lower = draftTag.toLowerCase();
  if (tags.some((tag) => tag.toLowerCase() === lower)) return [...tags];
  if (tags.length >= max) return [...tags];
  return [...tags, draftTag];
}

/**
 * Дедлайн для черновика: поле datetime-local либо пустое, либо
 * валидное; мусорное значение (программная вставка/легаси) не
 * пройдёт new Date(...).toISOString() в toTaskInput (RangeError) —
 * заменяем пустой строкой (→ null в TaskInput). ПРОШЛЫЕ дедлайны
 * сервер допускает (проверяет только формат) — введённое
 * сохраняем как есть, черновик не должен терять данные.
 * @param deadline значение поля дедлайна формы
 */
export function draftDeadline(deadline: string): string {
  if (deadline.trim() === '') return '';
  return Number.isNaN(Date.parse(deadline)) ? '' : deadline;
}

/**
 * Собирает значения формы в значения черновика: подстановка
 * названия, дедуплицированный тег и проверенный дедлайн.
 * @param values текущие значения формы
 * @param draftTag локализованный тег черновика
 * @param fallbackTitle локализованная подстановка названия
 */
export function toDraftValues(
  values: TaskFormValues,
  draftTag: string,
  fallbackTitle: string,
): TaskFormValues {
  return {
    ...values,
    title: draftTitle(values.title, fallbackTitle),
    deadline: draftDeadline(values.deadline),
    tags: withDraftTag(values.tags, draftTag),
  };
}

// ------------------------------------------------------------
// Несохранённые правки формы редактирования (v1.35.0)
// ------------------------------------------------------------

/** Минимальный «идентификатор» вложения для детекта правок. */
export interface AttachmentLike {
  id: string;
}

/**
 * Есть ли в форме редактирования несохранённые правки задачи:
 * отличие любого поля от сохранённой задачи либо изменения
 * вложений. Сравнение с нормализацией сохранения (toTaskInput
 * тримит название/описание) — правка из одних пробелов не
 * считается изменением: сохранение ничего бы не поменяло.
 * Легаси-перелив (v1.31.0): при открытии задачи с описанием
 * длиннее лимита форма автоматически обрезает поле и переносит
 * излишек в файл-продолжение — это трансформация ПРЕДСТАВЛЕНИЯ,
 * а не правка пользователя: описание сравнивается с обрезанным
 * до лимита хранимым текстом, а файл-продолжение (spillId)
 * исключается из «пользовательских» pending-вложений.
 * @param values текущие значения формы
 * @param task сохранённая задача (источник значений формы)
 * @param pending несохранённые вложения формы
 * @param spillId id файла-продолжения (легаси-перелив), исключается
 * @param removedCount число вычеркнутых сохранённых вложений
 */
export function hasUnsavedEdits(
  values: TaskFormValues,
  task: Task,
  pending: ReadonlyArray<AttachmentLike>,
  spillId: string | null,
  removedCount: number,
): boolean {
  // Название: сохранение тримит — сравниваем тримнутые
  if (values.title.trim() !== task.title.trim()) return true;

  // Описание: хранимое тримнуто сервером; легаси-длинное
  // сравнивается с обрезком до лимита (форма показывает обрезок)
  const storedDescription =
    task.description.length > MAX_DESCRIPTION_LENGTH
      ? task.description.slice(0, MAX_DESCRIPTION_LENGTH)
      : task.description;
  if (values.description.trim() !== storedDescription.trim()) return true;

  // Дедлайн: форма живёт в формате datetime-local — сравнение
  // через тот же конвертер, что инициализировал поле
  if (values.deadline !== isoToLocalInput(task.deadline)) return true;

  if (values.priority !== task.priority) return true;

  // Теги: сравнение с учётом порядка (порядок сохраняется)
  if (
    values.tags.length !== task.tags.length ||
    values.tags.some((tag, index) => tag !== task.tags[index])
  ) {
    return true;
  }

  if (values.columnId !== task.columnId) return true;

  // Вложения: добавленные пользователем файлы (кроме
  // файла-продолжения) и вычеркнутые сохранённые
  if (pending.some((attachment) => attachment.id !== spillId)) return true;
  if (removedCount > 0) return true;

  return false;
}
// ============================================================
// [END: Защита ввода формы задачи от потери]
// ============================================================
