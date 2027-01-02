// ============================================================
// [START: IPC экспорта задач и досок в zip-архив (v1.25.0)]
// Собирает архив («<Доска>/…» или «<Задача>/…»: task.md|task.json +
// files/<вложения>) чистыми билдерами из src/lib/taskExport.ts,
// предлагает сохранить через системный диалог и пишет файл на диск.
// Zip-писатель — src/lib/zip.ts (метод STORE, без зависимостей).
// ============================================================
import { dialog, ipcMain, type IpcMainInvokeEvent, type BrowserWindow } from 'electron';
import fs from 'node:fs/promises';
import type Database from 'better-sqlite3';
import type { ExportFormat, ExportTaskPayload } from '../../src/lib/taskExport';
import {
  buildBoardExportEntries,
  buildTaskExportEntries,
  sanitizeFileName,
} from '../../src/lib/taskExport';
import { buildZip } from '../../src/lib/zip';
import type { Task } from '../../src/types';
import {
  getAttachmentRepository,
  getBoardRepository,
  getColumnRepository,
  getTaskRepository,
} from './database';

/** Полезная нагрузка канала 'export:run' (см. TaskApi.export.run). */
interface ExportPayload {
  kind?: unknown;
  id?: unknown;
  ownerId?: unknown;
  format?: unknown;
}

/**
 * Разбирает и проверяет payload экспорта.
 * @throws Error с человекочитаемым сообщением при неверной структуре
 */
function parseExportPayload(payload: unknown): {
  kind: 'board' | 'task';
  id: string;
  ownerId: string;
  format: ExportFormat;
} {
  if (typeof payload !== 'object' || payload === null) {
    throw new Error('Некорректный запрос экспорта');
  }
  const { kind, id, ownerId, format } = payload as ExportPayload;
  if (kind !== 'board' && kind !== 'task') {
    throw new Error('Некорректный тип экспорта');
  }
  if (typeof id !== 'string' || id === '') {
    throw new Error('Некорректный идентификатор экспорта');
  }
  if (typeof ownerId !== 'string' || ownerId === '') {
    throw new Error('Некорректный владелец экспорта');
  }
  if (format !== 'markdown' && format !== 'json') {
    throw new Error('Некорректный формат экспорта');
  }
  return { kind, id, ownerId, format };
}

/**
 * Собирает ExportTaskPayload для задачи: столбец (название) и
 * вложения с бинарными данными (для files/ внутри архива).
 * @param task доменная задача (уже проверена принадлежность владельцу)
 */
function buildTaskPayload(task: Task): ExportTaskPayload {
  // v1.42.0: столбцы в разрезе досок — адресный поиск по id
  // (id глобально уникален, доска столбца не важна для заголовка)
  const column = getColumnRepository().get(task.columnId);
  const attachments = getAttachmentRepository()
    .list(task.id)
    .map((attachment) => ({
      attachment,
      data: getAttachmentRepository().getData(attachment.id).data,
    }));
  return { task, columnTitle: column?.title ?? '—', attachments };
}

/**
 * Регистрирует IPC-канал экспорта.
 * @param options.getDb поставщик соединения с БД (инициализация репозиториев)
 * @param options.getWindow главное окно — родитель системного диалога
 */
export function registerExportIpc(options: {
  getDb: () => Database.Database;
  getWindow: () => BrowserWindow | null;
}): void {
  ipcMain.handle(
    'export:run',
    async (_event: IpcMainInvokeEvent, payload: unknown): Promise<string | null> => {
      // Парсинг и сборка архива — синхронно (SQLite sync); диалог и
      // запись файла — async. Ошибки сборки летят в renderer как обычно
      const request = parseExportPayload(payload);
      // Соединение обязано быть инициализировано (регистрация идёт после getDb)
      options.getDb();

      let entries;
      let archiveName: string;
      if (request.kind === 'board') {
        const board = getBoardRepository().get(request.id);
        if (board === null || board.ownerId !== request.ownerId) {
          throw new Error('Доска не найдена');
        }
        const tasks = getTaskRepository()
          .listByBoard(request.ownerId, request.id)
          .map((task) => buildTaskPayload(task));
        entries = buildBoardExportEntries({
          boardName: board.name,
          tasks,
          format: request.format,
        });
        archiveName = `${sanitizeFileName(board.name, 'Доска')}.zip`;
      } else {
        const task = getTaskRepository().getByOwner(request.id, request.ownerId);
        if (task === null) throw new Error('Задача не найдена');
        entries = buildTaskExportEntries(buildTaskPayload(task), request.format);
        archiveName = `${sanitizeFileName(task.title, 'Задача')}.zip`;
      }

      const zipBytes = buildZip(entries);
      const buffer = Buffer.from(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength);

      // Системный диалог сохранения: родитель — главное окно; отмена
      // возвращает undefined → канал отвечает null (не ошибка).
      // Без родителя (окно могло закрыться) — вариант с одним аргументом
      const parent = options.getWindow();
      const dialogOptions = {
        title: 'Сохранить архив',
        defaultPath: archiveName,
        filters: [{ name: 'ZIP-архив', extensions: ['zip'] }],
      };
      const result =
        parent !== null
          ? await dialog.showSaveDialog(parent, dialogOptions)
          : await dialog.showSaveDialog(dialogOptions);
      if (result.canceled || result.filePath === undefined) return null;
      await fs.writeFile(result.filePath, buffer);
      return result.filePath;
    },
  );
}
// ============================================================
// [END: IPC экспорта задач и досок]
// ============================================================
