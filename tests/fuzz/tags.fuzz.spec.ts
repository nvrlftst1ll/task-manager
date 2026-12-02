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
        // Типизированная сборка поэлементно: computed-литерал расширяет
        // значение до string и не проходит Record<string, TagColorValue>
        const overrides: Record<string, TagColorValue> = {};
        overrides[tag] = override;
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
