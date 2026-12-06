// ============================================================
// [START: Чистая логика цветов (HEX/RGB/HSV)]
// Модуль изоморфен (без DOM и Node API): используется рендером
// (ColorPicker, чипы тегов, столбцы), main-процессом (валидация
// IPC-репозиториев) и localStorage-адаптером. Единственный источник
// правил разбора/нормализации hex-цветов для всех слоёв.
// ============================================================
import {
  COLUMN_COLORS,
  TAG_COLORS,
  type ColumnColorValue,
  type HexColor,
  type TagColor,
  type TagColorValue,
} from '../types';

/** Канонический hex «слейт» — фолбэк для нераспознанных значений. */
const SLATE_HEX: HexColor = '#64748b';

/**
 * Признак кастомного цвета: любое значение с ведущей решёткой
 * считается hex-значением (именованные пресеты решётки не имеют).
 * @param value строка значения цвета
 * @returns true, если значение — кастомный hex
 */
export function isCustomColor(value: string): boolean {
  return typeof value === 'string' && value.startsWith('#');
}

/**
 * Нормализует hex-цвет: принимает `#rgb`, `#rrggbb`, а также запись
 * без решётки (`rgb`/`rrggbb`) в любом регистре. Короткая форма
 * разворачивается в полную, результат — в нижнем регистре.
 * rgb()-синтаксис и прочий мусор НЕ принимаются (для поля ввода
 * есть parseColorText). Параметр unknown: значения приходят с
 * границы API (объекты из JSON) — не-строка даёт null.
 * @param value сырое значение цвета
 * @returns канонический `#rrggbb` либо null, если разобрать нельзя
 */
export function normalizeHexColor(value: unknown): HexColor | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().toLowerCase();
  const body = trimmed.startsWith('#') ? trimmed.slice(1) : trimmed;
  if (!/^[0-9a-f]{3}$/.test(body) && !/^[0-9a-f]{6}$/.test(body)) return null;
  const full = body.length === 3 ? body.replace(/(.)/g, '$1$1') : body;
  return `#${full}`;
}

/**
 * Разбирает пользовательский текст поля HEX: всё, что умеет
 * normalizeHexColor, ПЛЮС строки вида `rgb(52, 168, 83)` и
 * `rgb(52 168 83)` (числа 0–255, допускаются пробелы).
 * @param text сырой текст из поля ввода
 * @returns канонический `#rrggbb` либо null
 */
export function parseColorText(text: string): HexColor | null {
  const hex = normalizeHexColor(text);
  if (hex !== null) return hex;
  if (typeof text !== 'string') return null;
  const match = text
    .trim()
    .match(/^rgb\(\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*\)$/i);
  if (!match) return null;
  const r = Number(match[1]);
  const g = Number(match[2]);
  const b = Number(match[3]);
  if (r > 255 || g > 255 || b > 255) return null;
  return rgbToHex(r, g, b);
}

/**
 * Разбирает канонический (или сокращённый) hex в каналы RGB.
 * @param hex строка `#rgb`/`#rrggbb` (регистр и решётка не важны)
 * @returns каналы 0..255 либо null для невалидной строки
 */
export function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const normalized = normalizeHexColor(hex);
  if (normalized === null) return null;
  return {
    r: Number.parseInt(normalized.slice(1, 3), 16),
    g: Number.parseInt(normalized.slice(3, 5), 16),
    b: Number.parseInt(normalized.slice(5, 7), 16),
  };
}

/**
 * Ограничивает канал RGB диапазоном 0..255 с математическим
 * округлением (NaN подстраховочно превращается в 0).
 * @param value сырое числовое значение канала
 * @returns целое число 0..255
 */
export function clampChannel(value: number): number {
  if (Number.isNaN(value)) return 0;
  return Math.min(255, Math.max(0, Math.round(value)));
}

/**
 * Собирает hex из каналов RGB: каждый канал клампится, результат —
 * нижний регистр `#rrggbb`.
 * @param r красный канал 0..255
 * @param g зелёный канал 0..255
 * @param b синий канал 0..255
 * @returns каноническая строка `#rrggbb`
 */
export function rgbToHex(r: number, g: number, b: number): HexColor {
  const toHex = (channel: number) => clampChannel(channel).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/**
 * Переводит RGB в HSV (h 0..360, s/v 0..1). Ахроматические цвета
 * (чёрный/серый/белый) дают h = 0 — оттенок не определён.
 * @param rgb каналы 0..255 (клампятся)
 * @returns { h, s, v }
 */
export function rgbToHsv({ r, g, b }: { r: number; g: number; b: number }): {
  h: number;
  s: number;
  v: number;
} {
  const rr = clampChannel(r) / 255;
  const gg = clampChannel(g) / 255;
  const bb = clampChannel(b) / 255;
  const max = Math.max(rr, gg, bb);
  const min = Math.min(rr, gg, bb);
  const delta = max - min;

  let h = 0;
  if (delta > 0) {
    if (max === rr) {
      h = 60 * (((gg - bb) / delta) % 6);
    } else if (max === gg) {
      h = 60 * ((bb - rr) / delta + 2);
    } else {
      h = 60 * ((rr - gg) / delta + 4);
    }
    if (h < 0) h += 360;
  }

  return { h, s: max === 0 ? 0 : delta / max, v: max };
}

/**
 * Переводит HSV в RGB (вход нормализуется: h — по модулю 360,
 * s/v — в 0..1). Обратный круг к rgbToHsv с точностью ±1 на канал.
 * @param hsv оттенок (0..360), насыщенность и яркость (0..1)
 * @returns каналы r/g/b 0..255
 */
export function hsvToRgb({ h, s, v }: { h: number; s: number; v: number }): {
  r: number;
  g: number;
  b: number;
} {
  const hh = ((h % 360) + 360) % 360;
  const ss = Math.min(1, Math.max(0, s));
  const vv = Math.min(1, Math.max(0, v));

  const c = vv * ss;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = vv - c;

  let rgb: [number, number, number];
  if (hh < 60) rgb = [c, x, 0];
  else if (hh < 120) rgb = [x, c, 0];
  else if (hh < 180) rgb = [0, c, x];
  else if (hh < 240) rgb = [0, x, c];
  else if (hh < 300) rgb = [x, 0, c];
  else rgb = [c, 0, x];

  return {
    r: Math.round((rgb[0] + m) * 255),
    g: Math.round((rgb[1] + m) * 255),
    b: Math.round((rgb[2] + m) * 255),
  };
}

/**
 * Форматирует hex в человекочитаемую строку `rgb(r, g, b)`
 * (для тултипов и подписей). Невалидный hex даёт пустую строку.
 * @param hex строка `#rgb`/`#rrggbb`
 * @returns `rgb(52, 168, 83)` либо ''
 */
export function formatRgb(hex: string): string {
  const rgb = hexToRgb(hex);
  return rgb ? `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})` : '';
}

/**
 * Hex-эквиваленты 8 именованных цветов тегов — ТОЧНЫЕ значения
 * `--tag-*-dot` из src/styles/global.css (светлая тема). Единый
 * источник для инициализации пикера именованным цветом; обязан
 * совпадать с global.css, иначе активный пресет «поедет».
 */
export const NAMED_COLOR_HEX: Record<TagColor, HexColor> = {
  emerald: '#059669',
  amber: '#d97706',
  rose: '#e11d48',
  teal: '#0d9488',
  slate: '#64748b',
  orange: '#ea580c',
  purple: '#7c3aed',
  pink: '#db2777',
};

/**
 * Hex-представление ЛЮБОГО значения цвета тега: именованный пресет
 * берётся из NAMED_COLOR_HEX, кастомный hex нормализуется.
 * Нераспознанное значение даёт слейт-фолбэк (пикер всегда должен
 * показывать какой-то цвет).
 * @param value именованный пресет либо hex-строка
 * @returns канонический `#rrggbb`
 */
export function colorToHex(value: string): HexColor {
  if (isCustomColor(value)) {
    return normalizeHexColor(value) ?? SLATE_HEX;
  }
  return NAMED_COLOR_HEX[value as TagColor] ?? SLATE_HEX;
}

/**
 * Линейно смешивает два hex-цвета в sRGB (аналог color-mix без
 * альфа-канала): результат — hex. Используется для вычисления
 * производных цветов пользовательской темы (границы, вторичный
 * текст, акцент — см. customThemeCssVars в src/lib/theme.ts).
 * @param a первый цвет `#rrggbb`
 * @param b второй цвет `#rrggbb`
 * @param ratio доля b в результате (0 — чистый a, 1 — чистый b)
 * @returns смешанный канонический `#rrggbb`
 */
export function mixHex(a: string, b: string, ratio: number): HexColor {
  const rgbA = hexToRgb(a) ?? { r: 100, g: 116, b: 139 };
  const rgbB = hexToRgb(b) ?? { r: 100, g: 116, b: 139 };
  const t = Math.min(1, Math.max(0, ratio));
  const mix = (x: number, y: number) => Math.round(x + (y - x) * t);
  return rgbToHex(mix(rgbA.r, rgbB.r), mix(rgbA.g, rgbB.g), mix(rgbA.b, rgbB.b));
}

/**
 * Относительная яркость цвета по формуле WCAG (0..1, линейные
 * каналы sRGB). Чёрный → 0, белый → 1.
 * @param hex цвет `#rgb`/`#rrggbb`
 * @returns яркость 0..1 (невалидный hex — 0.5, нейтрально)
 */
export function relativeLuminance(hex: string): number {
  const rgb = hexToRgb(hex);
  if (rgb === null) return 0.5;
  const channel = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(rgb.r) + 0.7152 * channel(rgb.g) + 0.0722 * channel(rgb.b);
}

/**
 * Признак «тёмного» цвета: относительная яркость ниже 0.5. Решает
 * базовый режим (data-theme) пользовательской темы — от фона зависит
 * color-scheme, тени и направление производных акцентов.
 * @param hex цвет `#rgb`/`#rrggbb`
 * @returns true, если цвет тёмный
 */
export function isDarkColor(hex: string): boolean {
  return relativeLuminance(hex) < 0.5;
}

/**
 * Guard значения цвета тега: именованный пресет ИЛИ нормализуемый
 * hex (в т.ч. запись без решётки). Используется границами API
 * (репозитории, localStorage-адаптер).
 * @param value сырое значение
 */
export function isValidTagColorValue(value: unknown): value is TagColorValue {
  return (
    typeof value === 'string' &&
    ((TAG_COLORS as readonly string[]).includes(value) || normalizeHexColor(value) !== null)
  );
}

/**
 * Guard значения цвета столбца: один из 5 пресетов ИЛИ нормализуемый
 * hex. Цвета тегов (orange/purple/pink) сюда НЕ проходят.
 * @param value сырое значение
 */
export function isValidColumnColorValue(value: unknown): value is ColumnColorValue {
  return (
    typeof value === 'string' &&
    ((COLUMN_COLORS as readonly string[]).includes(value) || normalizeHexColor(value) !== null)
  );
}
// ============================================================
// [END: Чистая логика цветов (HEX/RGB/HSV)]
// ============================================================
