// ============================================================
// [START: Черновик незакрытой формы задачи (v1.34.0)]
// Чистая логика автосохранения черновика: форма СОЗДАНИЯ задачи,
// закрытая без сабмита (Esc, клик мимо окна, крестик — «случайные»
// пути по репорту пользователя), не теряет введённое — задача
// сохраняется автоматически с тегом «черновик»/«draft». Хелперы
// не знают о DOM/сторе (прецедент lib/fab.ts): значения формы
// приходят параметрами, поэтому покрываются unit-тестами и
// фаззингом. Гарантия прохождения серверной валидации
// (assertTaskInput): непустое название ≤ MAX_TITLE_LENGTH
// (fallback-подстановка + обрезка), валидная дата (мусор
// отбрасывается — toTaskInput кидал бы RangeError), теги
// ≤ MAX_TAGS_COUNT с case-insensitive дедупликацией (зеркало
// normalizeTags).
// ============================================================
import { MAX_TAGS_COUNT, MAX_TITLE_LENGTH, type TaskFormValues } from './validation';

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
// ============================================================
// [END: Черновик незакрытой формы задачи]
// ============================================================
