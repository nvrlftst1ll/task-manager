// ============================================================
// [START: localStorage-адаптер — фолбэк для браузерной разработки]
// Реализует тот же контракт TaskApi, что и preload-мост Electron,
// поэтому приложение целиком запускается в обычном браузере
// (`npm run dev:renderer`). Хранилище внедряется снаружи —
// в unit-тестах подставляется Map-заглушка.
// Задачи изолированы по владельцу (ownerId): список и архив
// фильтруются, мутации чужих задач невозможны. Демо-данные
// (ensureSeed) генерируются отдельно для каждого владельца.
// Корзина (v1.37.0) — зеркало TrashRepository SQLite: мягкое
// удаление (deletedAt), restore/purge/empty и чистка истёкших
// по сроку хранения из настроек.
// ============================================================
import {
  COLOR_PROFILES,
  CUSTOM_THEME_COLOR_KEYS,
  CUSTOM_THEME_SLOT_KEYS,
  DEFAULT_BOARD_NAME,
  DEFAULT_COLUMNS,
  DEFAULT_SETTINGS,
  FONT_FAMILIES,
  LANGUAGES,
  TAG_COLORS,
  BLUR_SHAPES,
  TRASH_RETENTIONS,
  type Board,
  type BlurShape,
  type BoardColumn,
  type BoardFolder,
  type ColorProfile,
  type ColumnColorValue,
  type ColumnInput,
  type CustomTheme,
  type CustomThemeInput,
  type ExportFormat,
  MAX_ATTACHMENT_SIZE,
  type FontFamily,
  type Language,
  type Settings,
  type TagColorValue,
  type Task,
  type TaskApi,
  type TaskAttachment,
  type TaskAttachmentInput,
  type TaskInput,
  type ThemeMode,
  type TrashEntry,
  type TrashRetention,
} from '../types';
import {
  assertAttachmentInput,
  assertCustomThemeInput,
  assertOwnerId,
  assertTaskInput,
  isBoardTitleUnique,
  isColumnTitleUnique,
  MAX_CUSTOM_THEME_ID_LENGTH,
  MAX_TAG_LENGTH,
  normalizeColumnColor,
  normalizeColumnEffects,
  normalizeSurfaceEffects,
  normalizeSurfaceGradient,
  validateBoardTitle,
  validateColumnTitle,
} from './validation';
import { isValidColumnColorValue, isValidTagColorValue, normalizeHexColor } from './color';
import { assertReorderIds } from './columns';
import { buildBoardExportEntries, buildTaskExportEntries, sanitizeFileName } from './taskExport';
import { buildZip } from './zip';
import { trashRetentionMs, uniqueRestoredName } from './trash';

export type { TaskApi };

/** Минимальный контракт хранилища (достаточно для адаптера). */
export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const TASKS_KEY = 'tm:tasks';
const COLUMNS_KEY = 'tm:columns';
/* v1.42.0: столбцы в разрезе досок — Record boardId → столбцы.
   Ключ COLUMNS_KEY — прежний общий набор: мигрируется в map
   при первом обращении (см. readColumnsByBoard) и удаляется */
const COLUMNS_BY_BOARD_KEY = 'tm:columns-by-board';
const SETTINGS_KEY = 'tm:settings';
/**
 * Цвета тегов: Record<ownerId, Record<тег, TagColorValue>> — изоляция
 * по владельцу, как у задач. Хранятся только явные override'ы
 * (именованные пресеты и кастомные `#rrggbb`).
 */
const TAG_COLORS_KEY = 'tm:tag-colors';
/** Пользовательские темы: массив CustomTheme (глобальны, как настройки). */
const CUSTOM_THEMES_KEY = 'tm:custom-themes';
/** Доски и папки досек (v1.25.0): изолированы по владельцу, как задачи. */
const BOARDS_KEY = 'tm:boards';
const BOARD_FOLDERS_KEY = 'tm:board-folders';
/**
 * Вложения задач (v1.25.0): массив записей с data в base64 — в браузере
 * нет BLOB-хранилища; квота localStorage ~5 МБ осозна́нно принята
 * (фолбэк существует для разработки, прод-режим живёт в SQLite).
 */
const ATTACHMENTS_KEY = 'tm:attachments';
/** Старый флаг сида (до профилей) — валиден только для владельца 'local'. */
const SEED_FLAG_KEY = 'tm:seeded';
/** Префикс флага сида конкретного владельца: tm:seeded:<ownerId>. */
const SEED_OWNER_PREFIX = 'tm:seeded:';

const THEME_MODES: readonly ThemeMode[] = ['light', 'dark', 'system'];
const COLOR_PROFILE_VALUES: readonly ColorProfile[] = COLOR_PROFILES;
const FONT_FAMILY_VALUES: readonly FontFamily[] = FONT_FAMILIES;
const THRESHOLDS: readonly number[] = [1, 6, 12, 24];

/**
 * Задача «как она могла быть записана раньше»: до динамических
 * столбцов вместо columnId использовалось поле status, до архива
 * не существовало полей archived/archivedAt, до локальной
 * авторизации — поля ownerId.
 */
interface LegacyTaskRecord {
  columnId?: string;
  status?: string;
  archived?: unknown;
  archivedAt?: unknown;
  deletedAt?: unknown;
  ownerId?: string;
  [key: string]: unknown;
}

/** Генерирует id с фолбэком для окружений без crypto.randomUUID. */
function makeId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

/**
 * Кодирует байты в base64 без Node API: частями по 0x8000 (лимит
 * String.fromCharCode на разыменованный массив в V8).
 * @param bytes произвольные байты
 */
function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunk) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunk));
  }
  return btoa(binary);
}

/** Декодирует base64 в байты (парная к bytesToBase64). */
function base64ToBytes(encoded: string): Uint8Array {
  const binary = atob(encoded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Запись вложения в хранилище: метаданные + данные в base64. */
interface StoredAttachment {
  id: string;
  taskId: string;
  name: string;
  mime: string;
  size: number;
  createdAt: string;
  /** Данные вложения в base64. */
  data: string;
}

/**
 * Ключ флага сида для владельца.
 * @param ownerId идентификатор владельца
 */
function seedFlagKey(ownerId: string): string {
  return SEED_OWNER_PREFIX + ownerId;
}

/**
 * Строит полный BoardColumn из дефолтного описания.
 * @param def дефолтное описание столбца
 * @param createdAt дата создания (единая на весь сид)
 */
function defaultColumnToDate(
  def: (typeof DEFAULT_COLUMNS)[number],
  createdAt: string,
): BoardColumn {
  return {
    id: def.id,
    title: def.title,
    position: def.position,
    color: def.color,
    isDone: def.isDone,
    createdAt,
  };
}

/** Адаптер TaskApi поверх Web Storage. */
export class LocalStorageApi implements TaskApi {
  readonly platform = 'browser';

  /** Владелец, заявленный последним session.setOwner (null = 'local'). */
  private declaredOwnerId: string | null = null;

  constructor(private readonly storage: StorageLike) {}

  /**
   * Идентификатор владельца, заявленный через session.setOwner.
   * В браузерном фолбэке наблюдателя уведомлений нет — значение
   * хранится для симметрии с main-процессом и диагностики.
   */
  get currentOwnerId(): string {
    return this.declaredOwnerId ?? 'local';
  }

  private readTasks(): Task[] {
    try {
      const raw = this.storage.getItem(TASKS_KEY);
      const parsed: unknown = raw ? JSON.parse(raw) : null;
      if (!Array.isArray(parsed)) return [];
      // Миграция старых записей: columnId ?? status ?? 'todo';
      // archived ?? false — записи до появления архива «на доске»;
      // ownerId ?? 'local' — записи до появления авторизации;
      // deletedAt ?? null — записи до появления корзины (v1.37.0)
      return parsed.map((entry) => {
        const legacy = (entry ?? {}) as LegacyTaskRecord;
        return {
          ...legacy,
          columnId: legacy.columnId ?? legacy.status ?? 'todo',
          archived: legacy.archived === true,
          archivedAt: typeof legacy.archivedAt === 'string' ? legacy.archivedAt : null,
          deletedAt: typeof legacy.deletedAt === 'string' ? legacy.deletedAt : null,
          ownerId:
            typeof legacy.ownerId === 'string' && legacy.ownerId !== '' ? legacy.ownerId : 'local',
        } as Task;
      });
    } catch (error) {
      console.error('[localStorage-api] не удалось прочитать задачи:', error);
      return [];
    }
  }

  private writeTasks(tasks: Task[]): void {
    this.storage.setItem(TASKS_KEY, JSON.stringify(tasks));
  }

  /**
   * Столбцы всех досок: Record boardId → столбцы (v1.42.0). При
   * первом обращении мигрирует прежний общий набор (tm:columns):
   * каждая доска получает клон с fresh-идентификаторами, задачи
   * доски перемапливаются старый id → новый; пустой источник (новое
   * хранилище без столбцов) клонирует дефолтный набор — так базы
   * времён статусов ('todo'/'in_progress'/'done' в columnId)
   * получают честные столбцы. Осиротевшие задачи (без boardId)
   * не трогаются: их подложит ensureDefaultBoard при первом
   * boards.list с перемапом дефолтных id.
   */
  private readColumnsByBoard(): Record<string, BoardColumn[]> {
    const raw = this.storage.getItem(COLUMNS_BY_BOARD_KEY);
    if (raw !== null) {
      try {
        const parsed: unknown = JSON.parse(raw);
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
          ? (parsed as Record<string, BoardColumn[]>)
          : {};
      } catch (error) {
        console.error('[localStorage-api] не удалось прочитать столбцы:', error);
        return {};
      }
    }
    // Миграция с общего ключа (или свежий старт)
    const legacyRaw = this.storage.getItem(COLUMNS_KEY);
    let legacy: BoardColumn[] = [];
    if (legacyRaw !== null) {
      try {
        const parsed: unknown = JSON.parse(legacyRaw);
        legacy = Array.isArray(parsed) ? (parsed as BoardColumn[]) : [];
      } catch (error) {
        console.error('[localStorage-api] не удалось прочитать прежние столбцы:', error);
      }
    }
    const source: BoardColumn[] =
      legacy.length > 0
        ? legacy
        : DEFAULT_COLUMNS.map((def) => defaultColumnToDate(def, new Date(0).toISOString()));
    const createdAt = new Date(0).toISOString();
    const map: Record<string, BoardColumn[]> = {};
    const remaps: Array<{ boardId: string; from: string; to: string }> = [];
    for (const board of this.readBoards()) {
      map[board.id] = source.map((column) => {
        const fresh: BoardColumn = { ...column, id: makeId(), createdAt };
        remaps.push({ boardId: board.id, from: column.id, to: fresh.id });
        return fresh;
      });
    }
    // Перемап задач: только пары «доска + старый id»
    if (remaps.length > 0) {
      const pairKey = (boardId: string, columnId: string) => `${boardId}\u0000${columnId}`;
      const remapByPair = new Map(remaps.map((r) => [pairKey(r.boardId, r.from), r.to]));
      const tasks = this.readTasks();
      let mutated = false;
      const remapped = tasks.map((task) => {
        const to = remapByPair.get(pairKey(task.boardId ?? '', task.columnId));
        if (to === undefined) return task;
        mutated = true;
        return { ...task, columnId: to };
      });
      if (mutated) this.writeTasks(remapped);
    }
    this.storage.setItem(COLUMNS_BY_BOARD_KEY, JSON.stringify(map));
    this.storage.removeItem(COLUMNS_KEY);
    return map;
  }

  private writeColumnsByBoard(map: Record<string, BoardColumn[]>): void {
    this.storage.setItem(COLUMNS_BY_BOARD_KEY, JSON.stringify(map));
  }

  /** Столбцы одной доски (отсортированные). */
  private readBoardColumns(boardId: string): BoardColumn[] {
    return (this.readColumnsByBoard()[boardId] ?? [])
      .map((column) => ({ ...column, color: normalizeColumnColor(column.color) }))
      .sort((a, b) => a.position - b.position);
  }

  /** Записывает столбцы одной доски, не трогая остальные. */
  private writeBoardColumns(boardId: string, columns: BoardColumn[]): void {
    const map = this.readColumnsByBoard();
    map[boardId] = columns;
    this.writeColumnsByBoard(map);
  }

  /**
   * Засеивает дефолтный набор столбцов НОВОЙ доске (v1.42.0) —
   * fresh-идентификаторы, is_done у третьего. Зеркалит
   * seedBoardColumns репозитория.
   */
  private seedColumnsForBoard(boardId: string): void {
    const createdAt = new Date().toISOString();
    this.writeBoardColumns(
      boardId,
      DEFAULT_COLUMNS.map((def) => ({
        id: makeId(),
        title: def.title,
        position: def.position,
        color: def.color,
        isDone: def.isDone,
        createdAt,
      })),
    );
  }

  /**
   * Читает цвета тегов всех владельцев (Record ownerId → тег → цвет).
   * Повреждённая запись/невалидный цвет тихо пропускаются — такой
   * тег остаётся с детерминированным дефолтным цветом (зеркалит
   * санитизацию read() репозитория тегов). Валидный hex
   * нормализуется (нижний регистр `#rrggbb`).
   */
  private readTagColors(): Record<string, Record<string, TagColorValue>> {
    try {
      const raw = this.storage.getItem(TAG_COLORS_KEY);
      const parsed: unknown = raw ? JSON.parse(raw) : null;
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};
      const result: Record<string, Record<string, TagColorValue>> = {};
      for (const [ownerId, colors] of Object.entries(parsed as Record<string, unknown>)) {
        if (typeof colors !== 'object' || colors === null || Array.isArray(colors)) continue;
        const sanitized: Record<string, TagColorValue> = {};
        for (const [tag, color] of Object.entries(colors)) {
          if ((TAG_COLORS as readonly string[]).includes(color as string)) {
            sanitized[tag] = color as TagColorValue;
          } else {
            const hex = normalizeHexColor(color as string);
            if (hex !== null) sanitized[tag] = hex;
          }
        }
        result[ownerId] = sanitized;
      }
      return result;
    } catch (error) {
      console.error('[localStorage-api] не удалось прочитать цвета тегов:', error);
      return {};
    }
  }

  /** Записывает карту цветов тегов всех владельцев целиком. */
  private writeTagColors(all: Record<string, Record<string, TagColorValue>>): void {
    this.storage.setItem(TAG_COLORS_KEY, JSON.stringify(all));
  }

  /**
   * Читает пользовательские темы. Повреждённые записи (невалидный
   * hex, не-объект, битый JSON — «руками» в хранилище) тихо
   * пропускаются, как rowToCustomTheme репозитория. Порядок
   * сохраняется как записан (новые сверху).
   */
  private readCustomThemes(): CustomTheme[] {
    try {
      const raw = this.storage.getItem(CUSTOM_THEMES_KEY);
      const parsed: unknown = raw ? JSON.parse(raw) : null;
      if (!Array.isArray(parsed)) return [];
      const result: CustomTheme[] = [];
      for (const entry of parsed) {
        if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) continue;
        const record = entry as Record<string, unknown>;
        if (typeof record.id !== 'string' || record.id.length === 0) continue;
        if (typeof record.name !== 'string' || typeof record.createdAt !== 'string') continue;
        const colorsRecord = record.colors;
        if (typeof colorsRecord !== 'object' || colorsRecord === null) continue;
        const colors = {} as CustomTheme['colors'];
        let valid = true;
        for (const key of CUSTOM_THEME_COLOR_KEYS) {
          const hex = normalizeHexColor((colorsRecord as Record<string, unknown>)[key]);
          if (hex === null) {
            valid = false;
            break;
          }
          colors[key] = hex;
        }
        if (valid) {
          // v1.22.0: опциональные слоты тонкой настройки — мягкая
          // нормализация (как у эффектов): повреждённое поле тихо
          // отбрасывается, слот остаётся в «Авто»
          for (const slotKey of CUSTOM_THEME_SLOT_KEYS) {
            const hex = normalizeHexColor((colorsRecord as Record<string, unknown>)[slotKey]);
            if (hex !== null) colors[slotKey] = hex;
          }
          // Эффекты/градиенты (v1.19.0): мягкая нормализация —
          // повреждённое поле тихо отбрасывается, тема грузится
          // как созданная до v1.19.0 (без эффектов)
          const theme: CustomTheme = {
            id: record.id,
            name: record.name,
            colors,
            createdAt: record.createdAt,
          };
          const columnEffects = normalizeColumnEffects(record.columnEffects);
          const appBgGradient = normalizeSurfaceGradient(record.appBgGradient);
          const appBgEffects = normalizeSurfaceEffects(record.appBgEffects);
          const columnGradient = normalizeSurfaceGradient(record.columnGradient);
          const sidebarEffects = normalizeSurfaceEffects(record.sidebarEffects);
          const sidebarGradient = normalizeSurfaceGradient(record.sidebarGradient);
          if (columnEffects !== null) theme.columnEffects = columnEffects;
          if (appBgGradient !== null) theme.appBgGradient = appBgGradient;
          if (appBgEffects !== null) theme.appBgEffects = appBgEffects;
          if (columnGradient !== null) theme.columnGradient = columnGradient;
          if (sidebarEffects !== null) theme.sidebarEffects = sidebarEffects;
          if (sidebarGradient !== null) theme.sidebarGradient = sidebarGradient;
          result.push(theme);
        }
      }
      return result;
    } catch (error) {
      console.error('[localStorage-api] не удалось прочитать темы:', error);
      return [];
    }
  }

  /** Записывает список пользовательских тем целиком. */
  private writeCustomThemes(themes: CustomTheme[]): void {
    this.storage.setItem(CUSTOM_THEMES_KEY, JSON.stringify(themes));
  }

  private readSettings(): Settings {
    try {
      const raw = this.storage.getItem(SETTINGS_KEY);
      const parsed = raw ? (JSON.parse(raw) as Partial<Settings>) : {};
      // Санитизация языка и профиля зеркалит read() репозитория:
      // невалидное сохранённое значение тихо заменяется дефолтом
      const storedLanguage = typeof parsed.language === 'string' ? parsed.language : '';
      const language: Language = (LANGUAGES as readonly string[]).includes(storedLanguage)
        ? (storedLanguage as Language)
        : DEFAULT_SETTINGS.language;
      const storedProfile = typeof parsed.colorProfile === 'string' ? parsed.colorProfile : '';
      const colorProfile: ColorProfile = (COLOR_PROFILE_VALUES as readonly string[]).includes(
        storedProfile,
      )
        ? (storedProfile as ColorProfile)
        : DEFAULT_SETTINGS.colorProfile;
      // Санитизация шрифта — как в read() репозитория
      const storedFont = typeof parsed.fontFamily === 'string' ? parsed.fontFamily : '';
      const fontFamily: FontFamily = (FONT_FAMILY_VALUES as readonly string[]).includes(storedFont)
        ? (storedFont as FontFamily)
        : DEFAULT_SETTINGS.fontFamily;
      // v1.30.1: форма размытия фона — санитизация зеркалит read()
      // репозитория: невалидное сохранённое → дефолт 'compat'
      const storedBlurShape = typeof parsed.blurShape === 'string' ? parsed.blurShape : '';
      const blurShape: BlurShape = (BLUR_SHAPES as readonly string[]).includes(storedBlurShape)
        ? (storedBlurShape as BlurShape)
        : DEFAULT_SETTINGS.blurShape;
      // v1.37.0: срок хранения корзины — санитизация зеркалит read()
      // репозитория: невалидное сохранённое → дефолт 30 дней
      const storedTrashRetention =
        typeof parsed.trashRetention === 'string' ? parsed.trashRetention : '';
      const trashRetention: TrashRetention = (TRASH_RETENTIONS as readonly string[]).includes(
        storedTrashRetention,
      )
        ? (storedTrashRetention as TrashRetention)
        : DEFAULT_SETTINGS.trashRetention;
      // Санитизация активной темы: только id существующей темы,
      // иначе null (зеркалит readActiveCustomThemeId репозитория)
      const storedCustomThemeId =
        typeof parsed.activeCustomThemeId === 'string' ? parsed.activeCustomThemeId : null;
      const activeCustomThemeId =
        storedCustomThemeId !== null &&
        storedCustomThemeId.length > 0 &&
        this.readCustomThemes().some((theme) => theme.id === storedCustomThemeId)
          ? storedCustomThemeId
          : null;
      return {
        ...DEFAULT_SETTINGS,
        ...parsed,
        language,
        colorProfile,
        fontFamily,
        blurShape,
        activeCustomThemeId,
        trashRetention,
      };
    } catch (error) {
      console.error('[localStorage-api] не удалось прочитать настройки:', error);
      return { ...DEFAULT_SETTINGS };
    }
  }

  /**
   * Гарантирует, что столбец с таким id существует (адресные
   * операции: массовая архивация столбца).
   * @param columnId проверяемый идентификатор столбца
   */
  private assertColumnExists(columnId: string): void {
    const map = this.readColumnsByBoard();
    const found = Object.values(map).some((columns) =>
      columns.some((column) => column.id === columnId),
    );
    if (!found) throw new Error('Столбец не найден');
  }

  /**
   * Гарантирует, что столбец принадлежит ДОСКЕ задачи (v1.42.0):
   * id столбцов глобально уникальны, но изоляция досок требует,
   * чтобы задача стояла в столбце своей доски (зеркалит
   * assertColumnOnBoard репозитория).
   * @param columnId идентификатор столбца
   * @param boardId доска задачи
   */
  private assertColumnOnBoard(columnId: string, boardId: string): void {
    if (!(this.readColumnsByBoard()[boardId] ?? []).some((column) => column.id === columnId)) {
      throw new Error('Столбец не найден');
    }
  }

  /**
   * Валидирует и обрезает заголовок столбца, проверяя уникальность
   * без учёта регистра (исключая столбец excludeId).
   * @param rawTitle сырое значение заголовка
   * @param excludeId id столбца, который не участвует в сравнении
   * @returns обрезанный заголовок
   * @throws Error при пустом/длинном/дублирующемся заголовке
   */
  /**
   * Валидирует заголовок столбца с уникальностью в пределах ДОСКИ
   * (v1.42.0): на разных досках одинаковые названия допустимы.
   * @param rawTitle сырое значение
   * @param boardId доска уникальности ('' — без скоупа, только формат)
   * @param excludeId id столбца, не участвующего в сравнении
   */
  private assertColumnTitle(rawTitle: unknown, boardId: string, excludeId?: string): string {
    if (typeof rawTitle !== 'string') {
      throw new Error('Укажите название столбца');
    }
    const titleError = validateColumnTitle(rawTitle);
    if (titleError) throw new Error(titleError);
    const title = rawTitle.trim();
    if (boardId !== '' && !isColumnTitleUnique(title, this.readBoardColumns(boardId), excludeId)) {
      throw new Error(`Столбец «${title}» уже существует`);
    }
    return title;
  }

  /**
   * Возвращает id всех столбцов с семантикой «выполнено»
   * (для поиска кандидатов массовой архивации).
   */
  private doneColumnIds(): string[] {
    return Object.values(this.readColumnsByBoard())
      .flat()
      .filter((column) => column.isDone)
      .map((column) => column.id);
  }

  // ------------------------------------------------------------
  // Доски, папки и вложения (v1.25.0) — зеркала SQLite-репозиториев
  // ------------------------------------------------------------

  /**
   * Читает доски всех владельцев. deletedAt нормализуется в null для
   * записей до корзины (v1.37.0) — как миграция задач.
   */
  private readBoards(): Board[] {
    try {
      const raw = this.storage.getItem(BOARDS_KEY);
      const parsed: unknown = raw ? JSON.parse(raw) : null;
      return Array.isArray(parsed)
        ? (parsed as Board[]).map((board) => ({
            ...board,
            deletedAt: typeof board.deletedAt === 'string' ? board.deletedAt : null,
          }))
        : [];
    } catch (error) {
      console.error('[localStorage-api] не удалось прочитать доски:', error);
      return [];
    }
  }

  private writeBoards(boards: Board[]): void {
    this.storage.setItem(BOARDS_KEY, JSON.stringify(boards));
  }

  /** Читает папки досек всех владельцев (parentId нормализуется в
   *  null для записей до вложенности папок — v1.26.2). */
  private readBoardFolders(): BoardFolder[] {
    try {
      const raw = this.storage.getItem(BOARD_FOLDERS_KEY);
      const parsed: unknown = raw ? JSON.parse(raw) : null;
      return Array.isArray(parsed)
        ? (parsed as BoardFolder[]).map((folder) => ({
            ...folder,
            parentId: folder.parentId ?? null,
            deletedAt: typeof folder.deletedAt === 'string' ? folder.deletedAt : null,
          }))
        : [];
    } catch (error) {
      console.error('[localStorage-api] не удалось прочитать папки:', error);
      return [];
    }
  }

  private writeBoardFolders(folders: BoardFolder[]): void {
    this.storage.setItem(BOARD_FOLDERS_KEY, JSON.stringify(folders));
  }

  /** Читает вложения всех задач (с data в base64). */
  private readAttachments(): StoredAttachment[] {
    try {
      const raw = this.storage.getItem(ATTACHMENTS_KEY);
      const parsed: unknown = raw ? JSON.parse(raw) : null;
      return Array.isArray(parsed) ? (parsed as StoredAttachment[]) : [];
    } catch (error) {
      console.error('[localStorage-api] не удалось прочитать вложения:', error);
      return [];
    }
  }

  private writeAttachments(attachments: StoredAttachment[]): void {
    this.storage.setItem(ATTACHMENTS_KEY, JSON.stringify(attachments));
  }

  /**
   * Первая ЖИВАЯ (не в корзине) доска владельца либо null — v1.37.0:
   * если все доски удалены в корзину, ensureDefaultBoard заново сеет
   * дефолтную (зеркалит getFirstBoard репозитория).
   * @param ownerId идентификатор владельца
   */
  private firstBoardOf(ownerId: string): Board | null {
    const boards = this.readBoards()
      .filter((board) => board.ownerId === ownerId && (board.deletedAt ?? null) === null)
      .sort((a, b) => a.position - b.position || Date.parse(a.createdAt) - Date.parse(b.createdAt));
    return boards[0] ?? null;
  }

  /**
   * Первая доска владельца, создавая дефолтную «Мои задачи» при
   * пустоте (зеркалит ensureDefaultBoard репозитория) + бэкфилл
   * задач владельца без доски в неё.
   */
  private ensureDefaultBoard(ownerId: string): Board {
    const existing = this.firstBoardOf(ownerId);
    const board: Board = existing ?? {
      id: makeId(),
      ownerId,
      folderId: null,
      name: DEFAULT_BOARD_NAME,
      position: 0,
      createdAt: new Date().toISOString(),
    };
    if (existing === null) {
      this.writeBoards([...this.readBoards(), board]);
      // v1.42.0: у новой доски сразу свой дефолтный набор столбцов
      this.seedColumnsForBoard(board.id);
    }
    // Бэкфилл задач без доски (миграция браузерного хранилища) +
    // перемап дефолтных id ('todo'/'in_progress'/'done') в столбцы
    // полученной доски — демо-сид и старые записи до v1.42.0
    const boardColumns = this.readBoardColumns(board.id);
    const defaultIndexById = new Map(DEFAULT_COLUMNS.map((def) => [def.id, def.position]));
    const tasks = this.readTasks();
    let mutated = false;
    const backfilled = tasks.map((task) => {
      if (task.ownerId === ownerId && (!task.boardId || task.boardId === '')) {
        mutated = true;
        const position = defaultIndexById.get(task.columnId);
        const target =
          position !== undefined ? boardColumns.find((c) => c.position === position) : undefined;
        return { ...task, boardId: board.id, columnId: target?.id ?? task.columnId };
      }
      return task;
    });
    if (mutated) this.writeTasks(backfilled);
    return board;
  }

  /** Гарантирует, что доска существует и принадлежит владельцу. */
  private assertBoardOwned(boardId: string, ownerId: string): Board {
    const board = this.readBoards().find((item) => item.id === boardId);
    if (!board || board.ownerId !== ownerId) throw new Error('Доска не найдена');
    return board;
  }

  /**
   * Валидирует и проверяет уникальность названия доски владельца
   * (среди живых, не в корзине — v1.37.0) или папки того же уровня —
   * сиблингов (зеркалит репозиторий: в разных папках имена совпадают;
   * имя в корзине не занимает слот — восстановление решит конфликт
   * суффиксом).
   */
  private assertBoardName(
    rawName: unknown,
    kind: 'board' | 'folder',
    ownerId: string,
    excludeId?: string,
    parentScope?: string | null,
  ): string {
    const label = kind === 'board' ? 'доски' : 'папки';
    if (typeof rawName !== 'string') throw new Error(`Укажите название ${label}`);
    const titleError = validateBoardTitle(rawName);
    if (titleError) throw new Error(titleError);
    const name = rawName.trim();
    const peers =
      kind === 'board'
        ? this.readBoards().filter(
            (item) => item.ownerId === ownerId && (item.deletedAt ?? null) === null,
          )
        : this.readBoardFolders().filter(
            (item) =>
              item.ownerId === ownerId &&
              (item.parentId ?? null) === (parentScope ?? null) &&
              (item.deletedAt ?? null) === null,
          );
    if (!isBoardTitleUnique(name, peers, excludeId)) {
      const what = kind === 'board' ? 'Доска' : 'Папка';
      throw new Error(`${what} «${name}» уже существует`);
    }
    return name;
  }

  /**
   * Проверяет, является ли candidateId потомком folderId по цепочке
   * parentId (защита от переноса папки внутрь собственного потомка);
   * цикл в данных трактуется как «потомок» (запрещаем перенос).
   */
  private isFolderDescendant(ownerId: string, folderId: string, candidateId: string): boolean {
    const folders = this.readBoardFolders();
    let current: string | null = candidateId;
    for (let guard = 0; guard < 1000 && current !== null; guard += 1) {
      if (current === folderId) return true;
      const next = folders.find((f) => f.id === current);
      if (!next || next.ownerId !== ownerId) return false;
      current = next.parentId ?? null;
    }
    return current === folderId;
  }

  /**
   * Однократно наполняет хранилище демо-задачами для конкретного
   * владельца (только для браузера). Флаг — tm:seeded:<ownerId>;
   * старый ключ tm:seeded (до профилей) валиден только для 'local'.
   * @param ownerId владелец, для которого готовятся демо-задачи
   */
  ensureSeed(ownerId: string): void {
    const owner = assertOwnerId(ownerId);
    const legacySeeded = owner === 'local' && this.storage.getItem(SEED_FLAG_KEY) === 'true';
    if (legacySeeded || this.storage.getItem(seedFlagKey(owner)) === 'true') return;
    // Миграция/сид столбцов выполняется при первом чтении
    // (v1.42.0: map по доскам; демо-задачи с дефолтными id
    // перемапятся в бэкфилле ensureDefaultBoard)
    this.readColumnsByBoard();
    if (this.readTasks().some((task) => task.ownerId === owner)) {
      this.storage.setItem(seedFlagKey(owner), 'true');
      return;
    }
    const now = Date.now();
    const iso = (offsetHours: number) => new Date(now + offsetHours * 3_600_000).toISOString();
    const base = (title: string, offsetHours: number | null) => ({
      createdAt: iso(-24),
      updatedAt: iso(-24),
      archived: false,
      archivedAt: null,
      ownerId: owner,
      // Доску подставит ensureDefaultBoard при первом boards.list —
      // сид выполняется раньше загрузки дерева (как миграция старых задач)
      boardId: '',
      ...(offsetHours === null ? { deadline: null } : { deadline: iso(offsetHours) }),
      title,
    });
    const seed: Task[] = [
      {
        ...base('Собрать релиз v1.0', 48),
        id: makeId(),
        description: 'Финальная проверка чеклиста релиза',
        priority: 'high',
        tags: ['релиз'],
        columnId: 'in_progress',
      },
      {
        ...base('Ревью PR #42', 6),
        id: makeId(),
        description: 'Смотри ветку feature/kanban',
        priority: 'medium',
        tags: ['работа'],
        columnId: 'todo',
      },
      {
        ...base('Купить кофе для команды', null),
        id: makeId(),
        description: '',
        priority: 'low',
        tags: ['дом'],
        columnId: 'todo',
      },
      {
        ...base('Настроить CI', -48),
        id: makeId(),
        description: 'GitHub Actions уже зелёный',
        priority: 'medium',
        tags: ['инфра'],
        columnId: 'done',
      },
    ];
    this.writeTasks([...seed, ...this.readTasks()]);
    this.storage.setItem(seedFlagKey(owner), 'true');
  }

  // ------------------------------------------------------------
  // Корзина (v1.37.0) — приватные помощники зеркалируют
  // TrashRepository в SQLite (electron/ipc/repositories.ts)
  // ------------------------------------------------------------

  /** Момент (мс от эпохи), до которого элементы считаются истёкшими. */
  private trashCutoffMs(retention: TrashRetention): number {
    const windowMs = trashRetentionMs(retention);
    // 'off': элементы в корзине появиться не должны — вычищаем всё
    // как страховку (например, срок уменьшили до «безвозвратно»)
    return windowMs === null ? Date.now() : Date.now() - windowMs;
  }

  /**
   * Очищает цепочку папок-предков (достижимость восстановления):
   * поднимается по parentId и снимает deletedAt с удалённых папок.
   * Возвращает новый массив, исходный не мутируется.
   * @param folders полное хранилище папок
   * @param folderId id ближайшей папки-предка (null — корень)
   */
  private clearAncestorFolders(folders: BoardFolder[], folderId: string | null): BoardFolder[] {
    let next = folders;
    let current = folderId;
    for (let guard = 0; current !== null && guard < 1000; guard += 1) {
      const index = next.findIndex((folder) => folder.id === current);
      if (index === -1 || (next[index].deletedAt ?? null) === null) return next;
      const updated = [...next];
      updated[index] = { ...next[index], deletedAt: null };
      current = updated[index].parentId ?? null;
      next = updated;
    }
    return next;
  }

  /**
   * Поддерево папки: сама папка + потомки любого состояния удаления
   * (восстановление и безвозвратное удаление возвращают/уносят всё).
   */
  private collectFolderTree(folderId: string): string[] {
    const folders = this.readBoardFolders();
    const result: string[] = [];
    const queue = [folderId];
    const seen = new Set<string>();
    for (let guard = 0; queue.length > 0 && guard < 1000; guard += 1) {
      const currentId = queue.shift() as string;
      if (seen.has(currentId)) continue;
      seen.add(currentId);
      result.push(currentId);
      for (const folder of folders) {
        if ((folder.parentId ?? null) === currentId) queue.push(folder.id);
      }
    }
    return result;
  }

  /** Доски поддерева папок (любого состояния удаления). */
  private boardsOfFolders(folderIds: ReadonlyArray<string>): string[] {
    const boards = this.readBoards();
    const boardIds: string[] = [];
    for (const folderId of folderIds) {
      for (const board of boards) {
        if ((board.folderId ?? null) === folderId) boardIds.push(board.id);
      }
    }
    return boardIds;
  }

  /** Безвозвратно: вложения задач доски → задачи → сама доска. */
  private purgeBoardTreeHard(boardId: string): void {
    const tasks = this.readTasks();
    const taskIds = new Set(
      tasks.filter((task) => (task.boardId ?? '') === boardId).map((task) => task.id),
    );
    if (taskIds.size > 0) {
      this.writeAttachments(this.readAttachments().filter((a) => !taskIds.has(a.taskId)));
      this.writeTasks(tasks.filter((task) => (task.boardId ?? '') !== boardId));
    }
    this.writeBoards(this.readBoards().filter((board) => board.id !== boardId));
    // v1.42.0: столбцы доски удаляются вместе с ней
    const map = this.readColumnsByBoard();
    if (map[boardId] !== undefined) {
      delete map[boardId];
      this.writeColumnsByBoard(map);
    }
  }

  /**
   * Вычищает истёкшие элементы корзины владельца (зеркалит
   * purgeExpired репозитория): папки первыми (поддеревья уходят
   * целиком), затем доски и задачи с перепроверкой существования —
   * каскад из папок мог удалить их раньше. Возвращает число удалённых.
   * @param owner идентификатор владельца
   * @param retention текущий срок хранения
   */
  private purgeTrashExpired(owner: string, retention: TrashRetention): number {
    const cutoffMs = this.trashCutoffMs(retention);
    const isExpired = (deletedAt: string | null): boolean =>
      deletedAt !== null && Date.parse(deletedAt) <= cutoffMs;
    let removed = 0;
    for (const folder of this.readBoardFolders()) {
      if (folder.ownerId !== owner || !isExpired(folder.deletedAt ?? null)) continue;
      const folderIds = new Set(this.collectFolderTree(folder.id));
      for (const boardId of this.boardsOfFolders([...folderIds])) {
        this.purgeBoardTreeHard(boardId);
      }
      this.writeBoardFolders(this.readBoardFolders().filter((f) => !folderIds.has(f.id)));
      removed += 1;
    }
    for (const board of this.readBoards()) {
      if (board.ownerId !== owner || !isExpired(board.deletedAt ?? null)) continue;
      // Перепроверка: доска могла уйти вместе с истёкшей папкой
      if (this.readBoards().some((b) => b.id === board.id)) {
        this.purgeBoardTreeHard(board.id);
        removed += 1;
      }
    }
    for (const task of this.readTasks()) {
      if (task.ownerId !== owner || !isExpired(task.deletedAt ?? null)) continue;
      if (this.readTasks().some((t) => t.id === task.id)) {
        this.writeAttachments(this.readAttachments().filter((a) => a.taskId !== task.id));
        this.writeTasks(this.readTasks().filter((t) => t.id !== task.id));
        removed += 1;
      }
    }
    return removed;
  }

  /** Чистка корзин всех владельцев (смена срока на «безвозвратно»). */
  private purgeTrashForAllOwners(retention: TrashRetention): number {
    const owners = new Set<string>();
    for (const task of this.readTasks()) {
      if ((task.deletedAt ?? null) !== null) owners.add(task.ownerId);
    }
    for (const board of this.readBoards()) {
      if ((board.deletedAt ?? null) !== null) owners.add(board.ownerId);
    }
    for (const folder of this.readBoardFolders()) {
      if ((folder.deletedAt ?? null) !== null) owners.add(folder.ownerId);
    }
    let removed = 0;
    for (const owner of owners) {
      removed += this.purgeTrashExpired(owner, retention);
    }
    return removed;
  }

  readonly tasks = {
    /**
     * Только НЕархивированные и НЕудалённые в корзину (v1.37.0)
     * задачи владельца (доска не видит архив и корзину). boardId
     * (v1.25.0) опционален: без него — все доски.
     */
    list: async (ownerId: string, boardId?: string): Promise<Task[]> => {
      const owner = assertOwnerId(ownerId);
      return this.readTasks().filter(
        (task) =>
          !task.archived &&
          (task.deletedAt ?? null) === null &&
          task.ownerId === owner &&
          (boardId === undefined || task.boardId === boardId),
      );
    },

    create: async (input: TaskInput, ownerId: string): Promise<Task> => {
      const owner = assertOwnerId(ownerId);
      const taskInput = assertTaskInput(input);
      // Доска (v1.25.0): явная из input либо дефолтная владельца.
      // Разрешается РАНЬШЕ столбца (v1.42.0): столбец обязан
      // принадлежать именно этой доске
      const boardId =
        taskInput.boardId !== undefined && taskInput.boardId !== ''
          ? taskInput.boardId
          : this.ensureDefaultBoard(owner).id;
      this.assertBoardOwned(boardId, owner);
      this.assertColumnOnBoard(taskInput.columnId, boardId);
      const now = new Date().toISOString();
      const task: Task = {
        id: makeId(),
        createdAt: now,
        updatedAt: now,
        archived: false,
        archivedAt: null,
        ownerId: owner,
        boardId,
        ...taskInput,
      };
      this.writeTasks([task, ...this.readTasks()]);
      return task;
    },

    update: async (id: string, patch: Partial<TaskInput>, ownerId: string): Promise<Task> => {
      // Скоуп владельца (security-check SEC-004): зеркалирует SQLite-слой
      const owner = assertOwnerId(ownerId);
      const tasks = this.readTasks();
      const index = tasks.findIndex((t) => t.id === id && t.ownerId === owner);
      if (index === -1) throw new Error('Задача не найдена');
      const taskInput = mergePatch(tasks[index], patch);
      // v1.42.0: столбец должен принадлежать доске задачи
      this.assertColumnOnBoard(taskInput.columnId, tasks[index].boardId ?? '');
      const updated: Task = {
        ...tasks[index],
        ...taskInput,
        updatedAt: new Date().toISOString(),
      };
      const next = [...tasks];
      next[index] = updated;
      this.writeTasks(next);
      return updated;
    },

    /**
     * Удаляет задачу (только принадлежащую владельцу). Корзина
     * включена (v1.37.0) — мягко: задача получает deletedAt и
     * исчезает из списков, вложения остаются при ней и возвращаются
     * вместе с ней (зеркалит TaskRepository.remove). «Безвозвратно» —
     * задача и вложения удаляются навсегда.
     */
    remove: async (id: string, ownerId: string): Promise<boolean> => {
      const owner = assertOwnerId(ownerId);
      const tasks = this.readTasks();
      const index = tasks.findIndex((t) => t.id === id && t.ownerId === owner);
      if (index === -1) return false;
      if (this.readSettings().trashRetention !== 'off') {
        // Повторный delete уже удалённой задачи не сбрасывает таймер
        if ((tasks[index].deletedAt ?? null) !== null) return false;
        const next = [...tasks];
        next[index] = { ...tasks[index], deletedAt: new Date().toISOString() };
        this.writeTasks(next);
        return true;
      }
      this.writeTasks(tasks.filter((t) => t.id !== id || t.ownerId !== owner));
      // Вложения удаляются вместе с задачей (зеркалит removeTaskTx)
      this.writeAttachments(this.readAttachments().filter((a) => a.taskId !== id));
      return true;
    },

    /** Архивные задачи владельца, новые сверху (по моменту архивации). */
    listArchived: async (ownerId: string): Promise<Task[]> => {
      const owner = assertOwnerId(ownerId);
      return this.readTasks()
        .filter(
          (task) => task.archived && (task.deletedAt ?? null) === null && task.ownerId === owner,
        )
        .sort((a, b) => {
          const aTime = Date.parse(a.archivedAt ?? a.createdAt);
          const bTime = Date.parse(b.archivedAt ?? b.createdAt);
          if (aTime === bTime) return a.title.localeCompare(b.title, 'ru');
          return bTime - aTime;
        });
    },

    archive: async (id: string, ownerId: string): Promise<Task> => {
      const owner = assertOwnerId(ownerId);
      const tasks = this.readTasks();
      const index = tasks.findIndex((t) => t.id === id && t.ownerId === owner);
      if (index === -1) throw new Error('Задача не найдена');
      // Архивировать можно любую задачу владельца — осознанное действие
      // пользователя (массовая архивация — только выполненные)
      const archived: Task = {
        ...tasks[index],
        archived: true,
        archivedAt: new Date().toISOString(),
      };
      const next = [...tasks];
      next[index] = archived;
      this.writeTasks(next);
      return archived;
    },

    archiveDone: async (tag: string | undefined, ownerId: string): Promise<number> => {
      const owner = assertOwnerId(ownerId);
      // Пустой/нестроковый тег = «все выполненные».
      // Сравнение тегов — БЕЗ УЧЁТА РЕГИСТРА (обе стороны приводятся
      // к lowercase), зеркалит поведение SQLite-репозитория
      const doneIds = new Set(this.doneColumnIds());
      const wantedTag = typeof tag === 'string' ? tag.trim().toLowerCase() : '';
      const tasks = this.readTasks();
      const targets = tasks.filter(
        (task) =>
          !task.archived &&
          (task.deletedAt ?? null) === null &&
          task.ownerId === owner &&
          doneIds.has(task.columnId) &&
          (wantedTag === '' || task.tags.some((t) => t.toLowerCase() === wantedTag)),
      );
      if (targets.length === 0) return 0;

      const archivedAt = new Date().toISOString();
      const targetIds = new Set(targets.map((task) => task.id));
      this.writeTasks(
        tasks.map((task) =>
          targetIds.has(task.id) ? { ...task, archived: true, archivedAt } : task,
        ),
      );
      return targets.length;
    },

    /**
     * Массовая архивация задач КОНКРЕТНОГО столбца (меню «⋮» столбца):
     * неархивированные задачи владельца этого столбца, при непустом
     * теге — только с ним (сравнение без учёта регистра). Зеркалит
     * SQLite-репозиторий, включая проверку существования столбца.
     */
    archiveDoneInColumn: async (
      columnId: string,
      tag: string | undefined,
      ownerId: string,
    ): Promise<number> => {
      const owner = assertOwnerId(ownerId);
      this.assertColumnExists(columnId);
      const wantedTag = typeof tag === 'string' ? tag.trim().toLowerCase() : '';
      const tasks = this.readTasks();
      const targets = tasks.filter(
        (task) =>
          !task.archived &&
          (task.deletedAt ?? null) === null &&
          task.ownerId === owner &&
          task.columnId === columnId &&
          (wantedTag === '' || task.tags.some((t) => t.toLowerCase() === wantedTag)),
      );
      if (targets.length === 0) return 0;

      const archivedAt = new Date().toISOString();
      const targetIds = new Set(targets.map((task) => task.id));
      this.writeTasks(
        tasks.map((task) =>
          targetIds.has(task.id) ? { ...task, archived: true, archivedAt } : task,
        ),
      );
      return targets.length;
    },

    restore: async (id: string, ownerId: string): Promise<Task> => {
      const owner = assertOwnerId(ownerId);
      const tasks = this.readTasks();
      const index = tasks.findIndex((t) => t.id === id && t.ownerId === owner);
      if (index === -1) throw new Error('Задача не найдена');
      // Столбец задачи не меняется: она возвращается туда, где была
      const restored: Task = { ...tasks[index], archived: false, archivedAt: null };
      const next = [...tasks];
      next[index] = restored;
      this.writeTasks(next);
      return restored;
    },

    /**
     * Полное удаление ВСЕХ задач владельца, включая архив и корзину
     * (v1.37.0), — «сброс данных» в настройках. Возвращает число
     * удалённых.
     */
    deleteAll: async (ownerId: string): Promise<number> => {
      const owner = assertOwnerId(ownerId);
      const tasks = this.readTasks();
      const remaining = tasks.filter((task) => task.ownerId !== owner);
      const removed = tasks.length - remaining.length;
      this.writeTasks(remaining);
      // Вложения удалённых задач вычищаются (зеркалит deleteAllTx)
      if (removed > 0) {
        const removedIds = new Set(tasks.filter((t) => t.ownerId === owner).map((t) => t.id));
        this.writeAttachments(this.readAttachments().filter((a) => !removedIds.has(a.taskId)));
      }
      return removed;
    },
  };

  /** Сессия владельца в браузерном режиме: значение запоминается. */
  readonly session = {
    setOwner: async (ownerId: string): Promise<void> => {
      // В браузере системные уведомления о дедлайнах не работают,
      // поэтому реального наблюдателя нет — фиксируем владельца
      // для симметрии с main-процессом (см. currentOwnerId)
      this.declaredOwnerId = assertOwnerId(ownerId);
    },
  };

  /** Папки и доски сайдбара (v1.25.0) — зеркало SQLite-репозитория. */
  readonly boards = {
    list: async (ownerId: string): Promise<{ folders: BoardFolder[]; boards: Board[] }> => {
      const owner = assertOwnerId(ownerId);
      // Сид дефолтной доски + бэкфилл задач без доски (миграция)
      this.ensureDefaultBoard(owner);
      const folders = this.readBoardFolders()
        .filter((folder) => folder.ownerId === owner && (folder.deletedAt ?? null) === null)
        .sort(
          (a, b) => a.position - b.position || Date.parse(a.createdAt) - Date.parse(b.createdAt),
        );
      const boards = this.readBoards()
        .filter((board) => board.ownerId === owner && (board.deletedAt ?? null) === null)
        .sort(
          (a, b) => a.position - b.position || Date.parse(a.createdAt) - Date.parse(b.createdAt),
        );
      return { folders, boards };
    },

    createFolder: async (
      ownerId: string,
      input: { name: string; parentId?: string | null },
    ): Promise<BoardFolder> => {
      const owner = assertOwnerId(ownerId);
      // Родитель опционален: null/undefined/'' — верхний уровень
      const parentId =
        input?.parentId !== undefined && input?.parentId !== null && input?.parentId !== ''
          ? input.parentId
          : null;
      if (parentId !== null) {
        const parent = this.readBoardFolders().find((f) => f.id === parentId);
        if (!parent || parent.ownerId !== owner) {
          throw new Error('Родительская папка не найдена');
        }
      }
      const name = this.assertBoardName(input?.name, 'folder', owner, undefined, parentId);
      const siblings = this.readBoardFolders().filter(
        (f) => f.ownerId === owner && (f.parentId ?? null) === parentId,
      );
      const folder: BoardFolder = {
        id: makeId(),
        ownerId: owner,
        parentId,
        name,
        position: siblings.reduce((max, f) => Math.max(max, f.position), -1) + 1,
        createdAt: new Date().toISOString(),
      };
      this.writeBoardFolders([...this.readBoardFolders(), folder]);
      return folder;
    },

    renameFolder: async (id: string, name: string): Promise<BoardFolder> => {
      const folders = this.readBoardFolders();
      const index = folders.findIndex((f) => f.id === id);
      if (index === -1) throw new Error('Папка не найдена');
      const next = this.assertBoardName(
        name,
        'folder',
        folders[index].ownerId,
        id,
        folders[index].parentId ?? null,
      );
      const updated: BoardFolder = { ...folders[index], name: next };
      const list = [...folders];
      list[index] = updated;
      this.writeBoardFolders(list);
      return updated;
    },

    /**
     * Удаляет папку. Корзина включена (v1.37.0) — поддерево уходит в
     * неё целиком: папка, вложенные папки, доски и их задачи
     * получают один момент удаления (общий отсчёт хранения;
     * зеркалит removeFolder репозитория). «Безвозвратно» — как
     * раньше: содержимое переезжает на уровень выше, папка
     * удаляется, задачи не трогаем.
     */
    removeFolder: async (id: string): Promise<void> => {
      const folders = this.readBoardFolders();
      const folder = folders.find((f) => f.id === id);
      if (!folder) throw new Error('Папка не найдена');
      if (this.readSettings().trashRetention !== 'off') {
        const deletedAt = new Date().toISOString();
        const boards = this.readBoards();
        const boardIds = new Set<string>();
        const visited = new Set<string>();
        const queue = [id];
        // BFS по живым вложенным папкам: помечаем и собираем доски
        // (visited — страховка от циклов в «руками» правленых данных)
        for (let guard = 0; queue.length > 0 && guard < 1000; guard += 1) {
          const currentId = queue.shift() as string;
          if (visited.has(currentId)) continue;
          visited.add(currentId);
          for (const board of boards) {
            if ((board.folderId ?? null) === currentId && (board.deletedAt ?? null) === null) {
              boardIds.add(board.id);
            }
          }
          for (const child of folders) {
            if ((child.parentId ?? null) === currentId && (child.deletedAt ?? null) === null) {
              queue.push(child.id);
            }
          }
        }
        this.writeBoardFolders(
          folders.map((f) =>
            visited.has(f.id) && (f.deletedAt ?? null) === null ? { ...f, deletedAt } : f,
          ),
        );
        if (boardIds.size > 0) {
          this.writeBoards(boards.map((b) => (boardIds.has(b.id) ? { ...b, deletedAt } : b)));
          const tasks = this.readTasks();
          this.writeTasks(
            tasks.map((t) =>
              t.boardId && boardIds.has(t.boardId) && (t.deletedAt ?? null) === null
                ? { ...t, deletedAt }
                : t,
            ),
          );
        }
        return;
      }
      // Содержимое (доски и вложенные папки) переезжает на уровень
      // выше — в родителя либо в корень для папки верхнего уровня;
      // позиции — в конец списков назначения, задачи не трогаем
      const parent = folder.parentId ?? null;
      const boards = this.readBoards();
      const ownerBoards = boards.filter((b) => b.ownerId === folder.ownerId);
      const targetCount = ownerBoards.filter(
        (b) => (b.folderId ?? null) === parent && b.folderId !== id,
      ).length;
      let boardPosition = targetCount;
      this.writeBoards(
        boards.map((board) =>
          board.folderId === id ? { ...board, folderId: parent, position: boardPosition++ } : board,
        ),
      );
      const siblingCount = folders.filter(
        (f) => f.ownerId === folder.ownerId && (f.parentId ?? null) === parent && f.id !== id,
      ).length;
      let folderPosition = siblingCount;
      this.writeBoardFolders(
        folders.map((f) =>
          (f.parentId ?? null) === id ? { ...f, parentId: parent, position: folderPosition++ } : f,
        ),
      );
      this.writeBoardFolders(this.readBoardFolders().filter((f) => f.id !== id));
    },

    createBoard: async (
      ownerId: string,
      input: { name: string; folderId?: string | null },
    ): Promise<Board> => {
      const owner = assertOwnerId(ownerId);
      const name = this.assertBoardName(input?.name, 'board', owner);
      const folderId =
        input?.folderId !== undefined && input?.folderId !== null && input?.folderId !== ''
          ? input.folderId
          : null;
      if (folderId !== null) {
        const folder = this.readBoardFolders().find((f) => f.id === folderId);
        if (!folder || folder.ownerId !== owner) throw new Error('Папка не найдена');
      }
      const ownerBoards = this.readBoards().filter(
        (b) => b.ownerId === owner && (b.folderId ?? null) === folderId,
      );
      const board: Board = {
        id: makeId(),
        ownerId: owner,
        folderId,
        name,
        position: ownerBoards.reduce((max, b) => Math.max(max, b.position), -1) + 1,
        createdAt: new Date().toISOString(),
      };
      this.writeBoards([...this.readBoards(), board]);
      // v1.42.0: у каждой доски свой набор столбцов — сеем дефолт
      this.seedColumnsForBoard(board.id);
      return board;
    },

    renameBoard: async (id: string, name: string): Promise<Board> => {
      const boards = this.readBoards();
      const index = boards.findIndex((b) => b.id === id);
      if (index === -1) throw new Error('Доска не найдена');
      const next = this.assertBoardName(name, 'board', boards[index].ownerId, id);
      const updated: Board = { ...boards[index], name: next };
      const list = [...boards];
      list[index] = updated;
      this.writeBoards(list);
      return updated;
    },

    moveBoard: async (id: string, folderId: string | null): Promise<Board> => {
      const boards = this.readBoards();
      const index = boards.findIndex((b) => b.id === id);
      if (index === -1) throw new Error('Доска не найдена');
      if (folderId !== null) {
        const folder = this.readBoardFolders().find((f) => f.id === folderId);
        if (!folder || folder.ownerId !== boards[index].ownerId) {
          throw new Error('Папка не найдена');
        }
      }
      const ownerBoards = boards.filter(
        (b) => b.ownerId === boards[index].ownerId && (b.folderId ?? null) === folderId,
      );
      const updated: Board = {
        ...boards[index],
        folderId,
        position: ownerBoards.reduce((max, b) => Math.max(max, b.position), -1) + 1,
      };
      const list = [...boards];
      list[index] = updated;
      this.writeBoards(list);
      return updated;
    },

    moveFolder: async (id: string, parentId: string | null): Promise<BoardFolder> => {
      const folders = this.readBoardFolders();
      const index = folders.findIndex((f) => f.id === id);
      if (index === -1) throw new Error('Папка не найдена');
      if (parentId === id) throw new Error('Нельзя переместить папку в саму себя');
      if (parentId !== null) {
        const parent = folders.find((f) => f.id === parentId);
        if (!parent || parent.ownerId !== folders[index].ownerId) {
          throw new Error('Папка не найдена');
        }
        // Цикл: перенос внутрь собственного потомка запрещён
        if (this.isFolderDescendant(folders[index].ownerId, id, parentId)) {
          throw new Error('Нельзя переместить папку внутрь самой себя');
        }
      }
      const siblings = folders.filter(
        (f) => f.ownerId === folders[index].ownerId && (f.parentId ?? null) === parentId,
      );
      const updated: BoardFolder = {
        ...folders[index],
        parentId,
        position: siblings.reduce((max, f) => Math.max(max, f.position), -1) + 1,
      };
      const list = [...folders];
      list[index] = updated;
      this.writeBoardFolders(list);
      return updated;
    },

    /**
     * Удаляет доску. Корзина включена (v1.37.0) — доска и её живые
     * задачи мягко удаляются одним моментом; вложения остаются при
     * задачах (зеркалит removeBoard репозитория). «Безвозвратно» —
     * вложения задач, задачи, доска.
     */
    removeBoard: async (id: string, ownerId: string): Promise<void> => {
      const owner = assertOwnerId(ownerId);
      this.assertBoardOwned(id, owner);
      if (this.readSettings().trashRetention !== 'off') {
        const deletedAt = new Date().toISOString();
        const boards = this.readBoards();
        this.writeBoards(
          boards.map((b) =>
            b.id === id && (b.deletedAt ?? null) === null ? { ...b, deletedAt } : b,
          ),
        );
        const tasks = this.readTasks();
        this.writeTasks(
          tasks.map((t) =>
            (t.boardId ?? '') === id && (t.deletedAt ?? null) === null ? { ...t, deletedAt } : t,
          ),
        );
        return;
      }
      // Доска удаляется вместе с задачами, вложениями и столбцами
      const tasks = this.readTasks();
      const removedIds = new Set(tasks.filter((t) => t.boardId === id).map((t) => t.id));
      this.writeTasks(tasks.filter((t) => t.boardId !== id));
      this.writeAttachments(this.readAttachments().filter((a) => !removedIds.has(a.taskId)));
      this.writeBoards(this.readBoards().filter((b) => b.id !== id));
      // v1.42.0: столбцы доски больше недостижимы
      const map = this.readColumnsByBoard();
      if (map[id] !== undefined) {
        delete map[id];
        this.writeColumnsByBoard(map);
      }
    },
  };

  /**
   * Корзина (v1.37.0) — зеркало TrashRepository в SQLite: те же
   * семантики восстановления (поддерево целиком, суффикс имени при
   * конфликте, цепочка папок-предков для достижимости) и чистки
   * истёкших по сроку хранения.
   */
  readonly trash = {
    /**
     * Элементы корзины владельца, новые сверху. Истёкшие по текущему
     * сроку хранения вычищаются до выдачи списка — как канал
     * trash:list в main-процессе.
     */
    list: async (ownerId: string): Promise<TrashEntry[]> => {
      const owner = assertOwnerId(ownerId);
      this.purgeTrashExpired(owner, this.readSettings().trashRetention);
      const entries: TrashEntry[] = [];
      for (const task of this.readTasks()) {
        if (task.ownerId === owner && (task.deletedAt ?? null) !== null) {
          entries.push({
            kind: 'task',
            id: task.id,
            ownerId: owner,
            name: task.title,
            deletedAt: task.deletedAt as string,
          });
        }
      }
      for (const board of this.readBoards()) {
        if (board.ownerId === owner && (board.deletedAt ?? null) !== null) {
          entries.push({
            kind: 'board',
            id: board.id,
            ownerId: owner,
            name: board.name,
            deletedAt: board.deletedAt as string,
          });
        }
      }
      for (const folder of this.readBoardFolders()) {
        if (folder.ownerId === owner && (folder.deletedAt ?? null) !== null) {
          entries.push({
            kind: 'folder',
            id: folder.id,
            ownerId: owner,
            name: folder.name,
            deletedAt: folder.deletedAt as string,
          });
        }
      }
      entries.sort((a, b) => Date.parse(b.deletedAt) - Date.parse(a.deletedAt));
      return entries;
    },

    restore: async (kind: TrashEntry['kind'], id: string, ownerId: string): Promise<void> => {
      const owner = assertOwnerId(ownerId);
      if (kind === 'task') {
        const tasks = this.readTasks();
        const index = tasks.findIndex(
          (t) => t.id === id && t.ownerId === owner && (t.deletedAt ?? null) !== null,
        );
        if (index === -1) throw new Error('Элемент корзины не найден');
        const task = tasks[index];
        const next = [...tasks];
        next[index] = { ...task, deletedAt: null };
        this.writeTasks(next);
        // Достижимость: доска задачи могла уехать в корзину вместе с
        // ней — возвращаем и её (плюс цепочку папок-предков)
        if (task.boardId) {
          const boards = this.readBoards();
          const boardIndex = boards.findIndex((b) => b.id === task.boardId);
          if (boardIndex !== -1 && (boards[boardIndex].deletedAt ?? null) !== null) {
            const nextBoards = [...boards];
            nextBoards[boardIndex] = { ...boards[boardIndex], deletedAt: null };
            this.writeBoards(nextBoards);
            this.writeBoardFolders(
              this.clearAncestorFolders(
                this.readBoardFolders(),
                boards[boardIndex].folderId ?? null,
              ),
            );
          }
        }
        return;
      }
      if (kind === 'board') {
        const boards = this.readBoards();
        const index = boards.findIndex(
          (b) => b.id === id && b.ownerId === owner && (b.deletedAt ?? null) !== null,
        );
        if (index === -1) throw new Error('Элемент корзины не найден');
        const board = boards[index];
        // Конфликт имени с живой доской — суффикс « (2)» (как у файлов)
        const liveNames = boards
          .filter((b) => (b.deletedAt ?? null) === null && b.id !== id)
          .map((b) => b.name);
        const name = uniqueRestoredName(board.name, liveNames);
        const nextBoards = [...boards];
        nextBoards[index] =
          name === board.name ? { ...board, deletedAt: null } : { ...board, deletedAt: null, name };
        this.writeBoards(nextBoards);
        // Задачи доски возвращаются из корзины вместе с ней
        const tasks = this.readTasks();
        this.writeTasks(
          tasks.map((t) => ((t.boardId ?? '') === id ? { ...t, deletedAt: null } : t)),
        );
        this.writeBoardFolders(
          this.clearAncestorFolders(this.readBoardFolders(), board.folderId ?? null),
        );
        return;
      }
      const folders = this.readBoardFolders();
      const index = folders.findIndex(
        (f) => f.id === id && f.ownerId === owner && (f.deletedAt ?? null) !== null,
      );
      if (index === -1) throw new Error('Элемент корзины не найден');
      const folder = folders[index];
      // Поддерево возвращается целиком; имя корня — против живых
      // соседей того же уровня (дети конфликтовать не могут: их
      // соседи по уровню — тоже участники восстановления)
      const livePeerNames = folders
        .filter(
          (f) =>
            f.ownerId === owner &&
            (f.parentId ?? null) === (folder.parentId ?? null) &&
            f.id !== id &&
            (f.deletedAt ?? null) === null,
        )
        .map((f) => f.name);
      const name = uniqueRestoredName(folder.name, livePeerNames);
      const folderIds = new Set(this.collectFolderTree(id));
      const boardIds = new Set(this.boardsOfFolders([...folderIds]));
      this.writeBoardFolders(
        folders.map((f) => {
          if (!folderIds.has(f.id)) return f;
          if (f.id === id && name !== folder.name) return { ...f, deletedAt: null, name };
          return { ...f, deletedAt: null };
        }),
      );
      const boards = this.readBoards();
      this.writeBoards(boards.map((b) => (boardIds.has(b.id) ? { ...b, deletedAt: null } : b)));
      const tasks = this.readTasks();
      this.writeTasks(
        tasks.map((t) => (t.boardId && boardIds.has(t.boardId) ? { ...t, deletedAt: null } : t)),
      );
      this.writeBoardFolders(
        this.clearAncestorFolders(this.readBoardFolders(), folder.parentId ?? null),
      );
    },

    /** Безвозвратно удаляет один элемент корзины (папка — с поддеревом). */
    purge: async (kind: TrashEntry['kind'], id: string, ownerId: string): Promise<void> => {
      const owner = assertOwnerId(ownerId);
      if (kind === 'task') {
        const tasks = this.readTasks();
        const task = tasks.find(
          (t) => t.id === id && t.ownerId === owner && (t.deletedAt ?? null) !== null,
        );
        if (!task) throw new Error('Элемент корзины не найден');
        this.writeAttachments(this.readAttachments().filter((a) => a.taskId !== id));
        this.writeTasks(tasks.filter((t) => t.id !== id));
        return;
      }
      if (kind === 'board') {
        const boards = this.readBoards();
        const board = boards.find(
          (b) => b.id === id && b.ownerId === owner && (b.deletedAt ?? null) !== null,
        );
        if (!board) throw new Error('Элемент корзины не найден');
        this.purgeBoardTreeHard(id);
        return;
      }
      const folders = this.readBoardFolders();
      const folder = folders.find(
        (f) => f.id === id && f.ownerId === owner && (f.deletedAt ?? null) !== null,
      );
      if (!folder) throw new Error('Элемент корзины не найден');
      // Поддерево навсегда: вложения и задачи досок, доски, потомки,
      // сама папка
      const folderIds = new Set(this.collectFolderTree(id));
      for (const boardId of this.boardsOfFolders([...folderIds])) {
        this.purgeBoardTreeHard(boardId);
      }
      this.writeBoardFolders(this.readBoardFolders().filter((f) => !folderIds.has(f.id)));
    },

    /** Очищает всю корзину владельца. Возвращает число удалённых элементов. */
    empty: async (ownerId: string): Promise<number> => {
      const owner = assertOwnerId(ownerId);
      let removed = 0;
      const tasks = this.readTasks();
      const trashedTaskIds = new Set(
        tasks.filter((t) => t.ownerId === owner && (t.deletedAt ?? null) !== null).map((t) => t.id),
      );
      if (trashedTaskIds.size > 0) {
        this.writeAttachments(this.readAttachments().filter((a) => !trashedTaskIds.has(a.taskId)));
        this.writeTasks(tasks.filter((t) => !trashedTaskIds.has(t.id)));
        removed += trashedTaskIds.size;
      }
      const boards = this.readBoards();
      const trashedBoardIds = new Set(
        boards
          .filter((b) => b.ownerId === owner && (b.deletedAt ?? null) !== null)
          .map((b) => b.id),
      );
      if (trashedBoardIds.size > 0) {
        this.writeBoards(boards.filter((b) => !trashedBoardIds.has(b.id)));
        removed += trashedBoardIds.size;
      }
      const folders = this.readBoardFolders();
      const trashedFolderIds = new Set(
        folders
          .filter((f) => f.ownerId === owner && (f.deletedAt ?? null) !== null)
          .map((f) => f.id),
      );
      if (trashedFolderIds.size > 0) {
        this.writeBoardFolders(folders.filter((f) => !trashedFolderIds.has(f.id)));
        removed += trashedFolderIds.size;
      }
      return removed;
    },
  };

  /** Вложения задач (v1.25.0) — данные в base64 внутри записи. */
  readonly attachments = {
    list: async (taskId: string): Promise<TaskAttachment[]> => {
      if (typeof taskId !== 'string' || taskId === '') {
        throw new Error('Некорректный идентификатор задачи');
      }
      return this.readAttachments()
        .filter((a) => a.taskId === taskId)
        .map((a) => ({
          id: a.id,
          taskId: a.taskId,
          name: a.name,
          mime: a.mime,
          size: a.size,
          createdAt: a.createdAt,
        }))
        .sort(
          (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || a.id.localeCompare(b.id),
        );
    },

    add: async (taskId: string, input: TaskAttachmentInput): Promise<TaskAttachment> => {
      const attachment = assertAttachmentInput(input);
      if (typeof taskId !== 'string' || taskId === '') {
        throw new Error('Некорректный идентификатор задачи');
      }
      if (!this.readTasks().some((task) => task.id === taskId)) {
        throw new Error('Задача не найдена');
      }
      // Квота браузера: сверх ~5 МБ localStorage бросит QuotaExceededError
      // — пробрасываем как есть, UI покажет тост об ошибке
      const record: StoredAttachment = {
        id: attachment.id ?? makeId(),
        taskId,
        name: attachment.name,
        mime: attachment.mime,
        size: attachment.data.byteLength,
        createdAt: new Date().toISOString(),
        data: bytesToBase64(attachment.data),
      };
      try {
        this.writeAttachments([...this.readAttachments(), record]);
      } catch (error) {
        console.error('[localStorage-api] не удалось сохранить вложение:', error);
        throw new Error('Не удалось сохранить вложение (хранилище переполнено)');
      }
      return {
        id: record.id,
        taskId: record.taskId,
        name: record.name,
        mime: record.mime,
        size: record.size,
        createdAt: record.createdAt,
      };
    },

    remove: async (id: string): Promise<void> => {
      const attachments = this.readAttachments();
      if (!attachments.some((a) => a.id === id)) throw new Error('Вложение не найдено');
      this.writeAttachments(attachments.filter((a) => a.id !== id));
    },

    dataUrl: async (id: string): Promise<string> => {
      const record = this.readAttachments().find((a) => a.id === id);
      if (!record) throw new Error('Вложение не найдено');
      return `data:${record.mime};base64,${record.data}`;
    },

    // v1.39.0: перезапись данных вложения (правки текста в окне
    // просмотра) — base64 пересобирается, size пересчитывается;
    // имя/MIME/дата остаются (зеркалит updateData репозитория)
    updateData: async (id: string, data: Uint8Array): Promise<TaskAttachment> => {
      if (typeof id !== 'string' || id === '') {
        throw new Error('Некорректный идентификатор вложения');
      }
      if (!(data instanceof Uint8Array)) {
        throw new Error('Некорректные данные файла');
      }
      if (data.byteLength > MAX_ATTACHMENT_SIZE) {
        throw new Error(`Файл больше ${Math.floor(MAX_ATTACHMENT_SIZE / (1024 * 1024))} МБ`);
      }
      const attachments = this.readAttachments();
      const index = attachments.findIndex((a) => a.id === id);
      if (index === -1) throw new Error('Вложение не найдено');
      const record = attachments[index];
      const updated: StoredAttachment = {
        ...record,
        size: data.byteLength,
        data: bytesToBase64(data),
      };
      const next = [...attachments];
      next[index] = updated;
      this.writeAttachments(next);
      return {
        id: updated.id,
        taskId: updated.taskId,
        name: updated.name,
        mime: updated.mime,
        size: updated.size,
        createdAt: updated.createdAt,
      };
    },
  };

  /**
   * Локальные файлы по пути (v1.39.0): браузерный фолбэк не имеет
   * доступа к диску — канал отсутствует (файл?: в контракте
   * TaskApi), окно просмотра покажет поясняющую ошибку.
   */

  /** Экспорт в zip (v1.25.0): сборка локально + скачивание Blob-ом. */
  readonly export = {
    run: async (payload: {
      kind: 'board' | 'task';
      id: string;
      ownerId: string;
      format: ExportFormat;
    }): Promise<string | null> => {
      const owner = assertOwnerId(payload?.ownerId);
      // v1.42.0: столбцы в разрезе досок — поиск по id глобально
      // (id уникален, заголовок столбца не зависит от доски)
      const allColumns: BoardColumn[] = Object.values(this.readColumnsByBoard()).flat();
      const buildPayload = (task: Task) => ({
        task,
        columnTitle: allColumns.find((c) => c.id === task.columnId)?.title ?? '—',
        attachments: this.readAttachments()
          .filter((a) => a.taskId === task.id)
          .map((a) => ({ attachment: a, data: base64ToBytes(a.data) })),
      });
      let entries;
      let fileName: string;
      if (payload.kind === 'board') {
        const board = this.assertBoardOwned(payload.id, owner);
        const tasks = this.readTasks().filter(
          (task) =>
            task.boardId === payload.id &&
            task.ownerId === owner &&
            (task.deletedAt ?? null) === null,
        );
        entries = buildBoardExportEntries({
          boardName: board.name,
          tasks: tasks.map(buildPayload),
          format: payload.format,
        });
        fileName = `${sanitizeFileName(board.name, 'Доска')}.zip`;
      } else {
        const task = this.readTasks().find((t) => t.id === payload.id && t.ownerId === owner);
        if (!task) throw new Error('Задача не найдена');
        entries = buildTaskExportEntries(buildPayload(task), payload.format);
        fileName = `${sanitizeFileName(task.title, 'Задача')}.zip`;
      }
      const zip = buildZip(entries);
      // Скачивание: Blob URL + программный клик по <a download>
      // (браузерный фолбэк — системного диалога нет)
      const blob = new Blob([zip as BlobPart], { type: 'application/zip' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = fileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      return fileName;
    },
  };

  /** Цвета тегов: явные override'ы по владельцам (зеркалит tag_colors в SQLite). */
  readonly tags = {
    colors: async (ownerId: string): Promise<Record<string, TagColorValue>> => {
      const owner = assertOwnerId(ownerId);
      // Копия: потребитель не сможет мутировать внутреннее состояние адаптера
      return { ...(this.readTagColors()[owner] ?? {}) };
    },

    setColor: async (ownerId: string, tag: string, color: TagColorValue): Promise<void> => {
      const owner = assertOwnerId(ownerId);
      if (typeof tag !== 'string' || tag.trim() === '') {
        throw new Error('Некорректный тег');
      }
      if (tag.trim().length > MAX_TAG_LENGTH) {
        throw new Error(`Тег: не больше ${MAX_TAG_LENGTH} символов`);
      }
      // Именованный пресет либо нормализуемый hex (запись — канонический
      // `#rrggbb` в нижнем регистре); зеркалит валидацию SQLite-репозитория
      if (!isValidTagColorValue(color)) {
        throw new Error('Некорректный цвет тега');
      }
      // РЕШЕНИЕ: строка хранится всегда (явный override), операции
      // «сбросить цвет» в UI v1 нет — модель совпадает с SQLite-бэкендом
      const all = this.readTagColors();
      const ownerColors = { ...(all[owner] ?? {}) };
      ownerColors[tag.trim()] = normalizeHexColor(color) ?? color;
      all[owner] = ownerColors;
      this.writeTagColors(all);
    },
  };

  readonly columns = {
    // v1.42.0: все операции — в разрезе досок; переименование/цвет/
    // удаление адресные по id (id глобально уникален), уникальность
    // заголовка и «последний столбец» — в пределах доски
    list: async (boardId: string): Promise<BoardColumn[]> => this.readBoardColumns(boardId),

    create: async (boardId: string, input: ColumnInput): Promise<BoardColumn> => {
      if (typeof input !== 'object' || input === null || Array.isArray(input)) {
        throw new Error('Некорректные данные столбца');
      }
      if (!this.readBoards().some((board) => board.id === boardId)) {
        throw new Error('Доска не найдена');
      }
      const title = this.assertColumnTitle((input as { title?: unknown }).title, boardId);
      const columns = this.readBoardColumns(boardId);
      // position нового столбца = max(position) + 1 (при пустой доске — 0)
      const position = columns.reduce((max, c) => Math.max(max, c.position), -1) + 1;
      const column: BoardColumn = {
        id: makeId(),
        title,
        position,
        color: normalizeColumnColor((input as { color?: unknown }).color),
        isDone: false,
        createdAt: new Date().toISOString(),
      };
      this.writeBoardColumns(boardId, [...columns, column]);
      return column;
    },

    rename: async (id: string, title: string): Promise<BoardColumn> => {
      const map = this.readColumnsByBoard();
      const boardId = Object.keys(map).find((key) => map[key].some((column) => column.id === id));
      if (boardId === undefined) throw new Error('Столбец не найден');
      const columns = this.readBoardColumns(boardId);
      const index = columns.findIndex((c) => c.id === id);
      if (index === -1) throw new Error('Столбец не найден');
      const normalizedTitle = this.assertColumnTitle(title, boardId, id);
      const updated: BoardColumn = { ...columns[index], title: normalizedTitle };
      const next = [...columns];
      next[index] = updated;
      this.writeBoardColumns(boardId, next);
      return updated;
    },

    /**
     * Меняет цвет существующего столбца: именованный пресет либо
     * нормализуемый hex (запись — канонический `#rrggbb`, в нижнем
     * регистре). Валидация зеркалит main-процесс.
     */
    setColor: async (id: string, color: ColumnColorValue): Promise<BoardColumn> => {
      // Строгая проверка (не тихая нормализация): смена цвета —
      // адресная операция с готовым значением из UI
      if (!isValidColumnColorValue(color)) {
        throw new Error('Некорректный цвет столбца');
      }
      const map = this.readColumnsByBoard();
      const boardId = Object.keys(map).find((key) => map[key].some((column) => column.id === id));
      if (boardId === undefined) throw new Error('Столбец не найден');
      const columns = this.readBoardColumns(boardId);
      const index = columns.findIndex((c) => c.id === id);
      if (index === -1) throw new Error('Столбец не найден');
      const updated: BoardColumn = { ...columns[index], color: normalizeColumnColor(color) };
      const next = [...columns];
      next[index] = updated;
      this.writeBoardColumns(boardId, next);
      return updated;
    },

    /** Переписывает position столбцов ДОСКИ по порядку orderedIds (0..n-1), зеркалит SQLite-репозиторий. */
    reorder: async (boardId: string, orderedIds: string[]): Promise<BoardColumn[]> => {
      const columns = this.readBoardColumns(boardId);
      // Валидация зеркалит main-процесс: набор id обязан совпадать
      // со столбцами этой доски (чужой id — ошибка)
      assertReorderIds(orderedIds, columns);
      const positionById = new Map<string, number>(
        orderedIds.map((id, index) => [id, index] as [string, number]),
      );
      const sorted = columns
        .map((column) => ({
          ...column,
          position: positionById.get(column.id) ?? column.position,
        }))
        .sort((a, b) => a.position - b.position);
      this.writeBoardColumns(boardId, sorted);
      return sorted;
    },

    remove: async (id: string, moveToColumnId?: string): Promise<void> => {
      const map = this.readColumnsByBoard();
      const boardId = Object.keys(map).find((key) => map[key].some((column) => column.id === id));
      if (boardId === undefined) throw new Error('Столбец не найден');
      const columns = this.readBoardColumns(boardId);
      const target = columns.find((c) => c.id === id);
      if (!target) throw new Error('Столбец не найден');
      // Done — семантический «выполнено», его удалять нельзя
      if (target.id === 'done' || target.isDone) {
        throw new Error('Столбец Done удалить нельзя');
      }
      // «Последний столбец» — в пределах ДОСКИ (v1.42.0)
      if (columns.length <= 1) {
        throw new Error('Нельзя удалить последний столбец');
      }

      const tasks = this.readTasks();
      const affected = tasks.filter((t) => t.columnId === id);
      if (affected.length > 0 && !moveToColumnId) {
        throw new Error('В столбце есть задачи — выберите, куда их перенести');
      }
      if (moveToColumnId) {
        if (moveToColumnId === id) {
          throw new Error('Нельзя переносить задачи в удаляемый столбец');
        }
        // v1.42.0: перенос только в столбец ТОЙ ЖЕ доски
        if (!columns.some((c) => c.id === moveToColumnId)) {
          throw new Error('Столбец для переноса не найден');
        }
      }

      // Атомарно на уровне адаптера: сначала задачи, затем столбцы
      if (moveToColumnId) {
        this.writeTasks(
          tasks.map((t) => (t.columnId === id ? { ...t, columnId: moveToColumnId } : t)),
        );
      }
      this.writeBoardColumns(
        boardId,
        columns.filter((c) => c.id !== id),
      );
    },
  };

  /** Пользовательские темы: глобальный список (зеркалит custom_themes в SQLite). */
  readonly customThemes = {
    list: async (): Promise<CustomTheme[]> =>
      // Копия массива с копиями цветов: потребитель не мутирует адаптер
      this.readCustomThemes().map((theme) => ({ ...theme, colors: { ...theme.colors } })),

    save: async (input: CustomThemeInput): Promise<CustomTheme> => {
      // Строгая валидация зеркалит main-процесс: имя, шесть hex, id?,
      // опциональные эффекты/градиенты (v1.19.0)
      const normalized = assertCustomThemeInput(input);
      const themes = this.readCustomThemes();
      if (normalized.id !== undefined) {
        const index = themes.findIndex((theme) => theme.id === normalized.id);
        if (index === -1) throw new Error('Тема не найдена');
        const updated: CustomTheme = {
          id: normalized.id,
          name: normalized.name,
          colors: normalized.colors,
          createdAt: themes[index].createdAt,
        };
        if (normalized.columnEffects !== undefined)
          updated.columnEffects = normalized.columnEffects;
        if (normalized.appBgGradient !== undefined)
          updated.appBgGradient = normalized.appBgGradient;
        if (normalized.appBgEffects !== undefined) updated.appBgEffects = normalized.appBgEffects;
        if (normalized.columnGradient !== undefined)
          updated.columnGradient = normalized.columnGradient;
        if (normalized.sidebarEffects !== undefined)
          updated.sidebarEffects = normalized.sidebarEffects;
        if (normalized.sidebarGradient !== undefined)
          updated.sidebarGradient = normalized.sidebarGradient;
        const next = [...themes];
        next[index] = updated;
        this.writeCustomThemes(next);
        return { ...updated, colors: { ...updated.colors } };
      }
      const created: CustomTheme = {
        id: makeId(),
        name: normalized.name,
        colors: normalized.colors,
        createdAt: new Date().toISOString(),
      };
      if (normalized.columnEffects !== undefined) created.columnEffects = normalized.columnEffects;
      if (normalized.appBgGradient !== undefined) created.appBgGradient = normalized.appBgGradient;
      if (normalized.appBgEffects !== undefined) created.appBgEffects = normalized.appBgEffects;
      if (normalized.columnGradient !== undefined)
        created.columnGradient = normalized.columnGradient;
      if (normalized.sidebarEffects !== undefined)
        created.sidebarEffects = normalized.sidebarEffects;
      if (normalized.sidebarGradient !== undefined)
        created.sidebarGradient = normalized.sidebarGradient;
      // Новые сверху — как ORDER BY created_at DESC репозитория
      this.writeCustomThemes([created, ...themes]);
      return { ...created, colors: { ...created.colors } };
    },

    remove: async (id: string): Promise<CustomTheme[]> => {
      if (typeof id !== 'string' || id.length === 0 || id.length > MAX_CUSTOM_THEME_ID_LENGTH) {
        throw new Error('Некорректный id темы');
      }
      const themes = this.readCustomThemes();
      // Удаление + сброс активной темы «атомарны» на уровне адаптера
      // (зеркалит транзакцию репозитория)
      this.writeCustomThemes(themes.filter((theme) => theme.id !== id));
      const settings = this.readSettings();
      if (settings.activeCustomThemeId === id) {
        this.storage.setItem(
          SETTINGS_KEY,
          JSON.stringify({ ...settings, activeCustomThemeId: null }),
        );
      }
      return this.customThemes.list();
    },
  };

  readonly settings = {
    getAll: async (): Promise<Settings> => this.readSettings(),

    set: async (patch: Partial<Settings>): Promise<Settings> => {
      // Валидация зеркалит main-процесс (repositories.ts)
      if (typeof patch === 'object' && patch !== null) {
        if (
          patch.theme !== undefined &&
          !(THEME_MODES as readonly string[]).includes(patch.theme)
        ) {
          throw new Error('Некорректная тема оформления');
        }
        if (
          patch.colorProfile !== undefined &&
          !(COLOR_PROFILE_VALUES as readonly string[]).includes(patch.colorProfile)
        ) {
          throw new Error('Некорректный цветовой профиль');
        }
        if (
          patch.language !== undefined &&
          !(LANGUAGES as readonly string[]).includes(patch.language)
        ) {
          throw new Error('Некорректный язык интерфейса');
        }
        if (
          patch.fontFamily !== undefined &&
          !(FONT_FAMILY_VALUES as readonly string[]).includes(patch.fontFamily)
        ) {
          throw new Error('Некорректное семейство шрифта');
        }
        if (
          patch.blurShape !== undefined &&
          !(BLUR_SHAPES as readonly string[]).includes(patch.blurShape)
        ) {
          throw new Error('Некорректная форма размытия фона');
        }
        // v1.37.0: срок хранения корзины — набор значений зеркалит
        // валидацию write() репозитория настроек
        if (
          patch.trashRetention !== undefined &&
          !(TRASH_RETENTIONS as readonly string[]).includes(patch.trashRetention)
        ) {
          throw new Error('Некорректный срок хранения корзины');
        }
        if (
          patch.deadlineThresholdHours !== undefined &&
          !THRESHOLDS.includes(Number(patch.deadlineThresholdHours))
        ) {
          throw new Error('Некорректный порог дедлайна');
        }
        // Активная тема: null либо id существующей темы (зеркалит
        // проверку selectThemeExists репозитория настроек)
        if (patch.activeCustomThemeId !== undefined) {
          const id = patch.activeCustomThemeId;
          if (id !== null) {
            if (
              typeof id !== 'string' ||
              id.length === 0 ||
              id.length > MAX_CUSTOM_THEME_ID_LENGTH
            ) {
              throw new Error('Некорректный id активной темы');
            }
            if (!this.readCustomThemes().some((theme) => theme.id === id)) {
              throw new Error('Тема не найдена');
            }
          }
        }
      }
      const next = { ...this.readSettings(), ...patch };
      this.storage.setItem(SETTINGS_KEY, JSON.stringify(next));
      // Смена срока на «безвозвратно» вычищает корзины всех
      // владельцев сразу (зеркалит purgeTrashAtStartup main-процесса)
      if (patch.trashRetention === 'off') this.purgeTrashForAllOwners('off');
      return next;
    },
  };
}

/**
 * Формирует задачу из значений полей существующей задачи и патча.
 * Вся валидация — в общем assertTaskInput (как в main-процессе).
 */
function mergePatch(existing: Task, patch: Partial<TaskInput>): TaskInput {
  return assertTaskInput({
    title: existing.title,
    description: existing.description,
    deadline: existing.deadline,
    priority: existing.priority,
    tags: existing.tags,
    columnId: existing.columnId,
    ...patch,
  });
}
// ============================================================
// [END: localStorage-адаптер]
// ============================================================
