// ============================================================
// [START: Стор досок и папок (Zustand, v1.25.0)]
// Дерево сайдбара: папки с досками. Активная доска (последняя
// открытая профиль) персистится в localStorage (ключ читает/пишет
// uiStore: tm:active-board:<ownerId>) — при загрузке валидируется
// по фактическому списку (доска могла быть удалена с другого
// устройства/профиля — фолбэк на первую). Мутации выполняются
// через API (SQLite/IPC или localStorage-фолбэк), затем список
// перечитывается целиком — простая и надёжная модель для редких
// операций. Раскрытость папок живёт здесь же (localStorage).
// ============================================================
import { create } from 'zustand';
import type { Board, BoardFolder } from '../types';
import { getTaskApi } from '../lib/api';
import { getCurrentLanguage, t } from '../lib/i18n';
import { readActiveBoardId, writeActiveBoardId, useUiStore } from './uiStore';
import { useTrashStore } from './trashStore';

/** Ключ localStorage с раскрытыми папками (id через запятую). */
const EXPANDED_FOLDERS_KEY = 'tm:expanded-folders';

/** Читает множество раскрытых папок (best effort). */
function readExpandedFolders(): Set<string> {
  try {
    const raw = window.localStorage.getItem(EXPANDED_FOLDERS_KEY);
    if (raw === null) return new Set();
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? new Set(parsed.filter((id): id is string => typeof id === 'string'))
      : new Set();
  } catch {
    return new Set();
  }
}

/** Пишет множество раскрытых папок (best effort). */
function writeExpandedFolders(ids: Set<string>): void {
  try {
    window.localStorage.setItem(EXPANDED_FOLDERS_KEY, JSON.stringify([...ids]));
  } catch {
    // localStorage недоступен — раскрытость живёт до перезапуска
  }
}

interface BoardsState {
  /** Папки владельца (по порядку сайдбара). */
  folders: BoardFolder[];
  /** Доски владельца (по порядку сайдбара). */
  boards: Board[];
  /** Активная (открытая) доска либо null, пока список не загружен. */
  activeBoardId: string | null;
  /** Владелец загруженного дерева (id профиля). */
  ownerId: string;
  loading: boolean;
  /** Раскрытые папки дерева (id). */
  expandedFolders: Set<string>;

  /** Загружает дерево владельца и восстанавливает активную доску. */
  load: (ownerId: string) => Promise<void>;
  /** Переключает активную доску (персистится). */
  setActiveBoard: (boardId: string) => void;
  /** Раскрыть/свернуть папку. */
  toggleFolder: (folderId: string) => void;
  /** Раскрыть папку (клик по чеврону). */
  expandFolder: (folderId: string) => void;
  /** Раскрыть папку и всех её предков (после переноса внутрь). */
  expandFolderWithAncestors: (folderId: string) => void;

  createFolder: (name: string, parentId?: string | null) => Promise<void>;
  renameFolder: (id: string, name: string) => Promise<void>;
  removeFolder: (id: string) => Promise<void>;
  createBoard: (name: string, folderId?: string | null) => Promise<void>;
  renameBoard: (id: string, name: string) => Promise<void>;
  moveBoard: (id: string, folderId: string | null) => Promise<void>;
  /** Переносит папку в другую папку (null — на верхний уровень). */
  moveFolder: (id: string, parentId: string | null) => Promise<void>;
  removeBoard: (id: string) => Promise<void>;
  /** Сбрасывает дерево без обращения к API (выход из профиля). */
  reset: () => void;
}

export const useBoardsStore = create<BoardsState>()((set, get) => ({
  folders: [],
  boards: [],
  activeBoardId: null,
  ownerId: 'local',
  loading: true,
  expandedFolders: readExpandedFolders(),

  load: async (ownerId) => {
    set({ ownerId, loading: true });
    try {
      const { folders, boards } = await getTaskApi().boards.list(ownerId);
      // Владелец успел смениться, пока шёл запрос — ответ устарел
      if (get().ownerId !== ownerId) return;
      // Активная доска: сохранённая (если ещё существует) либо первая
      const stored = readActiveBoardId(ownerId);
      const activeBoardId =
        stored !== null && boards.some((board) => board.id === stored)
          ? stored
          : (boards[0]?.id ?? null);
      if (activeBoardId !== stored) writeActiveBoardId(ownerId, activeBoardId);
      set({ folders, boards, activeBoardId, loading: false });
    } catch (error) {
      console.error('[boards] ошибка загрузки дерева досок:', error);
      if (get().ownerId !== ownerId) return;
      set({ folders: [], boards: [], activeBoardId: null, loading: false });
      useUiStore.getState().showToast(t(getCurrentLanguage(), 'toast.boardsLoadFailed'), 'error');
    }
  },

  setActiveBoard: (boardId) => {
    const { ownerId, boards } = get();
    if (!boards.some((board) => board.id === boardId)) return;
    writeActiveBoardId(ownerId, boardId);
    set({ activeBoardId: boardId });
  },

  toggleFolder: (folderId) => {
    const next = new Set(get().expandedFolders);
    if (next.has(folderId)) next.delete(folderId);
    else next.add(folderId);
    writeExpandedFolders(next);
    set({ expandedFolders: next });
  },

  expandFolder: (folderId) => {
    const next = new Set(get().expandedFolders);
    next.add(folderId);
    writeExpandedFolders(next);
    set({ expandedFolders: next });
  },

  // Папка может быть вложена в свёрнутые родители — раскрываем
  // всю цепочку до корня, иначе перенесённая папка не видна
  expandFolderWithAncestors: (folderId) => {
    const next = new Set(get().expandedFolders);
    let current: string | null = folderId;
    for (let guard = 0; guard < 100 && current !== null; guard += 1) {
      next.add(current);
      const folder = get().folders.find((f) => f.id === current);
      current = folder ? (folder.parentId ?? null) : null;
    }
    writeExpandedFolders(next);
    set({ expandedFolders: next });
  },

  createFolder: async (name, parentId) => {
    await getTaskApi().boards.createFolder(get().ownerId, {
      name,
      parentId: parentId ?? null,
    });
    await get().load(get().ownerId);
    // Родителя (и его предков) раскрываем, чтобы новая папка была видна
    if (parentId != null) get().expandFolderWithAncestors(parentId);
  },

  renameFolder: async (id, name) => {
    await getTaskApi().boards.renameFolder(id, name);
    await get().load(get().ownerId);
  },

  removeFolder: async (id) => {
    await getTaskApi().boards.removeFolder(id);
    await get().load(get().ownerId);
    // v1.37.0: папка (с поддеревом) уехала в корзину — обновляем бейдж
    useTrashStore.getState().refresh();
  },

  createBoard: async (name, folderId) => {
    await getTaskApi().boards.createBoard(get().ownerId, { name, folderId: folderId ?? null });
    await get().load(get().ownerId);
    // Новая доска сразу становится активной (её и создавали, чтобы
    // работать в ней); папку (и её предков) раскрываем, чтобы доска
    // была видна
    const { boards, folders } = get();
    const created = boards[boards.length - 1];
    if (created !== undefined && folders.some((f) => f.id === created.folderId)) {
      get().expandFolderWithAncestors(created.folderId as string);
    }
  },

  renameBoard: async (id, name) => {
    await getTaskApi().boards.renameBoard(id, name);
    await get().load(get().ownerId);
  },

  moveBoard: async (id, folderId) => {
    await getTaskApi().boards.moveBoard(id, folderId);
    await get().load(get().ownerId);
    // Папку назначения (и её предков) раскрываем, чтобы доска была видна
    if (folderId !== null) get().expandFolderWithAncestors(folderId);
  },

  moveFolder: async (id, parentId) => {
    await getTaskApi().boards.moveFolder(id, parentId);
    await get().load(get().ownerId);
    // Папку назначения (и её предков) раскрываем, чтобы перенесённая
    // папка была видна
    if (parentId !== null) get().expandFolderWithAncestors(parentId);
  },

  removeBoard: async (id) => {
    await getTaskApi().boards.removeBoard(id, get().ownerId);
    await get().load(get().ownerId);
    // Удалённая активная доска уже заменена первой доступной;
    // если досок не осталось вовсе — создаём дефолтную (список без
    // досок не имеет смысла, как доска без столбцов). v1.37.0: при
    // включённой корзине дефолтную доску уже заново посеял
    // ensureDefaultBoard на стороне хранилища
    if (get().boards.length === 0) {
      await getTaskApi().boards.createBoard(get().ownerId, {
        name: t(getCurrentLanguage(), 'boards.defaultName'),
      });
      await get().load(get().ownerId);
    }
    // Бейдж корзины: доска (и её задачи) уехали в корзину
    useTrashStore.getState().refresh();
  },

  reset: () => {
    set({ folders: [], boards: [], activeBoardId: null, ownerId: 'local', loading: true });
  },
}));
// ============================================================
// [END: Стор досок и папок]
// ============================================================
