// ============================================================
// [START: Unit-тесты чистой логики цветов (HEX/RGB/HSV)]
// Нормализация hex (#rgb/#rrggbb, регистр, без решётки), разбор
// текста поля HEX (включая rgb(...)), round-trip'ы hex↔rgb↔hsv
// с допуском ±1, кламп каналов, NAMED_COLOR_HEX (соответствие
// палитре TAG_COLORS и точные значения global.css) и guards
// значений цвета тега/столбца.
// ============================================================
import { describe, expect, it } from 'vitest';
import {
  NAMED_COLOR_HEX,
  clampChannel,
  formatRgb,
  hexToRgb,
  hsvToRgb,
  isCustomColor,
  isValidColumnColorValue,
  isValidTagColorValue,
  normalizeHexColor,
  parseColorText,
  rgbToHex,
  rgbToHsv,
} from '../../src/lib/color';
import { COLUMN_COLORS, TAG_COLORS } from '../../src/types';

describe('normalizeHexColor — нормализация hex', () => {
  it.each([
    ['#059669', '#059669'],
    ['#ABCDEF', '#abcdef'],
    ['#abc', '#aabbcc'],
    ['abc', '#aabbcc'],
    ['AABBCC', '#aabbcc'],
    ['  #34A853  ', '#34a853'],
  ])('%s → %s', (input, expected) => {
    expect(normalizeHexColor(input)).toBe(expected);
  });

  it.each([
    ['мусор'],
    ['#GGG'],
    ['#abcd'],
    ['#aabbccdd'],
    [''],
    ['#'],
    ['rgb(52, 168, 83)'],
    ['#0596 69'],
  ])('%s → null (включая rgb()-синтаксис)', (input) => {
    expect(normalizeHexColor(input)).toBeNull();
  });
});

describe('parseColorText — разбор текста поля HEX', () => {
  it('принимает всё, что умеет normalizeHexColor', () => {
    expect(parseColorText('#abc')).toBe('#aabbcc');
    expect(parseColorText('34a853')).toBe('#34a853');
    expect(parseColorText('#34A853')).toBe('#34a853');
  });

  it.each([
    ['rgb(52, 168, 83)', '#34a853'],
    ['rgb(52 168 83)', '#34a853'],
    ['RGB(52, 168, 83)', '#34a853'],
    ['rgb( 52 , 168 , 83 )', '#34a853'],
    ['rgb(0,0,0)', '#000000'],
    ['rgb(255, 255, 255)', '#ffffff'],
    ['rgb(  52   168   83  )', '#34a853'],
  ])('%s → %s', (input, expected) => {
    expect(parseColorText(input)).toBe(expected);
  });

  it.each([
    ['rgb(256, 0, 0)'],
    ['rgb(-1, 0, 0)'],
    ['rgb(52, 168)'],
    ['rgb(52, 168, 83, 1)'],
    ['rgb()'],
    ['rgb(52, 168, 8a)'],
    ['#GGG'],
    ['мусор'],
    [''],
  ])('%s → null', (input) => {
    expect(parseColorText(input)).toBeNull();
  });
});

describe('hexToRgb / rgbToHex', () => {
  it('разбирает канонический и сокращённый hex', () => {
    expect(hexToRgb('#34a853')).toEqual({ r: 52, g: 168, b: 83 });
    expect(hexToRgb('#abc')).toEqual({ r: 170, g: 187, b: 204 });
    expect(hexToRgb('#000000')).toEqual({ r: 0, g: 0, b: 0 });
    expect(hexToRgb('#ffffff')).toEqual({ r: 255, g: 255, b: 255 });
  });

  it('невалидный hex → null', () => {
    expect(hexToRgb('#GGG')).toBeNull();
    expect(hexToRgb('не-цвет')).toBeNull();
  });

  it('собирает hex в нижнем регистре с ведущими нулями', () => {
    expect(rgbToHex(52, 168, 83)).toBe('#34a853');
    expect(rgbToHex(0, 0, 0)).toBe('#000000');
  });

  it('каналы клампятся в 0..255', () => {
    expect(rgbToHex(300, -5, 83)).toBe('#ff0053');
  });

  it('round-trip: hexToRgb(rgbToHex(r, g, b)) возвращает те же каналы', () => {
    const samples: Array<[number, number, number]> = [
      [0, 0, 0],
      [255, 255, 255],
      [52, 168, 83],
      [226, 232, 240],
      [217, 119, 6],
      [1, 2, 3],
      [254, 127, 128],
    ];
    for (const [r, g, b] of samples) {
      expect(hexToRgb(rgbToHex(r, g, b))).toEqual({ r, g, b });
    }
  });
});

describe('clampChannel — кламп канала', () => {
  it.each([
    [-5, 0],
    [0, 0],
    [255, 255],
    [300, 255],
    [127.4, 127],
    [127.5, 128],
    [52.9, 53],
  ])('%s → %s', (input, expected) => {
    expect(clampChannel(input)).toBe(expected);
  });

  it('NaN подстраховочно даёт 0', () => {
    expect(clampChannel(Number.NaN)).toBe(0);
  });
});

describe('rgbToHsv / hsvToRgb — конверсии', () => {
  it('опорные точки: чистые цвета и ахроматика', () => {
    expect(rgbToHsv({ r: 255, g: 0, b: 0 })).toEqual({ h: 0, s: 1, v: 1 });
    expect(rgbToHsv({ r: 0, g: 255, b: 0 })).toEqual({ h: 120, s: 1, v: 1 });
    expect(rgbToHsv({ r: 0, g: 0, b: 255 })).toEqual({ h: 240, s: 1, v: 1 });
    expect(rgbToHsv({ r: 0, g: 0, b: 0 })).toEqual({ h: 0, s: 0, v: 0 });
    expect(rgbToHsv({ r: 255, g: 255, b: 255 })).toEqual({ h: 0, s: 0, v: 1 });
  });

  it('hsvToRgb даёт целые каналы 0..255 и заворачивает оттенок', () => {
    expect(hsvToRgb({ h: 0, s: 1, v: 1 })).toEqual({ r: 255, g: 0, b: 0 });
    expect(hsvToRgb({ h: 120, s: 1, v: 1 })).toEqual({ r: 0, g: 255, b: 0 });
    expect(hsvToRgb({ h: 360, s: 1, v: 1 })).toEqual({ r: 255, g: 0, b: 0 });
    const gray = hsvToRgb({ h: 0, s: 0, v: 0.5 });
    expect(gray.r).toBeCloseTo(128, 0);
    expect(gray).toEqual({ r: gray.g, g: gray.g, b: gray.g });
  });

  it('round-trip hsvToRgb(rgbToHsv(x)) ≈ x с допуском ±1 на канал', () => {
    const samples: Array<[number, number, number]> = [
      [0, 0, 0],
      [255, 255, 255],
      [128, 128, 128],
      [255, 0, 0],
      [0, 255, 0],
      [0, 0, 255],
      [52, 168, 83],
      [225, 29, 72],
      [13, 148, 136],
      [100, 116, 139],
      [234, 88, 12],
      [124, 58, 237],
      [219, 39, 119],
      [1, 254, 130],
      [200, 50, 250],
    ];
    for (const [r, g, b] of samples) {
      const back = hsvToRgb(rgbToHsv({ r, g, b }));
      expect(Math.abs(back.r - r)).toBeLessThanOrEqual(1);
      expect(Math.abs(back.g - g)).toBeLessThanOrEqual(1);
      expect(Math.abs(back.b - b)).toBeLessThanOrEqual(1);
    }
  });
});

describe('formatRgb — человекочитаемая строка', () => {
  it('форматирует hex в rgb(r, g, b)', () => {
    expect(formatRgb('#34a853')).toBe('rgb(52, 168, 83)');
    expect(formatRgb('#000000')).toBe('rgb(0, 0, 0)');
  });

  it('невалидный hex даёт пустую строку', () => {
    expect(formatRgb('#GGG')).toBe('');
  });
});

describe('NAMED_COLOR_HEX — hex-эквиваленты пресетов', () => {
  it('покрывает ВСЕ цвета TAG_COLORS без пропусков', () => {
    expect(Object.keys(NAMED_COLOR_HEX).length).toBe(TAG_COLORS.length);
    for (const color of TAG_COLORS) {
      expect(NAMED_COLOR_HEX[color], `нет hex для ${color}`).toBeTruthy();
    }
  });

  it('каждое значение — канонический #rrggbb', () => {
    for (const hex of Object.values(NAMED_COLOR_HEX)) {
      expect(hex).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it('точные значения совпадают с --tag-*-dot в global.css', () => {
    expect(NAMED_COLOR_HEX).toEqual({
      emerald: '#059669',
      amber: '#d97706',
      rose: '#e11d48',
      teal: '#0d9488',
      slate: '#64748b',
      orange: '#ea580c',
      purple: '#7c3aed',
      pink: '#db2777',
    });
  });

  it('цвета столбцов входят в карту (COLUMN_COLORS ⊂ TAG_COLORS)', () => {
    for (const color of COLUMN_COLORS) {
      expect(NAMED_COLOR_HEX[color]).toBeTruthy();
    }
  });
});

describe('isCustomColor — признак кастомного значения', () => {
  it('true только для значений с решёткой', () => {
    expect(isCustomColor('#abc')).toBe(true);
    expect(isCustomColor('#34a853')).toBe(true);
  });

  it('false для именованных и мусорных строк', () => {
    expect(isCustomColor('emerald')).toBe(false);
    expect(isCustomColor('')).toBe(false);
  });
});

describe('isValidTagColorValue / isValidColumnColorValue — guards', () => {
  it('тег: именованный пресет или нормализуемый hex', () => {
    for (const color of TAG_COLORS) {
      expect(isValidTagColorValue(color)).toBe(true);
    }
    expect(isValidTagColorValue('#abc')).toBe(true);
    expect(isValidTagColorValue('#34A853')).toBe(true);
    expect(isValidTagColorValue('34a853')).toBe(true);
  });

  it('тег: мусор и rgb()-строки не проходят', () => {
    expect(isValidTagColorValue('indigo')).toBe(false);
    expect(isValidTagColorValue('#GGG')).toBe(false);
    expect(isValidTagColorValue('rgb(1, 2, 3)')).toBe(false);
    expect(isValidTagColorValue(42)).toBe(false);
    expect(isValidTagColorValue(null)).toBe(false);
    expect(isValidTagColorValue(undefined)).toBe(false);
  });

  it('столбец: 5 пресетов; теговые расширения НЕ проходят', () => {
    for (const color of COLUMN_COLORS) {
      expect(isValidColumnColorValue(color)).toBe(true);
    }
    expect(isValidColumnColorValue('orange')).toBe(false);
    expect(isValidColumnColorValue('purple')).toBe(false);
    expect(isValidColumnColorValue('pink')).toBe(false);
  });

  it('столбец: hex валиден, мусор — нет', () => {
    expect(isValidColumnColorValue('#a1b2c3')).toBe(true);
    expect(isValidColumnColorValue('a1b2c3')).toBe(true);
    expect(isValidColumnColorValue('indigo')).toBe(false);
    expect(isValidColumnColorValue(7)).toBe(false);
  });
});
// ============================================================
// [END: Unit-тесты чистой логики цветов (HEX/RGB/HSV)]
// ============================================================
