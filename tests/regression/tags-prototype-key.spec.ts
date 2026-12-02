// ============================================================
// [START: Регрессия контрпримера из фаззинга]
// Минимальный воспроизводитель находки глубокого прогона
// (seed 1337, итерация 313): тег с именем «toString» без
// сохранённого override возвращал функцию Object.prototype
// вместо цвета — resolveTagColor читал унаследованное свойство.
// Полное решение — ERR-017 в errors.md.
// ============================================================
import { describe, expect, it } from 'vitest';
import { pickDefaultTagColor, resolveTagColor } from '../../src/lib/tags';
import { TAG_COLORS, type TagColorValue } from '../../src/types';

describe('Regression: ERR-017 — тег с именем члена Object.prototype', () => {
  it('«toString» без override даёт дефолтный цвет, а не прототипную функцию', () => {
    const color = resolveTagColor('toString', {});
    expect(TAG_COLORS).toContain(color);
    expect(color).toEqual(pickDefaultTagColor('toString'));
    expect(typeof color).not.toBe('function');
  });

  it('все прототипные имена тегов читаются как «нет override»', () => {
    for (const tag of ['constructor', 'valueOf', 'hasOwnProperty', '__proto__']) {
      const color = resolveTagColor(tag, {});
      expect(TAG_COLORS).toContain(color);
    }
  });

  it('явный override для «toString» по-прежнему выигрывает', () => {
    // Собираем карту поэлементно: литерал { toString: ... } конфликтует
    // с известным TS-членом Object.toString и расширяет тип до string
    const overrides: Record<string, TagColorValue> = {};
    overrides['toString'] = '#a1b2c3';
    expect(resolveTagColor('toString', overrides)).toBe('#a1b2c3');
  });
});
// ============================================================
// [END: Регрессия контрпримера из фаззинга]
// ============================================================
