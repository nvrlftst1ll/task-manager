// ============================================================
// [START: Репозитории задач, столбцов и настроек (чистый better-sqlite3)]
// Модуль НЕ импортирует electron — только better-sqlite3 и общие
// типы. Благодаря этому он полностью покрыт integration-тестами
// (vitest + in-memory база) без запуска Electron.
// ============================================================
import type Database from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import {
  COLOR_PROFILES,
  CUSTOM_THEME_COLOR_KEYS,
  CUSTOM_THEME_SLOT_KEYS,
  DEADLINE_THRESHOLDS,
  DEFAULT_COLUMNS,
  DEFAULT_SETTINGS,
  FONT_FAMILIES,
  LANGUAGES,
  TAG_COLORS,
  type BoardColumn,
  type ColorProfile,
  type CustomTheme,
  type FontFamily,
  type Language,
  type Settings,
  type TagColorValue,
  type Task,
  type TaskInput,
  type ThemeMode,
} from '../../src/types';
import {
  assertCustomThemeInput,
  assertOwnerId,
  assertTaskInput,
  isColumnTitleUnique,
  MAX_TAG_LENGTH,
  MAX_CUSTOM_THEME_ID_LENGTH,
  normalizeColumnColor,
  normalizeColumnEffects,
  normalizeSurfaceEffects,
  normalizeSurfaceGradient,
  validateColumnTitle,
} from '../../src/lib/validation';
import {
  isValidColumnColorValue,
  isValidTagColorValue,
  normalizeHexColor,
} from '../../src/lib/color';
import { assertReorderIds } from '../../src/lib/columns';

/** Сырая строка таблицы tasks. */
interface TaskRow {
  id: string;
  title: string;
  description: string;
  deadline: string | null;
  priority: string;
  /** Теги упакованы в JSON-строку (SQLite не хранит массивы). */
  tags: string;
  /**
   * Легаси-колонка статуса. Не читается и не пишется с момента
   * появления column_id, но остаётся в схеме для совместимости.
   */
  status: string;
  /** Столбец доски (ссылка на columns.id). */
  column_id: string | null;
  /** Владелец задачи (id профиля; 'local' — до появления авторизации). */
  owner_id: string;
  created_at: string;
  updated_at: string;
  /** Признак архива: 0 — на доске, 1 — в архиве. */
  archived: number;
  /** Момент архивации в ISO 8601 (NULL для неархивных). */
  archived_at: string | null;
}

/** Сырая строка таблицы columns. */
interface ColumnRow {
  id: string;
  title: string;
  position: number;
  color: string;
  is_done: number;
  created_at: string;
}

/** Сырая строка таблицы tag_colors. */
interface TagColorRow {
  owner_id: string;
  tag: string;
  color: string;
}

/** Сырая строка таблицы custom_themes (цветы — JSON-строка). */
interface CustomThemeRow {
  id: string;
  name: string;
  colors: string;
  created_at: string;
}

/**
 * Создаёт схему БД (идемпотентно — безопасно при каждом запуске)
 * и выполняет миграции:
 * 1) таблица columns (если её нет);
 * 2) защищённый ALTER tasks ADD COLUMN column_id + бэкфилл из статуса;
 * 3) защищённые ALTER tasks ADD COLUMN archived / archived_at
 *    (базы до архива этих колонок не имеют);
 * 4) защищённый ALTER tasks ADD COLUMN owner_id + бэкфилл 'local'
 *    (базы до локальной авторизации владельца не хранят);
 * 5) сид трёх дефолтных столбцов, если columns пуста;
 * 6) таблица tag_colors цветов тегов (бэкфилл не нужен:
 *    отсутствующая строка = детерминированный дефолт тега).
 * @param db открытое соединение better-sqlite3
 */
export function prepareDatabase(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS tasks (
      id          TEXT PRIMARY KEY,
      title       TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      deadline    TEXT,
      priority    TEXT NOT NULL DEFAULT 'medium',
      tags        TEXT NOT NULL DEFAULT '[]',
      status      TEXT NOT NULL DEFAULT 'todo',
      column_id   TEXT,
      owner_id    TEXT NOT NULL DEFAULT 'local',
      created_at  TEXT NOT NULL,
      updated_at  TEXT NOT NULL,
      archived    INTEGER NOT NULL DEFAULT 0,
      archived_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_tasks_status     ON tasks(status);
    CREATE INDEX IF NOT EXISTS idx_tasks_deadline   ON tasks(deadline);
    CREATE TABLE IF NOT EXISTS settings (
      key   TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS columns (
      id         TEXT PRIMARY KEY,
      title      TEXT NOT NULL,
      position   INTEGER NOT NULL,
      color      TEXT NOT NULL DEFAULT 'slate',
      is_done    INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS tag_colors (
      owner_id TEXT NOT NULL,
      tag      TEXT NOT NULL,
      color    TEXT NOT NULL,
      PRIMARY KEY (owner_id, tag)
    );
    CREATE TABLE IF NOT EXISTS custom_themes (
      id         TEXT PRIMARY KEY,
      name       TEXT NOT NULL,
      colors     TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  // Защищённый ALTER: добавляем column_id только если его ещё нет
  // (базы старой схемы таблицу tasks уже имеют — без этой колонки).
  // Индекс по column_id создаём строго ПОСЛЕ этого — иначе на старой
  // базе CREATE INDEX упадёт раньше ALTER
  const taskColumns = db.prepare('PRAGMA table_info(tasks)').all() as { name: string }[];
  if (!taskColumns.some((column) => column.name === 'column_id')) {
    db.exec('ALTER TABLE tasks ADD COLUMN column_id TEXT');
  }
  db.exec('CREATE INDEX IF NOT EXISTS idx_tasks_column_id ON tasks(column_id)');

  // Бэкфилл: id дефолтных столбцов совпадают со старыми значениями
  // статуса, поэтому перенос — тривиальное присваивание
  db.exec(`UPDATE tasks SET column_id = status WHERE column_id IS NULL OR column_id = ''`);

  // Защищённый ALTER архива: старые базы таблицу tasks имеют без
  // этих колонок. Дефолт 0 = «на доске», NULL = «не была в архиве»
  // (сверяем по свежему PRAGMA — список мог измениться выше)
  const taskColumnsAfter = db.prepare('PRAGMA table_info(tasks)').all() as { name: string }[];
  if (!taskColumnsAfter.some((column) => column.name === 'archived')) {
    db.exec('ALTER TABLE tasks ADD COLUMN archived INTEGER NOT NULL DEFAULT 0');
  }
  if (!taskColumnsAfter.some((column) => column.name === 'archived_at')) {
    db.exec('ALTER TABLE tasks ADD COLUMN archived_at TEXT');
  }

  // Защищённый ALTER владельца: базы до локальной авторизации колонки
  // owner_id не имеют. Бэкфилл 'local' — все старые задачи достаются
  // псевдовладельцу «до входа» и после регистрации не видны (осознанно)
  const taskColumnsWithOwner = db.prepare('PRAGMA table_info(tasks)').all() as { name: string }[];
  if (!taskColumnsWithOwner.some((column) => column.name === 'owner_id')) {
    db.exec('ALTER TABLE tasks ADD COLUMN owner_id TEXT');
  }
  db.exec("UPDATE tasks SET owner_id = 'local' WHERE owner_id IS NULL OR owner_id = ''");
  db.exec('CREATE INDEX IF NOT EXISTS idx_tasks_owner_id ON tasks(owner_id)');

  seedDefaultColumns(db);
}

/**
 * Засеивает три дефолтных столбца, если таблица columns пуста.
 * @param db открытое соединение (схема уже создана)
 */
function seedDefaultColumns(db: Database.Database): void {
  const counter = db.prepare('SELECT COUNT(*) AS n FROM columns').get() as { n: number };
  if (counter.n > 0) return;

  const insert = db.prepare(
    `INSERT INTO columns (id, title, position, color, is_done, created_at)
     VALUES (@id, @title, @position, @color, @is_done, @created_at)`,
  );
  const createdAt = new Date().toISOString();
  const seed = db.transaction(() => {
    for (const def of DEFAULT_COLUMNS) {
      insert.run({
        id: def.id,
        title: def.title,
        position: def.position,
        color: def.color,
        is_done: def.isDone ? 1 : 0,
        created_at: createdAt,
      });
    }
  });
  seed();
}

/**
 * Преобразует строку БД в доменную модель Task.
 * @param row строка таблицы tasks
 */
export function rowToTask(row: TaskRow): Task {
  let tags: string[] = [];
  try {
    const parsed: unknown = JSON.parse(row.tags);
    if (Array.isArray(parsed)) tags = parsed.filter((t): t is string => typeof t === 'string');
  } catch {
    // повреждённый JSON в tags не должен ронять приложение — начинаем с пустого списка
    tags = [];
  }
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    deadline: row.deadline,
    priority: row.priority as Task['priority'],
    tags,
    columnId: row.column_id ?? 'todo',
    ownerId: row.owner_id ?? 'local',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    archived: row.archived === 1,
    archivedAt: row.archived_at ?? null,
  };
}

/**
 * Преобразует строку БД в доменную модель BoardColumn.
 * @param row строка таблицы columns
 */
function rowToColumn(row: ColumnRow): BoardColumn {
  return {
    id: row.id,
    title: row.title,
    position: row.position,
    color: normalizeColumnColor(row.color),
    isDone: row.is_done === 1,
    createdAt: row.created_at,
  };
}

/** Контракт репозитория задач (используется и в integration-тестах). */
export interface TaskRepository {
  /** Только НЕархивированные задачи владельца (для доски). */
  list(ownerId: string): Task[];
  /** Только архивные задачи владельца, новые сверху (для окна архива). */
  listArchived(ownerId: string): Task[];
  get(id: string): Task | null;
  /** Создаёт задачу; владелец приходит аргументом, а не в input. */
  create(input: unknown, ownerId: string): Task;
  /** Обновляет задачу ВЛАДЕЛЬЦА (чужая — «не найдена», security-check SEC-004). */
  update(id: string, patch: unknown, ownerId: string): Task;
  /** Удаляет задачу владельца (чужая — «не найдена»). */
  remove(id: string, ownerId: string): boolean;
  /** Убирает задачу владельца с доски в архив (любую — осознанное действие). */
  archive(id: string, ownerId: string): Task;
  /**
   * Архивирует все выполненные (в isDone-столбце) неархивированные
   * задачи владельца; при непустом tag — только задачи с этим тегом
   * (сравнение тегов без учёта регистра). Возвращает число
   * заархивированных.
   */
  archiveDone(tag: string | undefined, ownerId: string): number;
  /**
   * Архивирует неархивированные задачи владельца в КОНКРЕТНОМ
   * столбце (массовая архивация из меню «⋮» столбца); при непустом
   * tag — только задачи с этим тегом (сравнение тегов без учёта
   * регистра). Столбец обязан существовать (иначе ошибка).
   * Возвращает число заархивированных.
   */
  archiveDoneInColumn(columnId: string, tag: string | undefined, ownerId: string): number;
  /** Возвращает архивную задачу владельца на доску (в её прежний столбец). */
  restore(id: string, ownerId: string): Task;
  /**
   * Полное удаление ВСЕХ задач владельца, включая архив («сброс
   * данных» в настройках). Возвращает число удалённых строк.
   */
  deleteAll(ownerId: string): number;
  /** Незакрытые задачи владельца с дедлайном (для наблюдателя уведомлений). */
  findWithDeadlines(ownerId: string): Task[];
}

/**
 * Создаёт репозиторий задач поверх готового соединения.
 * @param db открытое соединение better-sqlite3 (схема уже создана)
 */
export function createTaskRepository(db: Database.Database): TaskRepository {
  const selectById = db.prepare('SELECT * FROM tasks WHERE id = ?');
  // Задача конкретного владельца: чужая задача для операций владельца
  // «не найдена» (WHERE id = ? AND owner_id = ?)
  const selectByIdAndOwner = db.prepare('SELECT * FROM tasks WHERE id = ? AND owner_id = ?');
  // Задачи без дедлайна — в конце; внутри — по возрастанию дедлайна.
  // Только НЕархивированные задачи владельца: доска не видит архив
  const selectAllSorted = db.prepare(
    `SELECT * FROM tasks
     WHERE archived = 0 AND owner_id = ?
     ORDER BY (deadline IS NULL) ASC, datetime(deadline) ASC, datetime(created_at) DESC`,
  );
  // Архив: новые сверху (по моменту архивации)
  const selectArchived = db.prepare(
    `SELECT * FROM tasks
     WHERE archived = 1 AND owner_id = ?
     ORDER BY datetime(archived_at) DESC, datetime(created_at) DESC`,
  );
  // «Не выполнено» = задача НЕ в столбце с is_done = 1. LEFT JOIN +
  // COALESCE, чтобы задачи с осиротевшим column_id не терялись.
  // Архивные задачи и чужие владельцы из уведомлений исключены
  const selectWithDeadlines = db.prepare(
    `SELECT tasks.* FROM tasks
     LEFT JOIN columns ON columns.id = tasks.column_id
     WHERE COALESCE(columns.is_done, 0) = 0 AND tasks.archived = 0
       AND tasks.owner_id = ? AND tasks.deadline IS NOT NULL`,
  );
  // Выполненные (в isDone-столбце) и ещё не в архиве — кандидаты
  // для массовой архивации (фильтр по тегу — на стороне JS)
  const selectDoneNotArchived = db.prepare(
    `SELECT tasks.* FROM tasks
     LEFT JOIN columns ON columns.id = tasks.column_id
     WHERE COALESCE(columns.is_done, 0) = 1 AND tasks.archived = 0 AND tasks.owner_id = ?`,
  );
  // Неархивированные задачи КОНКРЕТНОГО столбца владельца — кандидаты
  // массовой архивации из меню этого столбца (фильтр по тегу — на JS)
  const selectByColumnNotArchived = db.prepare(
    `SELECT * FROM tasks
     WHERE column_id = ? AND archived = 0 AND owner_id = ?`,
  );
  const selectColumnExists = db.prepare('SELECT id FROM columns WHERE id = ?');
  // status не пишем (остаётся дефолтным): домен работает только с column_id.
  // archived/archived_at не пишем: перевод в архив — отдельная операция.
  // owner_id пишется только при создании: владелец не меняется через update
  const insertTask = db.prepare(
    `INSERT INTO tasks (id, title, description, deadline, priority, tags, column_id, owner_id, created_at, updated_at)
     VALUES (@id, @title, @description, @deadline, @priority, @tags, @column_id, @owner_id, @created_at, @updated_at)`,
  );
  const updateTask = db.prepare(
    `UPDATE tasks
     SET title = @title, description = @description, deadline = @deadline,
         priority = @priority, tags = @tags, column_id = @column_id, updated_at = @updated_at
     WHERE id = @id AND owner_id = @owner_id`,
  );
  const deleteTask = db.prepare('DELETE FROM tasks WHERE id = ? AND owner_id = ?');
  const markArchived = db.prepare(
    'UPDATE tasks SET archived = 1, archived_at = ? WHERE id = ? AND owner_id = ?',
  );
  const markRestored = db.prepare(
    'UPDATE tasks SET archived = 0, archived_at = NULL WHERE id = ? AND owner_id = ?',
  );
  // Сброс данных: ВСЕ задачи владельца (доска + архив) одним запросом
  const deleteAllByOwner = db.prepare('DELETE FROM tasks WHERE owner_id = ?');

  function assertRow(row: TaskRow | undefined): Task {
    if (!row) throw new Error('Задача не найдена');
    return rowToTask(row);
  }

  /**
   * Загружает задачу владельца: чужая или несуществующая задача
   * одинаково «не найдена» — без раскрытия чужих данных.
   * @param id идентификатор задачи
   * @param ownerId идентификатор владельца
   */
  function assertOwnerRow(id: string, ownerId: string): Task {
    const row = selectByIdAndOwner.get(id, ownerId) as TaskRow | undefined;
    return assertRow(row);
  }

  /**
   * Гарантирует, что столбец с таким id существует на доске.
   * @param columnId проверяемый идентификатор столбца
   */
  function assertColumnExists(columnId: string): void {
    const row = selectColumnExists.get(columnId) as { id: string } | undefined;
    if (!row) throw new Error('Столбец не найден');
  }

  return {
    list(ownerId: string): Task[] {
      const owner = assertOwnerId(ownerId);
      return (selectAllSorted.all(owner) as TaskRow[]).map(rowToTask);
    },

    get(id: string): Task | null {
      const row = selectById.get(id) as TaskRow | undefined;
      return row ? rowToTask(row) : null;
    },

    create(input: unknown, ownerId: string): Task {
      const taskInput = assertTaskInput(input);
      const owner = assertOwnerId(ownerId);
      assertColumnExists(taskInput.columnId);
      const now = new Date().toISOString();
      const task: Task = {
        id: randomUUID(),
        ownerId: owner,
        createdAt: now,
        updatedAt: now,
        archived: false,
        archivedAt: null,
        ...taskInput,
      };
      insertTask.run({
        id: task.id,
        title: task.title,
        description: task.description,
        deadline: task.deadline,
        priority: task.priority,
        tags: JSON.stringify(task.tags),
        column_id: task.columnId,
        owner_id: owner,
        created_at: task.createdAt,
        updated_at: task.updatedAt,
      });
      return task;
    },

    update(id: string, patch: unknown, ownerId: string): Task {
      // Скоуп владельца (security-check SEC-004): чужая задача неотличима
      // от несуществующей — «Задача не найдена», без раскрытия чужих данных
      const owner = assertOwnerId(ownerId);
      const existing = assertOwnerRow(id, owner);
      // Сливаем патч с текущими значениями и прогоняем через полную валидацию —
      // так некорректный патч не сможет «испортить» задачу частично
      const merged = {
        title: existing.title,
        description: existing.description,
        deadline: existing.deadline,
        priority: existing.priority,
        tags: existing.tags,
        columnId: existing.columnId,
        ...(typeof patch === 'object' && patch !== null ? patch : {}),
      };
      const taskInput: TaskInput = assertTaskInput(merged);
      assertColumnExists(taskInput.columnId);
      const updated: Task = {
        ...existing,
        ...taskInput,
        updatedAt: new Date().toISOString(),
      };
      updateTask.run({
        id: updated.id,
        title: updated.title,
        description: updated.description,
        deadline: updated.deadline,
        priority: updated.priority,
        tags: JSON.stringify(updated.tags),
        column_id: updated.columnId,
        updated_at: updated.updatedAt,
        owner_id: owner,
      });
      return updated;
    },

    remove(id: string, ownerId: string): boolean {
      const owner = assertOwnerId(ownerId);
      const info = deleteTask.run(id, owner);
      return info.changes > 0;
    },

    listArchived(ownerId: string): Task[] {
      const owner = assertOwnerId(ownerId);
      return (selectArchived.all(owner) as TaskRow[]).map(rowToTask);
    },

    archive(id: string, ownerId: string): Task {
      const owner = assertOwnerId(ownerId);
      const existing = assertOwnerRow(id, owner);
      const archivedAt = new Date().toISOString();
      // Архивировать можно любую задачу владельца — это осознанное
      // действие пользователя (массовая архивация — только выполненные)
      markArchived.run(archivedAt, id, owner);
      const archived: Task = { ...existing, archived: true, archivedAt };
      return archived;
    },

    archiveDone(tag: string | undefined, ownerId: string): number {
      // Пустой/нестроковый тег = «все выполненные».
      // Сравнение тегов — БЕЗ УЧЁТА РЕГИСТРА (обе стороны приводятся
      // к lowercase): пользовательский тег «Работа» совпадает с «работа»
      const owner = assertOwnerId(ownerId);
      const candidates = selectDoneNotArchived.all(owner) as TaskRow[];
      const wantedTag = typeof tag === 'string' ? tag.trim().toLowerCase() : '';
      const targets = candidates
        .map(rowToTask)
        .filter((task) => wantedTag === '' || task.tags.some((t) => t.toLowerCase() === wantedTag));
      if (targets.length === 0) return 0;

      // Атомарно: либо заархивированы все найденные, либо ни одна
      const archivedAt = new Date().toISOString();
      const archiveAll = db.transaction(() => {
        for (const task of targets) markArchived.run(archivedAt, task.id, owner);
      });
      archiveAll();
      return targets.length;
    },

    archiveDoneInColumn(columnId: string, tag: string | undefined, ownerId: string): number {
      // Скоуп массовой архивации из меню столбца: только задачи
      // ЭТОГО столбца. Пустой/нестроковый тег = «все задачи столбца»;
      // сравнение тегов — БЕЗ УЧЁТА РЕГИСТРА (как в archiveDone)
      const owner = assertOwnerId(ownerId);
      assertColumnExists(columnId);
      const candidates = selectByColumnNotArchived.all(columnId, owner) as TaskRow[];
      const wantedTag = typeof tag === 'string' ? tag.trim().toLowerCase() : '';
      const targets = candidates
        .map(rowToTask)
        .filter((task) => wantedTag === '' || task.tags.some((t) => t.toLowerCase() === wantedTag));
      if (targets.length === 0) return 0;

      // Атомарно: либо заархивированы все найденные, либо ни одна
      const archivedAt = new Date().toISOString();
      const archiveAll = db.transaction(() => {
        for (const task of targets) markArchived.run(archivedAt, task.id, owner);
      });
      archiveAll();
      return targets.length;
    },

    restore(id: string, ownerId: string): Task {
      const owner = assertOwnerId(ownerId);
      const existing = assertOwnerRow(id, owner);
      // Столбец задачи не меняется: она возвращается туда, где была
      markRestored.run(id, owner);
      const restored: Task = { ...existing, archived: false, archivedAt: null };
      return restored;
    },

    deleteAll(ownerId: string): number {
      const owner = assertOwnerId(ownerId);
      const info = deleteAllByOwner.run(owner);
      return info.changes;
    },

    findWithDeadlines(ownerId: string): Task[] {
      const owner = assertOwnerId(ownerId);
      return (selectWithDeadlines.all(owner) as TaskRow[]).map(rowToTask);
    },
  };
}

// ------------------------------------------------------------
// Столбцы доски
// ------------------------------------------------------------

/** Контракт репозитория столбцов (используется и в integration-тестах). */
export interface ColumnRepository {
  list(): BoardColumn[];
  create(input: unknown): BoardColumn;
  rename(id: string, title: string): BoardColumn;
  /** Меняет цвет существующего столбца: пресет COLUMN_COLORS или hex. */
  setColor(id: string, color: string): BoardColumn;
  /** Переписывает position по порядку orderedIds (0..n-1), транзакционно. */
  reorder(orderedIds: string[]): BoardColumn[];
  remove(id: string, moveToColumnId?: string): void;
}

/**
 * Создаёт репозиторий столбцов поверх готового соединения.
 * Инварианты: заголовок 1..40 символов и уникален без учёта
 * регистра; столбец Done и последний столбец удалить нельзя;
 * пользовательские столбцы всегда isDone = false.
 * @param db открытое соединение better-sqlite3 (схема уже создана)
 */
export function createColumnRepository(db: Database.Database): ColumnRepository {
  const selectAll = db.prepare(
    'SELECT * FROM columns ORDER BY position ASC, datetime(created_at) ASC',
  );
  const selectById = db.prepare('SELECT * FROM columns WHERE id = ?');
  const selectTaskCount = db.prepare('SELECT COUNT(*) AS n FROM tasks WHERE column_id = ?');
  const insertColumn = db.prepare(
    `INSERT INTO columns (id, title, position, color, is_done, created_at)
     VALUES (@id, @title, @position, @color, 0, @created_at)`,
  );
  const updateTitle = db.prepare('UPDATE columns SET title = ? WHERE id = ?');
  const updateColor = db.prepare('UPDATE columns SET color = ? WHERE id = ?');
  const updatePosition = db.prepare('UPDATE columns SET position = ? WHERE id = ?');
  const deleteColumn = db.prepare('DELETE FROM columns WHERE id = ?');
  const moveTasks = db.prepare('UPDATE tasks SET column_id = ? WHERE column_id = ?');

  /** Все столбцы доски (отсортированные). */
  function list(): BoardColumn[] {
    return (selectAll.all() as ColumnRow[]).map(rowToColumn);
  }

  /**
   * Валидирует и обрезает заголовок столбца, проверяя уникальность
   * на доске (без учёта регистра, исключая столбец excludeId).
   * @param rawTitle сырое значение заголовка
   * @param excludeId id столбца, который не участвует в сравнении
   * @returns обрезанный заголовок
   * @throws Error при пустом/длинном/дублирующемся заголовке
   */
  function assertTitle(rawTitle: unknown, excludeId?: string): string {
    if (typeof rawTitle !== 'string') {
      throw new Error('Укажите название столбца');
    }
    const titleError = validateColumnTitle(rawTitle);
    if (titleError) throw new Error(titleError);
    const title = rawTitle.trim();
    if (!isColumnTitleUnique(title, list(), excludeId)) {
      throw new Error(`Столбец «${title}» уже существует`);
    }
    return title;
  }

  return {
    list,

    create(input: unknown): BoardColumn {
      if (typeof input !== 'object' || input === null || Array.isArray(input)) {
        throw new Error('Некорректные данные столбца');
      }
      const { title, color } = input as { title?: unknown; color?: unknown };
      const normalizedTitle = assertTitle(title);
      const columns = list();
      // position нового столбца = max(position) + 1 (при пустой доске — 0)
      const position = columns.reduce((max, c) => Math.max(max, c.position), -1) + 1;
      const column: BoardColumn = {
        id: randomUUID(),
        title: normalizedTitle,
        position,
        color: normalizeColumnColor(color),
        isDone: false,
        createdAt: new Date().toISOString(),
      };
      insertColumn.run({
        id: column.id,
        title: column.title,
        position: column.position,
        color: column.color,
        created_at: column.createdAt,
      });
      return column;
    },

    rename(id: string, title: string): BoardColumn {
      const row = selectById.get(id) as ColumnRow | undefined;
      if (!row) throw new Error('Столбец не найден');
      const normalizedTitle = assertTitle(title, id);
      updateTitle.run(normalizedTitle, id);
      const updated = selectById.get(id) as ColumnRow;
      return rowToColumn(updated);
    },

    setColor(id: string, color: string): BoardColumn {
      const row = selectById.get(id) as ColumnRow | undefined;
      if (!row) throw new Error('Столбец не найден');
      // Строгая валидация (в отличие от молчаливой нормализации при
      // создании): смена цвета — адресная операция, неверное значение
      // на границе API обязано быть ошибкой, а не тихим 'slate'.
      // Допустимы именованные пресеты COLUMN_COLORS и нормализуемый
      // hex (`#rgb`/`#rrggbb`; пишется канонический нижний регистр)
      if (!isValidColumnColorValue(color)) {
        throw new Error('Некорректный цвет столбца');
      }
      updateColor.run(normalizeColumnColor(color), id);
      const updated = selectById.get(id) as ColumnRow;
      return rowToColumn(updated);
    },

    reorder(orderedIds: string[]): BoardColumn[] {
      // Набор id обязан точно совпадать с существующими столбцами —
      // проверка до транзакции, чтобы не частично переписать позиции
      assertReorderIds(orderedIds, list());
      // Атомарно: либо переписаны все позиции, либо ни одной
      const reorderTx = db.transaction(() => {
        orderedIds.forEach((id, index) => updatePosition.run(index, id));
      });
      reorderTx();
      return list();
    },

    remove(id: string, moveToColumnId?: string): void {
      const row = selectById.get(id) as ColumnRow | undefined;
      if (!row) throw new Error('Столбец не найден');
      // Done — семантический «выполнено», его удалять нельзя
      if (row.id === 'done' || row.is_done === 1) {
        throw new Error('Столбец Done удалить нельзя');
      }
      if (list().length <= 1) {
        throw new Error('Нельзя удалить последний столбец');
      }

      const taskCount = (selectTaskCount.get(id) as { n: number }).n;
      if (taskCount > 0 && !moveToColumnId) {
        throw new Error('В столбце есть задачи — выберите, куда их перенести');
      }
      if (moveToColumnId) {
        const target = selectById.get(moveToColumnId) as ColumnRow | undefined;
        if (!target) throw new Error('Столбец для переноса не найден');
        if (moveToColumnId === id) {
          throw new Error('Нельзя переносить задачи в удаляемый столбец');
        }
      }

      // Атомарно: сначала перенос задач, затем удаление столбца
      const removeTx = db.transaction(() => {
        if (moveToColumnId) moveTasks.run(moveToColumnId, id);
        deleteColumn.run(id);
      });
      removeTx();
    },
  };
}

// ------------------------------------------------------------
// Цвета тегов
// ------------------------------------------------------------

/**
 * Контракт репозитория цветов тегов (используется и в
 * integration-тестах). Строки хранятся как ЯВНЫЕ override'ы:
 * отсутствующая строка = детерминированный дефолт тега
 * (pickDefaultTagColor). Отдельной операции «сбросить цвет» нет
 * (модель UI v1), поэтому setColor всегда пишет строку.
 */
export interface TagRepository {
  /** Сохранённые цвета тегов владельца (только валидные записи). */
  colors(ownerId: string): Record<string, TagColorValue>;
  /** Устанавливает цвет тега владельца (пресет TAG_COLORS или hex). */
  setColor(ownerId: string, tag: string, color: string): void;
}

/**
 * Создаёт репозиторий цветов тегов поверх готового соединения.
 * Изоляция по владельцу — как у задач: цвета тегов одного профиля
 * не видны другому. Таблицу создаёт миграция prepareDatabase.
 * @param db открытое соединение better-sqlite3 (схема уже создана)
 */
export function createTagRepository(db: Database.Database): TagRepository {
  const selectByOwner = db.prepare('SELECT tag, color FROM tag_colors WHERE owner_id = ?');
  const upsert = db.prepare(
    `INSERT INTO tag_colors (owner_id, tag, color) VALUES (?, ?, ?)
     ON CONFLICT(owner_id, tag) DO UPDATE SET color = excluded.color`,
  );

  /**
   * Валидирует тег на границе API: непустая строка 1..24 символа
   * после обрезки пробелов (то же ограничение, что у тегов задач).
   * @param tag сырое значение тега
   * @returns обрезанный тег
   */
  function assertTag(tag: string): string {
    if (typeof tag !== 'string' || tag.trim() === '') {
      throw new Error('Некорректный тег');
    }
    const trimmed = tag.trim();
    if (trimmed.length > MAX_TAG_LENGTH) {
      throw new Error(`Тег: не больше ${MAX_TAG_LENGTH} символов`);
    }
    return trimmed;
  }

  return {
    colors(ownerId: string): Record<string, TagColorValue> {
      const owner = assertOwnerId(ownerId);
      const result: Record<string, TagColorValue> = {};
      // Повреждённое значение (руками в БД) тихо пропускается —
      // тег останется с детерминированным дефолтным цветом.
      // Валидный hex нормализуется (нижний регистр `#rrggbb`)
      for (const row of selectByOwner.all(owner) as TagColorRow[]) {
        if ((TAG_COLORS as readonly string[]).includes(row.color)) {
          result[row.tag] = row.color as TagColorValue;
        } else {
          const hex = normalizeHexColor(row.color);
          if (hex !== null) result[row.tag] = hex;
        }
      }
      return result;
    },

    setColor(ownerId: string, tag: string, color: string): void {
      const owner = assertOwnerId(ownerId);
      const normalizedTag = assertTag(tag);
      // Именованный пресет либо нормализуемый hex (записывается
      // канонический `#rrggbb` в нижнем регистре) — иначе ошибка
      if (!isValidTagColorValue(color)) {
        throw new Error('Некорректный цвет тега');
      }
      upsert.run(owner, normalizedTag, normalizeHexColor(color) ?? color);
    },
  };
}

// ------------------------------------------------------------
// Настройки
// ------------------------------------------------------------

/** Контракт репозитория настроек. */
export interface SettingsRepository {
  read(): Settings;
  write(patch: unknown): Settings;
}

const THEME_MODES: readonly ThemeMode[] = ['light', 'dark', 'system'];
const LANGUAGE_VALUES: readonly Language[] = LANGUAGES;
const COLOR_PROFILE_VALUES: readonly ColorProfile[] = COLOR_PROFILES;
const FONT_FAMILY_VALUES: readonly FontFamily[] = FONT_FAMILIES;

/**
 * Создаёт репозиторий настроек поверх готового соединения.
 * Настройки хранятся как key/value, сериализация — строками.
 * @param db открытое соединение better-sqlite3
 */
export function createSettingsRepository(db: Database.Database): SettingsRepository {
  const selectAll = db.prepare('SELECT key, value FROM settings');
  const upsert = db.prepare(
    `INSERT INTO settings (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  );
  const deleteKey = db.prepare('DELETE FROM settings WHERE key = ?');
  const selectThemeExists = db.prepare('SELECT 1 FROM custom_themes WHERE id = ?');

  /**
   * Читает id активной пользовательской темы: строка-ключ
   * activeCustomThemeId, отсутствующая тема (удалена) — null.
   */
  function readActiveCustomThemeId(map: Map<string, string>): string | null {
    const stored = map.get('activeCustomThemeId');
    if (!stored) return null;
    // Тема могла быть удалена — тогда настройки тихо возвращаются
    // к цветовому профилю (иначе useTheme не найдёт цвета)
    return selectThemeExists.get(stored) === undefined ? null : stored;
  }

  function read(): Settings {
    const rows = selectAll.all() as { key: string; value: string }[];
    const map = new Map(rows.map((r) => [r.key, r.value]));
    const threshold = Number(map.get('deadlineThresholdHours'));
    return {
      theme: (THEME_MODES as readonly string[]).includes(map.get('theme') ?? '')
        ? (map.get('theme') as ThemeMode)
        : DEFAULT_SETTINGS.theme,
      colorProfile: (COLOR_PROFILE_VALUES as readonly string[]).includes(
        map.get('colorProfile') ?? '',
      )
        ? (map.get('colorProfile') as ColorProfile)
        : DEFAULT_SETTINGS.colorProfile,
      activeCustomThemeId: readActiveCustomThemeId(map),
      language: (LANGUAGE_VALUES as readonly string[]).includes(map.get('language') ?? '')
        ? (map.get('language') as Language)
        : DEFAULT_SETTINGS.language,
      fontFamily: (FONT_FAMILY_VALUES as readonly string[]).includes(map.get('fontFamily') ?? '')
        ? (map.get('fontFamily') as FontFamily)
        : DEFAULT_SETTINGS.fontFamily,
      notificationsEnabled: map.has('notificationsEnabled')
        ? map.get('notificationsEnabled') === 'true'
        : DEFAULT_SETTINGS.notificationsEnabled,
      deadlineThresholdHours: (DEADLINE_THRESHOLDS as readonly number[]).includes(threshold)
        ? (threshold as Settings['deadlineThresholdHours'])
        : DEFAULT_SETTINGS.deadlineThresholdHours,
      onboarded: map.get('onboarded') === 'true',
    };
  }

  function write(patch: unknown): Settings {
    if (typeof patch !== 'object' || patch === null) {
      throw new Error('Некорректные настройки');
    }
    const entries: Array<[string, string]> = [];
    const p = patch as Record<string, unknown>;

    if (p.theme !== undefined) {
      if (!(THEME_MODES as readonly string[]).includes(p.theme as string)) {
        throw new Error('Некорректная тема оформления');
      }
      entries.push(['theme', String(p.theme)]);
    }
    if (p.colorProfile !== undefined) {
      if (!(COLOR_PROFILE_VALUES as readonly string[]).includes(p.colorProfile as string)) {
        throw new Error('Некорректный цветовой профиль');
      }
      entries.push(['colorProfile', String(p.colorProfile)]);
    }
    if (p.language !== undefined) {
      if (!(LANGUAGE_VALUES as readonly string[]).includes(p.language as string)) {
        throw new Error('Некорректный язык интерфейса');
      }
      entries.push(['language', String(p.language)]);
    }
    if (p.fontFamily !== undefined) {
      if (!(FONT_FAMILY_VALUES as readonly string[]).includes(p.fontFamily as string)) {
        throw new Error('Некорректное семейство шрифта');
      }
      entries.push(['fontFamily', String(p.fontFamily)]);
    }
    if (p.notificationsEnabled !== undefined) {
      if (typeof p.notificationsEnabled !== 'boolean') {
        throw new Error('Некорректное значение уведомлений');
      }
      entries.push(['notificationsEnabled', String(p.notificationsEnabled)]);
    }
    if (p.deadlineThresholdHours !== undefined) {
      if (!(DEADLINE_THRESHOLDS as readonly number[]).includes(Number(p.deadlineThresholdHours))) {
        throw new Error('Некорректный порог дедлайна');
      }
      entries.push(['deadlineThresholdHours', String(p.deadlineThresholdHours)]);
    }
    if (p.onboarded !== undefined) {
      if (typeof p.onboarded !== 'boolean') {
        throw new Error('Некорректное значение флага онбординга');
      }
      entries.push(['onboarded', String(p.onboarded)]);
    }
    // Активная пользовательская тема: null — сброс (строка в таблице
    // settings удаляется), строка — id существующей темы (иначе ошибка)
    let activeCustomThemeDelete = false;
    if (p.activeCustomThemeId !== undefined) {
      if (p.activeCustomThemeId === null) {
        activeCustomThemeDelete = true;
      } else {
        const id = p.activeCustomThemeId;
        if (
          typeof id !== 'string' ||
          id.length === 0 ||
          id.length > MAX_CUSTOM_THEME_ID_LENGTH
        ) {
          throw new Error('Некорректный id активной темы');
        }
        if (selectThemeExists.get(id) === undefined) {
          throw new Error('Тема не найдена');
        }
        entries.push(['activeCustomThemeId', id]);
      }
    }

    // Атомарно: либо записаны все ключи патча, либо ни один
    const writeAll = db.transaction(() => {
      if (activeCustomThemeDelete) deleteKey.run('activeCustomThemeId');
      for (const [key, value] of entries) upsert.run(key, value);
    });
    writeAll();
    return read();
  }

  return { read, write };
}

// ------------------------------------------------------------
// Пользовательские темы оформления
// ------------------------------------------------------------

/** Контракт репозитория пользовательских тем (integration-тесты). */
export interface CustomThemeRepository {
  /** Все темы, новые сверху (по дате создания). */
  list(): CustomTheme[];
  /** Создаёт тему (id генерируется) либо обновляет по input.id. */
  save(input: unknown): CustomTheme;
  /** Удаляет тему; активная сбрасывается в null транзакционно. */
  remove(id: string): CustomTheme[];
}

/**
 * Разбирает JSON-строку цветов строки БД в доменную модель.
 * Повреждённая запись («руками» в БД) тихо пропускается (null):
 * невалидная тема не должна ронять список в настройках.
 * @param row сырая строка custom_themes
 */
function rowToCustomTheme(row: CustomThemeRow): CustomTheme | null {
  try {
    const parsed: unknown = JSON.parse(row.colors);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
    const source = parsed as Record<string, unknown>;
    const colors = {} as CustomTheme['colors'];
    for (const key of CUSTOM_THEME_COLOR_KEYS) {
      const hex = normalizeHexColor(source[key]);
      if (hex === null) return null;
      colors[key] = hex;
    }
    // v1.22.0: опциональные слоты тонкой настройки — мягкая
    // нормализация, как у эффектов: темы до v1.22.0 и записи с
    // повреждёнными полями грузятся со слотами в «Авто» (поля нет)
    for (const key of CUSTOM_THEME_SLOT_KEYS) {
      const hex = normalizeHexColor(source[key]);
      if (hex !== null) colors[key] = hex;
    }
    const theme: CustomTheme = { id: row.id, name: row.name, colors, createdAt: row.created_at };
    // Эффекты/градиенты (v1.19.0; v1.24.0 — и сайдбар): мягкая
    // нормализация — темы, сохранённые раньше (без этих ключей), и
    // записи с повреждёнными полями грузятся без эффектов
    const columnEffects = normalizeColumnEffects(source.columnEffects);
    const appBgGradient = normalizeSurfaceGradient(source.appBgGradient);
    const columnGradient = normalizeSurfaceGradient(source.columnGradient);
    const sidebarEffects = normalizeSurfaceEffects(source.sidebarEffects);
    const sidebarGradient = normalizeSurfaceGradient(source.sidebarGradient);
    if (columnEffects !== null) theme.columnEffects = columnEffects;
    if (appBgGradient !== null) theme.appBgGradient = appBgGradient;
    if (columnGradient !== null) theme.columnGradient = columnGradient;
    if (sidebarEffects !== null) theme.sidebarEffects = sidebarEffects;
    if (sidebarGradient !== null) theme.sidebarGradient = sidebarGradient;
    return theme;
  } catch {
    return null;
  }
}

/**
 * Дописывает в тему опциональные эффекты/градиенты из
 * нормализованного входа (v1.19.0; v1.24.0 — и сайдбар):
 * отсутствующее поле = настройка выключена, в тему не попадает
 * (как у тем до v1.19.0/v1.24.0).
 * @param theme тема с базовыми полями
 * @param normalized нормализованный вход assertCustomThemeInput
 */
function applyExtras<
  T extends CustomTheme,
>(
  theme: T,
  normalized: {
    columnEffects?: CustomTheme['columnEffects'];
    appBgGradient?: CustomTheme['appBgGradient'];
    columnGradient?: CustomTheme['columnGradient'];
    sidebarEffects?: CustomTheme['sidebarEffects'];
    sidebarGradient?: CustomTheme['sidebarGradient'];
  },
): T {
  if (normalized.columnEffects !== undefined) theme.columnEffects = normalized.columnEffects;
  if (normalized.appBgGradient !== undefined) theme.appBgGradient = normalized.appBgGradient;
  if (normalized.columnGradient !== undefined) theme.columnGradient = normalized.columnGradient;
  if (normalized.sidebarEffects !== undefined) theme.sidebarEffects = normalized.sidebarEffects;
  if (normalized.sidebarGradient !== undefined) theme.sidebarGradient = normalized.sidebarGradient;
  return theme;
}

/**
 * Создаёт репозиторий пользовательских тем поверх готового
 * соединения. Темы глобальны для приложения (как настройки):
 * изоляция по владельцу не нужна — палитра касается только вида.
 * Таблицу создаёт миграция prepareDatabase.
 * @param db открытое соединение better-sqlite3 (схема уже создана)
 */
export function createCustomThemeRepository(db: Database.Database): CustomThemeRepository {
  // rowid — скрытый счётчик вставок SQLite: детерминированный
  // «новые сверху», не зависящий от совпадающих created_at
  // (несколько тем за одну миллисекунду) и случайных UUID
  const selectAll = db.prepare(
    'SELECT id, name, colors, created_at FROM custom_themes ORDER BY rowid DESC',
  );
  const selectById = db.prepare('SELECT id, name, colors, created_at FROM custom_themes WHERE id = ?');
  const insert = db.prepare(
    'INSERT INTO custom_themes (id, name, colors, created_at) VALUES (?, ?, ?, ?)',
  );
  const update = db.prepare('UPDATE custom_themes SET name = ?, colors = ? WHERE id = ?');
  const deleteById = db.prepare('DELETE FROM custom_themes WHERE id = ?');
  const selectActive = db.prepare("SELECT value FROM settings WHERE key = 'activeCustomThemeId'");
  const deleteActive = db.prepare("DELETE FROM settings WHERE key = 'activeCustomThemeId'");

  function list(): CustomTheme[] {
    return (selectAll.all() as CustomThemeRow[])
      .map(rowToCustomTheme)
      .filter((theme): theme is CustomTheme => theme !== null);
  }

  return {
    list,

    save(input: unknown): CustomTheme {
      // Строгая валидация на границе: имя, шесть hex-цветов,
      // необязательный id (нормализация в канонический `#rrggbb`)
      // и опциональные эффекты/градиенты (v1.19.0)
      const normalized = assertCustomThemeInput(input);
      // JSON-blob в SQLite плоский: шесть цветов + эффекты/градиенты
      // рядом (ключи отсутствуют, когда настройка выключена)
      const colorsJson = JSON.stringify({
        ...normalized.colors,
        ...(normalized.columnEffects !== undefined && { columnEffects: normalized.columnEffects }),
        ...(normalized.appBgGradient !== undefined && { appBgGradient: normalized.appBgGradient }),
        ...(normalized.columnGradient !== undefined && { columnGradient: normalized.columnGradient }),
        ...(normalized.sidebarEffects !== undefined && {
          sidebarEffects: normalized.sidebarEffects,
        }),
        ...(normalized.sidebarGradient !== undefined && {
          sidebarGradient: normalized.sidebarGradient,
        }),
      });

      if (normalized.id !== undefined) {
        const existing = selectById.get(normalized.id) as CustomThemeRow | undefined;
        if (existing === undefined) throw new Error('Тема не найдена');
        update.run(normalized.name, colorsJson, normalized.id);
        return applyExtras({
          id: normalized.id,
          name: normalized.name,
          colors: normalized.colors,
          createdAt: existing.created_at,
        }, normalized);
      }

      const theme: CustomTheme = applyExtras({
        id: randomUUID(),
        name: normalized.name,
        colors: normalized.colors,
        createdAt: new Date().toISOString(),
      }, normalized);
      insert.run(theme.id, theme.name, colorsJson, theme.createdAt);
      return theme;
    },

    remove(id: string): CustomTheme[] {
      if (typeof id !== 'string' || id.length === 0 || id.length > MAX_CUSTOM_THEME_ID_LENGTH) {
        throw new Error('Некорректный id темы');
      }
      // Удаление + сброс активной темы атомарны: настройки не могут
      // остаться с id несуществующей темы
      const removeTx = db.transaction(() => {
        deleteById.run(id);
        const active = selectActive.get() as { value: string } | undefined;
        if (active?.value === id) deleteActive.run();
      });
      removeTx();
      return list();
    },
  };
}

// ============================================================
// [END: Репозитории задач, столбцов и настроек]
// ============================================================
