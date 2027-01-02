// ============================================================
// [START: Стор столбцов доски (Zustand) + персистентность через IPC]
// Обновления не оптимистичны: состояние меняется только после
// успешного ответа API. При ошибке показывается тост, выполняется
// повторный load() (откат) и ошибка пробрасывается вызывающему
// компоненту (форма показывает её инлайн).
// Исключение — reorder: во время drag & drop dnd-kit уже показал
// пользователю новый порядок, поэтому порядок применяется
// оптимистично (как moveTask в tasksStore), а при ошибке
// откатывается перечитыванием load().
// ============================================================
import { create } from 'zustand';
import type { BoardColumn, ColumnColorValue, ColumnInput } from '../types';
import { getTaskApi } from '../lib/api';
import { getCurrentLanguage, t } from '../lib/i18n';
import { useTasksStore } from './tasksStore';
import { useUiStore } from './uiStore';

interface ColumnsState {
  /** Столбцы АКТИВНОЙ доски (v1.42.0: у каждой доски свой набор). */
  columns: BoardColumn[];
  /**
   * Доска, чьи столбцы загружены (v1.42.0): операции создания/
   * сортировки скоупятся в неё; null — доска ещё не выбрана
   * (экран входа/дерево грузится) — столбцы пусты.
   */
  boardId: string | null;
  loading: boolean;
  error: string | null;
  load: (boardId: string | null) => Promise<void>;
  createColumn: (input: ColumnInput) => Promise<BoardColumn>;
  renameColumn: (id: string, title: string) => Promise<BoardColumn>;
  /**
   * Меняет цвет столбца (пресет или кастомный `#rrggbb`, секция
   * «Цвет» меню «⋮»). Как rename: состояние обновляется только после
   * успешного ответа API; при ошибке — тост, откат через load()
   * и проброс ошибки.
   */
  setColor: (id: string, color: ColumnColorValue) => Promise<BoardColumn>;
  /**
   * Пересортировывает столбцы: orderedIds — полный список id в
   * новом порядке. Порядок применяется оптимистично, затем
   * подтверждается ответом API (столбцы, отсортированные по
   * position). При ошибке — тост и откат через load().
   */
  reorder: (orderedIds: string[]) => Promise<void>;
  /**
   * Удаляет столбец; при переданном moveToColumnId задачи столбца
   * синхронно переезжают в цель (локальное зеркало переноса в БД).
   */
  removeColumn: (id: string, moveToColumnId?: string) => Promise<void>;
}

export const useColumnsStore = create<ColumnsState>()((set, get) => ({
  columns: [],
  boardId: null,
  loading: true,
  error: null,

  load: async (boardId) => {
    set({ loading: true, error: null, boardId });
    // Доска ещё не выбрана (вход/загрузка дерева) — столбцов нет;
    // канбан появится вместе с активной доской
    if (boardId === null) {
      set({ columns: [], loading: false });
      return;
    }
    try {
      const columns = await getTaskApi().columns.list(boardId);
      // Пока грузили, доска сменилась — ответ устарел, не применяем
      if (get().boardId !== boardId) return;
      set({ columns, loading: false });
    } catch (error) {
      console.error('[columns] ошибка загрузки:', error);
      if (get().boardId !== boardId) return;
      const message = t(getCurrentLanguage(), 'toast.columnsLoadFailed');
      set({ loading: false, error: message });
      useUiStore.getState().showToast(message, 'error');
    }
  },

  createColumn: async (input) => {
    const boardId = get().boardId;
    if (boardId === null) {
      const message = t(getCurrentLanguage(), 'toast.columnsLoadFailed');
      useUiStore.getState().showToast(message, 'error');
      throw new Error('Доска не выбрана');
    }
    try {
      const column = await getTaskApi().columns.create(boardId, input);
      set((s) => ({ columns: [...s.columns, column] }));
      return column;
    } catch (error) {
      // откат не нужен (состояние не менялось), но reload подстрахует
      // от рассинхрона при внешних изменениях (второе окно и т.п.)
      console.error('[columns] ошибка создания:', error);
      await get().load(get().boardId);
      throw error;
    }
  },

  renameColumn: async (id, title) => {
    try {
      const column = await getTaskApi().columns.rename(id, title);
      set((s) => ({ columns: s.columns.map((c) => (c.id === id ? column : c)) }));
      return column;
    } catch (error) {
      console.error('[columns] ошибка переименования:', error);
      await get().load(get().boardId);
      throw error;
    }
  },

  setColor: async (id, color) => {
    try {
      const column = await getTaskApi().columns.setColor(id, color);
      set((s) => ({ columns: s.columns.map((c) => (c.id === id ? column : c)) }));
      return column;
    } catch (error) {
      // Меню «⋮» не показывает ошибку инлайн (как форма) — тост
      // обязателен; перечитывание откатывает возможный рассинхрон
      console.error('[columns] ошибка смены цвета:', error);
      const message = t(getCurrentLanguage(), 'toast.columnColorFailed');
      useUiStore.getState().showToast(message, 'error');
      await get().load(get().boardId);
      throw error;
    }
  },

  reorder: async (orderedIds) => {
    const previous = get().columns;
    // Оптимистично: dnd-kit уже показал пользователю новый порядок,
    // откат к старому до ответа API выглядел бы миганием столбцов
    // (тот же подход, что и у moveTask в tasksStore)
    const optimistic: BoardColumn[] = [];
    if (orderedIds.length === previous.length) {
      const byId = new Map(previous.map((column) => [column.id, column]));
      for (const [index, id] of orderedIds.entries()) {
        const column = byId.get(id);
        // защита от рассинхрона: незнакомый id — не применяем оптимистично
        if (!column) break;
        optimistic.push({ ...column, position: index });
      }
    }
    if (optimistic.length === orderedIds.length && optimistic.length > 0) {
      set({ columns: optimistic });
    }
    const boardId = get().boardId;
    if (boardId === null) throw new Error('Доска не выбрана');
    try {
      const columns = await getTaskApi().columns.reorder(boardId, orderedIds);
      set({ columns });
    } catch (error) {
      console.error('[columns] ошибка сортировки:', error);
      const message = t(getCurrentLanguage(), 'toast.columnsReorderFailed');
      useUiStore.getState().showToast(message, 'error');
      await get().load(get().boardId);
      throw error;
    }
  },

  removeColumn: async (id, moveToColumnId) => {
    try {
      await getTaskApi().columns.remove(id, moveToColumnId);
      set((s) => ({ columns: s.columns.filter((c) => c.id !== id) }));
      if (moveToColumnId) {
        // Зеркалируем перенос задач из БД, чтобы не грузить их заново:
        // и активные, и архивные (в БД переезжают все задачи столбца)
        useTasksStore.setState((s) => ({
          tasks: s.tasks.map((t) => (t.columnId === id ? { ...t, columnId: moveToColumnId } : t)),
          archived: s.archived.map((t) =>
            t.columnId === id ? { ...t, columnId: moveToColumnId } : t,
          ),
        }));
      }
    } catch (error) {
      console.error('[columns] ошибка удаления:', error);
      await get().load(get().boardId);
      throw error;
    }
  },
}));
// ============================================================
// [END: Стор столбцов доски]
// ============================================================
