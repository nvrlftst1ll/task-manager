// ============================================================
// [START: Preload — безопасный IPC-мост (contextBridge)]
// Renderer не получает ни Node, ни Electron API напрямую.
// Все вызовы идут через ipcRenderer.invoke/send, а события
// main-процесса подписываются с возможностью отписки.
// ============================================================
import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type {
  BoardColumn,
  ColumnColor,
  ColumnInput,
  MenuAction,
  Settings,
  TagColor,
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

  tasks: {
    list: (ownerId: string): Promise<Task[]> => ipcRenderer.invoke('tasks:list', ownerId),
    create: (input: TaskInput, ownerId: string): Promise<Task> =>
      ipcRenderer.invoke('tasks:create', input, ownerId),
    update: (id: string, patch: Partial<TaskInput>): Promise<Task> =>
      ipcRenderer.invoke('tasks:update', { id, patch }),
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
    // смена цвета существующего столбца (меню «⋮» → секция «Цвет»)
    setColor: (id: string, color: ColumnColor): Promise<BoardColumn> =>
      ipcRenderer.invoke('columns:set-color', { id, color }),
    // порядок id = новый порядок столбцов (position 0..n-1)
    reorder: (orderedIds: string[]): Promise<BoardColumn[]> =>
      ipcRenderer.invoke('columns:reorder', orderedIds),
    remove: (id: string, moveToColumnId?: string): Promise<void> =>
      ipcRenderer.invoke('columns:delete', { id, moveToColumnId }),
  },

  // цвета тегов: только явные override'ы владельца (см. TaskApi.tags)
  tags: {
    colors: (ownerId: string): Promise<Record<string, TagColor>> =>
      ipcRenderer.invoke('tags:colors', ownerId),
    setColor: (ownerId: string, tag: string, color: TagColor): Promise<void> =>
      ipcRenderer.invoke('tags:set-color', { ownerId, tag, color }),
  },

  settings: {
    getAll: (): Promise<Settings> => ipcRenderer.invoke('settings:get-all'),
    set: (patch: Partial<Settings>): Promise<Settings> => ipcRenderer.invoke('settings:set', patch),
  },

  window: {
    minimize: () => ipcRenderer.send('window:minimize'),
    toggleMaximize: () => ipcRenderer.send('window:toggle-maximize'),
    close: () => ipcRenderer.send('window:close'),
    onStateChange: (cb: (state: WindowState) => void) => subscribe('window:state', cb),
  },

  menu: {
    onAction: (cb: (action: MenuAction) => void) => subscribe('menu:action', cb),
  },
};

contextBridge.exposeInMainWorld('taskApi', api);
// ============================================================
// [END: Preload — безопасный IPC-мост]
// ============================================================
