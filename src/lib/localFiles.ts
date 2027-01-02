// ============================================================
// [START: Локальные файлы по пути (v1.39.0)]
// Чистая логика распознавания путей к файлам на компьютере из
// текста описания и их политики чтения: какой путь считать
// «кликабельным» файлом (Windows/UNC/Unix/~, известное
// расширение просмотра), какой вид открыть и какой лимит размера
// применить. DOM/Node не используется — unit + fuzz; тонкий
// fs-клей живёт в electron/ipc/files.ts.
// ============================================================
import { baseName, classifyFileKind, type FileViewKind } from './fileKinds';

/**
 * Маркер-схема ссылок на локальные файлы в рендере Markdown:
// markdownUrlTransform пропускает attachment:<id>; localfile:
// обрабатывается так же (схема только для рендера — в исходном
 * тексте описания пути остаются простым текстом).
 */
export const LOCAL_FILE_URL_PREFIX = 'localfile:';

/** Политика чтения локального файла: вид просмотра и лимит. */
export interface LocalFilePolicy {
  kind: FileViewKind;
  /** Максимальный размер для чтения, байт. */
  maxBytes: number;
  /** MIME по расширению (фолбэк, если файловая система молчит). */
  mime: string;
}

/** Лимиты чтения по видам: текст 8 МБ, картинки/pdf 32 МБ, медиа 64 МБ. */
const MAX_TEXT_BYTES = 8 * 1024 * 1024;
const MAX_DOCUMENT_BYTES = 32 * 1024 * 1024;
const MAX_MEDIA_BYTES = 64 * 1024 * 1024;

/**
 * MIME по расширению для чтения с диска (файловая система не
 * знает MIME; Chromium угадывает, но для data:-URL это решаем мы).
 */
const EXTENSION_MIME: Readonly<Record<string, string>> = {
  txt: 'text/plain',
  md: 'text/markdown',
  markdown: 'text/markdown',
  json: 'application/json',
  csv: 'text/csv',
  log: 'text/plain',
  xml: 'text/xml',
  yml: 'text/yaml',
  yaml: 'text/yaml',
  js: 'text/javascript',
  ts: 'text/plain',
  css: 'text/css',
  html: 'text/html',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  svg: 'image/svg+xml',
  ico: 'image/x-icon',
  avif: 'image/avif',
  pdf: 'application/pdf',
  mp4: 'video/mp4',
  webm: 'video/webm',
  ogv: 'video/ogg',
  ogg: 'audio/ogg',
  m4v: 'video/mp4',
  mov: 'video/quicktime',
  mkv: 'video/x-matroska',
  avi: 'video/x-msvideo',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  flac: 'audio/flac',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  opus: 'audio/ogg',
};

/**
 * Регулярка «голого» пути в тексте: дисковая буква Windows
 * (C:\…, C:/…), UNC (\\server\share…), Unix-абсолютный (/…) или
 * домашний (~/…). Путь не содержит пробелов и «мусора» разметки —
 * paths с пробелами пользователь оборачивает в markdown-ссылку
 * сам; расширение обязательно (иначе «/» в обычном тексте — шум).
 * Захват идёт до первого пробела/кавычки/скобки.
 *
 * Граница слева (negative lookbehind): путь НЕ начинается внутри
 * слова или схемы URL — иначе «s:» в «https://» распознавался как
 * диск «s:», а «//host/path» — как Unix-путь, и линкфикация рвала
 * голые URL посередине (находка живого зонда: «Демо: http[ссылка]
 * s://example.com/demo.mp4»). Реальный путь начинается после
 * пробела/начала строки/кавычки — то есть НЕ после буквы, цифры,
 * двоеточия или слеша.
 */
// ВАЖНО: это JS-строка, из которой собирается RegExp — каждый
// обратный слеш регулярки пишется дважды. `\\s` в строке даёт
// regex `\s`, а одиночная `\s` в строке — просто буква «s», и
// класс символов молча разваливается (находка зонда трансляции:
// тело паттерна стало `[^s`<>\"'()[]{}]+` — класс оборвался на
// первом `]`, пути перестали матчиться вовсе).
const LOCAL_PATH_BOUNDARY = '(?<![A-Za-z0-9:\\/])';
const LOCAL_PATH_BODY =
  '(?:[A-Za-z]:[\\\\/][^\\s`<>"\'()\\[\\]{}]+|\\\\[^\\s`<>"\'()\\[\\]{}]+|\\/[^\\s`<>"\'()\\[\\]{}]+|~\\/[^\\s`<>"\'()\\[\\]{}]+)';

/**
 * Распознаёт путь к файлу на компьютере: строка целиком либо
 * file:///-URL. Возвращает нормализованный путь либо null.
 * @param raw кандидат (текст ссылки, href)
 */
export function resolveLocalFilePath(raw: string): string | null {
  if (typeof raw !== 'string') return null;
  let text = raw.trim();
  if (text === '') return null;
  // file:///C:/a.mp4 | file:///home/a.mp4 | file://server/share
  if (/^file:\/\//i.test(text)) {
    text = text.slice('file://'.length);
    // file:///C:… → /C:… — ведущий слеш Windows-диска убираем
    if (/^\/[A-Za-z]:[\\/]/.test(text)) text = text.slice(1);
    try {
      text = decodeURIComponent(text);
    } catch {
      return null; // битый процент-эскейпинг — не наш путь
    }
  }
  // localfile:<encoded> — наш рендерный маркер
  if (text.startsWith(LOCAL_FILE_URL_PREFIX)) {
    try {
      text = decodeURIComponent(text.slice(LOCAL_FILE_URL_PREFIX.length));
    } catch {
      return null;
    }
  }
  const isWindowsDrive = /^[A-Za-z]:[\\/]/.test(text);
  const isUnc = text.startsWith('\\\\');
  const isUnixAbsolute = text.startsWith('/');
  const isHome = text.startsWith('~/') || text === '~';
  if (!isWindowsDrive && !isUnc && !isUnixAbsolute && !isHome) return null;
  // Внутри — только печатаемые символы пути (управляющие — мусор
  // передачи; явная проверка по коду, без regex — no-control-regex)
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code < 32 || code === 127) return null;
  }
  // Каталог с расширением файла (только каталог — не файл)
  if (!/\.[A-Za-z0-9]{1,8}$/.test(text)) return null;
  return text;
}

/**
 * Политика чтения локального файла по имени: вид просмотра и
 * лимит размера. Файлы «непросматриваемых» видов (exe, zip…)
 * с диска не читаются вовсе.
 * @param name имя файла с расширением
 */
export function localFilePolicy(name: string): LocalFilePolicy | null {
  const kind = classifyFileKind(name, 'application/octet-stream');
  if (kind === 'other') return null;
  const dot = name.lastIndexOf('.');
  const ext = dot === -1 ? '' : name.slice(dot + 1).toLowerCase();
  const mime = EXTENSION_MIME[ext] ?? 'application/octet-stream';
  if (kind === 'text') return { kind, maxBytes: MAX_TEXT_BYTES, mime };
  if (kind === 'image' || kind === 'pdf') {
    return { kind, maxBytes: MAX_DOCUMENT_BYTES, mime };
  }
  return { kind, maxBytes: MAX_MEDIA_BYTES, mime };
}

/**
 * Оборачивает «голые» пути к файлам в тексте Markdown в ссылки
 * вида [путь](localfile:<encoded>) — ТОЛЬКО для рендера: исходный
 * текст описания не меняется, пользователь по-прежнему видит
 * простой путь. Пропускаются код-фенсы и инлайн-код — путь внутри
 * кода остаётся кодом. Идемпотентно: повторный прогон ничего не
 * меняет (ссылки localfile: уже содержат путь, повторный матч
 * внутри них подавлен маркером).
 * @param markdown исходный текст описания
 * @returns текст для react-markdown с ссылками на локальные файлы
 */
export function linkifyLocalPaths(markdown: string): string {
  // Дешёвый гвард: кандидаты есть только если в тексте есть
  // дисковая буква с разделителем, UNC-префикс, слеш или ~/.
  // НЕ привязываем к началу строки — путь обычно стоит в середине
  // текста («видео C:\clips\demo.mp4 тут»)
  if (!/(?:[A-Za-z]:[\\/])|\\\\|\/|~\//.test(markdown)) return markdown;
  const lines = markdown.split('\n');
  let inFence = false;
  const result: string[] = [];
  for (const line of lines) {
    if (/^\s*(```|~~~)/.test(line)) {
      inFence = !inFence;
      result.push(line);
      continue;
    }
    result.push(inFence ? line : linkifyLine(line));
  }
  return result.join('\n');
}

/** Обёртка пути в markdown-ссылку с рендерным маркером. */
function localFileLink(path: string): string {
  return `[${path}](${LOCAL_FILE_URL_PREFIX}${encodeURIComponent(path)})`;
}

/**
 * Линкфикация одной строки: инлайн-код (`…`) и существующие
 * markdown-ссылки [x](y) исключаются из сканирования.
 */
function linkifyLine(line: string): string {
  // Разбиваем по инлайн-коду и ссылкам: сегменты между ними
  // сканируем, сами сегменты-«исключения» возвращяем как есть
  const segments = line.split(/(`[^`]*`|\[[^\]]*\]\([^)]*\))/g);
  return segments
    .map((segment, index) => {
      if (index % 2 === 1) return segment;
      return segment.replace(new RegExp(LOCAL_PATH_BOUNDARY + LOCAL_PATH_BODY, 'g'), (match) => {
        const path = resolveLocalFilePath(match);
        return path === null ? match : localFileLink(path);
      });
    })
    .join('');
}

/** Имя локального файла по пути (для заголовка окна просмотра). */
export function localFileName(path: string): string {
  return baseName(path);
}
// ============================================================
// [END: Локальные файлы по пути]
// ============================================================
