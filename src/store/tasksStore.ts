// ============================================================
// [START: Стор задач (Zustand) + персистентность через IPC]
// Все записи идут в main-процесс (SQLite). Перемещение между
// столбцами применяется оптимистично с откатом при ошибке — доска
// не «замирает» на время IPC-обмена. Архив — второй список:
// list(ownerId) возвращает только НЕархивированные задачи, поэтому
// load() читает оба списка параллельно.
// Списки принадлежат владельцу (ownerId — id профиля): load
// запоминает его, все мутации и повторные загрузки используют
// сохранённое значение, reset() (выход из профиля) чистит списки
// без обращения к API.
// ============================================================
import { create } from 'zustand';
import type { Task, TaskInput } from '../types';
import { getTaskApi } from '../lib/api';
import { pluralizeTasks } from '../lib/archive';
import { getCurrentLanguage, t } from '../lib/i18n';
import { useBoardsStore } from './boardsStore';
import { useTrashStore } from './trashStore';
import { useUiStore } from './uiStore';

/**
 * Тост о результате массовой архивации: 0 — «нечего архивировать»,
 * иначе — число с плюрализацией (общее для обеих операций скоупа:
 * всей доски и отдельного столбца).
 * @param count число заархивированных задач
 */
function showArchiveDoneToast(count: number): void {
  if (count === 0) {
    useUiStore.getState().showToast(t(getCurrentLanguage(), 'toast.nothingToArchive'), 'info');
  } else {
    useUiStore.getState().showToast(
      t(getCurrentLanguage(), 'toast.archivedCount', {
        count,
        tasks: pluralizeTasks(count, getCurrentLanguage()),
      }),
    );
  }
}

interface TasksState {
  /** НЕархивированные задачи (доска). */
  tasks: Task[];
  /** Архивные задачи (окно архива, группировка по тегам). */
  archived: Task[];
  /** Владелец загруженных списков: id профиля либо 'local'. */
  ownerId: string;
  /** Доска загруженных задач (v1.25.0): null — все доски владельца. */
  boardId: string | null;
  loading: boolean;
  error: string | null;
  /**
   * Загружает задачи и архив владельца. Без аргументов — текущий
   * владелец и текущая доска стора (перезагрузка после мутаций).
   * boardId = null — задачи всех досок (архивный обзор).
   */
  load: (ownerId?: string, boardId?: string | null) => Promise<void>;
  /** Сбрасывает списки без обращения к API (выход из профиля). */
  reset: () => void;
  createTask: (input: TaskInput) => Promise<Task>;
  updateTask: (id: string, patch: Partial<TaskInput>) => Promise<Task>;
  /** Полное удаление задачи (с доски или из архива). */
  deleteTask: (id: string) => Promise<void>;
  /** Переносит задачу в другой столбец доски (drag & drop, детали). */
  moveTask: (id: string, columnId: string) => Promise<void>;
  /** Убирает задачу с доски в архив. */
  archiveTask: (id: string) => Promise<void>;
  /** Архивирует выполненные задачи всей доски (все или с конкретным тегом). */
  archiveDoneTasks: (tag?: string) => Promise<void>;
  /**
   * Архивирует выполненные задачи КОНКРЕТНОГО столбца (все или с
   * конкретным тегом) — пункт «Архивировать выполненные» в меню «⋮»
   * столбца. Скоуп ограничен самим столбцом.
   */
  archiveDoneInColumn: (columnId: string, tag?: string) => Promise<void>;
  /** Возвращает архивную задачу на доску (в её прежний столбец). */
  restoreTask: (id: string) => Promise<void>;
  /**
   * Полное удаление ВСЕХ задач текущего владельца, включая архив
   * («сброс данных» в настройках). Списки перечитываются целиком.
   */
  deleteAllTasks: () => Promise<number>;
}

export const useTasksStore = create<TasksState>()((set, get) => ({
  tasks: [],
  archived: [],
  ownerId: 'local',
  boardId: null,
  loading: true,
  error: null,

  load: async (ownerId, boardId) => {
    const owner = ownerId ?? get().ownerId;
    // boardId: undefined — не менять текущую доску; null — все доски
    const board = boardId === undefined ? get().boardId : boardId;
    set({ ownerId: owner, boardId: board, loading: true, error: null });
    try {
      // list() не возвращает архив — читаем оба списка параллельно;
      // архив глобален по владельцу (все доски), список — по доске
      const [tasks, archived] = await Promise.all([
        getTaskApi().tasks.list(owner, board ?? undefined),
        getTaskApi().tasks.listArchived(owner),
      ]);
      // Владелец успел смениться, пока шёл запрос — ответ устарел
      if (get().ownerId !== owner) return;
      set({ tasks, archived, loading: false });
    } catch (error) {
      console.error('[tasks] ошибка загрузки:', error);
      if (get().ownerId !== owner) return;
      const message = t(getCurrentLanguage(), 'toast.tasksLoadFailed');
      set({ loading: false, error: message });
      useUiStore.getState().showToast(message, 'error');
    }
  },

  reset: () => {
    set({ tasks: [], archived: [], ownerId: 'local', boardId: null, loading: true, error: null });
  },

  createTask: async (input) => {
    // Доска задачи — активная доска сайдбара (v1.25.0): FAB/горячие
    // клавиши создают задачу в открытой пользователем доске
    const boardId = useBoardsStore.getState().activeBoardId ?? undefined;
    // Ошибки валидации намеренно пробрасываются в форму
    const task = await getTaskApi().tasks.create(
      boardId === undefined ? input : { ...input, boardId },
      get().ownerId,
    );
    set((s) => ({ tasks: [task, ...s.tasks] }));
    return task;
  },

  updateTask: async (id, patch) => {
    const task = await getTaskApi().tasks.update(id, patch, get().ownerId);
    set((s) => ({ tasks: s.tasks.map((t) => (t.id === id ? task : t)) }));
    return task;
  },

  deleteTask: async (id) => {
    const removed = await getTaskApi().tasks.remove(id, get().ownerId);
    if (removed) {
      // Задача могла лежать как на доске, так и в архиве —
      // вычищаем из обоих списков
      set((s) => ({
        tasks: s.tasks.filter((t) => t.id !== id),
        archived: s.archived.filter((t) => t.id !== id),
      }));
      // v1.37.0: при включённой корзине задача уехала туда — бейдж
      // сайдбара перечитывает счётчик (тихо, без загрузочного флага)
      useTrashStore.getState().refresh();
    }
  },

  moveTask: async (id, columnId) => {
    const previous = get().tasks;
    const target = previous.find((t) => t.id === id);
    if (!target || target.columnId === columnId) return;

    // Оптимистичное обновление: карточка сразу уезжает в новый столбец
    set({
      tasks: previous.map((t) =>
        t.id === id ? { ...t, columnId, updatedAt: new Date().toISOString() } : t,
      ),
    });

    try {
      const task = await getTaskApi().tasks.update(id, { columnId }, get().ownerId);
      set((s) => ({ tasks: s.tasks.map((t) => (t.id === id ? task : t)) }));
    } catch (error) {
      console.error('[tasks] ошибка переноса задачи:', error);
      set({ tasks: previous }); // откат к исходному состоянию
      useUiStore.getState().showToast(t(getCurrentLanguage(), 'toast.moveFailed'), 'error');
    }
  },

  archiveTask: async (id) => {
    try {
      const task = await getTaskApi().tasks.archive(id, get().ownerId);
      // Убираем с доски и кладём в архив (новая — сверху)
      set((s) => ({
        tasks: s.tasks.filter((t) => t.id !== id),
        archived: [task, ...s.archived.filter((t) => t.id !== id)],
      }));
      useUiStore.getState().showToast(t(getCurrentLanguage(), 'toast.taskArchived'));
    } catch (error) {
      console.error('[tasks] ошибка архивации:', error);
      useUiStore.getState().showToast(t(getCurrentLanguage(), 'toast.archiveFailed'), 'error');
      await get().load(); // откат: перечитываем оба списка из хранилища
    }
  },

  archiveDoneTasks: async (tag) => {
    try {
      const count = await getTaskApi().tasks.archiveDone(tag, get().ownerId);
      // Массовая операция — надёжнее перечитать оба списка целиком
      await get().load();
      showArchiveDoneToast(count);
    } catch (error) {
      console.error('[tasks] ошибка массовой архивации:', error);
      useUiStore.getState().showToast(t(getCurrentLanguage(), 'toast.archiveDoneFailed'), 'error');
      await get().load();
    }
  },

  archiveDoneInColumn: async (columnId, tag) => {
    try {
      const count = await getTaskApi().tasks.archiveDoneInColumn(columnId, tag, get().ownerId);
      // Массовая операция — надёжнее перечитать оба списка целиком
      await get().load();
      showArchiveDoneToast(count);
    } catch (error) {
      console.error('[tasks] ошибка массовой архивации столбца:', error);
      useUiStore.getState().showToast(t(getCurrentLanguage(), 'toast.archiveDoneFailed'), 'error');
      await get().load();
    }
  },

  restoreTask: async (id) => {
    try {
      const task = await getTaskApi().tasks.restore(id, get().ownerId);
      // Обратный перенос: из архива — на доску
      set((s) => ({
        archived: s.archived.filter((t) => t.id !== id),
        tasks: [task, ...s.tasks],
      }));
      useUiStore.getState().showToast(t(getCurrentLanguage(), 'toast.taskRestored'));
    } catch (error) {
      console.error('[tasks] ошибка восстановления:', error);
      useUiStore.getState().showToast(t(getCurrentLanguage(), 'toast.restoreFailed'), 'error');
      await get().load();
    }
  },

  deleteAllTasks: async () => {
    // Ошибку пробрасываем вызывающему диалогу (тост покажет он)
    const removed = await getTaskApi().tasks.deleteAll(get().ownerId);
    // Полный сброс: перечитываем оба списка (они станут пустыми)
    await get().load();
    // v1.37.0: удалённые из корзины задачи ушли вместе с остальными
    useTrashStore.getState().refresh();
    return removed;
  },
}));
// ============================================================
// [END: Стор задач]
// ============================================================
