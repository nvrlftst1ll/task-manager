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
 * normalizeHexColor, ПЛЮС функциональные записи CSS — `rgb(...)`,
 * `hsl(...)`, `lch(...)` и `oklch(...)` (регистр имени не важен,
 * компоненты через запятую или пробел; оттенок — число или
 * deg/grad/rad/turn; проценты и обычные числа принимаются
 * по правилам CSS Color 4). Альфа-компонент (4-й аргумент)
 * не поддерживается нигде — как и в rgb(): только 3 компонента.
 * @param text сырой текст из поля ввода
 * @returns канонический `#rrggbb` либо null
 */
export function parseColorText(text: string): HexColor | null {
  const hex = normalizeHexColor(text);
  if (hex !== null) return hex;
  if (typeof text !== 'string') return null;
  const rgbMatch = text
    .trim()
    .match(/^rgb\(\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*\)$/i);
  if (rgbMatch) {
    const r = Number(rgbMatch[1]);
    const g = Number(rgbMatch[2]);
    const b = Number(rgbMatch[3]);
    if (r > 255 || g > 255 || b > 255) return null;
    return rgbToHex(r, g, b);
  }
  const hslMatch = text.trim().match(makeFunctionPattern('hsl'));
  if (hslMatch) {
    const h = parseHueComponent(hslMatch[1]);
    const s = parseScaleComponent(hslMatch[2], 100);
    const l = parseScaleComponent(hslMatch[3], 100);
    if (h === null || s === null || l === null) return null;
    const rgb = hslToRgb({ h, s, l });
    return rgbToHex(rgb.r, rgb.g, rgb.b);
  }
  const lchMatch = text.trim().match(makeFunctionPattern('lch'));
  if (lchMatch) {
    const lightness = parseScaleComponent(lchMatch[1], 100);
    const chroma = parseScaleComponent(lchMatch[2], 150);
    const hue = parseHueComponent(lchMatch[3]);
    if (lightness === null || chroma === null || hue === null) return null;
    const rgb = lchToRgb({ l: lightness, c: chroma, h: hue });
    return rgbToHex(rgb.r, rgb.g, rgb.b);
  }
  const oklchMatch = text.trim().match(makeFunctionPattern('oklch'));
  if (oklchMatch) {
    const lightness = parseScaleComponent(oklchMatch[1], 1);
    const chroma = parseScaleComponent(oklchMatch[2], 0.4);
    const hue = parseHueComponent(oklchMatch[3]);
    if (lightness === null || chroma === null || hue === null) return null;
    const rgb = oklchToRgb({ l: lightness, c: chroma, h: hue });
    return rgbToHex(rgb.r, rgb.g, rgb.b);
  }
  return null;
}

/** Основа числа: целое/дробное со знаком (для функциональных записей). */
const FUNC_NUMBER = String.raw`-?\d*\.?\d+`;

/**
 * Строит регулярное выражение для функциональной записи цвета
 * (3 компонента, разделитель — запятая или пробел). Каждая группа
 * захватывает компонент ЦЕЛИКОМ (число + опциональные %/единицы
 * угла) — разбор числа и единицы делают parseHueComponent /
 * parseScaleComponent. Имя функции регистронезависимо.
 */
function makeFunctionPattern(name: 'hsl' | 'lch' | 'oklch'): RegExp {
  const part = `((?:${FUNC_NUMBER})(?:%|deg|grad|rad|turn)?)`;
  return new RegExp(
    `^${name}\\(\\s*${part}\\s*[, ]\\s*${part}\\s*[, ]\\s*${part}\\s*\\)$`,
    'i',
  );
}

/**
 * Разбирает компонент оттенка из функциональной записи: число
 * с единицей deg (по умолчанию), grad (×0.9°), rad (×180/π°)
 * или turn (×360°); результат приводится к диапазону 0..360.
 * @returns градусы 0..360 либо null для мусора
 */
function parseHueComponent(raw: string | undefined): number | null {
  if (raw === undefined) return null;
  const match = raw.match(/^(-?\d*\.?\d+)(%|deg|grad|rad|turn)?$/);
  if (!match) return null;
  const value = Number(match[1]);
  if (!Number.isFinite(value)) return null;
  let degrees = value;
  switch (match[2]) {
    case 'grad':
      degrees = value * 0.9;
      break;
    case 'rad':
      degrees = (value * 180) / Math.PI;
      break;
    case 'turn':
      degrees = value * 360;
      break;
    default:
      break;
  }
  return ((degrees % 360) + 360) % 360;
}

/**
 * Разбирает скалярный компонент (светлота/насыщенность/хрома):
 * проценты пересчитываются в долю от fullScale, обычные числа
 * берутся как есть. Диапазон НЕ клампится (клампит конвертор).
 * @returns число либо null для мусора
 */
function parseScaleComponent(raw: string | undefined, fullScale: number): number | null {
  if (raw === undefined) return null;
  const match = raw.match(/^(-?\d*\.?\d+)(%)?$/);
  if (!match) return null;
  const value = Number(match[1]);
  if (!Number.isFinite(value)) return null;
  return match[2] === '%' ? (value / 100) * fullScale : value;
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

/* ---------- HSL (CSS hsl(); s/l — проценты 0..100) ---------- */

/**
 * Переводит RGB в HSL: h 0..360, s/l 0..100 (проценты).
 * Ахроматические цвета дают h = 0. Обратный круг к hslToRgb
 * с точностью ±1 на канал.
 * @param rgb каналы 0..255 (клампятся)
 * @returns { h, s, l } — h в градусах, s/l в процентах
 */
export function rgbToHsl({ r, g, b }: { r: number; g: number; b: number }): {
  h: number;
  s: number;
  l: number;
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

  const l = (max + min) / 2;
  const s = delta === 0 ? 0 : delta / (1 - Math.abs(2 * l - 1));
  return { h, s: s * 100, l: l * 100 };
}

/**
 * Переводит HSL в RGB (вход нормализуется: h — по модулю 360,
 * s/l — в 0..100). Классический алгоритм с chroma/средним.
 * @param hsl h в градусах, s/l в процентах
 * @returns каналы r/g/b 0..255
 */
export function hslToRgb({ h, s, l }: { h: number; s: number; l: number }): {
  r: number;
  g: number;
  b: number;
} {
  const hh = ((h % 360) + 360) % 360;
  const ss = Math.min(100, Math.max(0, s)) / 100;
  const ll = Math.min(100, Math.max(0, l)) / 100;

  const c = (1 - Math.abs(2 * ll - 1)) * ss;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = ll - c / 2;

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
 * Форматирует hex в строку `hsl(h, s%, l%)` с целыми компонентами
 * (для тултипов). Невалидный hex даёт пустую строку.
 * @param hex строка `#rgb`/`#rrggbb`
 * @returns `hsl(132, 52%, 40%)` либо ''
 */
export function formatHsl(hex: string): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return '';
  const { h, s, l } = rgbToHsl(rgb);
  return `hsl(${Math.round(h)}, ${Math.round(s)}%, ${Math.round(l)}%)`;
}

/* ---------- LCH (CIELAB D50, CSS Color 4 lch()) ---------- */

/** Матрица lin sRGB → XYZ, D65 (CSS Color 4). */
const MATRIX_RGB_TO_XYZ_D65: ReadonlyArray<readonly number[]> = [
  [0.412390799265959, 0.357584339383877, 0.180480788401834],
  [0.212639005871510, 0.715168678767755, 0.072192315360733],
  [0.019330818715591, 0.119194779794625, 0.950532152249660],
];

/** Матрица XYZ D65 → lin sRGB (CSS Color 4). */
const MATRIX_XYZ_TO_RGB_D65: ReadonlyArray<readonly number[]> = [
  [3.240969941904521, -1.537383177570094, -0.498610760293003],
  [-0.969243636280879, 1.875967501507720, 0.041555057407175],
  [0.055630079696993, -0.203976958888976, 1.056971514242878],
];

/** Брэдфорд D65 → D50 (CSS Color 4): лабораторные lch/lab живут с D50. */
const MATRIX_BRADFORD_D65_TO_D50: ReadonlyArray<readonly number[]> = [
  [1.047929797633098, 0.022946789513114, -0.050192266379987],
  [0.029627807535464, 0.990434426942689, -0.017073799185518],
  [-0.009243055990559, 0.015055144553321, 0.751874285547665],
];

/** Брэдфорд D50 → D65 — точная обратная к D65→D50. */
const MATRIX_BRADFORD_D50_TO_D65: ReadonlyArray<readonly number[]> = [
  [0.955473415458641, -0.023098373599004, 0.063259244410400],
  [-0.028369707652968, 1.009995396522450, 0.021041441314034],
  [0.012314032417643, -0.020507585576051, 1.330365921570010],
];

/** Опорная точка белого D50 (CSS Color 4), масштаб 0..1. */
const D50_WHITE: readonly number[] = [
  0.3457 / 0.3585,
  1.0,
  (1.0 - 0.3457 - 0.3585) / 0.3585,
];

/** Умножает матрицу 3×3 на вектор-столбец. */
function multiplyMatrix(
  m: ReadonlyArray<readonly number[]>,
  v: readonly number[],
): [number, number, number] {
  return [
    m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2],
    m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2],
    m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2],
  ];
}

/** Линейный канал sRGB: гамма-функция CSS (порог 0.04045). */
function srgbToLinear(channel: number): number {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

/** Обратная гамма: линейный канал sRGB → 0..255. */
function linearToSrgb(channel: number): number {
  const c = channel <= 0.0031308 ? channel * 12.92 : 1.055 * Math.pow(channel, 1 / 2.4) - 0.055;
  return Math.round(Math.min(1, Math.max(0, c)) * 255);
}

/** Порог CIELAB (CSS Color 4): f(t) = t^(1/3) выше ε, иначе линейный кусок. */
const LAB_EPSILON = 216 / 24389;
/** Наклон линейного куска f(t) ниже ε. */
const LAB_KAPPA = 24389 / 27;

/** f(t) прямой ветки CIELAB. */
function labForward(t: number): number {
  return t > LAB_EPSILON ? Math.cbrt(t) : (LAB_KAPPA * t + 16) / 116;
}

/** f⁻¹(t) обратной ветки CIELAB. */
function labInverse(t: number): number {
  const t3 = t * t * t;
  return t3 > LAB_EPSILON ? t3 : (116 * t - 16) / LAB_KAPPA;
}

/**
 * Переводит RGB в LCH (CIELAB с D50, как CSS lch()): l 0..100,
 * c 0..~150, h 0..360. Путь: lin sRGB → XYZ D65 → Брэдфорд →
 * D50 → Lab → полярные координаты.
 * @param rgb каналы 0..255 (клампятся)
 * @returns { l, c, h }
 */
export function rgbToLch(rgb: { r: number; g: number; b: number }): {
  l: number;
  c: number;
  h: number;
} {
  const linear: readonly number[] = [
    srgbToLinear(clampChannel(rgb.r)),
    srgbToLinear(clampChannel(rgb.g)),
    srgbToLinear(clampChannel(rgb.b)),
  ];
  const xyzD65 = multiplyMatrix(MATRIX_RGB_TO_XYZ_D65, linear);
  const xyzD50 = multiplyMatrix(MATRIX_BRADFORD_D65_TO_D50, xyzD65);

  const fx = labForward(xyzD50[0] / D50_WHITE[0]);
  const fy = labForward(xyzD50[1] / D50_WHITE[1]);
  const fz = labForward(xyzD50[2] / D50_WHITE[2]);

  // L = 116·fy − 16; a/b — стандартные разности
  const L = 116 * fy - 16;
  const a = 500 * (fx - fy);
  const bb = 200 * (fy - fz);

  const c = Math.sqrt(a * a + bb * bb);
  let h = 0;
  if (c > 1e-6) {
    h = (Math.atan2(bb, a) * 180) / Math.PI;
    if (h < 0) h += 360;
  }
  return { l: L, c, h };
}

/**
 * Переводит LCH в RGB: полярные → Lab → XYZ D50 → Брэдфорд →
 * D65 → lin sRGB. Вне гамыта sRGB каналы клампятся в 0..255
 * (ближайший sRGB, как того требует хранение hex).
 * @param lch l 0..100 (клампится), c ≥ 0, h в градусах
 * @returns каналы r/g/b 0..255
 */
export function lchToRgb(lch: { l: number; c: number; h: number }): {
  r: number;
  g: number;
  b: number;
} {
  const L = Math.min(100, Math.max(0, lch.l));
  const C = Math.max(0, lch.c);
  const hh = ((lch.h % 360) + 360) % 360;

  const radians = (hh * Math.PI) / 180;
  const a = C * Math.cos(radians);
  const bb = C * Math.sin(radians);

  const fy = (L + 16) / 116;
  const fx = fy + a / 500;
  const fz = fy - bb / 200;

  const xyzD50: readonly number[] = [
    labInverse(fx) * D50_WHITE[0],
    labInverse(fy) * D50_WHITE[1],
    labInverse(fz) * D50_WHITE[2],
  ];
  const xyzD65 = multiplyMatrix(MATRIX_BRADFORD_D50_TO_D65, xyzD50);
  const linear = multiplyMatrix(MATRIX_XYZ_TO_RGB_D65, xyzD65);

  return {
    r: linearToSrgb(linear[0]),
    g: linearToSrgb(linear[1]),
    b: linearToSrgb(linear[2]),
  };
}

/**
 * Форматирует hex в строку `lch(l% c h)` с округлением до 2 знаков
 * (для тултипов). Невалидный hex даёт пустую строку.
 * @param hex строка `#rgb`/`#rrggbb`
 * @returns `lch(62.28% 70.52 148.24)` либо ''
 */
export function formatLch(hex: string): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return '';
  const { l, c, h } = rgbToLch(rgb);
  return `lch(${round2(l)}% ${round2(c)} ${round2(h)})`;
}

/* ---------- OKLCH (Oklab D65, CSS Color 4 oklch()) ---------- */

/** Первая матрица Оклаба: lin sRGB → LMS. */
const OKLAB_RGB_TO_LMS: ReadonlyArray<readonly number[]> = [
  [0.4122214708, 0.5363325363, 0.0514459929],
  [0.2119034982, 0.6806995451, 0.1073969566],
  [0.0883024619, 0.2817188376, 0.6299787005],
];

/** Вторая матрица Оклаба: кубические корни LMS → Lab. */
const OKLAB_LMS_TO_LAB: ReadonlyArray<readonly number[]> = [
  [0.2104542553, 0.793617785, -0.0040720468],
  [1.9779984951, -2.428592205, 0.4505937099],
  [0.0259040371, 0.7827717662, -0.808675766],
];

/** Обратная вторая матрица: Oklab → (не кубированные) LMS. */
const OKLAB_LAB_TO_LMS: ReadonlyArray<readonly number[]> = [
  [1, 0.3963377774, 0.2158037573],
  [1, -0.1055613458, -0.0638541728],
  [1, -0.0894841775, -1.291485548],
];

/** Обратная первая матрица: LMS → lin sRGB. */
const OKLAB_LMS_TO_RGB: ReadonlyArray<readonly number[]> = [
  [4.0767416621, -3.3077115913, 0.2309699292],
  [-1.2684380046, 2.6097574011, -0.3413193965],
  [-0.0041960863, -0.7034186147, 1.707614701],
];

/**
 * Переводит RGB в OKLCH (Oklab Б. Оттосона, D65): l 0..1,
 * c 0..~0.4, h 0..360.
 * @param rgb каналы 0..255 (клампятся)
 * @returns { l, c, h }
 */
export function rgbToOklch(rgb: { r: number; g: number; b: number }): {
  l: number;
  c: number;
  h: number;
} {
  const linear: readonly number[] = [
    srgbToLinear(clampChannel(rgb.r)),
    srgbToLinear(clampChannel(rgb.g)),
    srgbToLinear(clampChannel(rgb.b)),
  ];
  const lms = multiplyMatrix(OKLAB_RGB_TO_LMS, linear);
  const lmsRoots: readonly number[] = [Math.cbrt(lms[0]), Math.cbrt(lms[1]), Math.cbrt(lms[2])];
  const lab = multiplyMatrix(OKLAB_LMS_TO_LAB, lmsRoots);

  const c = Math.sqrt(lab[1] * lab[1] + lab[2] * lab[2]);
  let h = 0;
  if (c > 1e-6) {
    h = (Math.atan2(lab[2], lab[1]) * 180) / Math.PI;
    if (h < 0) h += 360;
  }
  return { l: lab[0], c, h };
}

/**
 * Переводит OKLCH в RGB: Oklab → LMS → lin sRGB. Вне гамыта
 * sRGB каналы клампятся в 0..255.
 * @param oklch l 0..1 (клампится), c ≥ 0, h в градусах
 * @returns каналы r/g/b 0..255
 */
export function oklchToRgb(oklch: { l: number; c: number; h: number }): {
  r: number;
  g: number;
  b: number;
} {
  const L = Math.min(1, Math.max(0, oklch.l));
  const C = Math.max(0, oklch.c);
  const hh = ((oklch.h % 360) + 360) % 360;

  const radians = (hh * Math.PI) / 180;
  const a = C * Math.cos(radians);
  const bb = C * Math.sin(radians);

  const lab: readonly number[] = [L, a, bb];
  const lmsRoots = multiplyMatrix(OKLAB_LAB_TO_LMS, lab);
  const lms: readonly number[] = [
    Math.max(0, lmsRoots[0]) ** 3,
    Math.max(0, lmsRoots[1]) ** 3,
    Math.max(0, lmsRoots[2]) ** 3,
  ];
  const linear = multiplyMatrix(OKLAB_LMS_TO_RGB, lms);

  return {
    r: linearToSrgb(linear[0]),
    g: linearToSrgb(linear[1]),
    b: linearToSrgb(linear[2]),
  };
}

/**
 * Форматирует hex в строку `oklch(l% c h)` — светлота в процентах,
 * хрома/оттенок с 3/1 знаками (для тултипов).
 * @param hex строка `#rgb`/`#rrggbb`
 * @returns `oklch(68.7% 0.148 150)` либо ''
 */
export function formatOklch(hex: string): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return '';
  const { l, c, h } = rgbToOklch(rgb);
  return `oklch(${(Math.round(l * 1000) / 10).toFixed(1)}% ${c.toFixed(3)} ${Math.round(h)})`;
}

/** Округление до 2 знаков (для formatLch). */
function round2(value: number): number {
  return Math.round(value * 100) / 100;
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
