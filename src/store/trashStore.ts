// ============================================================
// [START: Стор корзины (Zustand, v1.37.0)]
// Удалённые задачи, доски и папки профиля. Загружается при входе
// (бейдж сайдбара) и при открытии окна; refresh() тихо перечитывает
// список после удалений — его зовут tasksStore/boardsStore после
// своих мутаций, чтобы бейдж не устаревал. Корзина изолирована по
// владельцу (ownerId), как задачи и доски: у каждого профиля своя.
// Действия выполняются через API (SQLite/IPC или localStorage-
// фолбэк); restore/purge показывают тосты здесь, emptyTrash
// пробрасывает результат вызывающему окну (тост с числом — оно).
// ============================================================
import { create } from 'zustand';
import type { TrashEntry } from '../types';
import { getTaskApi } from '../lib/api';
import { getCurrentLanguage, t } from '../lib/i18n';
import { useUiStore } from './uiStore';

interface TrashState {
  /** Элементы корзины владельца, новые сверху. */
  entries: TrashEntry[];
  /** Владелец загруженной корзины: id профиля либо 'local'. */
  ownerId: string;
  loading: boolean;
  /**
   * Загружает корзину владельца. Без аргументов — текущий владелец
   * стора (перезагрузка после мутаций).
   */
  load: (ownerId?: string) => Promise<void>;
  /** Тихая перезагрузка для бейджа сайдбара (после удалений). */
  refresh: () => void;
  /** Сбрасывает список без обращения к API (выход из профиля). */
  reset: () => void;
  /**
   * Восстанавливает элемент: задача возвращается на доску (вместе с
   * доской и папками, если они тоже были удалены), доска — в
   * сайдбар со своими задачами, папка — с поддеревом целиком.
   */
  restoreEntry: (kind: TrashEntry['kind'], id: string) => Promise<void>;
  /** Удаляет элемент навсегда (папка — с поддеревом). */
  purgeEntry: (kind: TrashEntry['kind'], id: string) => Promise<void>;
  /** Очищает всю корзину владельца. Возвращает число удалённых. */
  emptyTrash: () => Promise<number>;
}

export const useTrashStore = create<TrashState>()((set, get) => ({
  entries: [],
  ownerId: 'local',
  loading: false,

  load: async (ownerId) => {
    const owner = ownerId ?? get().ownerId;
    set({ ownerId: owner, loading: true });
    try {
      const entries = await getTaskApi().trash.list(owner);
      // Владелец успел смениться, пока шёл запрос — ответ устарел
      if (get().ownerId !== owner) return;
      set({ entries, loading: false });
    } catch (error) {
      console.error('[trash] ошибка загрузки корзины:', error);
      if (get().ownerId !== owner) return;
      set({ loading: false });
      useUiStore.getState().showToast(t(getCurrentLanguage(), 'toast.trashLoadFailed'), 'error');
    }
  },

  // Бейдж сайдбара: ошибки загрузки не роняют интерфейс — load()
  // сам показывает тост и гасит флаг загрузки
  refresh: () => {
    void get().load();
  },

  reset: () => {
    set({ entries: [], ownerId: 'local', loading: false });
  },

  restoreEntry: async (kind, id) => {
    try {
      await getTaskApi().trash.restore(kind, id, get().ownerId);
      await get().load();
      useUiStore.getState().showToast(t(getCurrentLanguage(), 'toast.trashRestored'));
    } catch (error) {
      console.error('[trash] ошибка восстановления:', error);
      useUiStore.getState().showToast(t(getCurrentLanguage(), 'toast.trashRestoreFailed'), 'error');
    }
  },

  purgeEntry: async (kind, id) => {
    try {
      await getTaskApi().trash.purge(kind, id, get().ownerId);
      await get().load();
      useUiStore.getState().showToast(t(getCurrentLanguage(), 'toast.trashPurged'));
    } catch (error) {
      console.error('[trash] ошибка удаления навсегда:', error);
      useUiStore.getState().showToast(t(getCurrentLanguage(), 'toast.trashPurgeFailed'), 'error');
    }
  },

  emptyTrash: async () => {
    // Ошибку пробрасываем вызывающему окну (тост покажет оно)
    const count = await getTaskApi().trash.empty(get().ownerId);
    await get().load();
    return count;
  },
}));
// ============================================================
// [END: Стор корзины]
// ============================================================
