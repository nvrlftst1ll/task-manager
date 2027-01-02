// ============================================================
// [START: Чтение локальных файлов по пути (v1.39.0)]
// Путь к файлу в описании задачи («видео находится на компьютере»)
// кликается → renderer просит main прочитать файл. Логика
// распознавания пути и политики (какой вид открытия, лимит
// размера, MIME по расширению) — чистая, в src/lib/localFiles.ts
// (unit + fuzz); здесь тонкий fs-клей и валидация безопасности:
// только просматриваемые расширения, только файлы, лимит размера,
// ошибки — на русском, как у остальных каналов.
// ============================================================
import { ipcMain, type IpcMainInvokeEvent } from 'electron';
import * as fs from 'node:fs/promises';
import type { Stats } from 'node:fs';
import * as path from 'node:path';
import type { LocalFileData } from '../../src/types';
import { localFilePolicy, resolveLocalFilePath } from '../../src/lib/localFiles';

/**
 * Оборачивает обработчик канала: ошибки канала уже превращаются в
 * reject renderer'а, сюда попадаем только для журнала (паттерн
 * logErrors database.ts упрощённый — один канал).
 */
function withErrorLog(
  handler: (event: IpcMainInvokeEvent, payload: unknown) => Promise<LocalFileData | null>,
): (event: IpcMainInvokeEvent, payload: unknown) => Promise<LocalFileData | null> {
  return async (event, payload) => {
    try {
      return await handler(event, payload);
    } catch (error) {
      console.error('[files] ошибка чтения локального файла:', error);
      throw error;
    }
  };
}

/**
 * Читает локальный файл для окна просмотра.
 * @param raw путь или file:///-ссылка из описания
 * @returns данные файла либо null (не путь/нет доступа)
 * @throws Error с русским сообщением: файл не найден, это не файл,
 *         слишком большой, вид не просматривается
 */
async function readLocalFile(raw: unknown): Promise<LocalFileData | null> {
  if (typeof raw !== 'string' || raw.trim() === '') return null;
  const filePath = resolveLocalFilePath(raw);
  if (filePath === null) return null;
  const name = path.basename(filePath) || filePath;
  const policy = localFilePolicy(name);
  if (policy === null) {
    throw new Error(`Файл «${name}» не поддерживается для просмотра`);
  }
  let stat: Stats;
  try {
    stat = await fs.stat(filePath);
  } catch {
    throw new Error(`Файл «${name}» не найден`);
  }
  if (!stat.isFile()) {
    throw new Error(`«${name}» — не файл`);
  }
  if (stat.size > policy.maxBytes) {
    const limitMb = Math.floor(policy.maxBytes / (1024 * 1024));
    throw new Error(`Файл «${name}» больше ${limitMb} МБ — для просмотра недоступен`);
  }
  const data = await fs.readFile(filePath);
  const mime = policy.mime;
  return {
    path: filePath,
    name,
    mime,
    size: data.byteLength,
    dataUrl: `data:${mime};base64,${data.toString('base64')}`,
    bytes: new Uint8Array(data),
  };
}

/**
 * Подключает канал чтения локальных файлов.
 * security-check: доступ — только по явному клику пользователя в
 * renderer (окно просмотра), расширения ограничены просматриваемыми
 * видами, размер — политикой вида; arbitrary-чтение конфигов и
 * исполняемых файлов исключено whitelist'ом расширений.
 */
export function registerFilesIpc(): void {
  ipcMain.handle(
    'files:read',
    withErrorLog((_event: IpcMainInvokeEvent, raw: unknown) => readLocalFile(raw)),
  );
}
// ============================================================
// [END: Чтение локальных файлов по пути]
// ============================================================
