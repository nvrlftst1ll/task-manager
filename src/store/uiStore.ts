// ============================================================
// [START: UI-стор (Zustand) — модальные окна, тосты, фокус поиска]
// Единственный источник «экранного» состояния: какие оверлеи
// открыты, какая задача редактируется, очередь всплывающих
// уведомлений. Горячие клавиши и меню пишут сюда.
// ============================================================
import { create } from 'zustand';

/** Ключ localStorage со свёрнутостью сайдбара (переживает перезапуск). */
const SIDEBAR_COLLAPSED_KEY = 'tm:sidebar-collapsed';

/** Читает свёрнутость сайдбара (best effort — приватный режим/квоты). */
function readSidebarCollapsed(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === '1';
  } catch {
    return false;
  }
}

/** Всплывающее уведомление приложения (не системное). */
export interface Toast {
  id: number;
  message: string;
  type: 'success' | 'error' | 'info';
}

interface UiState {
  /** Модальная форма задачи (создание/редактирование). */
  formOpen: boolean;
  formMode: 'create' | 'edit';
  formTaskId: string | null;
  /** Модал деталей задачи. */
  detailTaskId: string | null;
  /** Модал настроек (открывается поверх доски, а не вместо неё). */
  settingsOpen: boolean;
  /** Окно архива выполненных задач (группировка по тегам). */
  archiveOpen: boolean;
  /** Диалог подтверждения удаления. */
  confirmDeleteId: string | null;
  /** Счётчик импульсов: инкремент = сфокусировать поле поиска. */
  searchFocusSignal: number;
  toasts: Toast[];
  /** Сайдбар свёрнут до иконок (v1.22.0; персистится в localStorage). */
  sidebarCollapsed: boolean;

  openForm: (mode: 'create' | 'edit', taskId?: string | null) => void;
  closeForm: () => void;
  openDetail: (taskId: string) => void;
  closeDetail: () => void;
  openSettings: () => void;
  closeSettings: () => void;
  openArchive: () => void;
  closeArchive: () => void;
  askDelete: (taskId: string) => void;
  cancelDelete: () => void;
  focusSearch: () => void;
  /** Переключить свёрнутость сайдбара (v1.22.0). */
  toggleSidebar: () => void;
  /** Закрывает все оверлеи разом (выход из профиля). */
  resetOverlays: () => void;
  showToast: (message: string, type?: Toast['type']) => void;
  dismissToast: (id: number) => void;
}

let toastSeq = 0;

export const useUiStore = create<UiState>()((set) => ({
  formOpen: false,
  formMode: 'create',
  formTaskId: null,
  detailTaskId: null,
  settingsOpen: false,
  archiveOpen: false,
  confirmDeleteId: null,
  searchFocusSignal: 0,
  toasts: [],
  sidebarCollapsed: readSidebarCollapsed(),

  openForm: (mode, taskId = null) =>
    set({
      formOpen: true,
      formMode: mode,
      formTaskId: mode === 'edit' ? taskId : null,
      detailTaskId: null,
    }),
  closeForm: () => set({ formOpen: false, formTaskId: null }),

  openDetail: (taskId) => set({ detailTaskId: taskId }),
  closeDetail: () => set({ detailTaskId: null }),

  openSettings: () => set({ settingsOpen: true }),
  closeSettings: () => set({ settingsOpen: false }),

  openArchive: () => set({ archiveOpen: true }),
  closeArchive: () => set({ archiveOpen: false }),

  askDelete: (taskId) => set({ confirmDeleteId: taskId, detailTaskId: null }),
  cancelDelete: () => set({ confirmDeleteId: null }),

  focusSearch: () => set((s) => ({ searchFocusSignal: s.searchFocusSignal + 1 })),

  // Сайдбар: свёрнутость пишется в localStorage — переживает
  // перезапуск приложения (ошибки квоты молча игнорируются)
  toggleSidebar: () =>
    set((s) => {
      const next = !s.sidebarCollapsed;
      try {
        window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, next ? '1' : '0');
      } catch {
        // localStorage недоступен — состояние живёт до перезапуска
      }
      return { sidebarCollapsed: next };
    }),

  // Модалки, архив и настройки принадлежат вошедшему профилю —
  // при выходе все экраны закрываются, чтобы новый вход начинался
  // с чистой доски
  resetOverlays: () =>
    set({
      formOpen: false,
      formTaskId: null,
      detailTaskId: null,
      settingsOpen: false,
      archiveOpen: false,
      confirmDeleteId: null,
    }),

  // Тост: добавление в очередь; автоскрытие (2.8 с + выходная
  // анимация toast-out, v1.21.0) отсчитывает сам компонент
  // ToastItem — фаза выхода принадлежит конкретному узлу
  showToast: (message, type = 'success') => {
    const id = ++toastSeq;
    set((s) => ({ toasts: [...s.toasts, { id, message, type }] }));
  },

  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));
// ============================================================
// [END: UI-стор]
// ============================================================
