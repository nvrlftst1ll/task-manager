// ============================================================
// [START: Fuzz-тесты цветовых преобразований]
// Property-based тесты конвертаций HEX/RGB/HSV из src/lib/color.ts
// (пикер цвета задач, теги и цветовые профили). Свойства:
// round-trip (hex↔rgb↔hsv), инварианты каналов и канонической
// формы, no-throw на произвольных строках.
// ============================================================
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  clampChannel,
  formatRgb,
  hexToRgb,
  hsvToRgb,
  normalizeHexColor,
  parseColorText,
  rgbToHex,
  rgbToHsv,
} from '../../src/lib/color';

/** Целочисленный канал RGB. */
const arbitraryChannel = fc.integer({ min: 0, max: 255 });

/** Произвольная строка — включая пустые, юникод и управляющие. */
const arbitraryString = fc.string({ minLength: 0, maxLength: 64 });

describe('Fuzz: color', () => {
  it('round-trip rgb→hex→rgb возвращает те же каналы', () => {
    fc.assert(
      fc.property(arbitraryChannel, arbitraryChannel, arbitraryChannel, (r, g, b) => {
        const rgb = hexToRgb(rgbToHex(r, g, b));
        expect(rgb).toEqual({ r, g, b });
      }),
    );
  });

  it('round-trip rgb→hsv→rgb сходится с точностью до округления (±1 на канал)', () => {
    fc.assert(
      fc.property(arbitraryChannel, arbitraryChannel, arbitraryChannel, (r, g, b) => {
        const back = hsvToRgb(rgbToHsv({ r, g, b }));
        expect(Math.abs(back.r - r)).toBeLessThanOrEqual(1);
        expect(Math.abs(back.g - g)).toBeLessThanOrEqual(1);
        expect(Math.abs(back.b - b)).toBeLessThanOrEqual(1);
      }),
    );
  });

  it('инвариант: clampChannel всегда даёт целое 0..255 (NaN → 0)', () => {
    fc.assert(
      fc.property(fc.oneof(fc.double({ noNaN: false }), fc.integer(), fc.constant(NaN)), (v) => {
        const clamped = clampChannel(v);
        expect(clamped).toBeGreaterThanOrEqual(0);
        expect(clamped).toBeLessThanOrEqual(255);
        expect(Number.isInteger(clamped)).toBe(true);
      }),
    );
  });

  it('инвариант: normalizeHexColor даёт null или канонический #rrggbb (идемпотентно)', () => {
    fc.assert(
      fc.property(arbitraryString, (value) => {
        const normalized = normalizeHexColor(value);
        if (normalized === null) return;
        expect(normalized).toMatch(/^#[0-9a-f]{6}$/);
        // Повторная нормализация уже канонического значения — no-op
        expect(normalizeHexColor(normalized)).toBe(normalized);
      }),
    );
  });

  it('инвариант: parseColorText даёт null или канонический #rrggbb', () => {
    fc.assert(
      fc.property(arbitraryString, (text) => {
        const parsed = parseColorText(text);
        if (parsed === null) return;
        expect(parsed).toMatch(/^#[0-9a-f]{6}$/);
      }),
    );
  });

  it('round-trip rgb-текст из formatRgb разбирается parseColorText обратно в тот же hex', () => {
    fc.assert(
      fc.property(arbitraryChannel, arbitraryChannel, arbitraryChannel, (r, g, b) => {
        const hex = rgbToHex(r, g, b);
        expect(parseColorText(formatRgb(hex))).toBe(hex);
      }),
    );
  });

  it('no-throw: все конвертации не падают на произвольных строках', () => {
    fc.assert(
      fc.property(arbitraryString, (value) => {
        expect(() => {
          const hex = normalizeHexColor(value);
          if (hex !== null) {
            formatRgb(hex);
            hexToRgb(hex);
          }
          parseColorText(value);
        }).not.toThrow();
      }),
    );
  });
});
// ============================================================
// [END: Fuzz-тесты цветовых преобразований]
// ============================================================
