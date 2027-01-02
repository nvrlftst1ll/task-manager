// ============================================================
// [START: IPC задач, столбцов и тегов + управление соединением с SQLite]
// Electron-«клей»: хранит единственное соединение с БД в каталоге
// userData и регистрирует IPC-каналы задач, столбцов доски и
// цветов тегов. Вся SQL-логика — в чистом модуле repositories.ts
// (покрыта тестами).
// ============================================================
import Database from 'better-sqlite3';
import { app, ipcMain, type IpcMainInvokeEvent } from 'electron';
import path from 'node:path';
import { assertOwnerId } from '../../src/lib/validation';
import {
  createAttachmentRepository,
  createBoardRepository,
  createColumnRepository,
  createSettingsRepository,
  createTagRepository,
  createTaskRepository,
  createTrashRepository,
  prepareDatabase,
  purgeTrashForAllOwners,
  type AttachmentRepository,
  type BoardRepository,
  type ColumnRepository,
  type TagRepository,
  type TaskRepository,
  type TrashRepository,
} from './repositories';
import type { TrashEntry, TrashRetention } from '../../src/types';

let db: Database.Database | null = null;
let repository: TaskRepository | null = null;
let columnRepository: ColumnRepository | null = null;
let tagRepository: TagRepository | null = null;
let boardRepository: BoardRepository | null = null;
let trashRepository: TrashRepository | null = null;
let attachmentRepository: AttachmentRepository | null = null;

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

/** Возвращает singleton-репозиторий цветов тегов. */
export function getTagRepository(): TagRepository {
  if (!tagRepository) tagRepository = createTagRepository(getDb());
  return tagRepository;
}

/** Возвращает singleton-репозиторий досок и папок (v1.25.0). */
export function getBoardRepository(): BoardRepository {
  if (!boardRepository) boardRepository = createBoardRepository(getDb());
  return boardRepository;
}

/** Возвращает singleton-репозиторий корзины (v1.37.0). */
export function getTrashRepository(): TrashRepository {
  if (!trashRepository) trashRepository = createTrashRepository(getDb());
  return trashRepository;
}

/**
 * Разовая чистка корзин всех владельцев по текущему сроку
 * хранения (v1.37.0): вызывается при запуске приложения и при
 * смене срока на «удалять безвозвратно». Ошибки не роняют
 * приложение — чистка повторится при следующем запуске.
 */
export function purgeTrashAtStartup(): void {
  try {
    const removed = purgeTrashForAllOwners(getDb(), readTrashRetention());
    if (removed > 0) {
      console.log(`[trash] чистка по сроку хранения: удалено элементов — ${removed}`);
    }
  } catch (error) {
    console.error('[trash] не удалось выполнить чистку корзины:', error);
  }
}

/** Текущий срок хранения из настроек (глобальная настройка). */
function readTrashRetention(): TrashRetention {
  return createSettingsRepository(getDb()).read().trashRetention;
}

/** Возвращает singleton-репозиторий вложений задач (v1.25.0). */
export function getAttachmentRepository(): AttachmentRepository {
  if (!attachmentRepository) attachmentRepository = createAttachmentRepository(getDb());
  return attachmentRepository;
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
    tagRepository = null;
    boardRepository = null;
    attachmentRepository = null;
    trashRepository = null;
  }
}

/** Разбирает payload канала tasks:update: { id: string; patch: object; ownerId: string }. */
function parseUpdatePayload(payload: unknown): { id: string; patch: unknown; ownerId: unknown } {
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
    ownerId: (payload as { ownerId?: unknown }).ownerId,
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

/** Разбирает payload канала columns:set-color: { id: string; color: string }. */
function parseSetColorPayload(payload: unknown): { id: string; color: string } {
  if (
    typeof payload !== 'object' ||
    payload === null ||
    typeof (payload as { id?: unknown }).id !== 'string' ||
    typeof (payload as { color?: unknown }).color !== 'string'
  ) {
    throw new Error('Некорректный запрос смены цвета столбца');
  }
  return {
    id: (payload as { id: string }).id,
    color: (payload as { color: string }).color,
  };
}

/** Разбирает payload канала tags:set-color: { ownerId; tag; color }. */
function parseTagColorPayload(payload: unknown): {
  ownerId: string;
  tag: string;
  color: string;
} {
  if (
    typeof payload !== 'object' ||
    payload === null ||
    typeof (payload as { ownerId?: unknown }).ownerId !== 'string' ||
    typeof (payload as { tag?: unknown }).tag !== 'string' ||
    typeof (payload as { color?: unknown }).color !== 'string'
  ) {
    throw new Error('Некорректный запрос установки цвета тега');
  }
  return {
    ownerId: (payload as { ownerId: string }).ownerId,
    tag: (payload as { tag: string }).tag,
    color: (payload as { color: string }).color,
  };
}

/**
 * Разбирает payload каналов со скоупом доски (v1.42.0):
 * { boardId: string } для list, { boardId, input } для create,
 * { boardId, orderedIds } для reorder.
 */
function parseBoardScopedPayload(payload: unknown): { boardId: string } {
  if (
    typeof payload !== 'object' ||
    payload === null ||
    typeof (payload as { boardId?: unknown }).boardId !== 'string' ||
    (payload as { boardId: string }).boardId === ''
  ) {
    throw new Error('Некорректный запрос: не указана доска');
  }
  return { boardId: (payload as { boardId: string }).boardId };
}

/** Разбирает payload канала columns:create: { boardId, input }. */
function parseCreateColumnPayload(payload: unknown): { boardId: string; input: unknown } {
  const { boardId } = parseBoardScopedPayload(payload);
  const input = (payload as { input?: unknown }).input;
  if (typeof input !== 'object' || input === null) {
    throw new Error('Некорректные данные столбца');
  }
  return { boardId, input };
}

/** Разбирает payload канала columns:reorder: { boardId, orderedIds }. */
function parseReorderPayload(payload: unknown): { boardId: string; orderedIds: string[] } {
  const { boardId } = parseBoardScopedPayload(payload);
  const orderedIds = (payload as { orderedIds?: unknown }).orderedIds;
  if (
    !Array.isArray(orderedIds) ||
    orderedIds.length === 0 ||
    orderedIds.some((id) => typeof id !== 'string' || id === '')
  ) {
    throw new Error('Некорректный запрос сортировки столбцов');
  }
  return { boardId, orderedIds: orderedIds as string[] };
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
 * Разбирает payload канала tasks:archive-done-in-column:
 * { columnId?: unknown; tag?: unknown; ownerId: unknown }.
 */
function parseArchiveDoneInColumnPayload(payload: unknown): {
  columnId: unknown;
  tag: unknown;
  ownerId: unknown;
} {
  if (typeof payload !== 'object' || payload === null) {
    throw new Error('Некорректный запрос массовой архивации столбца');
  }
  return {
    columnId: (payload as { columnId?: unknown }).columnId,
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

/** Разбирает payload канала boards:create-folder / boards:create:
 *  { ownerId; name; folderId?; parentId? }. */
function parseBoardCreatePayload(payload: unknown): {
  ownerId: unknown;
  name: unknown;
  folderId: unknown;
  parentId: unknown;
} {
  if (typeof payload !== 'object' || payload === null) {
    throw new Error('Некорректные данные доски');
  }
  return {
    ownerId: (payload as { ownerId?: unknown }).ownerId,
    name: (payload as { name?: unknown }).name,
    folderId: (payload as { folderId?: unknown }).folderId,
    parentId: (payload as { parentId?: unknown }).parentId,
  };
}

/** Разбирает payload каналов переименования/переноса/удаления досок и папок. */
function parseBoardTargetPayload(payload: unknown): {
  id: unknown;
  title: unknown;
  folderId: unknown;
  ownerId: unknown;
} {
  if (typeof payload !== 'object' || payload === null) {
    throw new Error('Некорректный запрос');
  }
  return {
    id: (payload as { id?: unknown }).id,
    title: (payload as { title?: unknown }).title,
    folderId: (payload as { folderId?: unknown }).folderId,
    ownerId: (payload as { ownerId?: unknown }).ownerId,
  };
}

/** Разбирает payload канала attachments:add: { taskId; id?; name; mime; data }. */
function parseAttachmentAddPayload(payload: unknown): {
  taskId: unknown;
  input: unknown;
} {
  if (typeof payload !== 'object' || payload === null) {
    throw new Error('Некорректные данные вложения');
  }
  const { taskId, id, name, mime, data } = payload as Record<string, unknown>;
  const input: Record<string, unknown> = { name, mime, data };
  if (id !== undefined && id !== null) input.id = id;
  return { taskId, input };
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
    logErrors((_event: IpcMainInvokeEvent, ownerId: unknown, boardId?: unknown) =>
      // Доска (v1.25.0) опциональна: undefined/пустая строка — все доски
      getTaskRepository().list(
        assertOwnerId(ownerId),
        typeof boardId === 'string' && boardId !== '' ? boardId : undefined,
      ),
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
      // Скоуп владельца (security-check SEC-004): update — единственная
      // мутация задачи, ранее не проверявшая owner_id
      const { id, patch, ownerId } = parseUpdatePayload(payload);
      const task = getTaskRepository().update(id, patch, assertOwnerId(ownerId));
      options.onTaskMutated?.(task.id);
      return task;
    }),
  );

  ipcMain.handle(
    'tasks:delete',
    logErrors((_event: IpcMainInvokeEvent, id: unknown, ownerId: unknown) => {
      if (typeof id !== 'string') throw new Error('Некорректный идентификатор задачи');
      // v1.37.0: срок хранения настроек решает — корзина или навсегда
      const removed = getTaskRepository().remove(id, assertOwnerId(ownerId), readTrashRetention());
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

  // Массовая архивация выполненных КОНКРЕТНОГО столбца (меню «⋮»):
  // скоуп задач ограничен column_id, тег — тот же контракт, что выше
  ipcMain.handle(
    'tasks:archive-done-in-column',
    logErrors((_event: IpcMainInvokeEvent, payload: unknown) => {
      const { columnId, tag, ownerId } = parseArchiveDoneInColumnPayload(payload);
      if (typeof columnId !== 'string' || columnId === '') {
        throw new Error('Некорректный идентификатор столбца');
      }
      const normalizedTag = normalizeArchiveTag(tag);
      // Число заархивированных: 0 — выполнять нечего (не ошибка)
      return getTaskRepository().archiveDoneInColumn(
        columnId,
        normalizedTag,
        assertOwnerId(ownerId),
      );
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
    logErrors((_event: IpcMainInvokeEvent, payload: unknown) =>
      getColumnRepository().list(parseBoardScopedPayload(payload).boardId),
    ),
  );

  ipcMain.handle(
    'columns:create',
    logErrors((_event: IpcMainInvokeEvent, payload: unknown) => {
      const { boardId, input } = parseCreateColumnPayload(payload);
      return getColumnRepository().create(boardId, input);
    }),
  );

  ipcMain.handle(
    'columns:rename',
    logErrors((_event: IpcMainInvokeEvent, payload: unknown) => {
      const { id, title } = parseRenamePayload(payload);
      return getColumnRepository().rename(id, title);
    }),
  );

  // Смена цвета существующего столбца (секция «Цвет» меню «⋮»):
  // цвет проверяет репозиторий на границе (палитра COLUMN_COLORS
  // либо кастомный нормализуемый hex `#rrggbb`)
  ipcMain.handle(
    'columns:set-color',
    logErrors((_event: IpcMainInvokeEvent, payload: unknown) => {
      const { id, color } = parseSetColorPayload(payload);
      return getColumnRepository().setColor(id, color);
    }),
  );

  // Цвета тегов: чтение карты override'ов владельца и установка цвета
  // (валидация пресета/hex и тега — в репозитории)
  ipcMain.handle(
    'tags:colors',
    logErrors((_event: IpcMainInvokeEvent, ownerId: unknown) =>
      getTagRepository().colors(assertOwnerId(ownerId)),
    ),
  );

  ipcMain.handle(
    'tags:set-color',
    logErrors((_event: IpcMainInvokeEvent, payload: unknown) => {
      const { ownerId, tag, color } = parseTagColorPayload(payload);
      getTagRepository().setColor(ownerId, tag, color);
    }),
  );

  // Пересортировка столбцов ДОСКИ: payload { boardId, orderedIds }.
  // Точный состав списка проверяет репозиторий (assertReorderIds)
  ipcMain.handle(
    'columns:reorder',
    logErrors((_event: IpcMainInvokeEvent, payload: unknown) => {
      const { boardId, orderedIds } = parseReorderPayload(payload);
      return getColumnRepository().reorder(boardId, orderedIds);
    }),
  );

  ipcMain.handle(
    'columns:delete',
    logErrors((_event: IpcMainInvokeEvent, payload: unknown) => {
      const { id, moveToColumnId } = parseRemoveColumnPayload(payload);
      getColumnRepository().remove(id, moveToColumnId);
    }),
  );

  // ==========================================
  // [START: Доски и папки досек (v1.25.0)]
  // ==========================================
  ipcMain.handle(
    'boards:list',
    logErrors((_event: IpcMainInvokeEvent, ownerId: unknown) =>
      getBoardRepository().list(assertOwnerId(ownerId)),
    ),
  );

  ipcMain.handle(
    'boards:create-folder',
    logErrors((_event: IpcMainInvokeEvent, payload: unknown) => {
      const { ownerId, name, parentId } = parseBoardCreatePayload(payload);
      return getBoardRepository().createFolder(assertOwnerId(ownerId), {
        name,
        // null/'' — верхний уровень сайдбара; репозиторий проверит
        // принадлежность родителя владельцу
        parentId: typeof parentId === 'string' && parentId !== '' ? parentId : null,
      });
    }),
  );

  ipcMain.handle(
    'boards:rename-folder',
    logErrors((_event: IpcMainInvokeEvent, payload: unknown) => {
      const { id, title } = parseBoardTargetPayload(payload);
      if (typeof id !== 'string' || typeof title !== 'string') {
        throw new Error('Некорректный запрос переименования папки');
      }
      return getBoardRepository().renameFolder(id, title);
    }),
  );

  ipcMain.handle(
    'boards:delete-folder',
    logErrors((_event: IpcMainInvokeEvent, id: unknown) => {
      if (typeof id !== 'string' || id === '') {
        throw new Error('Некорректный идентификатор папки');
      }
      // v1.37.0: поддерево в корзину либо содержимое вверх + навсегда
      getBoardRepository().removeFolder(id, readTrashRetention());
    }),
  );

  ipcMain.handle(
    'boards:create',
    logErrors((_event: IpcMainInvokeEvent, payload: unknown) => {
      const { ownerId, name, folderId } = parseBoardCreatePayload(payload);
      return getBoardRepository().createBoard(assertOwnerId(ownerId), {
        name,
        // null/'' — корень сайдбара; репозиторий проверит принадлежность
        folderId: typeof folderId === 'string' && folderId !== '' ? folderId : null,
      });
    }),
  );

  ipcMain.handle(
    'boards:rename',
    logErrors((_event: IpcMainInvokeEvent, payload: unknown) => {
      const { id, title } = parseBoardTargetPayload(payload);
      if (typeof id !== 'string' || typeof title !== 'string') {
        throw new Error('Некорректный запрос переименования доски');
      }
      return getBoardRepository().renameBoard(id, title);
    }),
  );

  ipcMain.handle(
    'boards:move',
    logErrors((_event: IpcMainInvokeEvent, payload: unknown) => {
      const { id, folderId } = parseBoardTargetPayload(payload);
      if (typeof id !== 'string') {
        throw new Error('Некорректный идентификатор доски');
      }
      // folderId: строка — в папку, null — в корень сайдбара
      const target = folderId === null || folderId === undefined ? null : folderId;
      if (target !== null && typeof target !== 'string') {
        throw new Error('Некорректный идентификатор папки');
      }
      return getBoardRepository().moveBoard(id, target);
    }),
  );

  ipcMain.handle(
    'boards:move-folder',
    logErrors((_event: IpcMainInvokeEvent, payload: unknown) => {
      const { id, folderId: parentId } = parseBoardTargetPayload(payload);
      if (typeof id !== 'string' || id === '') {
        throw new Error('Некорректный идентификатор папки');
      }
      // parentId: строка — внутрь папки, null — на верхний уровень
      const target = parentId === null || parentId === undefined ? null : parentId;
      if (target !== null && typeof target !== 'string') {
        throw new Error('Некорректный идентификатор родительской папки');
      }
      return getBoardRepository().moveFolder(id, target);
    }),
  );

  ipcMain.handle(
    'boards:delete',
    logErrors((_event: IpcMainInvokeEvent, payload: unknown) => {
      const { id, ownerId } = parseBoardTargetPayload(payload);
      if (typeof id !== 'string' || id === '') {
        throw new Error('Некорректный идентификатор доски');
      }
      getBoardRepository().removeBoard(id, assertOwnerId(ownerId), readTrashRetention());
    }),
  );

  // ==========================================
  // [START: Корзина удалённых задач/досок/папок (v1.37.0)]
  // ==========================================
  /** Разбирает kind трэш-запроса: 'task' | 'board' | 'folder'. */
  const parseTrashKind = (kind: unknown): TrashEntry['kind'] => {
    if (kind !== 'task' && kind !== 'board' && kind !== 'folder') {
      throw new Error('Некорректный тип элемента корзины');
    }
    return kind;
  };

  ipcMain.handle(
    'trash:list',
    logErrors((_event: IpcMainInvokeEvent, ownerId: unknown) => {
      const owner = assertOwnerId(ownerId);
      // Перед выдачей вычищаем просроченные: срок мог истечь, пока
      // приложение было закрыто (стартовая чистка уже прошла, но
      // окно могло закончиться и в живой сессии)
      getTrashRepository().purgeExpired(owner, readTrashRetention());
      return getTrashRepository().list(owner);
    }),
  );

  ipcMain.handle(
    'trash:restore',
    logErrors((_event: IpcMainInvokeEvent, kind: unknown, id: unknown, ownerId: unknown) => {
      if (typeof id !== 'string' || id === '') {
        throw new Error('Некорректный идентификатор элемента');
      }
      getTrashRepository().restore(parseTrashKind(kind), id, assertOwnerId(ownerId));
    }),
  );

  ipcMain.handle(
    'trash:purge',
    logErrors((_event: IpcMainInvokeEvent, kind: unknown, id: unknown, ownerId: unknown) => {
      if (typeof id !== 'string' || id === '') {
        throw new Error('Некорректный идентификатор элемента');
      }
      getTrashRepository().purge(parseTrashKind(kind), id, assertOwnerId(ownerId));
    }),
  );

  ipcMain.handle(
    'trash:empty',
    logErrors((_event: IpcMainInvokeEvent, ownerId: unknown) =>
      getTrashRepository().empty(assertOwnerId(ownerId)),
    ),
  );
  // ==========================================
  // [END: Корзина удалённых задач/досок/папок]
  // ==========================================
  // ==========================================
  // [END: Доски и папки досек]
  // ==========================================

  // ==========================================
  // [START: Вложения задач (v1.25.0)]
  // ==========================================
  ipcMain.handle(
    'attachments:list',
    logErrors((_event: IpcMainInvokeEvent, taskId: unknown) => {
      if (typeof taskId !== 'string' || taskId === '') {
        throw new Error('Некорректный идентификатор задачи');
      }
      return getAttachmentRepository().list(taskId);
    }),
  );

  ipcMain.handle(
    'attachments:add',
    logErrors((_event: IpcMainInvokeEvent, payload: unknown) => {
      const { taskId, input } = parseAttachmentAddPayload(payload);
      if (typeof taskId !== 'string' || taskId === '') {
        throw new Error('Некорректный идентификатор задачи');
      }
      return getAttachmentRepository().add(taskId, input);
    }),
  );

  ipcMain.handle(
    'attachments:remove',
    logErrors((_event: IpcMainInvokeEvent, id: unknown) => {
      if (typeof id !== 'string' || id === '') {
        throw new Error('Некорректный идентификатор вложения');
      }
      getAttachmentRepository().remove(id);
    }),
  );

  ipcMain.handle(
    'attachments:data-url',
    logErrors((_event: IpcMainInvokeEvent, id: unknown) => {
      if (typeof id !== 'string' || id === '') {
        throw new Error('Некорректный идентификатор вложения');
      }
      return getAttachmentRepository().dataUrl(id);
    }),
  );

  // v1.39.0: перезапись данных вложения — сохранение правок
  // текстового файла из окна просмотра (байты — structured clone)
  ipcMain.handle(
    'attachments:update-data',
    logErrors((_event: IpcMainInvokeEvent, id: unknown, data: unknown) => {
      if (typeof id !== 'string' || id === '') {
        throw new Error('Некорректный идентификатор вложения');
      }
      if (!(data instanceof Uint8Array)) {
        throw new Error('Некорректные данные файла');
      }
      return getAttachmentRepository().updateData(id, data);
    }),
  );
  // ==========================================
  // [END: Вложения задач]
  // ==========================================
}
// ============================================================
// [END: IPC задач, столбцов и тегов + управление соединением с SQLite]
// ============================================================
