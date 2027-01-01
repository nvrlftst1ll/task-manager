// ============================================================
// [START: UI-стор (Zustand) — модальные окна, тосты, фокус поиска]
// Единственный источник «экранного» состояния: какие оверлеи
// открыты, какая задача редактируется, очередь всплывающих
// уведомлений. Горячие клавиши и меню пишут сюда.
// ============================================================
import { create } from 'zustand';

/** Ключ localStorage со свёрнутостью сайдбара (переживает перезапуск). */
const SIDEBAR_COLLAPSED_KEY = 'tm:sidebar-collapsed';

/**
 * Ключ активной доски профиля (v1.25.0): tm:active-board:<ownerId> —
 * у каждого профиля своя последняя открытая доска.
 */
const ACTIVE_BOARD_PREFIX = 'tm:active-board:';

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

/** Режим диалога имени доски/папки (v1.25.0): создание или переименование. */
export type BoardNameDialogMode =
  'create-folder' | 'rename-folder' | 'create-board' | 'rename-board';

/** Состояние диалога имени доски/папки (v1.25.0). */
export interface BoardNameDialog {
  mode: BoardNameDialogMode;
  /** id переименовываемой доски/папки (null при создании). */
  targetId: string | null;
  /** Папка, в которой создаётся доска (null — корень). */
  folderId: string | null;
  /** Начальное значение поля (при переименовании). */
  initialName: string;
}

/** Диалог подтверждения удаления доски/папки (v1.25.0). */
export interface BoardDeleteConfirm {
  kind: 'board' | 'folder';
  id: string;
  name: string;
}

/** Диалог экспорта (v1.25.0): формат выбирается внутри. */
export interface ExportDialogState {
  kind: 'board' | 'task';
  id: string;
  name: string;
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
  /** Окно корзины удалённых задач/досок/папок (v1.37.0). */
  trashOpen: boolean;
  /** Редактор профиля (v1.25.0): аватар + никнейм. */
  profileOpen: boolean;
  /** Диалог имени доски/папки (v1.25.0). */
  boardNameDialog: BoardNameDialog | null;
  /** Подтверждение удаления доски/папки (v1.25.0). */
  boardDeleteConfirm: BoardDeleteConfirm | null;
  /** Диалог экспорта задачи/доски в архив (v1.25.0). */
  exportDialog: ExportDialogState | null;
  /** Диалог подтверждения удаления. */
  confirmDeleteId: string | null;
  /** Счётчик импульсов: инкремент = сфокусировать поле поиска. */
  searchFocusSignal: number;
  toasts: Toast[];
  /** Сайдбар свёрнут до иконок (v1.22.0; персистится в localStorage). */
  sidebarCollapsed: boolean;
  /** Свёрнутые папки досек (v1.25.0): множество id раскрытых папок хранится наоборот — см. boardsStore. */

  openForm: (mode: 'create' | 'edit', taskId?: string | null) => void;
  closeForm: () => void;
  openDetail: (taskId: string) => void;
  closeDetail: () => void;
  openSettings: () => void;
  closeSettings: () => void;
  openArchive: () => void;
  closeArchive: () => void;
  /** Открыть окно корзины (v1.37.0). */
  openTrash: () => void;
  closeTrash: () => void;
  /** Открыть редактор профиля (v1.25.0). */
  openProfile: () => void;
  closeProfile: () => void;
  /** Открыть диалог имени доски/папки (v1.25.0). */
  openBoardNameDialog: (dialog: BoardNameDialog) => void;
  closeBoardNameDialog: () => void;
  /** Открыть подтверждение удаления доски/папки (v1.25.0). */
  askBoardDelete: (confirm: BoardDeleteConfirm) => void;
  cancelBoardDelete: () => void;
  /** Открыть диалог экспорта (v1.25.0). */
  openExportDialog: (state: ExportDialogState) => void;
  closeExportDialog: () => void;
  askDelete: (taskId: string) => void;
  cancelDelete: () => void;
  focusSearch: () => void;
  /** Переключить свёрнутость сайдбара (v1.22.0). */
  toggleSidebar: () => void;
  /** Развернуть сайдбар (v1.25.0: клик по папке в свёрнутом виде). */
  expandSidebar: () => void;
  /** Закрывает все оверлеи разом (выход из профиля). */
  resetOverlays: () => void;
  showToast: (message: string, type?: Toast['type']) => void;
  dismissToast: (id: number) => void;
}

/** Читает/пишет активную доску профиля в localStorage (v1.25.0). */
export function readActiveBoardId(ownerId: string): string | null {
  try {
    const value = window.localStorage.getItem(ACTIVE_BOARD_PREFIX + ownerId);
    return typeof value === 'string' && value !== '' ? value : null;
  } catch {
    return null;
  }
}

export function writeActiveBoardId(ownerId: string, boardId: string | null): void {
  try {
    if (boardId === null) window.localStorage.removeItem(ACTIVE_BOARD_PREFIX + ownerId);
    else window.localStorage.setItem(ACTIVE_BOARD_PREFIX + ownerId, boardId);
  } catch {
    // localStorage недоступен — активная доска живёт до перезапуска
  }
}

let toastSeq = 0;

export const useUiStore = create<UiState>()((set) => ({
  formOpen: false,
  formMode: 'create',
  formTaskId: null,
  detailTaskId: null,
  settingsOpen: false,
  archiveOpen: false,
  trashOpen: false,
  profileOpen: false,
  boardNameDialog: null,
  boardDeleteConfirm: null,
  exportDialog: null,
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

  openTrash: () => set({ trashOpen: true }),
  closeTrash: () => set({ trashOpen: false }),

  openProfile: () => set({ profileOpen: true }),
  closeProfile: () => set({ profileOpen: false }),

  openBoardNameDialog: (dialog) => set({ boardNameDialog: dialog }),
  closeBoardNameDialog: () => set({ boardNameDialog: null }),

  askBoardDelete: (confirm) => set({ boardDeleteConfirm: confirm }),
  cancelBoardDelete: () => set({ boardDeleteConfirm: null }),

  openExportDialog: (state) => set({ exportDialog: state }),
  closeExportDialog: () => set({ exportDialog: null }),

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

  // Развернуть сайдбар из свёрнутого состояния (клик по папке/доске
  // в свёрнутом виде — дерево досок читаемо только развёрнутым)
  expandSidebar: () =>
    set(() => {
      try {
        window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, '0');
      } catch {
        // localStorage недоступен — состояние живёт до перезапуска
      }
      return { sidebarCollapsed: false };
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
      trashOpen: false,
      profileOpen: false,
      boardNameDialog: null,
      boardDeleteConfirm: null,
      exportDialog: null,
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
