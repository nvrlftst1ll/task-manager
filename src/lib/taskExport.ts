// ============================================================
// [START: Экспорт задач/досок в zip-архив (v1.25.0)]
// Экспорт задач/досок в zip-архив (v1.25.0): .json или .md файл
// с задачей + папка files/ с вложениями. Модуль чистый — без DOM
// и Node API: он строит только список записей архива (ZipEntry из
// lib/zip), а запись на диск делает вызывающий слой — main-процесс
// Electron (dialog + fs) или браузерный фолбэк (blob + a[download]).
// ============================================================
import type { ExportFormat, Task, TaskAttachment } from '../types';
import type { ZipEntry } from './zip';

/** Ре-экспорт доменных типов для вызывающих слоёв (main/фолбэк). */
export type { ExportFormat, TaskAttachment };

/** Бинарная часть вложения в экспортной полезной нагрузке. */
export interface ExportAttachmentPayload {
  attachment: TaskAttachment;
  /** Бинарное содержимое вложения. */
  data: Uint8Array;
}

/** Одна задача экспорта: доменная задача + столбец + вложения с данными. */
export interface ExportTaskPayload {
  task: Task;
  /** Название столбца доски, в котором лежит задача (для читаемости файла). */
  columnTitle: string;
  attachments: ReadonlyArray<ExportAttachmentPayload>;
}

/** Имя файла задачи внутри её папки: markdown-формат. */
const TASK_FILE_MARKDOWN = 'task.md';
/** Имя файла задачи внутри её папки: json-формат. */
const TASK_FILE_JSON = 'task.json';
/** Папка вложений внутри папки задачи. */
const FILES_DIR = 'files';
/** Файл со сводкой доски в корне экспорта доски. */
const MANIFEST_FILE = 'manifest.json';
/** Максимум символов в имени файла (без учёта суррогатных пар). */
const MAX_FILE_NAME_LENGTH = 80;
/** Fallback-имя файла, если после санитизации не осталось символов. */
const DEFAULT_FILE_NAME = 'Файл';
/** Fallback-имя папки задачи (пустой/мусорный заголовок). */
const DEFAULT_TASK_FOLDER = 'Задача';
/** Fallback-имя папки доски (пустое/мусорное название). */
const DEFAULT_BOARD_FOLDER = 'Доска';

/** Человекочитаемые названия приоритетов для markdown-экспорта. */
const PRIORITY_LABELS: Record<Task['priority'], string> = {
  low: 'низкий',
  medium: 'средний',
  high: 'высокий',
};

// ------------------------------------------------------------
// Санитизация имён и уникализация путей
// ------------------------------------------------------------

/**
 * Делает имя безопасным для файловой системы (Windows/Linux/macOS):
 * вырезает запрещённые в Windows символы `<>:"/\|?*` и управляющие
 * символы 0x00–0x1F, схлопывает пробелы, срезает точки/пробелы на
 * концах (Windows их не терпит) и укорачивает до 80 символов, не
 * разрывая суррогатные пары (иначе имя превратится в битый UTF-8).
 * @param name исходное имя (заголовок задачи, имя вложения, доска)
 * @param fallback имя-заменитель, если после чистки пусто
 * @returns безопасное имя файла/папки
 */
export function sanitizeFileName(name: string, fallback?: string): string {
  let cleaned = name.trim();
  // запрещённые символы и управляющие → пробел (не удаляем: слова
  // не должны склеиваться — «a<b» должно стать «a b», не «ab»).
  // Управляющие символы здесь легитимны (безопасность имён файлов),
  // поэтому правило no-control-regex отключено точечно
  // eslint-disable-next-line no-control-regex
  cleaned = cleaned.replace(/[<>:"/\\|?*\u0000-\u001f]+/g, ' ');
  // любые пробельные последовательности — в один обычный пробел
  cleaned = cleaned.replace(/\s+/g, ' ').trim();
  // точки и пробелы на концах запрещены Windows («name.» — ошибка)
  cleaned = cleaned.replace(/^[\s.]+/, '').replace(/[\s.]+$/, '');
  if (cleaned.length > MAX_FILE_NAME_LENGTH) {
    // сдвигаем границу на 1 назад, если режем посреди суррогатной пары
    let cut = MAX_FILE_NAME_LENGTH;
    const head = cleaned.charCodeAt(cut - 1);
    const tail = cleaned.charCodeAt(cut);
    if (head >= 0xd800 && head <= 0xdbff && tail >= 0xdc00 && tail <= 0xdfff) {
      cut -= 1;
    }
    cleaned = cleaned.slice(0, cut);
  }
  return cleaned.length > 0 ? cleaned : fallback ?? DEFAULT_FILE_NAME;
}

/**
 * Уникализирует путь относительно занятых: «file.png» → «file (2).png»,
 * «file (2).png» → «file (3).png» и т.д. Найденный путь добавляется
 * в набор — повторный вызов с тем же набором вернёт уже другой.
 * @param used занятые пути (мутируется: добавляется результат)
 * @param desired желаемый путь (может быть с папками «a/b/file.png»)
 * @returns свободный путь на основе desired
 */
export function uniquePath(used: Set<string>, desired: string): string {
  if (!used.has(desired)) {
    used.add(desired);
    return desired;
  }
  // расширение — хвост после последней точки в ПОСЛЕДНЕМ сегменте,
  // чтобы «a.b/file» не принял «.b/file» за расширение
  const slash = desired.lastIndexOf('/');
  const dir = slash >= 0 ? desired.slice(0, slash + 1) : '';
  const name = slash >= 0 ? desired.slice(slash + 1) : desired;
  const dot = name.lastIndexOf('.');
  const base = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : '';
  for (let counter = 2; ; counter++) {
    const candidate = `${dir}${base} (${counter})${ext}`;
    if (!used.has(candidate)) {
      used.add(candidate);
      return candidate;
    }
  }
}

// ------------------------------------------------------------
// Читаемые величины и даты
// ------------------------------------------------------------

/**
 * Человекочитаемый размер файла: Б / КБ / МБ. КБ округляется до
 * целого (1024 Б → «1 КБ»), МБ — один знак после запятой с русской
 * десятичной запятой. Без Intl: экспорт выполняется и в main-процессе,
 * а словарь единиц фиксирован русскими подписями markdown-файла.
 * @param bytes размер в байтах
 * @returns строка вида «348 КБ» / «1,4 МБ» / «512 Б»
 */
export function formatExportSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} Б`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} КБ`;
  return `${(kb / 1024).toFixed(1).replace('.', ',')} МБ`;
}

/**
 * Дата-время «ГГГГ-ММ-ДД ЧЧ:ММ» по локальному времени: тот же приём,
 * что isoToLocalInput в format.ts (Date + ручной паддинг, без Intl —
 * результат одинаков в renderer и main-процессе на любой локали).
 * @param iso дата в ISO 8601 или null
 * @returns строка либо «—» (нет даты / не разобрана)
 */
function formatExportDateTime(iso: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

// ------------------------------------------------------------
// Рендер файлов задачи
// ------------------------------------------------------------

/**
 * Собирает task.md: заголовок, поля-список, описание и вложения.
 * Разметка минимальна (заголовки + списки) — файл читается и в
 * GitHub-подобных вьюверах, и в любом текстовом редакторе.
 * @param payload задача, столбец и вложения
 * @returns текст markdown-файла (с завершающим переводом строки)
 */
export function renderTaskMarkdown(payload: ExportTaskPayload): string {
  const { task, columnTitle, attachments } = payload;
  const attachmentLines =
    attachments.length > 0
      ? attachments.map(
          ({ attachment }) => `- ${attachment.name} (${formatExportSize(attachment.size)})`,
        )
      : ['_(нет вложений)_'];
  const lines: string[] = [
    `# ${task.title}`,
    '',
    `- **Столбец:** ${columnTitle}`,
    `- **Приоритет:** ${PRIORITY_LABELS[task.priority] ?? task.priority}`,
    `- **Дедлайн:** ${formatExportDateTime(task.deadline)}`,
    `- **Теги:** ${task.tags.length > 0 ? task.tags.join(', ') : '—'}`,
    `- **Создана:** ${formatExportDateTime(task.createdAt)}`,
    `- **Обновлена:** ${formatExportDateTime(task.updatedAt)}`,
    `- **В архиве:** ${task.archived ? 'да' : 'нет'}`,
    '',
    '## Описание',
    '',
    // описание — как есть (markdown пользователя сохраняем без правок);
    // пустое/пробельное показываем заглушкой, чтобы разделение не висело пустым
    task.description.trim().length > 0 ? task.description : '_(описание пусто)_',
    '',
    '## Вложения',
    '',
    ...attachmentLines,
    '',
  ];
  return lines.join('\n');
}

/**
 * Собирает task.json: полная доменная задача + столбец (и доска —
 * только в экспорте доски: одиночная задача о доске не знает).
 * @param task доменная задача
 * @param columnTitle название столбца доски
 * @param boardName название доски (добавляется только в board-экспорте)
 * @returns JSON-текст с отступом 2 и завершающим переводом строки
 */
export function renderTaskJson(task: Task, columnTitle: string, boardName?: string): string {
  const body =
    boardName === undefined ? { ...task, columnTitle } : { ...task, columnTitle, boardName };
  return `${JSON.stringify(body, null, 2)}\n`;
}

// ------------------------------------------------------------
// Сборка записей архива
// ------------------------------------------------------------

/** Результат сборки одной задачи: имя её папки + записи без корня доски. */
interface TaskFolderExport {
  folder: string;
  entries: ZipEntry[];
}

/**
 * Общая сборка папки одной задачи: «<Задача>/task.md|json» и
 * «<Задача>/files/<имя вложения>». Используется и одиночным
 * экспортом, и доской (ей нужно ещё и имя папки для manifest).
 * @param payload задача со столбцом и вложениями
 * @param format формат файла задачи
 * @param used занятые пути (папка и файлы регистрируются в нём)
 * @param boardName название доски для task.json (только board-экспорт)
 * @returns имя папки задачи и записи архива
 */
function buildTaskFolder(
  payload: ExportTaskPayload,
  format: ExportFormat,
  used: Set<string>,
  boardName?: string,
): TaskFolderExport {
  const folder = uniquePath(used, sanitizeFileName(payload.task.title, DEFAULT_TASK_FOLDER));
  const taskFile = format === 'markdown' ? TASK_FILE_MARKDOWN : TASK_FILE_JSON;
  const taskData =
    format === 'markdown'
      ? renderTaskMarkdown(payload)
      : renderTaskJson(payload.task, payload.columnTitle, boardName);
  const entries: ZipEntry[] = [
    // файл задачи уникален сам по себе (папка уже уникализирована),
    // но прогон через uniquePath регистрирует его в used и страхует
    // от коллизий с путями, добавленными вызывающим кодом раньше
    {
      path: uniquePath(used, `${folder}/${taskFile}`),
      data: taskData,
    },
  ];

  for (const { attachment, data } of payload.attachments) {
    // имена вложений уникальны внутри files/ своей задачи: полные
    // пути разных задач не пересекаются из-за уникальных папок
    const path = uniquePath(used, `${folder}/${FILES_DIR}/${sanitizeFileName(attachment.name)}`);
    entries.push({ path, data });
  }
  return { folder, entries };
}

/**
 * Экспорт одной задачи: папка «<название>/» с task.md|task.json
 * и files/<имена вложений> (пути относительно корня архива, без доски).
 * @param payload задача, столбец и вложения с бинарными данными
 * @param format формат файла задачи (markdown или json)
 * @param usedPaths занятые пути для уникализации между задачами
 *                  (создаётся при отсутствии)
 * @returns записи zip-архива для этой задачи
 */
export function buildTaskExportEntries(
  payload: ExportTaskPayload,
  format: ExportFormat,
  usedPaths?: Set<string>,
): ZipEntry[] {
  return buildTaskFolder(payload, format, usedPaths ?? new Set<string>()).entries;
}

/**
 * Экспорт доски: папка доски, внутри manifest.json со сводкой и
 * папка на задачу (task.md|json + files/). Папки задач уникальны
 * между собой — сводка manifest хранит фактические имена папок.
 * @param options доска, задачи с вложениями, формат, момент экспорта
 * @returns записи zip-архива для всей доски
 */
export function buildBoardExportEntries(options: {
  boardName: string;
  tasks: ReadonlyArray<ExportTaskPayload>;
  format: ExportFormat;
  exportedAt?: string;
}): ZipEntry[] {
  const boardFolder = sanitizeFileName(options.boardName, DEFAULT_BOARD_FOLDER);
  // used хранит ОТНОСИТЕЛЬНЫЕ пути (без корня доски): префикс общий,
  // поэтому уникальность относительных путей даёт уникальность итоговых
  const used = new Set<string>();
  const manifestPath = uniquePath(used, MANIFEST_FILE);

  const manifestTasks: Array<{
    folder: string;
    id: string;
    title: string;
    attachmentCount: number;
  }> = [];
  const taskEntries: ZipEntry[] = [];

  for (const taskPayload of options.tasks) {
    const { folder, entries } = buildTaskFolder(
      taskPayload,
      options.format,
      used,
      options.boardName,
    );
    manifestTasks.push({
      folder,
      id: taskPayload.task.id,
      title: taskPayload.task.title,
      attachmentCount: taskPayload.attachments.length,
    });
    for (const entry of entries) {
      taskEntries.push({ path: `${boardFolder}/${entry.path}`, data: entry.data });
    }
  }

  const manifest = {
    board: options.boardName,
    exportedAt: options.exportedAt ?? new Date().toISOString(),
    format: options.format,
    taskCount: options.tasks.length,
    tasks: manifestTasks,
  };

  return [
    { path: `${boardFolder}/${manifestPath}`, data: `${JSON.stringify(manifest, null, 2)}\n` },
    ...taskEntries,
  ];
}
// ============================================================
// [END: Экспорт задач/досок в zip-архив (v1.25.0)]
// ============================================================
