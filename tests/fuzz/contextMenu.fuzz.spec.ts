// ============================================================
// [START: Fuzz-тесты контекстного меню (v1.33.0, v1.38.0)]
// Property-based тесты из src/lib/contextMenu.ts: для любых
// валидных вьюпорта/курсора/размеров меню позиция держит меню
// внутри вьюпорта с отступом (когда меню помещается) и не уходит
// в отрицательные координаты (когда не помещается — верхний левый
// угол). Плюс round-trip: меню у левого верхнего края не сдвигается.
// v1.38.0: приоритет текстового выделения shouldPreferTextMenu —
// «пустое» (пробельное) выделение никогда не крадёт правый клик,
// true требует ОБА условия, trim не обнуляет значимый текст.
// ============================================================
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  CONTEXT_MENU_VIEWPORT_MARGIN,
  placeContextMenu,
  shouldPreferTextMenu,
} from '../../src/lib/contextMenu';

/** Валидный вьюпорт: 200×150 … 4000×3000 (как реальные окна). */
const arbitraryViewport = fc
  .integer({ min: 200, max: 4000 })
  .chain((width) => fc.integer({ min: 150, max: 3000 }).map((height) => ({ width, height })));

/** Точка курсора внутри вьюпорта (и на границы). */
const arbitraryCursor = fc.record({
  x: fc.integer({ min: -50, max: 4050 }),
  y: fc.integer({ min: -50, max: 3050 }),
});

/** Размеры меню: 0 … 600 (пустое … составное с пикером). */
const arbitrarySize = fc.record({
  width: fc.integer({ min: 0, max: 600 }),
  height: fc.integer({ min: 0, max: 600 }),
});

describe('placeContextMenu — свойства', () => {
  it('меню, помещающееся в вьюпорт, остаётся внутри с отступом', () => {
    fc.assert(
      fc.property(
        arbitraryViewport,
        arbitraryCursor,
        arbitrarySize,
        fc.integer({ min: 0, max: 10 }),
        (viewport, cursor, size, marginSlack) => {
          // курсор приводим внутрь вьюпорта
          const x = Math.min(Math.max(cursor.x, 0), viewport.width);
          const y = Math.min(Math.max(cursor.y, 0), viewport.height);
          // меню заведомо помещается: ужимаем до свободного места
          const width = Math.min(
            size.width,
            viewport.width - 2 * CONTEXT_MENU_VIEWPORT_MARGIN - marginSlack,
          );
          const height = Math.min(
            size.height,
            viewport.height - 2 * CONTEXT_MENU_VIEWPORT_MARGIN - marginSlack,
          );
          const { left, top } = placeContextMenu(
            x,
            y,
            width,
            height,
            viewport.width,
            viewport.height,
          );
          expect(left).toBeGreaterThanOrEqual(CONTEXT_MENU_VIEWPORT_MARGIN);
          expect(top).toBeGreaterThanOrEqual(CONTEXT_MENU_VIEWPORT_MARGIN);
          expect(left + width).toBeLessThanOrEqual(viewport.width - CONTEXT_MENU_VIEWPORT_MARGIN);
          expect(top + height).toBeLessThanOrEqual(viewport.height - CONTEXT_MENU_VIEWPORT_MARGIN);
        },
      ),
    );
  });

  it('меню больше вьюпорта ложится в верхний левый угол (без отрицательных координат)', () => {
    fc.assert(
      fc.property(arbitraryViewport, arbitraryCursor, arbitrarySize, (viewport, cursor, size) => {
        const { left, top } = placeContextMenu(
          cursor.x,
          cursor.y,
          size.width,
          size.height,
          viewport.width,
          viewport.height,
        );
        expect(left).toBeGreaterThanOrEqual(0);
        expect(top).toBeGreaterThanOrEqual(0);
      }),
    );
  });

  it('базовое положение у курсора не сдвигается, когда всё помещается', () => {
    fc.assert(
      fc.property(arbitraryViewport, arbitraryCursor, (viewport, cursor) => {
        // курсор в «свободной зоне»: не ближе MARGIN к краям —
        // клампинг к видимой области его не двигает
        const x = Math.min(Math.max(cursor.x, CONTEXT_MENU_VIEWPORT_MARGIN), viewport.width - 100);
        const y = Math.min(Math.max(cursor.y, CONTEXT_MENU_VIEWPORT_MARGIN), viewport.height - 100);
        const { left, top } = placeContextMenu(x, y, 100, 80, viewport.width, viewport.height);
        if (
          x + 100 <= viewport.width - CONTEXT_MENU_VIEWPORT_MARGIN &&
          y + 4 + 80 <= viewport.height - CONTEXT_MENU_VIEWPORT_MARGIN
        ) {
          expect(left).toBe(x);
          expect(top).toBe(y + 4);
        }
      }),
    );
  });
});
describe('shouldPreferTextMenu — свойства (v1.38.0)', () => {
  /** Произвольный текст выделения (вкл. пробельные и пустые). */
  const arbitrarySelection = fc.oneof(
    fc.constant(''),
    fc.constant('   \n\t '),
    fc.string({ minLength: 1, maxLength: 40 }).filter((s) => s.trim() !== ''),
  );

  it('пробельное/пустое выделение никогда не переключает клик на меню текста', () => {
    fc.assert(
      fc.property(
        fc.constantFrom('', ' ', '\n', ' \t\n ', '\u00a0'),
        fc.boolean(),
        (selectionText, targetInSelection) => {
          return shouldPreferTextMenu({ selectionText, targetInSelection }) === false;
        },
      ),
    );
  });

  it('true ⇔ выделение значимо И клик внутри него (обязательность обоих)', () => {
    fc.assert(
      fc.property(arbitrarySelection, fc.boolean(), (selectionText, targetInSelection) => {
        const result = shouldPreferTextMenu({ selectionText, targetInSelection });
        return result === (selectionText.trim() !== '' && targetInSelection);
      }),
    );
  });

  it('значимый текст с любыми крайними пробелами остаётся значимым', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 30 }).filter((s) => s.trim() !== ''),
        fc.constantFrom(['', ' ', '\n\t', '  ']),
        (core, padding) => {
          const padded = padding + core + padding;
          return shouldPreferTextMenu({ selectionText: padded, targetInSelection: true }) === true;
        },
      ),
    );
  });
});
// ============================================================
// [END: Fuzz-тесты контекстного меню]
// ============================================================
