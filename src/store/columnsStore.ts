// ============================================================
// [START: Стор столбцов доски (Zustand) + персистентность через IPC]
// Обновления не оптимистичны: состояние меняется только после
// успешного ответа API. При ошибке показывается тост, выполняется
// повторный load() (откат) и ошибка пробрасывается вызывающему
// компоненту (форма показывает её инлайн).
// ============================================================
import { create } from 'zustand';
import type { BoardColumn, ColumnInput } from '../types';
import { getTaskApi } from '../lib/api';
import { getCurrentLanguage, t } from '../lib/i18n';
import { useTasksStore } from './tasksStore';
import { useUiStore } from './uiStore';

interface ColumnsState {
  columns: BoardColumn[];
  loading: boolean;
  error: string | null;
  load: () => Promise<void>;
  createColumn: (input: ColumnInput) => Promise<BoardColumn>;
  renameColumn: (id: string, title: string) => Promise<BoardColumn>;
  /**
   * Удаляет столбец; при переданном moveToColumnId задачи столбца
   * синхронно переезжают в цель (локальное зеркало переноса в БД).
   */
  removeColumn: (id: string, moveToColumnId?: string) => Promise<void>;
}

export const useColumnsStore = create<ColumnsState>()((set, get) => ({
  columns: [],
  loading: true,
  error: null,

  load: async () => {
    set({ loading: true, error: null });
    try {
      const columns = await getTaskApi().columns.list();
      set({ columns, loading: false });
    } catch (error) {
      console.error('[columns] ошибка загрузки:', error);
      const message = t(getCurrentLanguage(), 'toast.columnsLoadFailed');
      set({ loading: false, error: message });
      useUiStore.getState().showToast(message, 'error');
    }
  },

  createColumn: async (input) => {
    try {
      const column = await getTaskApi().columns.create(input);
      set((s) => ({ columns: [...s.columns, column] }));
      return column;
    } catch (error) {
      // откат не нужен (состояние не менялось), но reload подстрахует
      // от рассинхрона при внешних изменениях (второе окно и т.п.)
      console.error('[columns] ошибка создания:', error);
      await get().load();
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
      await get().load();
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
      await get().load();
      throw error;
    }
  },
}));
// ============================================================
// [END: Стор столбцов доски]
// ============================================================
