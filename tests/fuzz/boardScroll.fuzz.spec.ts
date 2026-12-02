// ============================================================
// [START: Fuzz-тесты логики прокрутки доски]
// Property-based тесты чистых предикатов из src/lib/boardScroll.ts
// (перенаправление колеса мыши с задач на горизонтальную
// прокрутку столбцов). Свойства: инварианты краёв, отсутствие
// переполнения и точная семантика суммирования дельт.
// ============================================================
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  canScrollHorizontally,
  canScrollVertically,
  horizontalDeltaFrom,
  type ScrollBox,
  type ScrollStrip,
} from '../../src/lib/boardScroll';

/** Произвольная вертикальная дельта колеса. */
const arbitraryDelta = fc.integer({ min: -2000, max: 2000 });

/** Произвольный скролл-бокс с неотрицательными полями. */
const arbitraryBox = fc
  .record({
    scrollTop: fc.nat({ max: 10000 }),
    scrollHeight: fc.nat({ max: 10000 }),
    clientHeight: fc.nat({ max: 10000 }),
  })
  .map((box): ScrollBox => box);

/** Произвольная горизонтальная лента. */
const arbitraryStrip = fc
  .record({
    scrollLeft: fc.nat({ max: 10000 }),
    scrollWidth: fc.nat({ max: 10000 }),
    clientWidth: fc.nat({ max: 10000 }),
  })
  .map((strip): ScrollStrip => strip);

describe('Fuzz: boardScroll', () => {
  it('инвариант: без переполнения по вертикали колесо всегда уходит доске', () => {
    fc.assert(
      fc.property(arbitraryBox, arbitraryDelta, (box, delta) => {
        const fits: ScrollBox = { ...box, scrollHeight: box.clientHeight };
        expect(canScrollVertically(fits, delta)).toBe(false);
      }),
    );
  });

  it('инвариант: нулевая дельта никогда не прокручивается', () => {
    fc.assert(
      fc.property(arbitraryBox, (box) => {
        expect(canScrollVertically(box, 0)).toBe(false);
      }),
    );
    fc.assert(
      fc.property(arbitraryStrip, (strip) => {
        expect(canScrollHorizontally(strip, 0)).toBe(false);
      }),
    );
  });

  it('инвариант: упёршись в верхний край, вверх больше не скроллим', () => {
    fc.assert(
      fc.property(arbitraryBox, fc.nat({ max: 5000 }), (box, overflow) => {
        const atTop: ScrollBox = {
          scrollTop: 0,
          scrollHeight: box.clientHeight + overflow,
          clientHeight: box.clientHeight,
        };
        expect(canScrollVertically(atTop, -100)).toBe(false);
      }),
    );
  });

  it('инвариант: у нижнего края некуда скроллить вниз', () => {
    fc.assert(
      fc.property(fc.nat({ max: 5000 }), fc.nat({ max: 5000 }), (client, overflow) => {
        const atBottom: ScrollBox = {
          scrollTop: overflow,
          scrollHeight: client + overflow,
          clientHeight: client,
        };
        expect(canScrollVertically(atBottom, 100)).toBe(false);
      }),
    );
  });

  it('инвариант: ответ предиката симметричен относительно знака у краёв ленты', () => {
    fc.assert(
      fc.property(arbitraryStrip, arbitraryDelta, (strip, delta) => {
        const overflow = strip.scrollWidth - strip.clientWidth;
        // Доска помещается без скролла — горизонталь недоступна в обе стороны
        if (overflow <= 0) {
          expect(canScrollHorizontally(strip, delta)).toBe(false);
          return;
        }
        // У левого края недоступно только движение влево
        const atLeft = { ...strip, scrollLeft: 0 };
        expect(canScrollHorizontally(atLeft, -Math.abs(delta))).toBe(false);
        // У правого края недоступно только движение вправо
        const atRight = { ...strip, scrollLeft: overflow };
        expect(canScrollHorizontally(atRight, Math.abs(delta))).toBe(false);
      }),
    );
  });

  it('инвариант: горизонтальная дельта — точная сумма составляющих колеса', () => {
    fc.assert(
      fc.property(arbitraryDelta, arbitraryDelta, (deltaY, deltaX) => {
        expect(horizontalDeltaFrom(deltaY, deltaX)).toBe(deltaY + deltaX);
      }),
    );
  });

  it('инвариант: ненулевая дельта внутри переполнения всегда прокручиваема', () => {
    fc.assert(
      fc.property(
        fc.nat({ max: 5000 }),
        // fc.nat не поддерживает min — используется integer с нижней границей
        fc.integer({ min: 2, max: 5000 }),
        arbitraryDelta,
        (client, overflow, delta) => {
          // Позиция overflow-1 строго между краями (верх: 0, низ: overflow)
          const inside: ScrollBox = {
            scrollTop: overflow - 1,
            scrollHeight: client + overflow,
            clientHeight: client,
          };
          // Внутри переполнения обе стороны достижимы при любом направлении
          expect(canScrollVertically(inside, delta)).toBe(delta !== 0);
        },
      ),
    );
  });
});
// ============================================================
// [END: Fuzz-тесты логики прокрутки доски]
// ============================================================
