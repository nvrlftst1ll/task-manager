// ============================================================
// [START: Fuzz-тесты цветов тегов]
// Property-based тесты детерминированного дефолта тегов из
// src/lib/tags.ts. Свойства: результат всегда из палитры,
// детерминированность (один тег — один цвет) и приоритет
// явного override владельца.
// ============================================================
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { TAG_COLORS, pickDefaultTagColor, resolveTagColor } from '../../src/lib/tags';
import type { TagColorValue } from '../../src/types';

/** Произвольный тег — включая пустой, юникод и длинные строки. */
const arbitraryTag = fc.string({ minLength: 0, maxLength: 48 });

describe('Fuzz: tags', () => {
  it('инвариант: дефолтный цвет тега всегда из палитры TAG_COLORS', () => {
    fc.assert(
      fc.property(arbitraryTag, (tag) => {
        expect(TAG_COLORS).toContain(pickDefaultTagColor(tag));
      }),
    );
  });

  it('инвариант: дефолт детерминирован — один тег даёт один цвет', () => {
    fc.assert(
      fc.property(arbitraryTag, (tag) => {
        expect(pickDefaultTagColor(tag)).toEqual(pickDefaultTagColor(tag));
        // Та же строка через concat-эквивалент — значение то же
        expect(pickDefaultTagColor(`${tag}`)).toEqual(pickDefaultTagColor(tag));
      }),
    );
  });

  it('инвариант: resolveTagColor отдаёт override владельца, если он задан', () => {
    const arbitraryOverride = fc.constantFrom<TagColorValue>('#a1b2c3', '#ff0000', '#0f0');
    fc.assert(
      fc.property(arbitraryTag, arbitraryOverride, (tag, override) => {
        // Типизированная сборка через defineProperty: присваивание
        // `overrides[tag] = override` для имени «__proto__» НЕ создаёт
        // собственное свойство (срабатывает setter прототипа, значение-
        // примитив молча отбрасывается) — фикстура врала «override
        // задан», а продукт честно видел hasOwnProperty=false и падал
        // в дефолт (находка глубокого фаззинга seed 1337, ERR-034).
        // defineProperty создаёт настоящий own-ключ для ЛЮБОГО имени
        const overrides: Record<string, TagColorValue> = {};
        Object.defineProperty(overrides, tag, {
          value: override,
          enumerable: true,
          writable: true,
          configurable: true,
        });
        expect(resolveTagColor(tag, overrides)).toBe(override);
      }),
    );
  });

  it('инвариант: без override используется дефолтный цвет', () => {
    fc.assert(
      fc.property(arbitraryTag, (tag) => {
        expect(resolveTagColor(tag, {})).toEqual(pickDefaultTagColor(tag));
      }),
    );
  });
});
// ============================================================
// [END: Fuzz-тесты цветов тегов]
// ============================================================
