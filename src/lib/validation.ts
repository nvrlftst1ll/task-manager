// ============================================================
// [START: Чистая валидация задач и столбцов]
// Модуль изоморфен (без DOM и Node API): используется формами
// renderer-процесса, main-процессом (server-side проверка IPC)
// и localStorage-адаптером. Благодаря этому правила валидации
// едины во всех слоях и покрыты unit-тестами.
// ============================================================
import {
  COLUMN_COLORS,
  CUSTOM_THEME_COLOR_KEYS,
  CUSTOM_THEME_SLOT_KEYS,
  MAX_ATTACHMENT_SIZE,
  PRIORITIES,
  type ColumnBackgroundEffects,
  type ColumnColorValue,
  type CustomThemeColors,
  type Priority,
  type SurfaceEffects,
  type SurfaceGradient,
  type TaskInput,
} from '../types';
import { normalizeHexColor } from './color';

// ------------------------------------------------------------
// Константы ограничений
// ------------------------------------------------------------

export const MAX_TITLE_LENGTH = 200;
/** Лимит описания задачи (v1.31.0: 2000 → 10000); сверх лимита
 * форма автоматически переносит излишек в .txt-вложение. */
export const MAX_DESCRIPTION_LENGTH = 10000;
export const MAX_TAGS_COUNT = 10;
export const MAX_TAG_LENGTH = 24;
/** Максимальная длина идентификатора столбца (uuid и слаги). */
export const MAX_COLUMN_ID_LENGTH = 64;
/** Максимальная длина названия столбца доски. */
export const MAX_COLUMN_TITLE_LENGTH = 40;
/** Максимальная длина идентификатора владельца задачи (id профиля). */
export const MAX_OWNER_ID_LENGTH = 64;
/** Максимальная длина названия доски/папки досек (v1.25.0). */
export const MAX_BOARD_TITLE_LENGTH = 40;
/** Максимальная длина имени файла вложения (v1.25.0). */
export const MAX_ATTACHMENT_NAME_LENGTH = 200;
/** Максимальная длина MIME-типа вложения (v1.25.0). */
export const MAX_ATTACHMENT_MIME_LENGTH = 100;
/** Максимальная длина id вложения (uuid, v1.25.0). */
export const MAX_ATTACHMENT_ID_LENGTH = 64;
/** Максимальная длина идентификатора доски/папки (uuid, v1.25.0). */
export const MAX_BOARD_ID_LENGTH = 64;

// ------------------------------------------------------------
// Валидация формы (renderer)
// ------------------------------------------------------------

/** Значения полей формы задачи. */
export interface TaskFormValues {
  title: string;
  description: string;
  /** Значение <input type="datetime-local"> либо ''. */
  deadline: string;
  priority: Priority;
  tags: string[];
  /** Столбец доски (id из columnsStore). */
  columnId: string;
}

/** Ошибки формы: ключ = поле, 'form' = общая ошибка (например, от IPC). */
export interface FormErrors {
  title?: string;
  deadline?: string;
  tags?: string;
  columnId?: string;
  form?: string;
}

/**
 * Проверяет значения формы задачи.
 * @param values значения полей формы
 * @returns объект с ошибками; пустой объект = валидация пройдена
 */
export function validateTaskForm(values: TaskFormValues): FormErrors {
  const errors: FormErrors = {};

  const title = values.title.trim();
  if (title.length === 0) {
    errors.title = 'Укажите название задачи';
  } else if (title.length > MAX_TITLE_LENGTH) {
    errors.title = `Название: не больше ${MAX_TITLE_LENGTH} символов`;
  }

  if (values.description.length > MAX_DESCRIPTION_LENGTH) {
    // v1.31.0: форма переливает излишек в .txt-вложение до отправки —
    // ветка остаётся страховкой для программных вызовов
    errors.title = `Описание: не больше ${MAX_DESCRIPTION_LENGTH} символов`;
  }

  if (values.deadline !== '') {
    const ts = Date.parse(values.deadline);
    if (Number.isNaN(ts)) {
      errors.deadline = 'Некорректная дата дедлайна';
    } else if (ts < Date.now()) {
      errors.deadline = 'Дедлайн не может быть в прошлом';
    }
  }

  if (values.tags.length > MAX_TAGS_COUNT) {
    errors.tags = `Не больше ${MAX_TAGS_COUNT} тегов`;
  }

  if (typeof values.columnId !== 'string' || values.columnId.trim() === '') {
    errors.columnId = 'Укажите столбец';
  }

  return errors;
}

/**
 * Приводит значения формы к TaskInput для отправки в API.
 * @param values значения полей формы (columnId внутри values)
 */
export function toTaskInput(values: TaskFormValues): TaskInput {
  return {
    title: values.title.trim(),
    description: values.description.trim(),
    deadline: values.deadline === '' ? null : new Date(values.deadline).toISOString(),
    priority: values.priority,
    tags: [...values.tags],
    // пустой columnId невозможен после валидации формы, но дефолт
    // подстрахует прямой вызов (например, из тестов)
    columnId: values.columnId.trim() === '' ? 'todo' : values.columnId,
  };
}

/**
 * Проверяет идентификатор владельца задачи на границе API:
 * непустая строка длиной до 64 символов (id профиля или 'local').
 * @param value сырое значение из IPC/адаптера
 * @returns проверенный идентификатор
 * @throws Error с сообщением на русском
 */
export function assertOwnerId(value: unknown): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error('Некорректный владелец задачи');
  }
  if (value.length > MAX_OWNER_ID_LENGTH) {
    throw new Error(`Идентификатор владельца: не больше ${MAX_OWNER_ID_LENGTH} символов`);
  }
  return value;
}

// ------------------------------------------------------------
// Валидация столбцов (общая для репозитория и формы)
// ------------------------------------------------------------

/**
 * Проверяет заголовок столбца доски: непустой, 1..40 символов
 * после обрезки пробелов.
 * @param title сырое значение заголовка
 * @returns сообщение об ошибке либо null, если заголовок корректен
 */
export function validateColumnTitle(title: string): string | null {
  const trimmed = title.trim();
  if (trimmed.length === 0) {
    return 'Укажите название столбца';
  }
  if (trimmed.length > MAX_COLUMN_TITLE_LENGTH) {
    return `Название: не больше ${MAX_COLUMN_TITLE_LENGTH} символов`;
  }
  return null;
}

/**
 * Нормализует цвет столбца: именованный пресет проходит как есть;
 * валидный hex-текст (`#rgb`/`#rrggbb`, любой регистр, решётка
 * опциональна) нормализуется в нижний регистр `#rrggbb`;
 * прочее невалидное значение молча превращается в 'slate'
 * (как требует контракт репозитория при создании).
 * @param color сырое значение цвета
 * @returns именованный пресет либо канонический `#rrggbb`
 */
export function normalizeColumnColor(color: unknown): ColumnColorValue {
  if (typeof color === 'string' && (COLUMN_COLORS as readonly string[]).includes(color)) {
    // includes не сужает тип — пресет гарантирован проверкой
    return color as ColumnColorValue;
  }
  if (typeof color === 'string') {
    const hex = normalizeHexColor(color);
    if (hex !== null) return hex;
  }
  return 'slate';
}

/**
 * Проверяет, что заголовок уникален на доске без учёта регистра
 * (сравнение со всеми столбцами, кроме исключаемого).
 * @param title проверяемый заголовок (уже обрезанный)
 * @param columns текущие столбцы доски
 * @param excludeId id столбца, который не участвует в сравнении
 * @returns true, если дубликата нет
 */
export function isColumnTitleUnique(
  title: string,
  columns: ReadonlyArray<{ id: string; title: string }>,
  excludeId?: string,
): boolean {
  const key = title.trim().toLowerCase();
  return !columns.some(
    (column) => column.id !== excludeId && column.title.trim().toLowerCase() === key,
  );
}

// ------------------------------------------------------------
// Валидация API-входа (server-side, main + localStorage-адаптер)
// ------------------------------------------------------------

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Строгая проверка входных данных задачи на границе API.
 * Существование столбца с таким columnId здесь НЕ проверяется —
 * это делает репозиторий/адаптер, у которого есть список столбцов.
 * @param input произвольное значение, пришедшее по IPC/из адаптера
 * @returns проверенный TaskInput
 * @throws Error с человекочитаемым сообщением на русском
 */
export function assertTaskInput(input: unknown): TaskInput {
  if (!isRecord(input)) {
    throw new Error('Некорректные данные задачи');
  }

  const { title, description, deadline, priority, tags, columnId, boardId } = input;

  if (typeof title !== 'string' || title.trim().length === 0) {
    throw new Error('Укажите название задачи');
  }
  if (title.trim().length > MAX_TITLE_LENGTH) {
    throw new Error(`Название: не больше ${MAX_TITLE_LENGTH} символов`);
  }

  const desc = description ?? '';
  if (typeof desc !== 'string' || desc.length > MAX_DESCRIPTION_LENGTH) {
    throw new Error(`Описание: не больше ${MAX_DESCRIPTION_LENGTH} символов`);
  }

  if (deadline !== null && deadline !== undefined) {
    if (typeof deadline !== 'string' || Number.isNaN(Date.parse(deadline))) {
      throw new Error('Некорректная дата дедлайна');
    }
  }

  if (priority !== undefined && !PRIORITIES.includes(priority as Priority)) {
    throw new Error('Некорректный приоритет');
  }

  if (columnId !== undefined) {
    if (typeof columnId !== 'string' || columnId.trim().length === 0) {
      throw new Error('Некорректный столбец');
    }
    if (columnId.trim().length > MAX_COLUMN_ID_LENGTH) {
      throw new Error(`Идентификатор столбца: не больше ${MAX_COLUMN_ID_LENGTH} символов`);
    }
  }

  // Доска задачи (v1.25.0): опциональна — отсутствие означает
  // дефолтную доску владельца (подставляет бэкенд)
  if (boardId !== undefined && boardId !== null) {
    if (typeof boardId !== 'string' || boardId.trim().length === 0) {
      throw new Error('Некорректная доска задачи');
    }
    if (boardId.trim().length > MAX_BOARD_ID_LENGTH) {
      throw new Error(`Идентификатор доски: не больше ${MAX_BOARD_ID_LENGTH} символов`);
    }
  }

  let normalizedTags: string[] = [];
  if (tags !== undefined && tags !== null) {
    if (!Array.isArray(tags)) {
      throw new Error('Некорректный список тегов');
    }
    normalizedTags = normalizeTags(tags);
    if (normalizedTags.length > MAX_TAGS_COUNT) {
      throw new Error(`Не больше ${MAX_TAGS_COUNT} тегов`);
    }
  }

  return {
    title: title.trim(),
    description: desc.trim(),
    deadline:
      deadline === null || deadline === undefined
        ? null
        : new Date(deadline as string).toISOString(),
    priority: (priority as Priority) ?? 'medium',
    tags: normalizedTags,
    columnId: (columnId as string) ?? 'todo',
    ...(typeof boardId === 'string' && boardId.trim() !== '' ? { boardId: boardId.trim() } : {}),
  };
}

/**
 * Нормализует список тегов: обрезает пробелы, отбрасывает пустые
 * и слишком длинные, убирает дубликаты.
 * @param tags исходный массив строк
 */
export function normalizeTags(tags: unknown[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of tags) {
    if (typeof raw !== 'string') continue;
    const tag = raw.trim();
    if (tag.length === 0 || tag.length > MAX_TAG_LENGTH) continue;
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(tag);
  }
  return result;
}

// ------------------------------------------------------------
// Доски и папки досек (v1.25.0)
// ------------------------------------------------------------

/**
 * Проверяет название доски или папки: непустое, 1..40 символов
 * после обрезки пробелов (как заголовки столбцов).
 * @param title сырое название
 * @returns сообщение об ошибке либо null
 */
export function validateBoardTitle(title: string): string | null {
  const trimmed = title.trim();
  if (trimmed.length === 0) {
    return 'Укажите название';
  }
  if (trimmed.length > MAX_BOARD_TITLE_LENGTH) {
    return `Название: не больше ${MAX_BOARD_TITLE_LENGTH} символов`;
  }
  return null;
}

/**
 * Проверяет, что название доски уникально среди досок владельца без
 * учёта регистра (сравнение со всеми досками, кроме исключаемой).
 * @param title проверяемое название (уже обрезанное)
 * @param boards доски владельца
 * @param excludeId id доски, которая не участвует в сравнении
 */
export function isBoardTitleUnique(
  title: string,
  boards: ReadonlyArray<{ id: string; name: string }>,
  excludeId?: string,
): boolean {
  const key = title.trim().toLowerCase();
  return !boards.some((board) => board.id !== excludeId && board.name.trim().toLowerCase() === key);
}

/**
 * Строгая проверка входа вложения задачи на границе API (v1.25.0):
 * имя непустое до 200 символов, MIME до 100, данные — Uint8Array
 * не больше MAX_ATTACHMENT_SIZE байт; опциональный id — до 64.
 * @param value сырое значение из IPC/адаптера
 * @returns нормализованные данные { id?, name, mime, data }
 * @throws Error с человекочитаемым сообщением на русском
 */
export function assertAttachmentInput(value: unknown): {
  id?: string;
  name: string;
  mime: string;
  data: Uint8Array;
} {
  if (!isRecord(value)) {
    throw new Error('Некорректные данные вложения');
  }
  const name = typeof value.name === 'string' ? value.name.trim() : '';
  if (name.length === 0 || name.length > MAX_ATTACHMENT_NAME_LENGTH) {
    throw new Error(`Имя файла: от 1 до ${MAX_ATTACHMENT_NAME_LENGTH} символов`);
  }
  const mime = typeof value.mime === 'string' ? value.mime.trim() : '';
  if (mime.length === 0 || mime.length > MAX_ATTACHMENT_MIME_LENGTH) {
    throw new Error('Некорректный тип файла');
  }
  // ArrayBuffer и просмотровые массивы приходят по IPC как Uint8Array;
  // Buffer — подкласс Uint8Array, поэтому принимается тоже
  const data = value.data;
  if (!(data instanceof Uint8Array)) {
    throw new Error('Некорректные данные файла');
  }
  if (data.byteLength > MAX_ATTACHMENT_SIZE) {
    throw new Error(`Файл больше ${Math.floor(MAX_ATTACHMENT_SIZE / (1024 * 1024))} МБ`);
  }
  let id: string | undefined;
  if (value.id !== undefined && value.id !== null) {
    if (
      typeof value.id !== 'string' ||
      value.id.length === 0 ||
      value.id.length > MAX_ATTACHMENT_ID_LENGTH
    ) {
      throw new Error('Некорректный идентификатор вложения');
    }
    id = value.id;
  }
  return id === undefined ? { name, mime, data } : { id, name, mime, data };
}

// ------------------------------------------------------------
// Пользовательские темы оформления
// ------------------------------------------------------------

/** Максимальная длина имени пользовательской темы. */
export const MAX_CUSTOM_THEME_NAME_LENGTH = 40;
/** Максимальная длина id пользовательской темы (как у столбцов). */
export const MAX_CUSTOM_THEME_ID_LENGTH = 64;

/**
 * Проверяет имя пользовательской темы (для инлайн-ошибки формы):
 * непустое после обрезки и не длиннее лимита.
 * @param name сырое имя
 * @returns сообщение об ошибке либо null
 */
export function validateCustomThemeName(name: string): string | null {
  const trimmed = name.trim();
  if (trimmed.length === 0) {
    return 'Укажите название темы';
  }
  if (trimmed.length > MAX_CUSTOM_THEME_NAME_LENGTH) {
    return `Название: не больше ${MAX_CUSTOM_THEME_NAME_LENGTH} символов`;
  }
  return null;
}

/**
 * Проверяет, что имя темы уникально без учёта регистра (сравнение
 * со всеми темами, кроме исключаемой — редактируемой).
 * @param name проверяемое имя (уже обрезанное)
 * @param themes сохранённые темы
 * @param excludeId id редактируемой темы (не участвует в сравнении)
 * @returns true, если дубликата нет
 */
export function isCustomThemeNameUnique(
  name: string,
  themes: ReadonlyArray<{ id: string; name: string }>,
  excludeId?: string,
): boolean {
  const key = name.trim().toLowerCase();
  return !themes.some((theme) => theme.id !== excludeId && theme.name.trim().toLowerCase() === key);
}

/** Диапазон прозрачности фона поверхностей (столбцы/сайдбар), % (0 — полностью прозрачно). */
export const COLUMN_OPACITY_RANGE = { min: 0, max: 100 } as const;
/** Диапазон размытия фона поверхностей (backdrop-filter), px. */
export const COLUMN_BLUR_RANGE = { min: 0, max: 30 } as const;
/** Диапазон угла линейного градиента, °. */
export const GRADIENT_ANGLE_RANGE = { min: 0, max: 360 } as const;

/**
 * Мягкая нормализация эффектов фона поверхности (столбцы v1.19.0,
 * сайдбар v1.24.0): числа приводятся к целым и обрезаются по
 * диапазонам. Отсутствующее/структурно невалидное значение → null
 * (тема сохраняется без эффектов — обратная совместимость).
 * @param value сырое значение (из JSON хранилища или формы)
 */
export function normalizeSurfaceEffects(value: unknown): SurfaceEffects | null {
  if (!isRecord(value)) return null;
  const opacity = toIntInRange(value.opacity, COLUMN_OPACITY_RANGE);
  const blur = toIntInRange(value.blur, COLUMN_BLUR_RANGE);
  if (opacity === null || blur === null) return null;
  return { opacity, blur };
}

/** Прежнее имя для эффектов столбцов (v1.19.0) — синоним. */
export const normalizeColumnEffects = normalizeSurfaceEffects;

/**
 * Мягкая нормализация градиента поверхности: hex-цвет канонизируется,
 * угол — целое 0–360. Невалидное/отсутствующее → null.
 * @param value сырое значение
 */
export function normalizeSurfaceGradient(value: unknown): SurfaceGradient | null {
  if (!isRecord(value)) return null;
  const to = normalizeHexColor(value.to);
  const angle = toIntInRange(value.angle, GRADIENT_ANGLE_RANGE);
  if (to === null || angle === null) return null;
  return { to, angle };
}

/** Целое число в диапазоне (NaN/бесконечность → null). */
function toIntInRange(
  value: unknown,
  range: { readonly min: number; readonly max: number },
): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return Math.min(range.max, Math.max(range.min, Math.round(value)));
}

/**
 * Строгая проверка входа пользовательской темы на границе API
 * (server-side: репозитории и localStorage-адаптер). Все шесть
 * цветов обязаны быть валидными hex — нормализуются в канонический
 * `#rrggbb`; имя — непустая строка до 40 символов; необязательный
 * id — непустая строка до 64 символов. Опциональные эффекты
 * столбцов и градиенты (v1.19.0): если поле присутствует — оно
 * обязано нормализоваться (структура + диапазоны), иначе ошибка;
 * отсутствующее поле = настройка выключена.
 * @param value сырое значение (input.save)
 * @returns нормализованные данные { id?, name, colors, эффекты? }
 */
export function assertCustomThemeInput(value: unknown): {
  id?: string;
  name: string;
  colors: CustomThemeColors;
  columnEffects?: ColumnBackgroundEffects;
  appBgGradient?: SurfaceGradient;
  appBgEffects?: SurfaceEffects;
  columnGradient?: SurfaceGradient;
  sidebarEffects?: SurfaceEffects;
  sidebarGradient?: SurfaceGradient;
} {
  if (!isRecord(value)) {
    throw new Error('Некорректные данные темы');
  }
  const name = typeof value.name === 'string' ? value.name.trim() : '';
  const nameError = validateCustomThemeName(name);
  if (nameError !== null) {
    throw new Error(nameError);
  }

  let id: string | undefined;
  if (value.id !== undefined && value.id !== null) {
    if (
      typeof value.id !== 'string' ||
      value.id.length === 0 ||
      value.id.length > MAX_CUSTOM_THEME_ID_LENGTH
    ) {
      throw new Error('Некорректный id темы');
    }
    id = value.id;
  }

  if (!isRecord(value.colors)) {
    throw new Error('Некорректные цвета темы');
  }
  const colors = {} as CustomThemeColors;
  for (const key of CUSTOM_THEME_COLOR_KEYS) {
    const hex = normalizeHexColor(value.colors[key]);
    if (hex === null) {
      throw new Error('Некорректный цвет темы');
    }
    colors[key] = hex;
  }

  // v1.22.0: опциональные слоты тонкой настройки. null/undefined —
  // «Авто» (поле не пишется); любое другое значение обязано
  // нормализоваться в канонический hex — строгая граница API
  for (const key of CUSTOM_THEME_SLOT_KEYS) {
    const raw = value.colors[key];
    if (raw === undefined || raw === null) continue;
    const hex = normalizeHexColor(raw);
    if (hex === null) {
      throw new Error('Некорректный цвет темы');
    }
    colors[key] = hex;
  }

  // Эффекты столбцов: null/undefined — выключены; любое другое
  // значение обязано нормализоваться (строгая граница API)
  let columnEffects: ColumnBackgroundEffects | undefined;
  if (value.columnEffects !== undefined && value.columnEffects !== null) {
    const normalizedEffects = normalizeColumnEffects(value.columnEffects);
    if (normalizedEffects === null) {
      throw new Error('Некорректные эффекты столбцов');
    }
    columnEffects = normalizedEffects;
  }

  // Градиенты фона: каждый опционален, при наличии — строгая проверка
  let appBgGradient: SurfaceGradient | undefined;
  if (value.appBgGradient !== undefined && value.appBgGradient !== null) {
    const normalizedGradient = normalizeSurfaceGradient(value.appBgGradient);
    if (normalizedGradient === null) {
      throw new Error('Некорректный градиент фона');
    }
    appBgGradient = normalizedGradient;
  }

  // Эффекты фона приложения (v1.28.0): те же правила — поле
  // отсутствует = выключено, при наличии — строгая нормализация
  let appBgEffects: SurfaceEffects | undefined;
  if (value.appBgEffects !== undefined && value.appBgEffects !== null) {
    const normalizedEffects = normalizeSurfaceEffects(value.appBgEffects);
    if (normalizedEffects === null) {
      throw new Error('Некорректные эффекты фона');
    }
    appBgEffects = normalizedEffects;
  }

  let columnGradient: SurfaceGradient | undefined;
  if (value.columnGradient !== undefined && value.columnGradient !== null) {
    const normalizedGradient = normalizeSurfaceGradient(value.columnGradient);
    if (normalizedGradient === null) {
      throw new Error('Некорректный градиент столбцов');
    }
    columnGradient = normalizedGradient;
  }

  // Эффекты/градиент сайдбара (v1.24.0): те же правила — поле
  // отсутствует = выключено, при наличии — строгая нормализация
  let sidebarEffects: SurfaceEffects | undefined;
  if (value.sidebarEffects !== undefined && value.sidebarEffects !== null) {
    const normalizedEffects = normalizeSurfaceEffects(value.sidebarEffects);
    if (normalizedEffects === null) {
      throw new Error('Некорректные эффекты сайдбара');
    }
    sidebarEffects = normalizedEffects;
  }

  let sidebarGradient: SurfaceGradient | undefined;
  if (value.sidebarGradient !== undefined && value.sidebarGradient !== null) {
    const normalizedGradient = normalizeSurfaceGradient(value.sidebarGradient);
    if (normalizedGradient === null) {
      throw new Error('Некорректный градиент сайдбара');
    }
    sidebarGradient = normalizedGradient;
  }

  const result: {
    id?: string;
    name: string;
    colors: CustomThemeColors;
    columnEffects?: ColumnBackgroundEffects;
    appBgGradient?: SurfaceGradient;
    appBgEffects?: SurfaceEffects;
    columnGradient?: SurfaceGradient;
    sidebarEffects?: SurfaceEffects;
    sidebarGradient?: SurfaceGradient;
  } = { name, colors };
  if (id !== undefined) result.id = id;
  if (columnEffects !== undefined) result.columnEffects = columnEffects;
  if (appBgGradient !== undefined) result.appBgGradient = appBgGradient;
  if (appBgEffects !== undefined) result.appBgEffects = appBgEffects;
  if (columnGradient !== undefined) result.columnGradient = columnGradient;
  if (sidebarEffects !== undefined) result.sidebarEffects = sidebarEffects;
  if (sidebarGradient !== undefined) result.sidebarGradient = sidebarGradient;
  return result;
}
// ============================================================
// [END: Чистая валидация задач]
// ============================================================
