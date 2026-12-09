// ============================================================
// [START: Preload — безопасный IPC-мост (contextBridge)]
// Renderer не получает ни Node, ни Electron API напрямую.
// Все вызовы идут через ipcRenderer.invoke/send, а события
// main-процесса подписываются с возможностью отписки.
// ============================================================
import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type {
  BoardColumn,
  ColumnColorValue,
  ColumnInput,
  CustomTheme,
  CustomThemeInput,
  DeadlineNotification,
  MenuAction,
  Settings,
  TagColorValue,
  Task,
  TaskInput,
  WindowState,
} from '../src/types';

/**
 * Подписка на событие main-процесса.
 * @param channel имя канала
 * @param cb обработчик полезной нагрузки
 * @returns функция отписки (для useEffect-очистки в React)
 */
function subscribe<T>(channel: string, cb: (payload: T) => void): () => void {
  const listener = (_event: IpcRendererEvent, payload: T) => cb(payload);
  ipcRenderer.on(channel, listener);
  return () => {
    ipcRenderer.removeListener(channel, listener);
  };
}

/** API, экспортируемый в renderer как window.taskApi. */
const api = {
  platform: process.platform,

  /**
   * Сигнал «renderer готов» для splash-экрана: main закрывает
   * заставку и показывает главное окно (IPC-канал 'app-ready';
   * main слушает через ipcMain.once — повторные вызовы безвредны).
   * Отправляется эффектом в App.tsx после начальной загрузки данных.
   */
  appReady: () => ipcRenderer.send('app-ready'),

  tasks: {
    list: (ownerId: string): Promise<Task[]> => ipcRenderer.invoke('tasks:list', ownerId),
    create: (input: TaskInput, ownerId: string): Promise<Task> =>
      ipcRenderer.invoke('tasks:create', input, ownerId),
    update: (id: string, patch: Partial<TaskInput>, ownerId: string): Promise<Task> =>
      ipcRenderer.invoke('tasks:update', { id, patch, ownerId }),
    remove: (id: string, ownerId: string): Promise<boolean> =>
      ipcRenderer.invoke('tasks:delete', id, ownerId),
    listArchived: (ownerId: string): Promise<Task[]> =>
      ipcRenderer.invoke('tasks:list-archived', ownerId),
    archive: (id: string, ownerId: string): Promise<Task> =>
      ipcRenderer.invoke('tasks:archive', id, ownerId),
    // undefined сериализуется в null — main-слой нормализует его в «все»
    archiveDone: (tag: string | undefined, ownerId: string): Promise<number> =>
      ipcRenderer.invoke('tasks:archive-done', { tag: tag ?? null, ownerId }),
    // массовая архивация выполненных КОНКРЕТНОГО столбца (меню «⋮»)
    archiveDoneInColumn: (
      columnId: string,
      tag: string | undefined,
      ownerId: string,
    ): Promise<number> =>
      ipcRenderer.invoke('tasks:archive-done-in-column', {
        columnId,
        tag: tag ?? null,
        ownerId,
      }),
    restore: (id: string, ownerId: string): Promise<Task> =>
      ipcRenderer.invoke('tasks:restore', id, ownerId),
    // сброс данных: удаляет все задачи владельца (доска + архив)
    deleteAll: (ownerId: string): Promise<number> =>
      ipcRenderer.invoke('tasks:delete-all', ownerId),
  },

  session: {
    // main запоминает владельца для наблюдателя дедлайнов
    setOwner: (ownerId: string): Promise<void> => ipcRenderer.invoke('session:owner', ownerId),
  },

  columns: {
    list: (): Promise<BoardColumn[]> => ipcRenderer.invoke('columns:list'),
    create: (input: ColumnInput): Promise<BoardColumn> =>
      ipcRenderer.invoke('columns:create', input),
    rename: (id: string, title: string): Promise<BoardColumn> =>
      ipcRenderer.invoke('columns:rename', { id, title }),
    // смена цвета существующего столбца (меню «⋮» → секция «Цвет»):
    // именованный пресет либо кастомный `#rrggbb`
    setColor: (id: string, color: ColumnColorValue): Promise<BoardColumn> =>
      ipcRenderer.invoke('columns:set-color', { id, color }),
    // порядок id = новый порядок столбцов (position 0..n-1)
    reorder: (orderedIds: string[]): Promise<BoardColumn[]> =>
      ipcRenderer.invoke('columns:reorder', orderedIds),
    remove: (id: string, moveToColumnId?: string): Promise<void> =>
      ipcRenderer.invoke('columns:delete', { id, moveToColumnId }),
  },

  // цвета тегов: только явные override'ы владельца (см. TaskApi.tags) —
  // именованные пресеты и кастомные hex-значения
  tags: {
    colors: (ownerId: string): Promise<Record<string, TagColorValue>> =>
      ipcRenderer.invoke('tags:colors', ownerId),
    setColor: (ownerId: string, tag: string, color: TagColorValue): Promise<void> =>
      ipcRenderer.invoke('tags:set-color', { ownerId, tag, color }),
  },

  settings: {
    getAll: (): Promise<Settings> => ipcRenderer.invoke('settings:get-all'),
    set: (patch: Partial<Settings>): Promise<Settings> => ipcRenderer.invoke('settings:set', patch),
  },

  // пользовательские темы оформления (конструктор в настройках):
  // save создаёт тему (id генерирует main) либо обновляет по input.id
  customThemes: {
    list: (): Promise<CustomTheme[]> => ipcRenderer.invoke('custom-themes:list'),
    save: (input: CustomThemeInput): Promise<CustomTheme> =>
      ipcRenderer.invoke('custom-themes:save', input),
    remove: (id: string): Promise<CustomTheme[]> => ipcRenderer.invoke('custom-themes:remove', id),
  },

  window: {
    minimize: () => ipcRenderer.send('window:minimize'),
    // Начальное состояние окна (v1.23.0): useWindowShape применяет
    // класс скругления window-rounded до первого paint прозрачного
    // окна, не дожидаясь первых событий maximize/unmaximize
    getState: (): Promise<WindowState> => ipcRenderer.invoke('window:get-state'),
    toggleMaximize: () => ipcRenderer.send('window:toggle-maximize'),
    // выход из полноэкранного режима (кнопка .fullscreen-exit)
    toggleFullscreen: () => ipcRenderer.send('window:toggle-fullscreen'),
    close: () => ipcRenderer.send('window:close'),
    onStateChange: (cb: (state: WindowState) => void) => subscribe('window:state', cb),
  },

  menu: {
    onAction: (cb: (action: MenuAction) => void) => subscribe('menu:action', cb),
  },

  // внутренние уведомления о дедлайнах (v1.22.0): наблюдатель main
  // дублирует событие в renderer — приложение показывает тост в
  // текущей цветовой теме рядом с системным уведомлением ОС
  notifications: {
    onDeadline: (cb: (info: DeadlineNotification) => void) =>
      subscribe('deadline:notify', cb),
  },
};

contextBridge.exposeInMainWorld('taskApi', api);
// ============================================================
// [END: Preload — безопасный IPC-мост]
// ============================================================
