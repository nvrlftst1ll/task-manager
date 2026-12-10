// ============================================================
// [START: ZIP-архиватор (метод STORE, без сжатия)]
// Чистый writer ZIP-архивов: только Uint8Array, без Node API
// (Buffer/fs) и без DOM — одинаково работает в main-процессе
// Electron и в браузерном renderer-фолбэке. Метод STORE (0) не
// сжимает данные: вложения экспорта (картинки, документы) почти
// всегда несжимаемы, зато код минимален и не тратит CPU.
// Структура архива — классический PKZIP (APPNOTE.TXT): local file
// header + данные на каждую запись, затем central directory и EOCD.
// ============================================================

/** Одна запись архива: путь внутри zip (с «/» для подпапок) и данные. */
export interface ZipEntry {
  path: string;
  data: Uint8Array | string;
}

/** Сигнатура local file header: «PK\x03\x04». */
const LOCAL_HEADER_SIGNATURE = 0x04034b50;
/** Сигнатура записи central directory: «PK\x01\x02». */
const CENTRAL_DIRECTORY_SIGNATURE = 0x02014b50;
/** Сигнатура end of central directory: «PK\x05\x06». */
const EOCD_SIGNATURE = 0x06054b50;
/** Версия формата «needed to extract»: 2.0 — STORE известен с неё. */
const VERSION_NEEDED = 20;
/** Бит 11 общих флагов записи: имя файла записано в UTF-8. */
const FLAG_UTF8 = 0x0800;
/** Метод архивации STORE — данные кладутся в архив как есть. */
const METHOD_STORE = 0;
/** Размер фиксированной части local file header (без имени и данных). */
const LOCAL_HEADER_SIZE = 30;
/** Размер фиксированной части записи central directory (без имени). */
const CENTRAL_RECORD_SIZE = 46;
/** Размер end of central directory record (без комментария). */
const EOCD_SIZE = 22;

// ------------------------------------------------------------
// CRC-32 (IEEE 802.3, зеркальный полином 0xEDB88320)
// ------------------------------------------------------------

/** Таблица CRC-32 на 256 значений; строится лениво при первом crc32. */
let crc32Table: Uint32Array | null = null;

/**
 * Строит (ровно один раз) таблицу CRC-32: байт → заранее просчитанная
 * цепочка сдвигов. Ленивость выгодна пустому архиву — для него
 * контрольные суммы не нужны вовсе.
 */
function getCrc32Table(): Uint32Array {
  if (crc32Table !== null) return crc32Table;
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let value = i;
    for (let bit = 0; bit < 8; bit++) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[i] = value >>> 0;
  }
  crc32Table = table;
  return table;
}

/**
 * CRC-32 (IEEE 802.3) от байтов — тот же алгоритм, что у gzip/png/zip.
 * @param data данные записи архива
 * @returns контрольная сумма, беззнаковое 32-битное число
 */
export function crc32(data: Uint8Array): number {
  const table = getCrc32Table();
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc = table[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

// ------------------------------------------------------------
// UTF-8 и DOS-время
// ------------------------------------------------------------

/**
 * Кодирует строку в байты UTF-8: TextEncoder'ом, если окружение его
 * даёт (браузер, Node ≥ 11), иначе ручным обходом суррогатных пар —
 * как utf8Bytes в auth.ts. Фолбэк нужен старым/экзотическим рантаймам.
 * @param text строка во внутреннем представлении JS (UTF-16)
 * @returns байты UTF-8
 */
function utf8Encode(text: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text);
  }
  const bytes: number[] = [];
  for (let i = 0; i < text.length; i++) {
    let code = text.charCodeAt(i);
    // суррогатная пара: старшее + младшее слово → кодпоинт выше BMP
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
        i++;
      }
    }
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code < 0x10000) {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    } else {
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f),
      );
    }
  }
  return Uint8Array.from(bytes);
}

/**
 * Переводит момент времени в пару DOS date/time из заголовков zip.
 * DOS-эпоха — 1980-01-01, диапазон лет 1980–2107: непредставимые
 * даты (и «до» — new Date(0) даёт 1970, и гипотетическое «после»)
 * схлопываются в фиксированную дату 1980-01-01 00:00.
 * @param moment момент архивации (один на весь архив)
 * @returns DOS time (часы/минуты/секунды÷2) и DOS date (год/месяц/день)
 */
function dosDateTime(moment: Date): { time: number; date: number } {
  const year = moment.getFullYear();
  if (year < 1980 || year > 2107) {
    return { time: 0, date: (1 << 5) | 1 }; // 1980-01-01, 00:00
  }
  const date = ((year - 1980) << 9) | ((moment.getMonth() + 1) << 5) | moment.getDate();
  const time =
    (moment.getHours() << 11) | (moment.getMinutes() << 5) | Math.floor(moment.getSeconds() / 2);
  return { time, date };
}

/**
 * Курсорный писатель поверх одного заранее выделенного Uint8Array:
 * размер архива известен до записи, поэтому реаллокаций нет. Числа
 * пишутся little-endian через DataView (флаг true), массивы байтов —
 * копированием set().
 */
class ByteWriter {
  private readonly view: DataView;
  private cursor = 0;

  constructor(readonly bytes: Uint8Array) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  /** Текущая позиция записи (смещение от начала архива). */
  get position(): number {
    return this.cursor;
  }

  /** Пишет 16-битное целое little-endian. */
  u16(value: number): void {
    this.view.setUint16(this.cursor, value, true);
    this.cursor += 2;
  }

  /** Пишет 32-битное целое little-endian. */
  u32(value: number): void {
    this.view.setUint32(this.cursor, value, true);
    this.cursor += 4;
  }

  /** Копирует байты массива в текущую позицию. */
  raw(data: Uint8Array): void {
    this.bytes.set(data, this.cursor);
    this.cursor += data.length;
  }
}

// ------------------------------------------------------------
// Сборка архива
// ------------------------------------------------------------

/**
 * Собирает ZIP-архив из записей методом STORE (без сжатия).
 * Пустой список даёт корректный «пустой» архив из одного EOCD.
 * @param entries записи: путь внутри архива + данные (байты или строка UTF-8)
 * @returns готовый архив одним Uint8Array
 * @throws Error при пустом пути записи или больше 65535 записей
 *         (счётчики EOCD двухбайтные — молча переполнить их нельзя)
 */
export function buildZip(entries: ReadonlyArray<ZipEntry>): Uint8Array {
  if (entries.length > 0xffff) {
    throw new Error('ZIP-архив не может содержать больше 65535 записей');
  }

  // Кодируем всё заранее: имена и строковые данные → UTF-8, чтобы
  // точно посчитать итоговый размер и не кодировать дважды.
  const names: Uint8Array[] = [];
  const dataBlocks: Uint8Array[] = [];
  const checksums: number[] = [];
  for (const entry of entries) {
    if (typeof entry.path !== 'string' || entry.path.length === 0) {
      throw new Error('Путь файла в архиве не может быть пустым');
    }
    const data = typeof entry.data === 'string' ? utf8Encode(entry.data) : entry.data;
    names.push(utf8Encode(entry.path));
    dataBlocks.push(data);
    checksums.push(crc32(data));
  }

  const { time, date } = dosDateTime(new Date());

  // Точный размер: (заголовок + имя + данные) + (запись CD + имя)
  // на каждую запись, плюс EOCD. Одна аллокация — без реаллокаций.
  let total = EOCD_SIZE;
  for (let i = 0; i < entries.length; i++) {
    total += LOCAL_HEADER_SIZE + names[i].length + dataBlocks[i].length;
    total += CENTRAL_RECORD_SIZE + names[i].length;
  }

  const writer = new ByteWriter(new Uint8Array(total));

  // 1. Local file header + данные каждой записи; смещения запоминаем
  //    для central directory (он пишется после данных).
  const offsets: number[] = [];
  for (let i = 0; i < entries.length; i++) {
    offsets.push(writer.position);
    writer.u32(LOCAL_HEADER_SIGNATURE);
    writer.u16(VERSION_NEEDED);
    writer.u16(FLAG_UTF8);
    writer.u16(METHOD_STORE);
    writer.u16(time);
    writer.u16(date);
    writer.u32(checksums[i]);
    writer.u32(dataBlocks[i].length); // сжатый размер = исходному (STORE)
    writer.u32(dataBlocks[i].length);
    writer.u16(names[i].length);
    writer.u16(0); // extra-поле отсутствует
    writer.raw(names[i]);
    writer.raw(dataBlocks[i]);
  }

  // 2. Central directory: та же информация + смещение local header.
  const centralDirectoryOffset = writer.position;
  for (let i = 0; i < entries.length; i++) {
    writer.u32(CENTRAL_DIRECTORY_SIGNATURE);
    writer.u16(VERSION_NEEDED); // version made by (MS-DOS, без атрибутов Unix)
    writer.u16(VERSION_NEEDED); // version needed to extract
    writer.u16(FLAG_UTF8);
    writer.u16(METHOD_STORE);
    writer.u16(time);
    writer.u16(date);
    writer.u32(checksums[i]);
    writer.u32(dataBlocks[i].length);
    writer.u32(dataBlocks[i].length);
    writer.u16(names[i].length);
    writer.u16(0); // extra-поле
    writer.u16(0); // комментарий записи
    writer.u16(0); // номер диска начала записи
    writer.u16(0); // внутренние атрибуты
    writer.u32(0); // внешние атрибуты
    writer.u32(offsets[i]); // смещение local header этой записи
    writer.raw(names[i]);
  }
  const centralDirectorySize = writer.position - centralDirectoryOffset;

  // 3. EOCD: счётчики, размеры и позиция central directory.
  writer.u32(EOCD_SIGNATURE);
  writer.u16(0); // номер этого диска
  writer.u16(0); // диск с central directory
  writer.u16(entries.length); // записей на этом диске
  writer.u16(entries.length); // записей всего
  writer.u32(centralDirectorySize);
  writer.u32(centralDirectoryOffset);
  writer.u16(0); // комментарий архива отсутствует

  return writer.bytes;
}
// ============================================================
// [END: ZIP-архиватор (метод STORE, без сжатия)]
// ============================================================
