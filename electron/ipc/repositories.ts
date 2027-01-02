// ============================================================
// [START: Репозитории задач, столбцов и настроек (чистый better-sqlite3)]
// Модуль НЕ импортирует electron — только better-sqlite3 и общие
// типы. Благодаря этому он полностью покрыт integration-тестами
// (vitest + in-memory база) без запуска Electron.
// ============================================================
import type Database from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import {
  BLUR_SHAPES,
  COLOR_PROFILES,
  CUSTOM_THEME_COLOR_KEYS,
  CUSTOM_THEME_SLOT_KEYS,
  DEADLINE_THRESHOLDS,
  DEFAULT_BOARD_NAME,
  DEFAULT_COLUMNS,
  DEFAULT_SETTINGS,
  FONT_FAMILIES,
  LANGUAGES,
  MAX_ATTACHMENT_SIZE,
  TAG_COLORS,
  TRASH_RETENTIONS,
  type Board,
  type BlurShape,
  type BoardColumn,
  type BoardFolder,
  type ColorProfile,
  type CustomTheme,
  type FontFamily,
  type Language,
  type Settings,
  type TagColorValue,
  type Task,
  type TrashEntry,
  type TrashRetention,
  type TaskAttachment,
  type TaskInput,
  type ThemeMode,
} from '../../src/types';
import { trashRetentionMs, uniqueRestoredName } from '../../src/lib/trash';
import {
  assertAttachmentInput,
  assertCustomThemeInput,
  assertOwnerId,
  assertTaskInput,
  isBoardTitleUnique,
  isColumnTitleUnique,
  MAX_TAG_LENGTH,
  MAX_CUSTOM_THEME_ID_LENGTH,
  normalizeColumnColor,
  normalizeColumnEffects,
  normalizeSurfaceEffects,
  normalizeSurfaceGradient,
  validateBoardTitle,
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
  /** Доска задачи (v1.25.0, ссылка на boards.id). */
  board_id: string | null;
  /** Владелец задачи (id профиля; 'local' — до появления авторизации). */
  owner_id: string;
  created_at: string;
  updated_at: string;
  /** Признак архива: 0 — на доске, 1 — в архиве. */
  archived: number;
  /** Момент архивации в ISO 8601 (NULL для неархивных). */
  archived_at: string | null;
  /** Момент мягкого удаления в корзину (v1.37.0; NULL — живая). */
  deleted_at: string | null;
}

/** Сырая строка таблицы columns (board_id — v1.42.0). */
interface ColumnRow {
  id: string;
  board_id: string | null;
  title: string;
  position: number;
  color: string;
  is_done: number;
  created_at: string;
}

/* (прежний интерфейс ColumnRow объявлялся без board_id) */

/** Сырая строка таблицы board_folders (v1.25.0; parent_id — v1.26.2). */
interface BoardFolderRow {
  id: string;
  owner_id: string;
  parent_id: string | null;
  name: string;
  position: number;
  created_at: string;
  /** Момент мягкого удаления в корзину (v1.37.0; NULL — живая). */
  deleted_at: string | null;
}

/** Сырая строка таблицы boards (v1.25.0). */
interface BoardRow {
  id: string;
  owner_id: string;
  folder_id: string | null;
  name: string;
  position: number;
  created_at: string;
  /** Момент мягкого удаления в корзину (v1.37.0; NULL — живая). */
  deleted_at: string | null;
}

/** Сырая строка таблицы task_attachments без BLOB-данных (v1.25.0). */
interface AttachmentRow {
  id: string;
  task_id: string;
  name: string;
  mime: string;
  size: number;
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
      archived_at TEXT,
      /* v1.37.0: мягкое удаление в корзину (NULL — живая задача) */
      deleted_at  TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_tasks_status     ON tasks(status);
    CREATE INDEX IF NOT EXISTS idx_tasks_deadline   ON tasks(deadline);
    CREATE TABLE IF NOT EXISTS settings (
      key   TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    /* v1.42.0: столбцы принадлежат ДОСКЕ (board_id) — у каждой
       доски свой набор. board_id в CREATE — для новых баз; старые
       получают его защищённым ALTER в migrateColumnsPerBoard */
    CREATE TABLE IF NOT EXISTS columns (
      id         TEXT PRIMARY KEY,
      board_id   TEXT,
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
    /* v1.25.0: папки досек и доски в сайдбаре + вложения задач.
       Доски и папки изолированы по владельцу (как задачи и цвета
       тегов); вложения ссылаются на tasks.id, данные — BLOB.
       v1.26.2: вложенность папок — parent_id (NULL — верхний уровень). */
    CREATE TABLE IF NOT EXISTS board_folders (
      id         TEXT PRIMARY KEY,
      owner_id   TEXT NOT NULL,
      parent_id  TEXT,
      name       TEXT NOT NULL,
      position   INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      /* v1.37.0: мягкое удаление в корзину (NULL — живая папка) */
      deleted_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_board_folders_owner ON board_folders(owner_id);
    CREATE TABLE IF NOT EXISTS boards (
      id         TEXT PRIMARY KEY,
      owner_id   TEXT NOT NULL,
      folder_id  TEXT,
      name       TEXT NOT NULL,
      position   INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      /* v1.37.0: мягкое удаление в корзину (NULL — живая доска) */
      deleted_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_boards_owner ON boards(owner_id);
    CREATE TABLE IF NOT EXISTS task_attachments (
      id         TEXT PRIMARY KEY,
      task_id    TEXT NOT NULL,
      name       TEXT NOT NULL,
      mime       TEXT NOT NULL,
      size       INTEGER NOT NULL,
      data       BLOB NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_task_attachments_task ON task_attachments(task_id);
  `);

  // v1.26.2: вложенность папок. Защищённый ALTER — базы до этой
  // версии колонки parent_id не имеют; NULL = верхний уровень
  const folderColumns = db.prepare('PRAGMA table_info(board_folders)').all() as { name: string }[];
  if (!folderColumns.some((column) => column.name === 'parent_id')) {
    db.exec('ALTER TABLE board_folders ADD COLUMN parent_id TEXT');
  }

  // v1.37.0: корзина. Защищённые ALTER — мягкое удаление задач,
  // досок и папок (NULL — живая строка). Читаем PRAGMA заново для
  // каждой таблицы: списки колонок выше могли уже измениться
  for (const table of ['tasks', 'boards', 'board_folders']) {
    const columns = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
    if (!columns.some((column) => column.name === 'deleted_at')) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN deleted_at TEXT`);
    }
  }
  db.exec('CREATE INDEX IF NOT EXISTS idx_tasks_deleted ON tasks(deleted_at)');
  db.exec('CREATE INDEX IF NOT EXISTS idx_boards_deleted ON boards(deleted_at)');
  db.exec('CREATE INDEX IF NOT EXISTS idx_folders_deleted ON board_folders(deleted_at)');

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

  // v1.25.0: доска задачи. Защищённый ALTER (базы до многодосочности
  // колонки не имеют), затем дефолтная доска каждому владельцу задач
  // без единой доски + бэкфилл его задач в неё — одной транзакцией
  const taskColumnsWithBoard = db.prepare('PRAGMA table_info(tasks)').all() as { name: string }[];
  if (!taskColumnsWithBoard.some((column) => column.name === 'board_id')) {
    db.exec('ALTER TABLE tasks ADD COLUMN board_id TEXT');
  }
  db.exec('CREATE INDEX IF NOT EXISTS idx_tasks_board_id ON tasks(board_id)');
  const ownersWithoutBoards = db
    .prepare(
      `SELECT DISTINCT owner_id AS owner FROM tasks
     WHERE owner_id NOT IN (SELECT owner_id FROM boards)`,
    )
    .all() as { owner: string }[];
  if (ownersWithoutBoards.length > 0) {
    const insertDefaultBoard = db.prepare(
      `INSERT INTO boards (id, owner_id, folder_id, name, position, created_at)
       VALUES (?, ?, NULL, ?, 0, ?)`,
    );
    const backfillBoard = db.prepare(
      `UPDATE tasks SET board_id = ? WHERE owner_id = ? AND (board_id IS NULL OR board_id = '')`,
    );
    const migrateBoards = db.transaction(() => {
      const createdAt = new Date().toISOString();
      for (const { owner } of ownersWithoutBoards) {
        const boardId = randomUUID();
        insertDefaultBoard.run(boardId, owner, DEFAULT_BOARD_NAME, createdAt);
        backfillBoard.run(boardId, owner);
      }
    });
    migrateBoards();
  }
  // Страховка: задачи владельца с досками, но без board_id (после
  // миграций такие не появляются, но тихий фикс безопаснее ошибки)
  db.exec(
    `UPDATE tasks SET board_id = COALESCE(
       (SELECT b.id FROM boards b
        WHERE b.owner_id = tasks.owner_id
        ORDER BY b.position ASC, datetime(b.created_at) ASC LIMIT 1),
       board_id)
     WHERE board_id IS NULL OR board_id = ''`,
  );

  migrateColumnsPerBoard(db);
}

/**
 * Засеивает дефолтные столбцы НОВОЙ доске (v1.42.0): три столбца
 * с fresh-UUID (id уникален глобально — PK), семантика is_done
 * сохранена у третьего. Вызывается из createBoard и
 * ensureDefaultBoard в одной транзакции с доской.
 * @param db открытое соединение (схема уже создана)
 * @param boardId доска, получающая дефолтный набор
 * @returns созданные столбцы (по position)
 */
export function seedBoardColumns(db: Database.Database, boardId: string): BoardColumn[] {
  const insert = db.prepare(
    `INSERT INTO columns (id, board_id, title, position, color, is_done, created_at)
     VALUES (@id, @board_id, @title, @position, @color, @is_done, @created_at)`,
  );
  const createdAt = new Date().toISOString();
  return DEFAULT_COLUMNS.map((def) => {
    const column: BoardColumn = {
      id: randomUUID(),
      title: def.title,
      position: def.position,
      color: def.color,
      isDone: def.isDone,
      createdAt,
    };
    insert.run({
      id: column.id,
      board_id: boardId,
      title: column.title,
      position: column.position,
      color: column.color,
      is_done: column.isDone ? 1 : 0,
      created_at: column.createdAt,
    });
    return column;
  });
}

/**
 * Миграция v1.42.0: столбцы становятся достоянием ДОСКИ (раньше —
 * один общий набор на все доски, columns без board_id). Шаги:
 * 1) защищённый ALTER columns ADD board_id + индекс (старые базы);
 * 2) осиротевшие задачи (board_id пуст — базы до v1.25 или доски,
 *    удалённые в обход) получают дефолтную доску своего владельца —
 *    без доски задачу не к какой доске не привязать столбец
 *    (заодно закрывается дыра видимости pre-v1.25 задач, ERR-044);
 * 3) каждой доске (живой И в корзине — восстановление должно вернуть
 *    согласованное состояние) клонируется текущий набор: источник —
 *    прежние общие столбцы (board_id IS NULL), а если таблица пуста
 *    (базы со статусами до динамических столбцов) — дефолтный набор;
 *    id копий свежие (PK глобален), задачи доски перемапливаются
 *    старый id → новый;
 * 4) прежние общие строки удаляются.
 * @param db открытое соединение (схема и бэкфиллы задач уже сделаны)
 */
function migrateColumnsPerBoard(db: Database.Database): void {
  const columnInfo = db.prepare('PRAGMA table_info(columns)').all() as { name: string }[];
  if (!columnInfo.some((column) => column.name === 'board_id')) {
    db.exec('ALTER TABLE columns ADD COLUMN board_id TEXT');
  }
  db.exec('CREATE INDEX IF NOT EXISTS idx_columns_board ON columns(board_id)');

  const legacyRows = db
    .prepare(
      'SELECT * FROM columns WHERE board_id IS NULL ORDER BY position ASC, datetime(created_at) ASC',
    )
    .all() as ColumnRow[];
  const alreadyMigrated = db
    .prepare('SELECT COUNT(*) AS n FROM columns WHERE board_id IS NOT NULL')
    .get() as { n: number };
  // Уже мигрировано (перезапуск) — выходим; общие строки поверх
  // досковых — недостижимое смешанное состояние, звоночек о порче
  if (alreadyMigrated.n > 0) {
    if (legacyRows.length > 0) {
      throw new Error('Смешанное состояние столбцов: общие и досковые одновременно');
    }
    return;
  }
  // Нет прежних общих столбцов: если и задач нет — совсем свежая
  // база, столбцы сеются при создании досок. Задачи БЕЗ столбцов —
  // база эпохи статусов (column_id только что бэкфиллился из
  // 'todo'/'in_progress'/'done') — им нужен дефолтный набор
  if (legacyRows.length === 0) {
    const taskCount = db.prepare('SELECT COUNT(*) AS n FROM tasks').get() as { n: number };
    if (taskCount.n === 0) return;
  }

  // Осиротевшие задачи → дефолтная доска владельца (ERR-044):
  // без доски столбец не привязать, а задачи без доски были
  // невидимы на kanban с v1.25
  const orphanOwners = db
    .prepare(`SELECT DISTINCT owner_id FROM tasks WHERE board_id IS NULL OR board_id = ''`)
    .all() as { owner_id: string }[];
  for (const { owner_id } of orphanOwners) {
    const board = ensureDefaultBoard(db, owner_id);
    db.prepare(
      `UPDATE tasks SET board_id = ? WHERE owner_id = ? AND (board_id IS NULL OR board_id = '')`,
    ).run(board.id, owner_id);
  }

  const boardIds = (db.prepare('SELECT id FROM boards').all() as { id: string }[]).map(
    (row) => row.id,
  );
  if (boardIds.length === 0) {
    // Досок нет вовсе (и задач после исправления сирот тоже) —
    // общие столбцы недостижимы; новые доски сеют свои
    db.prepare('DELETE FROM columns WHERE board_id IS NULL').run();
    return;
  }

  // Источник клонирования: прежний общий набор либо дефолт
  // (для баз, где столбцов ещё не было — статусы только что
  // бэкфиллились в 'todo'/'in_progress'/'done')
  const source: Array<{
    id: string;
    title: string;
    position: number;
    color: string;
    isDone: boolean;
  }> =
    legacyRows.length > 0
      ? legacyRows.map((row) => ({
          id: row.id,
          title: row.title,
          position: row.position,
          color: normalizeColumnColor(row.color),
          isDone: row.is_done === 1,
        }))
      : DEFAULT_COLUMNS.map((def) => ({
          id: def.id,
          title: def.title,
          position: def.position,
          color: def.color,
          isDone: def.isDone,
        }));

  const insert = db.prepare(
    `INSERT INTO columns (id, board_id, title, position, color, is_done, created_at)
     VALUES (@id, @board_id, @title, @position, @color, @is_done, @created_at)`,
  );
  const remapTask = db.prepare(
    'UPDATE tasks SET column_id = ? WHERE board_id = ? AND column_id = ?',
  );
  const createdAt = new Date().toISOString();
  const columnsOfBoard = db.prepare('SELECT COUNT(*) AS n FROM columns WHERE board_id = ?');
  const migrate = db.transaction(() => {
    for (const boardId of boardIds) {
      // Доска уже со столбцами (дефолтная доска осиротевших задач
      // сеет их в ensureDefaultBoard выше) — клонирование пропускаем
      if ((columnsOfBoard.get(boardId) as { n: number }).n > 0) continue;
      for (const column of source) {
        const freshId = randomUUID();
        insert.run({
          id: freshId,
          board_id: boardId,
          title: column.title,
          position: column.position,
          color: column.color,
          is_done: column.isDone ? 1 : 0,
          created_at: createdAt,
        });
        remapTask.run(freshId, boardId, column.id);
      }
    }
    db.prepare('DELETE FROM columns WHERE board_id IS NULL').run();
  });
  migrate();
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
    // Доска (v1.25.0): после миграции пустых board_id не остаётся;
    // пустая строка — только у осиротевших строк (доску удалили в обход)
    boardId: row.board_id ?? '',
    ownerId: row.owner_id ?? 'local',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    archived: row.archived === 1,
    archivedAt: row.archived_at ?? null,
    deletedAt: row.deleted_at ?? null,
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

/**
 * Преобразует строку БД в доменную модель BoardFolder (v1.25.0).
 * @param row строка таблицы board_folders
 */
function rowToBoardFolder(row: BoardFolderRow): BoardFolder {
  return {
    id: row.id,
    ownerId: row.owner_id,
    parentId: row.parent_id ?? null,
    name: row.name,
    position: row.position,
    createdAt: row.created_at,
    deletedAt: row.deleted_at ?? null,
  };
}

/**
 * Преобразует строку БД в доменную модель Board (v1.25.0).
 * @param row строка таблицы boards
 */
function rowToBoard(row: BoardRow): Board {
  return {
    id: row.id,
    ownerId: row.owner_id,
    folderId: row.folder_id ?? null,
    name: row.name,
    position: row.position,
    createdAt: row.created_at,
    deletedAt: row.deleted_at ?? null,
  };
}

/**
 * Преобразует строку БД (без BLOB) в доменную модель TaskAttachment (v1.25.0).
 * @param row строка таблицы task_attachments
 */
function rowToAttachment(row: AttachmentRow): TaskAttachment {
  return {
    id: row.id,
    taskId: row.task_id,
    name: row.name,
    mime: row.mime,
    size: row.size,
    createdAt: row.created_at,
  };
}

/**
 * Первая ЖИВАЯ (не в корзине) доска владельца по порядку сайдбара либо
 * null — v1.37.0: если все доски удалены в корзину, ensureDefaultBoard
 * заново сеет дефолтную, а не возвращает удалённую.
 * @param db открытое соединение (схема уже создана)
 * @param ownerId идентификатор владельца
 */
function getFirstBoard(db: Database.Database, ownerId: string): Board | null {
  const row = db
    .prepare(
      `SELECT * FROM boards WHERE owner_id = ? AND deleted_at IS NULL
       ORDER BY position ASC, datetime(created_at) ASC LIMIT 1`,
    )
    .get(ownerId) as BoardRow | undefined;
  return row ? rowToBoard(row) : null;
}

/**
 * Возвращает первую доску владельца, создавая дефолтную «Мои задачи»,
 * если досок нет вовсе (v1.25.0). Вызывается при list/create: у каждого
 * владельца всегда есть хотя бы одна доска — как три дефолтных столбца.
 * @param db открытое соединение (схема уже создана)
 * @param ownerId идентификатор владельца
 */
function ensureDefaultBoard(db: Database.Database, ownerId: string): Board {
  const existing = getFirstBoard(db, ownerId);
  if (existing !== null) return existing;
  const board: Board = {
    id: randomUUID(),
    ownerId,
    folderId: null,
    name: DEFAULT_BOARD_NAME,
    position: 0,
    createdAt: new Date().toISOString(),
  };
  const insertBoard = db.prepare(
    `INSERT INTO boards (id, owner_id, folder_id, name, position, created_at)
     VALUES (?, ?, NULL, ?, 0, ?)`,
  );
  const seedTx = db.transaction(() => {
    insertBoard.run(board.id, ownerId, board.name, board.createdAt);
    // v1.42.0: у каждой доски свой набор столбцов — дефолтная
    // доска сеет дефолтный набор сразу (как createBoard)
    seedBoardColumns(db, board.id);
  });
  seedTx();
  return board;
}

/**
 * Гарантирует, что доска существует и принадлежит владельцу: чужая
 * доска неотличима от несуществующей (security-check, как SEC-004).
 * @param db открытое соединение (схема уже создана)
 * @param boardId идентификатор доски
 * @param ownerId идентификатор владельца
 * @throws Error «Доска не найдена»
 */
function assertBoardOwnedBy(db: Database.Database, boardId: string, ownerId: string): void {
  const row = db
    .prepare('SELECT id FROM boards WHERE id = ? AND owner_id = ?')
    .get(boardId, ownerId) as { id: string } | undefined;
  if (!row) throw new Error('Доска не найдена');
}

/** Контракт репозитория задач (используется и в integration-тестах). */
export interface TaskRepository {
  /**
   * Только НЕархивированные задачи владельца (для доски). boardId
   * (v1.25.0) опционален: без него — задачи всех досок владельца.
   */
  list(ownerId: string, boardId?: string): Task[];
  /** Только архивные задачи владельца, новые сверху (для окна архива). */
  listArchived(ownerId: string): Task[];
  get(id: string): Task | null;
  /** Задача владельца либо null — для экспорта (без раскрытия чужих). */
  getByOwner(id: string, ownerId: string): Task | null;
  /** ВСЕ задачи доски владельца (включая архив) — для экспорта доски. */
  listByBoard(ownerId: string, boardId: string): Task[];
  /** Создаёт задачу; владелец приходит аргументом, а не в input. */
  create(input: unknown, ownerId: string): Task;
  /** Обновляет задачу ВЛАДЕЛЬЦА (чужая — «не найдена», security-check SEC-004). */
  update(id: string, patch: unknown, ownerId: string): Task;
  /** Удаляет задачу владельца (чужая — «не найдена»). */
  /**
   * Удаляет задачу владельца (v1.37.0): retention 'off' — сразу
   * навсегда (с вложениями), иначе — мягко в корзину (deleted_at).
   * Возвращает true, если задача существовала у владельца.
   */
  remove(id: string, ownerId: string, retention?: TrashRetention): boolean;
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
     WHERE archived = 0 AND deleted_at IS NULL AND owner_id = ?
     ORDER BY (deadline IS NULL) ASC, datetime(deadline) ASC, datetime(created_at) DESC`,
  );
  // Тот же список в пределах одной доски (v1.25.0)
  const selectAllSortedByBoard = db.prepare(
    `SELECT * FROM tasks
     WHERE archived = 0 AND deleted_at IS NULL AND owner_id = ? AND board_id = ?
     ORDER BY (deadline IS NULL) ASC, datetime(deadline) ASC, datetime(created_at) DESC`,
  );
  // ВСЕ задачи доски (включая архив) — экспорт доски (v1.25.0)
  const selectAllByBoard = db.prepare(
    `SELECT * FROM tasks
     WHERE deleted_at IS NULL AND owner_id = ? AND board_id = ?
     ORDER BY datetime(created_at) ASC`,
  );
  // Архив: новые сверху (по моменту архивации)
  const selectArchived = db.prepare(
    `SELECT * FROM tasks
     WHERE archived = 1 AND deleted_at IS NULL AND owner_id = ?
     ORDER BY datetime(archived_at) DESC, datetime(created_at) DESC`,
  );
  // «Не выполнено» = задача НЕ в столбце с is_done = 1. LEFT JOIN +
  // COALESCE, чтобы задачи с осиротевшим column_id не терялись.
  // Архивные задачи и чужие владельцы из уведомлений исключены
  const selectWithDeadlines = db.prepare(
    `SELECT tasks.* FROM tasks
     LEFT JOIN columns ON columns.id = tasks.column_id
     WHERE COALESCE(columns.is_done, 0) = 0 AND tasks.archived = 0
       AND tasks.deleted_at IS NULL
       AND tasks.owner_id = ? AND tasks.deadline IS NOT NULL`,
  );
  // Выполненные (в isDone-столбце) и ещё не в архиве — кандидаты
  // для массовой архивации (фильтр по тегу — на стороне JS)
  const selectDoneNotArchived = db.prepare(
    `SELECT tasks.* FROM tasks
     LEFT JOIN columns ON columns.id = tasks.column_id
     WHERE COALESCE(columns.is_done, 0) = 1 AND tasks.archived = 0
       AND tasks.deleted_at IS NULL AND tasks.owner_id = ?`,
  );
  // Неархивированные задачи КОНКРЕТНОГО столбца владельца — кандидаты
  // массовой архивации из меню этого столбца (фильтр по тегу — на JS)
  const selectByColumnNotArchived = db.prepare(
    `SELECT * FROM tasks
     WHERE column_id = ? AND archived = 0 AND deleted_at IS NULL AND owner_id = ?`,
  );
  const selectColumnExists = db.prepare('SELECT id FROM columns WHERE id = ?');
  // status не пишем (остаётся дефолтным): домен работает только с column_id.
  // archived/archived_at не пишем: перевод в архив — отдельная операция.
  // owner_id пишется только при создании: владелец не меняется через update
  const insertTask = db.prepare(
    `INSERT INTO tasks (id, title, description, deadline, priority, tags, column_id, board_id, owner_id, created_at, updated_at)
     VALUES (@id, @title, @description, @deadline, @priority, @tags, @column_id, @board_id, @owner_id, @created_at, @updated_at)`,
  );
  const updateTask = db.prepare(
    `UPDATE tasks
     SET title = @title, description = @description, deadline = @deadline,
         priority = @priority, tags = @tags, column_id = @column_id, updated_at = @updated_at
     WHERE id = @id AND owner_id = @owner_id`,
  );
  const deleteTask = db.prepare('DELETE FROM tasks WHERE id = ? AND owner_id = ?');
  // v1.37.0: мягкое удаление в корзину — только живая задача
  // (повторный delete уже удалённой не сбрасывает её таймер)
  const markTaskDeleted = db.prepare(
    'UPDATE tasks SET deleted_at = ? WHERE id = ? AND owner_id = ? AND deleted_at IS NULL',
  );
  // Вложения удаляются вместе с задачей (v1.25.0): транзакция ниже
  const deleteAttachmentsByTask = db.prepare('DELETE FROM task_attachments WHERE task_id = ?');
  const deleteAttachmentsByOwner = db.prepare(
    `DELETE FROM task_attachments
     WHERE task_id IN (SELECT id FROM tasks WHERE owner_id = ?)`,
  );
  // Удаление задачи + её вложений одной транзакцией: без неё сбой
  // между двумя DELETE оставил бы «осиротевшие» BLOB-ы в базе
  const removeTaskTx = db.transaction((id: string, owner: string): boolean => {
    const info = deleteTask.run(id, owner);
    if (info.changes > 0) deleteAttachmentsByTask.run(id);
    return info.changes > 0;
  });
  const deleteAllTx = db.transaction((owner: string): number => {
    // вложения ПЕРВЫМИ: после удаления задач подзапрос стал бы пустым
    deleteAttachmentsByOwner.run(owner);
    return deleteAllByOwner.run(owner).changes;
  });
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
   * Гарантирует, что столбец с таким id существует (адресные
   * операции по id: массовая архивация столбца).
   * @param columnId проверяемый идентификатор столбца
   */
  function assertColumnExists(columnId: string): void {
    const row = selectColumnExists.get(columnId) as { id: string } | undefined;
    if (!row) throw new Error('Столбец не найден');
  }

  /**
   * Гарантирует, что столбец принадлежит ДОСКЕ задачи (v1.42.0):
   * столбцы разных досок изолированы — задача не может стоять
   * в столбце чужой доски. Проверяется при создании и обновлении.
   * @param columnId идентификатор столбца
   * @param boardId доска задачи
   */
  function assertColumnOnBoard(columnId: string, boardId: string): void {
    const row = db
      .prepare('SELECT id FROM columns WHERE id = ? AND board_id = ?')
      .get(columnId, boardId) as { id: string } | undefined;
    if (!row) throw new Error('Столбец не найден');
  }

  return {
    list(ownerId: string, boardId?: string): Task[] {
      const owner = assertOwnerId(ownerId);
      // Доска опциональна: без неё — задачи всех досок владельца
      // (обратная совместимость наблюдателя дедлайнов и тестов)
      const rows =
        boardId === undefined
          ? (selectAllSorted.all(owner) as TaskRow[])
          : (selectAllSortedByBoard.all(owner, boardId) as TaskRow[]);
      return rows.map(rowToTask);
    },

    get(id: string): Task | null {
      const row = selectById.get(id) as TaskRow | undefined;
      return row ? rowToTask(row) : null;
    },

    getByOwner(id: string, ownerId: string): Task | null {
      const owner = assertOwnerId(ownerId);
      const row = selectByIdAndOwner.get(id, owner) as TaskRow | undefined;
      return row ? rowToTask(row) : null;
    },

    listByBoard(ownerId: string, boardId: string): Task[] {
      const owner = assertOwnerId(ownerId);
      return (selectAllByBoard.all(owner, boardId) as TaskRow[]).map(rowToTask);
    },

    create(input: unknown, ownerId: string): Task {
      const taskInput = assertTaskInput(input);
      const owner = assertOwnerId(ownerId);
      // Доска задачи (v1.25.0): явная из input либо дефолтная доска
      // владельца (создаётся при необходимости — как сид данных).
      // Доска разрешается РАНЬШЕ столбца (v1.42.0): столбец обязан
      // принадлежать именно этой доске
      const boardId =
        taskInput.boardId !== undefined && taskInput.boardId !== ''
          ? taskInput.boardId
          : ensureDefaultBoard(db, owner).id;
      assertBoardOwnedBy(db, boardId, owner);
      assertColumnOnBoard(taskInput.columnId, boardId);
      const now = new Date().toISOString();
      const task: Task = {
        id: randomUUID(),
        ownerId: owner,
        createdAt: now,
        updatedAt: now,
        archived: false,
        archivedAt: null,
        boardId,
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
        board_id: boardId,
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
      // v1.42.0: столбец должен принадлежать доске задачи — перенос
      // в столбец чужой доски невозможен
      assertColumnOnBoard(taskInput.columnId, existing.boardId);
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

    remove(id: string, ownerId: string, retention: TrashRetention = 'off'): boolean {
      const owner = assertOwnerId(ownerId);
      // Корзина включена (v1.37.0) — задача мягко удаляется:
      // списки живых задач фильтруют deleted_at, вложения
      // остаются при задаче и уезжают/возвращаются вместе с ней
      if (retention !== 'off') {
        const info = markTaskDeleted.run(new Date().toISOString(), id, owner);
        return info.changes > 0;
      }
      // Иначе — навсегда: задача и вложения атомарно (removeTaskTx)
      return removeTaskTx(id, owner);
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
      // Задачи и их вложения удаляются атомарно (deleteAllTx)
      return deleteAllTx(owner);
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
  /** Столбцы доски (v1.42.0) — отсортированные. Несуществующая доска → []. */
  list(boardId: string): BoardColumn[];
  /** Столбец по id (экспорт задачи: заголовок её столбца) либо null. */
  get(id: string): BoardColumn | null;
  /** Создаёт столбец НА ДОСКЕ (доска обязана существовать). */
  create(boardId: string, input: unknown): BoardColumn;
  rename(id: string, title: string): BoardColumn;
  /** Меняет цвет существующего столбца: пресет COLUMN_COLORS или hex. */
  setColor(id: string, color: string): BoardColumn;
  /** Переписывает position столбцов ДОСКИ по порядку orderedIds (0..n-1), транзакционно. */
  reorder(boardId: string, orderedIds: string[]): BoardColumn[];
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
  const selectByBoard = db.prepare(
    'SELECT * FROM columns WHERE board_id = ? ORDER BY position ASC, datetime(created_at) ASC',
  );
  const selectById = db.prepare('SELECT * FROM columns WHERE id = ?');
  const selectBoardExists = db.prepare('SELECT id FROM boards WHERE id = ?');
  const selectTaskCount = db.prepare('SELECT COUNT(*) AS n FROM tasks WHERE column_id = ?');
  const insertColumn = db.prepare(
    `INSERT INTO columns (id, board_id, title, position, color, is_done, created_at)
     VALUES (@id, @board_id, @title, @position, @color, 0, @created_at)`,
  );
  const updateTitle = db.prepare('UPDATE columns SET title = ? WHERE id = ?');
  const updateColor = db.prepare('UPDATE columns SET color = ? WHERE id = ?');
  const updatePosition = db.prepare('UPDATE columns SET position = ? WHERE id = ?');
  const deleteColumn = db.prepare('DELETE FROM columns WHERE id = ?');
  const moveTasks = db.prepare('UPDATE tasks SET column_id = ? WHERE column_id = ?');

  /** Все столбцы доски (отсортированные). */
  function list(boardId: string): BoardColumn[] {
    return (selectByBoard.all(boardId) as ColumnRow[]).map(rowToColumn);
  }

  /**
   * Валидирует и обрезает заголовок столбца, проверяя уникальность
   * в пределах ДОСКИ (без учёта регистра, исключая столбец
   * excludeId) — v1.42.0: на разных досках одинаковые названия
   * допустимы, как папки одного уровня в разных каталогах.
   * @param rawTitle сырое значение заголовка
   * @param boardId доска уникальности
   * @param excludeId id столбца, который не участвует в сравнении
   * @returns обрезанный заголовок
   * @throws Error при пустом/длинном/дублирующемся заголовке
   */
  function assertTitle(rawTitle: unknown, boardId: string, excludeId?: string): string {
    if (typeof rawTitle !== 'string') {
      throw new Error('Укажите название столбца');
    }
    const titleError = validateColumnTitle(rawTitle);
    if (titleError) throw new Error(titleError);
    const title = rawTitle.trim();
    if (!isColumnTitleUnique(title, list(boardId), excludeId)) {
      throw new Error(`Столбец «${title}» уже существует`);
    }
    return title;
  }

  return {
    list,

    get(id: string): BoardColumn | null {
      const row = selectById.get(id) as ColumnRow | undefined;
      return row ? rowToColumn(row) : null;
    },

    create(boardId: string, input: unknown): BoardColumn {
      if (typeof input !== 'object' || input === null || Array.isArray(input)) {
        throw new Error('Некорректные данные столбца');
      }
      if (!selectBoardExists.get(boardId)) throw new Error('Доска не найдена');
      const { title, color } = input as { title?: unknown; color?: unknown };
      const normalizedTitle = assertTitle(title, boardId);
      const columns = list(boardId);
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
        board_id: boardId,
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
      const normalizedTitle = assertTitle(title, row.board_id ?? '', id);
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

    reorder(boardId: string, orderedIds: string[]): BoardColumn[] {
      // Набор id обязан точно совпадать со столбцами ДОСКИ —
      // проверка до транзакции, чтобы не частично переписать позиции
      // (чужой id из другой доски — ошибка, не тихий пропуск)
      assertReorderIds(orderedIds, list(boardId));
      // Атомарно: либо переписаны все позиции, либо ни одной
      const reorderTx = db.transaction(() => {
        orderedIds.forEach((id, index) => updatePosition.run(index, id));
      });
      reorderTx();
      return list(boardId);
    },

    remove(id: string, moveToColumnId?: string): void {
      const row = selectById.get(id) as ColumnRow | undefined;
      if (!row) throw new Error('Столбец не найден');
      // Done — семантический «выполнено», его удалять нельзя
      if (row.id === 'done' || row.is_done === 1) {
        throw new Error('Столбец Done удалить нельзя');
      }
      if (list(row.board_id ?? '').length <= 1) {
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
        // v1.42.0: столбцы разных досок изолированы — перенос задач
        // возможен только внутри доски удаляемого столбца
        if ((target.board_id ?? '') !== (row.board_id ?? '')) {
          throw new Error('Столбец для переноса из другой доски');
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
// Доски и папки досек (v1.25.0)
// ------------------------------------------------------------

/** Контракт репозитория досок и папок (используется и в тестах). */
export interface BoardRepository {
  /** Доска по id (экспорт) либо null. */
  get(id: string): Board | null;
  /** Все папки и доски владельца (+ сид дефолтной доски при пустоте). */
  list(ownerId: string): { folders: BoardFolder[]; boards: Board[] };
  createFolder(ownerId: string, input: unknown): BoardFolder;
  renameFolder(id: string, title: string): BoardFolder;
  /**
   * Удаляет папку (v1.37.0): при включённой корзине папка, её
   * вложенные папки, доски и их задачи мягко удаляются в корзину
   * ЦЕЛИКОМ (восстановление вернёт поддерево); при «удалять
   * безвозвратно» — прежнее поведение: содержимое переезжает на
   * уровень выше, папка удаляется навсегда.
   */
  removeFolder(id: string, retention?: TrashRetention): void;
  createBoard(ownerId: string, input: unknown): Board;
  renameBoard(id: string, title: string): Board;
  /** Переносит доску в папку (null — в корень), позиция — в конец папки. */
  moveBoard(id: string, folderId: string | null): Board;
  /** Переносит папку в другую папку (null — в корень), позиция — в
   *  конец уровня; перенос внутрь собственного потомка запрещён. */
  moveFolder(id: string, parentId: string | null): BoardFolder;
  /**
   * Удаляет доску (v1.37.0): при включённой корзине доска и её
   * задачи мягко удаляются в корзину (вложения уезжают вместе),
   * иначе — навсегда (транзакционно, прежнее поведение).
   */
  removeBoard(id: string, ownerId: string, retention?: TrashRetention): void;
}

/**
 * Создаёт репозиторий досок и папок поверх готового соединения.
 * Инварианты: название 1..40 символов и уникально у владельца без
 * учёта регистра (доски — среди всех досок, папки — среди папок);
 * папка и доска принадлежат владельцу — чужие «не найдены».
 * @param db открытое соединение better-sqlite3 (схема уже создана)
 */
export function createBoardRepository(db: Database.Database): BoardRepository {
  const selectBoardById = db.prepare('SELECT * FROM boards WHERE id = ?');
  const selectFolderById = db.prepare('SELECT * FROM board_folders WHERE id = ?');
  const selectFoldersByOwner = db.prepare(
    `SELECT * FROM board_folders WHERE owner_id = ? AND deleted_at IS NULL
     ORDER BY position ASC, datetime(created_at) ASC`,
  );
  const selectBoardsByOwner = db.prepare(
    `SELECT * FROM boards WHERE owner_id = ? AND deleted_at IS NULL
     ORDER BY position ASC, datetime(created_at) ASC`,
  );
  const selectMaxFolderPosition = db.prepare(
    `SELECT MAX(position) AS p FROM board_folders
     WHERE owner_id = ? AND COALESCE(parent_id, '') = COALESCE(?, '')`,
  );
  const selectMaxBoardPosition = db.prepare(
    "SELECT MAX(position) AS p FROM boards WHERE owner_id = ? AND COALESCE(folder_id, '') = COALESCE(?, '')",
  );
  const insertFolder = db.prepare(
    `INSERT INTO board_folders (id, owner_id, parent_id, name, position, created_at)
     VALUES (@id, @owner_id, @parent_id, @name, @position, @created_at)`,
  );
  const insertBoard = db.prepare(
    `INSERT INTO boards (id, owner_id, folder_id, name, position, created_at)
     VALUES (@id, @owner_id, @folder_id, @name, @position, @created_at)`,
  );
  const updateFolderTitle = db.prepare('UPDATE board_folders SET name = ? WHERE id = ?');
  const updateFolderParent = db.prepare(
    'UPDATE board_folders SET parent_id = ?, position = ? WHERE id = ?',
  );
  const updateBoardTitle = db.prepare('UPDATE boards SET name = ? WHERE id = ?');
  const updateBoardFolder = db.prepare(
    'UPDATE boards SET folder_id = ?, position = ? WHERE id = ?',
  );
  const deleteFolder = db.prepare('DELETE FROM board_folders WHERE id = ?');
  const deleteBoardById = db.prepare('DELETE FROM boards WHERE id = ?');
  // v1.37.0: мягкое удаление в корзину — только ЖИВЫЕ строки
  // (дети, уже удалённые отдельно, держат собственный таймер)
  const markFolderDeleted = db.prepare(
    'UPDATE board_folders SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL',
  );
  const markBoardDeleted = db.prepare(
    'UPDATE boards SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL',
  );
  const markTasksOfBoardDeleted = db.prepare(
    'UPDATE tasks SET deleted_at = ? WHERE board_id = ? AND deleted_at IS NULL',
  );
  const selectBoardsInFolder = db.prepare(
    'SELECT id FROM boards WHERE folder_id = ? AND deleted_at IS NULL',
  );
  const selectChildFolders = db.prepare(
    'SELECT id FROM board_folders WHERE parent_id = ? AND deleted_at IS NULL',
  );
  const deleteTasksOfBoard = db.prepare('DELETE FROM tasks WHERE board_id = ?');
  const deleteAttachmentsOfBoardTasks = db.prepare(
    `DELETE FROM task_attachments
     WHERE task_id IN (SELECT id FROM tasks WHERE board_id = ?)`,
  );
  // v1.42.0: столбцы доски удаляются вместе с ней
  const deleteColumnsOfBoard = db.prepare('DELETE FROM columns WHERE board_id = ?');

  function folders(ownerId: string): BoardFolder[] {
    return (selectFoldersByOwner.all(ownerId) as BoardFolderRow[]).map(rowToBoardFolder);
  }

  function boards(ownerId: string): Board[] {
    return (selectBoardsByOwner.all(ownerId) as BoardRow[]).map(rowToBoard);
  }

  /**
   * Валидирует название и проверяет уникальность среди папок того же
   * уровня (сиблингов) владельца (без учёта регистра, исключая
   * excludeId) — как в файловой системе: в разных папках имена совпадают.
   * @throws Error с сообщением на русском
   */
  function assertFolderTitle(
    rawTitle: unknown,
    ownerId: string,
    excludeId?: string,
    parentScope: string | null = null,
  ): string {
    if (typeof rawTitle !== 'string') throw new Error('Укажите название папки');
    const titleError = validateBoardTitle(rawTitle);
    if (titleError) throw new Error(titleError);
    const title = rawTitle.trim();
    const siblings = folders(ownerId).filter((folder) => (folder.parentId ?? null) === parentScope);
    if (!isBoardTitleUnique(title, siblings, excludeId)) {
      throw new Error(`Папка «${title}» уже существует`);
    }
    return title;
  }

  function assertBoardTitle(rawTitle: unknown, ownerId: string, excludeId?: string): string {
    if (typeof rawTitle !== 'string') throw new Error('Укажите название доски');
    const titleError = validateBoardTitle(rawTitle);
    if (titleError) throw new Error(titleError);
    const title = rawTitle.trim();
    if (!isBoardTitleUnique(title, boards(ownerId), excludeId)) {
      throw new Error(`Доска «${title}» уже существует`);
    }
    return title;
  }

  /** Следующая позиция в папке (null — корень сайдбара). */
  function nextBoardPosition(ownerId: string, folderId: string | null): number {
    const row = selectMaxBoardPosition.get(ownerId, folderId) as { p: number | null };
    return (row.p ?? -1) + 1;
  }

  /** Следующая позиция среди соседей уровня (null — верхний уровень). */
  function nextFolderPosition(ownerId: string, parentId: string | null): number {
    const row = selectMaxFolderPosition.get(ownerId, parentId) as { p: number | null };
    return (row.p ?? -1) + 1;
  }

  /**
   * Проверяет, является ли candidateId потомком folderId (по цепочке
   * parent_id вверх до корня) — защита от переноса папки внутрь
   * собственного потомка. Цикл в данных трактуется как «потомок»
   * (перенос запрещаем — безопасный фолбэк).
   */
  function isFolderDescendant(ownerId: string, folderId: string, candidateId: string): boolean {
    let current: string | null = candidateId;
    for (let guard = 0; guard < 1000 && current !== null; guard += 1) {
      if (current === folderId) return true;
      const row = selectFolderById.get(current) as BoardFolderRow | undefined;
      if (!row || row.owner_id !== ownerId) return false;
      current = row.parent_id ?? null;
    }
    return current === folderId;
  }

  return {
    get(id: string): Board | null {
      const row = selectBoardById.get(id) as BoardRow | undefined;
      return row ? rowToBoard(row) : null;
    },

    list(ownerId: string): { folders: BoardFolder[]; boards: Board[] } {
      const owner = assertOwnerId(ownerId);
      // Сид: у владельца всегда есть хотя бы одна доска — как дефолтные
      // столбцы. Заодно бэкфиллим задачи без доски (после миграций
      // таких не остаётся — страховка для вручную правленных баз)
      const first = ensureDefaultBoard(db, owner);
      db.prepare(
        `UPDATE tasks SET board_id = ? WHERE owner_id = ? AND (board_id IS NULL OR board_id = '')`,
      ).run(first.id, owner);
      return { folders: folders(owner), boards: boards(owner) };
    },

    createFolder(ownerId: string, input: unknown): BoardFolder {
      const owner = assertOwnerId(ownerId);
      if (typeof input !== 'object' || input === null) {
        throw new Error('Некорректные данные папки');
      }
      const { name: rawName, parentId: rawParentId } = input as {
        name?: unknown;
        parentId?: unknown;
      };
      // Родитель опционален: null/undefined/'' — верхний уровень сайдбара
      let parent: string | null = null;
      if (rawParentId !== undefined && rawParentId !== null && rawParentId !== '') {
        if (typeof rawParentId !== 'string') throw new Error('Родительская папка не найдена');
        const parentRow = selectFolderById.get(rawParentId) as BoardFolderRow | undefined;
        if (!parentRow || parentRow.owner_id !== owner) {
          throw new Error('Родительская папка не найдена');
        }
        parent = rawParentId;
      }
      const name = assertFolderTitle(rawName, owner, undefined, parent);
      const folder: BoardFolder = {
        id: randomUUID(),
        ownerId: owner,
        parentId: parent,
        name,
        position: nextFolderPosition(owner, parent),
        createdAt: new Date().toISOString(),
      };
      insertFolder.run({
        id: folder.id,
        owner_id: folder.ownerId,
        parent_id: folder.parentId,
        name: folder.name,
        position: folder.position,
        created_at: folder.createdAt,
      });
      return folder;
    },

    renameFolder(id: string, title: string): BoardFolder {
      const row = selectFolderById.get(id) as BoardFolderRow | undefined;
      if (!row) throw new Error('Папка не найдена');
      const name = assertFolderTitle(title, row.owner_id, id, row.parent_id ?? null);
      updateFolderTitle.run(name, id);
      return rowToBoardFolder(selectFolderById.get(id) as BoardFolderRow);
    },

    removeFolder(id: string, retention: TrashRetention = 'off'): void {
      const row = selectFolderById.get(id) as BoardFolderRow | undefined;
      if (!row) throw new Error('Папка не найдена');
      const parent = row.parent_id ?? null;

      // Корзина включена (v1.37.0): поддерево уходит в неё целиком —
      // папка, вложенные папки, доски и их задачи получают один
      // момент удаления (общий отсчёт хранения). Атомарно: сбой
      // посередине не оставил бы «полуудалённое» поддерево
      if (retention !== 'off') {
        const deletedAt = new Date().toISOString();
        const softTx = db.transaction(() => {
          const folderQueue = [id];
          const visited = new Set<string>();
          const boardIds: string[] = [];
          // BFS по живым вложенным папкам: помечаем и собираем доски
          // (visited — страховка от циклов в «руками» правленых данных)
          while (folderQueue.length > 0) {
            const folderId = folderQueue.shift() as string;
            if (visited.has(folderId)) continue;
            visited.add(folderId);
            markFolderDeleted.run(deletedAt, folderId);
            for (const board of selectBoardsInFolder.all(folderId) as { id: string }[]) {
              boardIds.push(board.id);
            }
            for (const child of selectChildFolders.all(folderId) as { id: string }[]) {
              folderQueue.push(child.id);
            }
          }
          for (const boardId of boardIds) {
            markBoardDeleted.run(deletedAt, boardId);
            markTasksOfBoardDeleted.run(deletedAt, boardId);
          }
        });
        softTx();
        return;
      }
      // Атомарно: содержимое папки (доски и вложенные папки)
      // переезжает на уровень выше — в родителя либо в корень сайдбара
      // для папки верхнего уровня (позиции — в конец списков), затем
      // папка удаляется. Задачи не трогаем — они остаются на досках.
      const removeTx = db.transaction(() => {
        const affectedBoards = db
          .prepare(
            `SELECT id FROM boards WHERE folder_id = ?
             ORDER BY position ASC, datetime(created_at) ASC`,
          )
          .all(id) as { id: string }[];
        let boardPosition = nextBoardPosition(row.owner_id, parent);
        for (const board of affectedBoards) {
          updateBoardFolder.run(parent, boardPosition, board.id);
          boardPosition += 1;
        }
        const affectedFolders = db
          .prepare(
            `SELECT id FROM board_folders WHERE parent_id = ?
             ORDER BY position ASC, datetime(created_at) ASC`,
          )
          .all(id) as { id: string }[];
        let folderPosition = nextFolderPosition(row.owner_id, parent);
        for (const child of affectedFolders) {
          updateFolderParent.run(parent, folderPosition, child.id);
          folderPosition += 1;
        }
        deleteFolder.run(id);
      });
      removeTx();
    },

    createBoard(ownerId: string, input: unknown): Board {
      const owner = assertOwnerId(ownerId);
      if (typeof input !== 'object' || input === null) {
        throw new Error('Некорректные данные доски');
      }
      const { name: rawName, folderId } = input as { name?: unknown; folderId?: unknown };
      const name = assertBoardTitle(rawName, owner);
      // Папка опциональна: null/undefined — корень сайдбара
      let targetFolder: string | null = null;
      if (folderId !== undefined && folderId !== null && folderId !== '') {
        if (typeof folderId !== 'string') throw new Error('Папка не найдена');
        const folderRow = selectFolderById.get(folderId) as BoardFolderRow | undefined;
        if (!folderRow || folderRow.owner_id !== owner) throw new Error('Папка не найдена');
        targetFolder = folderId;
      }
      const board: Board = {
        id: randomUUID(),
        ownerId: owner,
        folderId: targetFolder,
        name,
        position: nextBoardPosition(owner, targetFolder),
        createdAt: new Date().toISOString(),
      };
      // v1.42.0: у каждой доски свой набор столбцов — новая доска
      // сразу получает дефолтный (доски без столбцов не бывает)
      const createTx = db.transaction(() => {
        insertBoard.run({
          id: board.id,
          owner_id: board.ownerId,
          folder_id: board.folderId,
          name: board.name,
          position: board.position,
          created_at: board.createdAt,
        });
        seedBoardColumns(db, board.id);
      });
      createTx();
      return board;
    },

    renameBoard(id: string, title: string): Board {
      const row = selectBoardById.get(id) as BoardRow | undefined;
      if (!row) throw new Error('Доска не найдена');
      const name = assertBoardTitle(title, row.owner_id, id);
      updateBoardTitle.run(name, id);
      return rowToBoard(selectBoardById.get(id) as BoardRow);
    },

    moveBoard(id: string, folderId: string | null): Board {
      const row = selectBoardById.get(id) as BoardRow | undefined;
      if (!row) throw new Error('Доска не найдена');
      if (folderId !== null) {
        const folderRow = selectFolderById.get(folderId) as BoardFolderRow | undefined;
        if (!folderRow || folderRow.owner_id !== row.owner_id) {
          throw new Error('Папка не найдена');
        }
      }
      updateBoardFolder.run(folderId, nextBoardPosition(row.owner_id, folderId), id);
      return rowToBoard(selectBoardById.get(id) as BoardRow);
    },

    moveFolder(id: string, parentId: string | null): BoardFolder {
      const row = selectFolderById.get(id) as BoardFolderRow | undefined;
      if (!row) throw new Error('Папка не найдена');
      if (parentId === id) {
        throw new Error('Нельзя переместить папку в саму себя');
      }
      if (parentId !== null) {
        const parentRow = selectFolderById.get(parentId) as BoardFolderRow | undefined;
        if (!parentRow || parentRow.owner_id !== row.owner_id) {
          throw new Error('Папка не найдена');
        }
        // Цикл: перенос внутрь собственного потомка запрещён
        if (isFolderDescendant(row.owner_id, id, parentId)) {
          throw new Error('Нельзя переместить папку внутрь самой себя');
        }
      }
      updateFolderParent.run(parentId, nextFolderPosition(row.owner_id, parentId), id);
      return rowToBoardFolder(selectFolderById.get(id) as BoardFolderRow);
    },

    removeBoard(id: string, ownerId: string, retention: TrashRetention = 'off'): void {
      const owner = assertOwnerId(ownerId);
      // Скоуп владельца: чужая доска «не найдена» (security-check)
      assertBoardOwnedBy(db, id, owner);
      // Корзина включена (v1.37.0): доска и её живые задачи мягко
      // удаляются одним моментом; вложения остаются при задачах
      if (retention !== 'off') {
        const deletedAt = new Date().toISOString();
        const softTx = db.transaction(() => {
          markBoardDeleted.run(deletedAt, id);
          markTasksOfBoardDeleted.run(deletedAt, id);
        });
        softTx();
        return;
      }
      // Иначе — навсегда: вложения задач доски → задачи → столбцы
      // доски (v1.42.0) → сама доска
      const removeTx = db.transaction(() => {
        deleteAttachmentsOfBoardTasks.run(id);
        deleteTasksOfBoard.run(id);
        deleteColumnsOfBoard.run(id);
        deleteBoardById.run(id);
      });
      removeTx();
    },
  };
}

// ------------------------------------------------------------
// Вложения задач (v1.25.0)
// ------------------------------------------------------------

/** Контракт репозитория вложений (используется и в тестах). */
export interface AttachmentRepository {
  /** Метаданные вложений задачи (новые сверху), без BLOB-данных. */
  list(taskId: string): TaskAttachment[];
  /** Добавляет вложение; задача обязана существовать. */
  add(taskId: string, input: unknown): TaskAttachment;
  remove(id: string): void;
  /** data:-URL данных вложения (превью картинок, рендер markdown). */
  dataUrl(id: string): string;
  /** Бинарные данные + MIME (экспорт задачи/доски). */
  getData(id: string): { mime: string; data: Uint8Array };
  /**
   * Перезаписывает данные вложения (v1.39.0 — сохранение правок
   * текстового файла из окна просмотра): имя/MIME/дата сохраняются,
   * size пересчитывается. Возвращает обновлённые метаданные.
   */
  updateData(id: string, data: Uint8Array): TaskAttachment;
}

/**
 * Создаёт репозиторий вложений поверх готового соединения. Данные
 * хранятся BLOB-ом в SQLite (лимит — MAX_ATTACHMENT_SIZE, проверяется
 * на границе API в assertAttachmentInput).
 * @param db открытое соединение better-sqlite3 (схема уже создана)
 */
export function createAttachmentRepository(db: Database.Database): AttachmentRepository {
  const selectByTask = db.prepare(
    `SELECT id, task_id, name, mime, size, created_at FROM task_attachments
     WHERE task_id = ? ORDER BY datetime(created_at) DESC, id ASC`,
  );
  const selectByIdFull = db.prepare('SELECT id, mime, data FROM task_attachments WHERE id = ?');
  const selectTaskExists = db.prepare('SELECT id FROM tasks WHERE id = ?');
  const insertAttachment = db.prepare(
    `INSERT INTO task_attachments (id, task_id, name, mime, size, data, created_at)
     VALUES (@id, @task_id, @name, @mime, @size, @data, @created_at)`,
  );
  const deleteAttachment = db.prepare('DELETE FROM task_attachments WHERE id = ?');
  // v1.39.0: перезапись данных вложения (правки текста в окне
  // просмотра) — атомарно одним UPDATE, метаданные кроме size живы
  const updateAttachmentData = db.prepare(
    'UPDATE task_attachments SET size = ?, data = ? WHERE id = ?',
  );
  const selectByIdMeta = db.prepare(
    'SELECT id, task_id, name, mime, size, created_at FROM task_attachments WHERE id = ?',
  );

  return {
    list(taskId: string): TaskAttachment[] {
      return (selectByTask.all(taskId) as AttachmentRow[]).map(rowToAttachment);
    },

    add(taskId: string, input: unknown): TaskAttachment {
      const attachment = assertAttachmentInput(input);
      if (typeof taskId !== 'string' || taskId.trim() === '') {
        throw new Error('Некорректный идентификатор задачи');
      }
      // Задача обязана существовать: вложения добавляются после
      // сохранения задачи (форма грузит их отдельными вызовами)
      const task = selectTaskExists.get(taskId) as { id: string } | undefined;
      if (!task) throw new Error('Задача не найдена');
      const meta: TaskAttachment = {
        id: attachment.id ?? randomUUID(),
        taskId,
        name: attachment.name,
        mime: attachment.mime,
        size: attachment.data.byteLength,
        createdAt: new Date().toISOString(),
      };
      insertAttachment.run({
        id: meta.id,
        task_id: meta.taskId,
        name: meta.name,
        mime: meta.mime,
        size: meta.size,
        // better-sqlite3 принимает Buffer/Uint8Array в BLOB-параметрах
        data: Buffer.from(
          attachment.data.buffer,
          attachment.data.byteOffset,
          attachment.data.byteLength,
        ),
        created_at: meta.createdAt,
      });
      return meta;
    },

    remove(id: string): void {
      const info = deleteAttachment.run(id);
      if (info.changes === 0) throw new Error('Вложение не найдено');
    },

    dataUrl(id: string): string {
      const row = selectByIdFull.get(id) as
        { id: string; mime: string; data: Uint8Array } | undefined;
      if (!row) throw new Error('Вложение не найдено');
      const buffer = Buffer.from(row.data.buffer, row.data.byteOffset, row.data.byteLength);
      return `data:${row.mime};base64,${buffer.toString('base64')}`;
    },

    getData(id: string): { mime: string; data: Uint8Array } {
      const row = selectByIdFull.get(id) as
        { id: string; mime: string; data: Uint8Array } | undefined;
      if (!row) throw new Error('Вложение не найдено');
      return {
        mime: row.mime,
        data: new Uint8Array(
          row.data.buffer.slice(row.data.byteOffset, row.data.byteOffset + row.data.byteLength),
        ),
      };
    },

    updateData(id: string, data: Uint8Array): TaskAttachment {
      if (typeof id !== 'string' || id === '') {
        throw new Error('Некорректный идентификатор вложения');
      }
      if (!(data instanceof Uint8Array)) {
        throw new Error('Некорректные данные файла');
      }
      // Лимит вложения действует и на перезапись (окно просмотра
      // не должно раздуть файл за пределы, которые держит база)
      if (data.byteLength > MAX_ATTACHMENT_SIZE) {
        throw new Error(`Файл больше ${Math.floor(MAX_ATTACHMENT_SIZE / (1024 * 1024))} МБ`);
      }
      const existing = selectByIdMeta.get(id) as AttachmentRow | undefined;
      if (!existing) throw new Error('Вложение не найдено');
      updateAttachmentData.run(
        data.byteLength,
        Buffer.from(data.buffer, data.byteOffset, data.byteLength),
        id,
      );
      // size пересчитан — отдаём свежие метаданные строки
      return rowToAttachment(selectByIdMeta.get(id) as AttachmentRow);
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
      // v1.30.1: форма размытия фона; невалидное/отсутствующее значение
      // (базы до v1.30.1) — дефолт 'compat' (прямоугольная DWM-политика)
      blurShape: (BLUR_SHAPES as readonly string[]).includes(map.get('blurShape') ?? '')
        ? (map.get('blurShape') as BlurShape)
        : DEFAULT_SETTINGS.blurShape,
      // v1.37.0: срок хранения корзины; базы до корзины — дефолт
      // '30d' (запрос пользователя: «30 дней по умолчанию»)
      trashRetention: (TRASH_RETENTIONS as readonly string[]).includes(
        map.get('trashRetention') ?? '',
      )
        ? (map.get('trashRetention') as Settings['trashRetention'])
        : DEFAULT_SETTINGS.trashRetention,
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
    if (p.blurShape !== undefined) {
      if (!(BLUR_SHAPES as readonly string[]).includes(p.blurShape as string)) {
        throw new Error('Некорректная форма размытия фона');
      }
      entries.push(['blurShape', String(p.blurShape)]);
    }
    if (p.trashRetention !== undefined) {
      if (!(TRASH_RETENTIONS as readonly string[]).includes(p.trashRetention as string)) {
        throw new Error('Некорректный срок хранения корзины');
      }
      entries.push(['trashRetention', String(p.trashRetention)]);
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
        if (typeof id !== 'string' || id.length === 0 || id.length > MAX_CUSTOM_THEME_ID_LENGTH) {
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
    const appBgEffects = normalizeSurfaceEffects(source.appBgEffects);
    const columnGradient = normalizeSurfaceGradient(source.columnGradient);
    const sidebarEffects = normalizeSurfaceEffects(source.sidebarEffects);
    const sidebarGradient = normalizeSurfaceGradient(source.sidebarGradient);
    if (columnEffects !== null) theme.columnEffects = columnEffects;
    if (appBgGradient !== null) theme.appBgGradient = appBgGradient;
    if (appBgEffects !== null) theme.appBgEffects = appBgEffects;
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
function applyExtras<T extends CustomTheme>(
  theme: T,
  normalized: {
    columnEffects?: CustomTheme['columnEffects'];
    appBgGradient?: CustomTheme['appBgGradient'];
    appBgEffects?: CustomTheme['appBgEffects'];
    columnGradient?: CustomTheme['columnGradient'];
    sidebarEffects?: CustomTheme['sidebarEffects'];
    sidebarGradient?: CustomTheme['sidebarGradient'];
  },
): T {
  if (normalized.columnEffects !== undefined) theme.columnEffects = normalized.columnEffects;
  if (normalized.appBgGradient !== undefined) theme.appBgGradient = normalized.appBgGradient;
  if (normalized.appBgEffects !== undefined) theme.appBgEffects = normalized.appBgEffects;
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
  const selectById = db.prepare(
    'SELECT id, name, colors, created_at FROM custom_themes WHERE id = ?',
  );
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
        ...(normalized.appBgEffects !== undefined && { appBgEffects: normalized.appBgEffects }),
        ...(normalized.columnGradient !== undefined && {
          columnGradient: normalized.columnGradient,
        }),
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
        return applyExtras(
          {
            id: normalized.id,
            name: normalized.name,
            colors: normalized.colors,
            createdAt: existing.created_at,
          },
          normalized,
        );
      }

      const theme: CustomTheme = applyExtras(
        {
          id: randomUUID(),
          name: normalized.name,
          colors: normalized.colors,
          createdAt: new Date().toISOString(),
        },
        normalized,
      );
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

// ------------------------------------------------------------
// Корзина удалённых задач/досок/папок (v1.37.0)
// ------------------------------------------------------------

/** Контракт репозитория корзины (используется и в тестах). */
export interface TrashRepository {
  /** Элементы корзины владельца, новые сверху (задачи/доски/папки). */
  list(ownerId: string): TrashEntry[];
  /**
   * Восстанавливает элемент: задача — на свою доску (если доска в
   * корзине — возвращается и она с папками-предками), доска — со
   * своими задачами, папка — со всем поддеревом. Конфликт имени с
   * живым элементом решается суффиксом « (2)».
   */
  restore(kind: TrashEntry['kind'], id: string, ownerId: string): void;
  /** Удаляет элемент из корзины навсегда (задача — с вложениями). */
  purge(kind: TrashEntry['kind'], id: string, ownerId: string): void;
  /** Очищает корзину владельца; возвращает число удалённых элементов. */
  empty(ownerId: string): number;
  /**
   * Вычищает просроченные элементы корзины владельца (окно —
   * retention; 'off' вычищает всё — таких элементов быть не должно,
   * страховка). Возвращает число удалённых элементов.
   */
  purgeExpired(ownerId: string, retention: TrashRetention): number;
}

/**
 * Создаёт репозиторий корзины поверх готового соединения. Сроки
 * хранения считает по deleted_at строк; окна — trashRetentionMs
 * (src/lib/trash.ts). Все операции атомарны (транзакции): сбой
 * посередине не оставляет «полувосстановленное» поддерево.
 * @param db открытое соединение better-sqlite3 (схема создана)
 */
export function createTrashRepository(db: Database.Database): TrashRepository {
  // ORDER BY составного SELECT обязан ссылаться на имя колонки
  // результата (выражение datetime() здесь запрещено правилами
  // SQLite) — ISO-строки toISOString() сравниваются лексикографически
  // хронологически, поэтому сортировки по deleted_at достаточно
  const selectTrash = db.prepare(
    `SELECT 'task' AS kind, id, owner_id, title AS name, deleted_at FROM tasks
      WHERE owner_id = ? AND deleted_at IS NOT NULL
     UNION ALL
     SELECT 'board', id, owner_id, name, deleted_at FROM boards
      WHERE owner_id = ? AND deleted_at IS NOT NULL
     UNION ALL
     SELECT 'folder', id, owner_id, name, deleted_at FROM board_folders
      WHERE owner_id = ? AND deleted_at IS NOT NULL
     ORDER BY deleted_at DESC`,
  );
  const selectTrashedTask = db.prepare(
    'SELECT * FROM tasks WHERE id = ? AND owner_id = ? AND deleted_at IS NOT NULL',
  );
  const selectTrashedBoard = db.prepare(
    'SELECT * FROM boards WHERE id = ? AND owner_id = ? AND deleted_at IS NOT NULL',
  );
  const selectTrashedFolder = db.prepare(
    'SELECT * FROM board_folders WHERE id = ? AND owner_id = ? AND deleted_at IS NOT NULL',
  );
  const selectTaskById = db.prepare('SELECT * FROM tasks WHERE id = ?');
  const selectBoardById = db.prepare('SELECT * FROM boards WHERE id = ?');
  const selectFolderById = db.prepare('SELECT * FROM board_folders WHERE id = ?');
  const selectExpiredFolders = db.prepare(
    `SELECT id FROM board_folders WHERE owner_id = ? AND deleted_at IS NOT NULL
       AND datetime(deleted_at) <= datetime(?)`,
  );
  const selectExpiredBoards = db.prepare(
    `SELECT id FROM boards WHERE owner_id = ? AND deleted_at IS NOT NULL
       AND datetime(deleted_at) <= datetime(?)`,
  );
  const selectExpiredTasks = db.prepare(
    `SELECT id FROM tasks WHERE owner_id = ? AND deleted_at IS NOT NULL
       AND datetime(deleted_at) <= datetime(?)`,
  );
  const selectAllTrashedTaskIds = db.prepare(
    'SELECT id FROM tasks WHERE owner_id = ? AND deleted_at IS NOT NULL',
  );
  const selectAllTrashedBoardIds = db.prepare(
    'SELECT id FROM boards WHERE owner_id = ? AND deleted_at IS NOT NULL',
  );
  const selectAllTrashedFolderIds = db.prepare(
    'SELECT id FROM board_folders WHERE owner_id = ? AND deleted_at IS NOT NULL',
  );
  const selectLiveBoards = db.prepare(
    'SELECT name FROM boards WHERE owner_id = ? AND deleted_at IS NULL',
  );
  const selectLiveFoldersAt = db.prepare(
    `SELECT name FROM board_folders
     WHERE owner_id = ? AND COALESCE(parent_id, '') = COALESCE(?, '')
       AND deleted_at IS NULL AND id != ?`,
  );
  const clearTaskDeleted = db.prepare('UPDATE tasks SET deleted_at = NULL WHERE id = ?');
  const clearTasksOfBoard = db.prepare(
    'UPDATE tasks SET deleted_at = NULL WHERE board_id = ? AND deleted_at IS NOT NULL',
  );
  const clearBoardDeleted = db.prepare('UPDATE boards SET deleted_at = NULL WHERE id = ?');
  const clearFolderDeleted = db.prepare('UPDATE board_folders SET deleted_at = NULL WHERE id = ?');
  const renameBoard = db.prepare('UPDATE boards SET name = ? WHERE id = ?');
  const renameFolder = db.prepare('UPDATE board_folders SET name = ? WHERE id = ?');
  const deleteTaskHard = db.prepare('DELETE FROM tasks WHERE id = ?');
  const deleteAttachmentsOfTask = db.prepare('DELETE FROM task_attachments WHERE task_id = ?');
  const deleteBoardHard = db.prepare('DELETE FROM boards WHERE id = ?');
  const deleteTasksOfBoardHard = db.prepare('DELETE FROM tasks WHERE board_id = ?');
  const deleteColumnsOfBoardHard = db.prepare('DELETE FROM columns WHERE board_id = ?');
  const deleteAttachmentsOfBoardTasks = db.prepare(
    'DELETE FROM task_attachments WHERE task_id IN (SELECT id FROM tasks WHERE board_id = ?)',
  );
  const deleteFolderHard = db.prepare('DELETE FROM board_folders WHERE id = ?');
  const selectBoardsOfFolder = db.prepare('SELECT id FROM boards WHERE folder_id = ?');
  const selectChildFoldersAll = db.prepare('SELECT id FROM board_folders WHERE parent_id = ?');

  /**
   * Собирает поддерево папки: сама папка + потомки (любого
   * состояния удаления — восстановление возвращает всё).
   */
  function collectFolderTree(folderId: string): string[] {
    const result: string[] = [];
    const queue = [folderId];
    for (let guard = 0; queue.length > 0 && guard < 1000; guard += 1) {
      const current = queue.shift() as string;
      result.push(current);
      for (const child of selectChildFoldersAll.all(current) as { id: string }[]) {
        queue.push(child.id);
      }
    }
    return result;
  }

  /** Доски поддерева папок. */
  function boardsOfFolders(folderIds: ReadonlyArray<string>): string[] {
    const boardIds: string[] = [];
    for (const folderId of folderIds) {
      for (const board of selectBoardsOfFolder.all(folderId) as { id: string }[]) {
        boardIds.push(board.id);
      }
    }
    return boardIds;
  }

  /** Живые имена (конфликт восстановления решает суффикс). */
  function liveBoardNames(owner: string): string[] {
    return (selectLiveBoards.all(owner) as { name: string }[]).map((row) => row.name);
  }

  function liveFolderNames(owner: string, parentId: string | null, selfId: string): string[] {
    return (selectLiveFoldersAt.all(owner, parentId, selfId) as { name: string }[]).map(
      (row) => row.name,
    );
  }

  /** Очищает цепочку папок-предков доски/папки (достижимость). */
  function clearAncestorFolders(folderId: string | null): void {
    let current = folderId;
    for (let guard = 0; current !== null && guard < 1000; guard += 1) {
      const row = selectFolderById.get(current) as BoardFolderRow | undefined;
      if (!row || row.deleted_at === null) return;
      clearFolderDeleted.run(current);
      current = row.parent_id ?? null;
    }
  }

  /** Навсегда удаляет доску (вложения → задачи → столбцы → доска). */
  function purgeBoardTree(boardId: string): number {
    deleteAttachmentsOfBoardTasks.run(boardId);
    const tasksInfo = deleteTasksOfBoardHard.run(boardId);
    deleteColumnsOfBoardHard.run(boardId);
    deleteBoardHard.run(boardId);
    return 1 + tasksInfo.changes;
  }

  return {
    list(ownerId: string): TrashEntry[] {
      const owner = assertOwnerId(ownerId);
      const rows = selectTrash.all(owner, owner, owner) as Array<{
        kind: 'task' | 'board' | 'folder';
        id: string;
        owner_id: string;
        name: string;
        deleted_at: string;
      }>;
      return rows.map((row) => ({
        kind: row.kind,
        id: row.id,
        ownerId: row.owner_id,
        name: row.name,
        deletedAt: row.deleted_at,
      }));
    },

    restore(kind: TrashEntry['kind'], id: string, ownerId: string): void {
      const owner = assertOwnerId(ownerId);
      const restoreTx = db.transaction(() => {
        if (kind === 'task') {
          const task = selectTrashedTask.get(id, owner) as TaskRow | undefined;
          if (!task) throw new Error('Элемент корзины не найден');
          clearTaskDeleted.run(id);
          // Достижимость: доска задачи могла уехать в корзину
          // вместе с ней — возвращаем и её (плюс папок-предков)
          if (task.board_id) {
            const board = selectBoardById.get(task.board_id) as BoardRow | undefined;
            if (board && board.deleted_at !== null) {
              clearBoardDeleted.run(board.id);
              clearAncestorFolders(board.folder_id);
            }
          }
          return;
        }
        if (kind === 'board') {
          const board = selectTrashedBoard.get(id, owner) as BoardRow | undefined;
          if (!board) throw new Error('Элемент корзины не найден');
          // Конфликт имени с живой доской — суффикс (как у файлов)
          const name = uniqueRestoredName(board.name, liveBoardNames(owner));
          clearBoardDeleted.run(id);
          if (name !== board.name) renameBoard.run(name, id);
          clearTasksOfBoard.run(id);
          clearAncestorFolders(board.folder_id);
          return;
        }
        const folder = selectTrashedFolder.get(id, owner) as BoardFolderRow | undefined;
        if (!folder) throw new Error('Элемент корзины не найден');
        // Поддерево возвращается целиком; имя корня — против живых
        // соседей того же уровня (дети конфликтовать не могут: их
        // соседи по уровню — тоже участники восстановления)
        const name = uniqueRestoredName(
          folder.name,
          liveFolderNames(owner, folder.parent_id ?? null, id),
        );
        const folderIds = collectFolderTree(id);
        const boardIds = boardsOfFolders(folderIds);
        clearFolderDeleted.run(id);
        if (name !== folder.name) renameFolder.run(name, id);
        for (const folderId of folderIds) clearFolderDeleted.run(folderId);
        for (const boardId of boardIds) {
          clearBoardDeleted.run(boardId);
          clearTasksOfBoard.run(boardId);
        }
        clearAncestorFolders(folder.parent_id ?? null);
      });
      restoreTx();
    },

    purge(kind: TrashEntry['kind'], id: string, ownerId: string): void {
      const owner = assertOwnerId(ownerId);
      const purgeTx = db.transaction(() => {
        if (kind === 'task') {
          const task = selectTrashedTask.get(id, owner) as TaskRow | undefined;
          if (!task) throw new Error('Элемент корзины не найден');
          deleteAttachmentsOfTask.run(id);
          deleteTaskHard.run(id);
          return;
        }
        if (kind === 'board') {
          const board = selectTrashedBoard.get(id, owner) as BoardRow | undefined;
          if (!board) throw new Error('Элемент корзины не найден');
          purgeBoardTree(id);
          return;
        }
        const folder = selectTrashedFolder.get(id, owner) as BoardFolderRow | undefined;
        if (!folder) throw new Error('Элемент корзины не найден');
        // Поддерево навсегда: вложения и задачи досок, доски,
        // потомки, сама папка
        const folderIds = collectFolderTree(id);
        const boardIds = boardsOfFolders(folderIds);
        for (const boardId of boardIds) purgeBoardTree(boardId);
        // Порядок: от глубоких потомков к корню (внешние ключи
        // не declared, но логика чище)
        for (const folderId of [...folderIds].reverse()) deleteFolderHard.run(folderId);
      });
      purgeTx();
    },

    empty(ownerId: string): number {
      const owner = assertOwnerId(ownerId);
      let removed = 0;
      const emptyTx = db.transaction(() => {
        for (const task of selectAllTrashedTaskIds.all(owner) as { id: string }[]) {
          deleteAttachmentsOfTask.run(task.id);
          deleteTaskHard.run(task.id);
          removed += 1;
        }
        for (const board of selectAllTrashedBoardIds.all(owner) as { id: string }[]) {
          deleteBoardHard.run(board.id);
          removed += 1;
        }
        for (const folder of selectAllTrashedFolderIds.all(owner) as { id: string }[]) {
          deleteFolderHard.run(folder.id);
          removed += 1;
        }
      });
      emptyTx();
      return removed;
    },

    purgeExpired(ownerId: string, retention: TrashRetention): number {
      const owner = assertOwnerId(ownerId);
      // 'off': элементы в корзине появиться не должны — вычищаем
      // всё как страховку (например, срок уменьшили до «безвозвратно»)
      const windowMs = trashRetentionMs(retention);
      const cutoff = new Date(windowMs === null ? Date.now() : Date.now() - windowMs).toISOString();
      let removed = 0;
      const purgeTx = db.transaction(() => {
        // Папки первыми: их поддеревья уходят целиком; затем доски
        // и задачи — уже удалённые строки каскадом игнорируются
        for (const folder of selectExpiredFolders.all(owner, cutoff) as { id: string }[]) {
          const folderIds = collectFolderTree(folder.id);
          const boardIds = boardsOfFolders(folderIds);
          for (const boardId of boardIds) purgeBoardTree(boardId);
          for (const folderId of [...folderIds].reverse()) deleteFolderHard.run(folderId);
          removed += 1;
        }
        for (const board of selectExpiredBoards.all(owner, cutoff) as { id: string }[]) {
          const exists = selectBoardById.get(board.id) !== undefined;
          if (exists) {
            purgeBoardTree(board.id);
            removed += 1;
          }
        }
        for (const task of selectExpiredTasks.all(owner, cutoff) as { id: string }[]) {
          const exists = selectTaskById.get(task.id) !== undefined;
          if (exists) {
            deleteAttachmentsOfTask.run(task.id);
            deleteTaskHard.run(task.id);
            removed += 1;
          }
        }
      });
      purgeTx();
      return removed;
    },
  };
}

/**
 * Разовая чистка корзин ВСЕХ владельцев по текущему сроку
 * хранения (запуск приложения; смена срока на «безвозвратно»).
 * Возвращает суммарное число удалённых элементов.
 * @param db открытое соединение (схема создана)
 * @param retention текущий срок хранения настроек
 */
export function purgeTrashForAllOwners(db: Database.Database, retention: TrashRetention): number {
  const owners = new Set<string>();
  for (const table of ['tasks', 'boards', 'board_folders']) {
    const rows = db
      .prepare(`SELECT DISTINCT owner_id AS owner FROM ${table} WHERE deleted_at IS NOT NULL`)
      .all() as { owner: string }[];
    for (const row of rows) owners.add(row.owner);
  }
  const repo = createTrashRepository(db);
  let removed = 0;
  for (const owner of owners) {
    removed += repo.purgeExpired(owner, retention);
  }
  return removed;
}

// ============================================================
// [END: Репозитории задач, столбцов и настроек]
// ============================================================
