// ============================================================
// [START: Вложения задач — renderer-хелперы (v1.25.0)]
// Чтение File → байты + data:-URL (для превью картинок), кэш
// data:-URL по id вложения (превью в списках и рендер markdown-
// картинок attachment:<id>), сборка markdown-ссылки. Модуль живёт
// только в renderer-процессе: DOM API (FileReader/Canvas).
// ============================================================
import { MAX_ATTACHMENT_SIZE } from '../types';
import { getTaskApi } from './api';
import { formatExportSize } from './taskExport';

/** Префикс markdown-ссылок на вложения в описании задачи. */
export const ATTACHMENT_URL_PREFIX = 'attachment:';

/** Вложение, ещё не загруженное в хранилище (живёт в состоянии формы). */
export interface PendingAttachment {
  /** Заранее сгенерированный id: на него ссылается markdown описания. */
  id: string;
  name: string;
  mime: string;
  size: number;
  /** Байты файла (передаются в attachments.add при сохранении задачи). */
  data: Uint8Array;
  /** data:-URL для превью (только картинки; у прочих файлов null). */
  dataUrl: string | null;
}

/** Ошибка чтения файла (превышен лимит размера). */
export class AttachmentTooLargeError extends Error {
  constructor(name: string) {
    super(`Файл «${name}» больше ${Math.floor(MAX_ATTACHMENT_SIZE / (1024 * 1024))} МБ`);
    this.name = 'AttachmentTooLargeError';
  }
}

/** Генерирует id с фолбэком для окружений без crypto.randomUUID. */
function makeId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

/**
 * Читает выбранный файл в PendingAttachment: байты — через
 * arrayBuffer, data:-URL (для картинок) — через FileReader.
 * Файлы больше MAX_ATTACHMENT_SIZE отклоняются ошибкой.
 * @param file файл из input/drop/paste
 * @throws AttachmentTooLargeError при превышении лимита
 */
export function readAttachmentFile(file: File): Promise<PendingAttachment> {
  if (file.size > MAX_ATTACHMENT_SIZE) {
    return Promise.reject(new AttachmentTooLargeError(file.name));
  }
  const id = makeId();
  const isImage = file.type.startsWith('image/');
  return file.arrayBuffer().then((buffer) => {
    const pending: PendingAttachment = {
      id,
      name: file.name || 'Файл',
      mime: file.type || 'application/octet-stream',
      size: file.size,
      data: new Uint8Array(buffer),
      dataUrl: null,
    };
    if (!isImage) return pending;
    // Превью картинки: data:-URL и в списке вложений, и в кэше
    // (markdown-предпросмотр описания ссылается на этот же id)
    return new Promise<PendingAttachment>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => {
        const url = typeof reader.result === 'string' ? reader.result : null;
        pending.dataUrl = url;
        if (url !== null) cacheAttachmentUrl(id, url);
        resolve(pending);
      };
      // Ошибка чтения превью не блокирует вложение: файл сам
      // прочитан успешно — отдаём без dataUrl
      reader.onerror = () => resolve(pending);
      reader.readAsDataURL(file);
    });
  });
}

/**
 * Извлекает файлы картинки из события paste (буфер обмена):
 * DataTransfer.items с kind 'file' + типом image/*.
 * @param clipboard объект clipboardData события
 * @returns массив файлов-картинок (может быть пустым)
 */
export function clipboardImageFiles(clipboard: DataTransfer | null): File[] {
  if (clipboard === null || clipboard.files.length === 0) return [];
  const files: File[] = [];
  // files содержит и картинки, и обычные файлы при вставке из Проводника
  for (const file of Array.from(clipboard.files)) {
    if (file.type.startsWith('image/')) files.push(file);
  }
  return files;
}

/**
 * Упаковывает текст в .txt-вложение (v1.31.0): излишек описания
 * сверх лимита формы автоматически переносится в поле вложений.
 * Байты — UTF-8 (TextEncoder), превью не нужно (текст, не картинка).
 * @param text текст файла (хвост описания сверх лимита)
 * @param name имя файла (локализуется вызывающей стороной)
 * @param id фиксированный id при обновлении уже созданного файла
 */
export function textToPendingAttachment(
  text: string,
  name: string,
  id?: string,
): PendingAttachment {
  const data = new TextEncoder().encode(text);
  return {
    id: id ?? makeId(),
    name,
    mime: 'text/plain',
    size: data.byteLength,
    data,
    dataUrl: null,
  };
}

/**
 * Подбирает имя для файла-продолжения описания без коллизий:
 * базовое имя, при совпадении — суффикс « (2)», « (3)», …
 * @param base базовое имя (локализованное, с расширением .txt)
 * @param taken уже занятые имена (сохранённые + pending вложения)
 */
export function uniqueAttachmentName(base: string, taken: ReadonlyArray<string>): string {
  const used = new Set(taken.map((name) => name.toLowerCase()));
  if (!used.has(base.toLowerCase())) return base;
  const dot = base.lastIndexOf('.');
  const stem = dot > 0 ? base.slice(0, dot) : base;
  const ext = dot > 0 ? base.slice(dot) : '';
  for (let i = 2; ; i += 1) {
    const candidate = `${stem} (${i})${ext}`;
    if (!used.has(candidate.toLowerCase())) return candidate;
  }
}

/**
 * Все файлы из события paste (не только картинки): вставка файла
 * из Проводника/менеджера файлов в поле вложений.
 * @param clipboard объект clipboardData события
 */
export function clipboardAllFiles(clipboard: DataTransfer | null): File[] {
  if (clipboard === null || clipboard.files.length === 0) return [];
  return Array.from(clipboard.files);
}

/** Формирует markdown-ссылку на вложение для вставки в описание. */
export function attachmentMarkdown(name: string, id: string): string {
  // Квадратные скобки в alt-тексте ломают разметку — вырезаем
  const alt = name.replace(/[[\]]/g, ' ').trim() || 'вложение';
  return `![${alt}](${ATTACHMENT_URL_PREFIX}${id})`;
}

// ------------------------------------------------------------
// Кэш data:-URL вложений
// ------------------------------------------------------------

/**
 * Кэш data:-URL по id вложения: превью в списках и картинки в
 * markdown-описании читаются многократно (каждый рендер списка),
 * а URL — тяжёлая IPC-операция (BLOB → base64). Кэш глобален на
 * сессию: удалённое вложение останется в кэше до перезапуска —
 * это безвредно (запись не читается), память освободится вместе
 * со страницей.
 */
const attachmentUrlCache = new Map<string, string>();

/** Кладёт известный data:-URL в кэш (новые вложения формы). */
export function cacheAttachmentUrl(id: string, url: string): void {
  attachmentUrlCache.set(id, url);
}

/**
 * Возвращает data:-URL вложения: из кэша либо через API (и кэширует).
 * @param id идентификатор вложения
 * @throws Error если вложение не найдено (строкой — в вызывающий UI)
 */
export async function resolveAttachmentUrl(id: string): Promise<string> {
  const cached = attachmentUrlCache.get(id);
  if (cached !== undefined) return cached;
  const url = await getTaskApi().attachments.dataUrl(id);
  attachmentUrlCache.set(id, url);
  return url;
}

/** Есть ли вложение в кэше (мгновенное превью без запроса). */
export function hasCachedAttachmentUrl(id: string): boolean {
  return attachmentUrlCache.has(id);
}

/** Человекочитаемый размер вложения (Б/КБ/МБ — общий хелпер UI). */
export function formatAttachmentSize(bytes: number): string {
  return formatExportSize(bytes);
}
// ============================================================
// [END: Вложения задач — renderer-хелперы]
// ============================================================
