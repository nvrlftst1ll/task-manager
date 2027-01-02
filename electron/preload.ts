// ============================================================
// [START: Preload — безопасный IPC-мост (contextBridge)]
// Renderer не получает ни Node, ни Electron API напрямую.
// Все вызовы идут через ipcRenderer.invoke/send, а события
// main-процесса подписываются с возможностью отписки.
// ============================================================
import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type {
  Board,
  BoardColumn,
  BoardFolder,
  BlurShape,
  ColumnColorValue,
  ColumnInput,
  CustomTheme,
  CustomThemeInput,
  DeadlineNotification,
  ExportFormat,
  LocalFileData,
  MenuAction,
  Settings,
  TrashEntry,
  TagColorValue,
  Task,
  TaskApi,
  TaskAttachment,
  TaskAttachmentInput,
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
const api: TaskApi = {
  platform: process.platform,

  /**
   * Сигнал «renderer готов» для splash-экрана: main закрывает
   * заставку и показывает главное окно (IPC-канал 'app-ready';
   * main слушает через ipcMain.once — повторные вызовы безвредны).
   * Отправляется эффектом в App.tsx после начальной загрузки данных.
   */
  appReady: () => ipcRenderer.send('app-ready'),

  tasks: {
    // Доска (v1.25.0) опциональна: undefined — задачи всех досок владельца
    list: (ownerId: string, boardId?: string): Promise<Task[]> =>
      ipcRenderer.invoke('tasks:list', ownerId, boardId),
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

  // Папки и доски сайдбара (v1.25.0; вложенность папок — v1.26.2)
  boards: {
    list: (ownerId: string): Promise<{ folders: BoardFolder[]; boards: Board[] }> =>
      ipcRenderer.invoke('boards:list', ownerId),
    createFolder: (
      ownerId: string,
      input: { name: string; parentId?: string | null },
    ): Promise<BoardFolder> =>
      ipcRenderer.invoke('boards:create-folder', {
        ownerId,
        name: input.name,
        // null/'' — верхний уровень сайдбара
        parentId: input.parentId ?? null,
      }),
    renameFolder: (id: string, name: string): Promise<BoardFolder> =>
      ipcRenderer.invoke('boards:rename-folder', { id, title: name }),
    removeFolder: (id: string): Promise<void> => ipcRenderer.invoke('boards:delete-folder', id),
    createBoard: (
      ownerId: string,
      input: { name: string; folderId?: string | null },
    ): Promise<Board> =>
      ipcRenderer.invoke('boards:create', {
        ownerId,
        name: input.name,
        folderId: input.folderId ?? null,
      }),
    renameBoard: (id: string, name: string): Promise<Board> =>
      ipcRenderer.invoke('boards:rename', { id, title: name }),
    moveBoard: (id: string, folderId: string | null): Promise<Board> =>
      ipcRenderer.invoke('boards:move', { id, folderId }),
    moveFolder: (id: string, parentId: string | null): Promise<BoardFolder> =>
      ipcRenderer.invoke('boards:move-folder', { id, folderId: parentId }),
    removeBoard: (id: string, ownerId: string): Promise<void> =>
      ipcRenderer.invoke('boards:delete', { id, ownerId }),
  },

  // Корзина (v1.37.0): список/восстановление/безвозвратное удаление
  // элементов профиля — задачи, доски, папки (с поддеревом)
  trash: {
    list: (ownerId: string): Promise<TrashEntry[]> => ipcRenderer.invoke('trash:list', ownerId),
    restore: (kind: TrashEntry['kind'], id: string, ownerId: string): Promise<void> =>
      ipcRenderer.invoke('trash:restore', kind, id, ownerId),
    purge: (kind: TrashEntry['kind'], id: string, ownerId: string): Promise<void> =>
      ipcRenderer.invoke('trash:purge', kind, id, ownerId),
    empty: (ownerId: string): Promise<number> => ipcRenderer.invoke('trash:empty', ownerId),
  },

  // Вложения задач (v1.25.0): файлы, картинки, скриншоты из буфера
  attachments: {
    list: (taskId: string): Promise<TaskAttachment[]> =>
      ipcRenderer.invoke('attachments:list', taskId),
    add: (taskId: string, input: TaskAttachmentInput): Promise<TaskAttachment> =>
      // Uint8Array передаётся по IPC как есть (structured clone)
      ipcRenderer.invoke('attachments:add', {
        taskId,
        id: input.id ?? null,
        name: input.name,
        mime: input.mime,
        data: input.data,
      }),
    remove: (id: string): Promise<void> => ipcRenderer.invoke('attachments:remove', id),
    dataUrl: (id: string): Promise<string> => ipcRenderer.invoke('attachments:data-url', id),
    updateData: (id: string, data: Uint8Array): Promise<TaskAttachment> =>
      ipcRenderer.invoke('attachments:update-data', id, data),
  },

  // Локальные файлы по пути (v1.39.0): путь из описания задачи →
  // данные для окна просмотра (видео/картинки/текст/pdf с диска)
  files: {
    read: (path: string): Promise<LocalFileData | null> => ipcRenderer.invoke('files:read', path),
  },

  // Экспорт задач/досок в zip-архив (v1.25.0): диалог сохранения в main
  export: {
    run: (payload: {
      kind: 'board' | 'task';
      id: string;
      ownerId: string;
      format: ExportFormat;
    }): Promise<string | null> => ipcRenderer.invoke('export:run', payload),
  },

  columns: {
    list: (boardId: string): Promise<BoardColumn[]> =>
      ipcRenderer.invoke('columns:list', { boardId }),
    create: (boardId: string, input: ColumnInput): Promise<BoardColumn> =>
      ipcRenderer.invoke('columns:create', { boardId, input }),
    rename: (id: string, title: string): Promise<BoardColumn> =>
      ipcRenderer.invoke('columns:rename', { id, title }),
    // смена цвета существующего столбца (меню «⋮» → секция «Цвет»):
    // именованный пресет либо кастомный `#rrggbb`
    setColor: (id: string, color: ColumnColorValue): Promise<BoardColumn> =>
      ipcRenderer.invoke('columns:set-color', { id, color }),
    // порядок id = новый порядок столбцов ДОСКИ (position 0..n-1)
    reorder: (boardId: string, orderedIds: string[]): Promise<BoardColumn[]> =>
      ipcRenderer.invoke('columns:reorder', { boardId, orderedIds }),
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
    // v1.29.0: гауссово DWM-размытие рабочего стола за полупрозрачным
    // фоном темы — useTheme присылает blur при каждом применении темы
    // (активная/предпросмотр); 0 — выключить
    setBackgroundBlur: (blurPx: number) => ipcRenderer.send('window:set-bg-blur', blurPx),
    // v1.30.1: форма размытия фона окна (ERR-030) — настройки шлют
    // blurShape при смене селектора в «Настройках → Внешний вид»;
    // стартовое значение main читает из БД при создании окна
    setBackgroundBlurShape: (shape: BlurShape) => ipcRenderer.send('window:set-blur-shape', shape),
    onStateChange: (cb: (state: WindowState) => void) => subscribe('window:state', cb),
  },

  menu: {
    onAction: (cb: (action: MenuAction) => void) => subscribe('menu:action', cb),
  },

  // внутренние уведомления о дедлайнах (v1.22.0): наблюдатель main
  // дублирует событие в renderer — приложение показывает тост в
  // текущей цветовой теме рядом с системным уведомлением ОС
  notifications: {
    onDeadline: (cb: (info: DeadlineNotification) => void) => subscribe('deadline:notify', cb),
  },
};

contextBridge.exposeInMainWorld('taskApi', api);
// ============================================================
// [END: Preload — безопасный IPC-мост]
// ============================================================
