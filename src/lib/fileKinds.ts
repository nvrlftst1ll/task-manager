// ============================================================
// [START: Классификация файлов для просмотра (v1.39.0)]
// Чистая логика без DOM/Node: по имени и MIME определяется, чем
// файл открывать в окне просмотра (картинка с зумом, видео, pdf,
// текст с редактированием). Покрывается unit-тестами и фаззингом.
// ============================================================

/** Чем открывать файл в окне просмотра. */
export type FileViewKind = 'image' | 'video' | 'audio' | 'pdf' | 'text' | 'other';

/** Расширение имени файла в нижнем регистре (без точки) либо ''. */
export function fileExtension(name: string): string {
  const dot = name.lastIndexOf('.');
  if (dot <= 0 || dot === name.length - 1) return '';
  return name.slice(dot + 1).toLowerCase();
}

/** Картинки: png/jpg/jpeg/gif/webp/bmp/svg/ico/avif. */
const IMAGE_EXTENSIONS: ReadonlySet<string> = new Set([
  'png',
  'jpg',
  'jpeg',
  'gif',
  'webp',
  'bmp',
  'svg',
  'ico',
  'avif',
]);

/** Видео: mp4/webm/ogv/ogg/m4v/mkv/mov/avi. */
const VIDEO_EXTENSIONS: ReadonlySet<string> = new Set([
  'mp4',
  'webm',
  'ogv',
  'ogg',
  'm4v',
  'mkv',
  'mov',
  'avi',
]);

/** Аудио: mp3/wav/ogg/flac/m4a/aac/opus. */
const AUDIO_EXTENSIONS: ReadonlySet<string> = new Set(['mp3', 'wav', 'flac', 'm4a', 'aac', 'opus']);

/**
 * Текстовые файлы, редактируемые в окне просмотра: txt и языки
 * программирования/конфигов, которые читаются как UTF-8. md —
 * заодно с предпросмотром разметки.
 */
const TEXT_EXTENSIONS: ReadonlySet<string> = new Set([
  'txt',
  'md',
  'markdown',
  'json',
  'csv',
  'log',
  'xml',
  'yml',
  'yaml',
  'ini',
  'cfg',
  'conf',
  'env',
  'js',
  'ts',
  'jsx',
  'tsx',
  'css',
  'html',
  'py',
  'sh',
  'bat',
  'sql',
  'rtf',
]);

/**
 * Определяет способ просмотра файла по имени и MIME. MIME —
 * первоисточник (вложение знает свой тип), расширение — фолбэк
 * для локальных путей и вложений с octet-stream.
 * @param name имя файла (с расширением)
 * @param mime MIME-тип (может быть пустым/unknown)
 */
export function classifyFileKind(name: string, mime: string): FileViewKind {
  const normalizedMime = (mime ?? '').trim().toLowerCase();
  if (normalizedMime.startsWith('image/')) return 'image';
  if (normalizedMime.startsWith('video/')) return 'video';
  if (normalizedMime.startsWith('audio/')) return 'audio';
  if (normalizedMime === 'application/pdf') return 'pdf';
  if (
    normalizedMime.startsWith('text/') ||
    normalizedMime === 'application/json' ||
    normalizedMime === 'application/xml' ||
    normalizedMime === 'application/javascript' ||
    normalizedMime === 'application/x-yaml' ||
    normalizedMime === 'application/yaml'
  ) {
    return 'text';
  }
  // Фолбэк по расширению: octet-stream и пустые MIME — обычное
  // дело для файлов с диска и старых вложений
  const ext = fileExtension(name);
  if (IMAGE_EXTENSIONS.has(ext)) return 'image';
  if (VIDEO_EXTENSIONS.has(ext)) return 'video';
  if (AUDIO_EXTENSIONS.has(ext)) return 'audio';
  if (ext === 'pdf') return 'pdf';
  if (TEXT_EXTENSIONS.has(ext)) return 'text';
  return 'other';
}

/** Открывается ли файл в окне просмотра (не «other»). */
export function isViewableKind(kind: FileViewKind): boolean {
  return kind !== 'other';
}

/** Имя файла без каталога (последний сегмент пути любого стиля). */
export function baseName(path: string): string {
  const normalized = path.replace(/\\/g, '/');
  const slash = normalized.lastIndexOf('/');
  return slash === -1 ? path : normalized.slice(slash + 1);
}
// ============================================================
// [END: Классификация файлов для просмотра]
// ============================================================
