// ============================================================
// [START: IPC задач и столбцов + управление соединением с SQLite]
// Electron-«клей»: хранит единственное соединение с БД в каталоге
// userData и регистрирует IPC-каналы задач и столбцов доски.
// Вся SQL-логика — в чистом модуле repositories.ts (покрыта тестами).
// ============================================================
import Database from 'better-sqlite3';
import { app, ipcMain, type IpcMainInvokeEvent } from 'electron';
import path from 'node:path';
import { assertOwnerId } from '../../src/lib/validation';
import {
  createColumnRepository,
  createTaskRepository,
  prepareDatabase,
  type ColumnRepository,
  type TaskRepository,
} from './repositories';

let db: Database.Database | null = null;
let repository: TaskRepository | null = null;
let columnRepository: ColumnRepository | null = null;

/**
 * Возвращает singleton-соединение с БД, создавая его при первом вызове.
 * Файл лежит в userData — корректное место для данных приложения
 * на всех платформах (win/mac/linux).
 */
export function getDb(): Database.Database {
  if (db) return db;
  const dbPath = path.join(app.getPath('userData'), 'task-manager.db');
  db = new Database(dbPath);
  // WAL-режим надёжнее при внезапном закрытии процесса
  db.pragma('journal_mode = WAL');
  prepareDatabase(db);
  return db;
}

/** Возвращает singleton-репозиторий задач. */
export function getTaskRepository(): TaskRepository {
  if (!repository) repository = createTaskRepository(getDb());
  return repository;
}

/** Возвращает singleton-репозиторий столбцов доски. */
export function getColumnRepository(): ColumnRepository {
  if (!columnRepository) columnRepository = createColumnRepository(getDb());
  return columnRepository;
}

/** Аккуратно закрывает соединение (вызывается при выходе из приложения). */
export function closeDb(): void {
  try {
    db?.close();
  } catch (error) {
    console.error('[database] ошибка при закрытии БД:', error);
  } finally {
    db = null;
    repository = null;
    columnRepository = null;
  }
}

/** Разбирает payload канала tasks:update: { id: string; patch: object }. */
function parseUpdatePayload(payload: unknown): { id: string; patch: unknown } {
  if (
    typeof payload !== 'object' ||
    payload === null ||
    typeof (payload as { id?: unknown }).id !== 'string'
  ) {
    throw new Error('Некорректный запрос обновления задачи');
  }
  return {
    id: (payload as { id: string }).id,
    patch: (payload as { patch?: unknown }).patch ?? {},
  };
}

/** Разбирает payload канала columns:rename: { id: string; title: string }. */
function parseRenamePayload(payload: unknown): { id: string; title: string } {
  if (
    typeof payload !== 'object' ||
    payload === null ||
    typeof (payload as { id?: unknown }).id !== 'string' ||
    typeof (payload as { title?: unknown }).title !== 'string'
  ) {
    throw new Error('Некорректный запрос переименования столбца');
  }
  return {
    id: (payload as { id: string }).id,
    title: (payload as { title: string }).title,
  };
}

/** Разбирает payload канала columns:delete: { id: string; moveToColumnId?: string }. */
function parseRemoveColumnPayload(payload: unknown): { id: string; moveToColumnId?: string } {
  if (
    typeof payload !== 'object' ||
    payload === null ||
    typeof (payload as { id?: unknown }).id !== 'string'
  ) {
    throw new Error('Некорректный запрос удаления столбца');
  }
  const moveTo = (payload as { moveToColumnId?: unknown }).moveToColumnId;
  return {
    id: (payload as { id: string }).id,
    ...(typeof moveTo === 'string' && moveTo !== '' ? { moveToColumnId: moveTo } : {}),
  };
}

/** Разбирает payload канала tasks:archive-done: { tag?: unknown; ownerId: unknown }. */
function parseArchiveDonePayload(payload: unknown): { tag: unknown; ownerId: unknown } {
  if (typeof payload !== 'object' || payload === null) {
    throw new Error('Некорректный запрос массовой архивации');
  }
  return {
    tag: (payload as { tag?: unknown }).tag,
    ownerId: (payload as { ownerId?: unknown }).ownerId,
  };
}

/**
 * Нормализует тег массовой архивации: нестроковое/пустое значение
 * превращается в undefined («архивировать все выполненные»).
 * @param tag сырое значение тега из IPC
 */
function normalizeArchiveTag(tag: unknown): string | undefined {
  if (typeof tag !== 'string') return undefined;
  const trimmed = tag.trim();
  return trimmed === '' ? undefined : trimmed;
}

/**
 * Оборачивает IPC-обработчик: логирует ошибку в main-процесс
 * и пробрасывает её в renderer (invoke-промис отклоняется).
 */
function logErrors<Args extends unknown[], R>(handler: (...args: Args) => R) {
  return (...args: Args): R => {
    try {
      return handler(...args);
    } catch (error) {
      console.error('[ipc] ошибка обработчика:', error);
      throw error;
    }
  };
}

/**
 * Регистрирует IPC-каналы задач и столбцов доски.
 * @param options.onTaskMutated колбэк после изменения задачи —
 *        наблюдатель дедлайнов сбрасывает по нему память уведомлений
 * @param options.onOwnerChange колбэк смены активного профиля —
 *        наблюдатель дедлайнов переключается на задачи владельца
 * @param options.onTasksCleared колбэк после полного удаления задач
 *        владельца (deleteAll) — наблюдатель забывает все уведомления
 */
export function registerDatabaseIpc(
  options: {
    onTaskMutated?: (taskId: string) => void;
    onOwnerChange?: (ownerId: string) => void;
    onTasksCleared?: () => void;
  } = {},
): void {
  ipcMain.handle(
    'tasks:list',
    logErrors((_event: IpcMainInvokeEvent, ownerId: unknown) =>
      getTaskRepository().list(assertOwnerId(ownerId)),
    ),
  );

  ipcMain.handle(
    'tasks:create',
    logErrors((_event: IpcMainInvokeEvent, input: unknown, ownerId: unknown) => {
      const task = getTaskRepository().create(input, assertOwnerId(ownerId));
      options.onTaskMutated?.(task.id);
      return task;
    }),
  );

  ipcMain.handle(
    'tasks:update',
    logErrors((_event: IpcMainInvokeEvent, payload: unknown) => {
      const { id, patch } = parseUpdatePayload(payload);
      const task = getTaskRepository().update(id, patch);
      options.onTaskMutated?.(task.id);
      return task;
    }),
  );

  ipcMain.handle(
    'tasks:delete',
    logErrors((_event: IpcMainInvokeEvent, id: unknown, ownerId: unknown) => {
      if (typeof id !== 'string') throw new Error('Некорректный идентификатор задачи');
      const removed = getTaskRepository().remove(id, assertOwnerId(ownerId));
      if (removed) options.onTaskMutated?.(id);
      return removed;
    }),
  );

  ipcMain.handle(
    'tasks:list-archived',
    logErrors((_event: IpcMainInvokeEvent, ownerId: unknown) =>
      getTaskRepository().listArchived(assertOwnerId(ownerId)),
    ),
  );

  ipcMain.handle(
    'tasks:archive',
    logErrors((_event: IpcMainInvokeEvent, id: unknown, ownerId: unknown) => {
      if (typeof id !== 'string') throw new Error('Некорректный идентификатор задачи');
      const task = getTaskRepository().archive(id, assertOwnerId(ownerId));
      options.onTaskMutated?.(task.id);
      return task;
    }),
  );

  ipcMain.handle(
    'tasks:archive-done',
    logErrors((_event: IpcMainInvokeEvent, payload: unknown) => {
      const { tag, ownerId } = parseArchiveDonePayload(payload);
      const normalizedTag = normalizeArchiveTag(tag);
      // Число заархивированных: 0 — выполнять нечего (не ошибка)
      return getTaskRepository().archiveDone(normalizedTag, assertOwnerId(ownerId));
    }),
  );

  ipcMain.handle(
    'tasks:restore',
    logErrors((_event: IpcMainInvokeEvent, id: unknown, ownerId: unknown) => {
      if (typeof id !== 'string') throw new Error('Некорректный идентификатор задачи');
      const task = getTaskRepository().restore(id, assertOwnerId(ownerId));
      options.onTaskMutated?.(task.id);
      return task;
    }),
  );

  // Сброс данных: удаляются ВСЕ задачи владельца (доска + архив).
  // Наблюдатель уведомлений после этого забывает все задачи разом —
  // перечислять id поштучно не нужно
  ipcMain.handle(
    'tasks:delete-all',
    logErrors((_event: IpcMainInvokeEvent, ownerId: unknown) => {
      const removed = getTaskRepository().deleteAll(assertOwnerId(ownerId));
      options.onTasksCleared?.();
      return removed;
    }),
  );

  // Активный профиль: main запоминает ownerId, чтобы наблюдатель
  // дедлайнов уведомлял только о задачах этого владельца
  ipcMain.handle(
    'session:owner',
    logErrors((_event: IpcMainInvokeEvent, ownerId: unknown) => {
      const owner = assertOwnerId(ownerId);
      options.onOwnerChange?.(owner);
    }),
  );

  ipcMain.handle(
    'columns:list',
    logErrors((_event: IpcMainInvokeEvent) => getColumnRepository().list()),
  );

  ipcMain.handle(
    'columns:create',
    logErrors((_event: IpcMainInvokeEvent, input: unknown) => getColumnRepository().create(input)),
  );

  ipcMain.handle(
    'columns:rename',
    logErrors((_event: IpcMainInvokeEvent, payload: unknown) => {
      const { id, title } = parseRenamePayload(payload);
      return getColumnRepository().rename(id, title);
    }),
  );

  ipcMain.handle(
    'columns:delete',
    logErrors((_event: IpcMainInvokeEvent, payload: unknown) => {
      const { id, moveToColumnId } = parseRemoveColumnPayload(payload);
      getColumnRepository().remove(id, moveToColumnId);
    }),
  );
}
// ============================================================
// [END: IPC задач и столбцов + управление соединением с SQLite]
// ============================================================
