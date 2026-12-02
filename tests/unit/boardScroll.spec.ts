// ============================================================
// [START: Unit-тесты прокрутки доски колесом мыши]
// Чистые предикаты из src/lib/boardScroll.ts: перенаправление
// вертикального колеса в горизонтальную прокрутку столбцов
// (доска), пока вертикальный скролл задач недоступен.
// ============================================================
import { describe, expect, it } from 'vitest';
import {
  canScrollHorizontally,
  canScrollVertically,
  horizontalDeltaFrom,
  type ScrollBox,
  type ScrollStrip,
} from '../../src/lib/boardScroll';

/** Список карточек без переполнения: все задачи помещаются. */
const fitsBox: ScrollBox = { scrollTop: 0, scrollHeight: 600, clientHeight: 600 };

/** Список карточек с переполнением 300px, курсор вверху. */
const topBox: ScrollBox = { scrollTop: 0, scrollHeight: 900, clientHeight: 600 };

/** Список карточек с переполнением 300px, курсор внизу. */
const bottomBox: ScrollBox = { scrollTop: 300, scrollHeight: 900, clientHeight: 600 };

/** Список карточек с переполнением 300px, курсор в середине. */
const middleBox: ScrollBox = { scrollTop: 150, scrollHeight: 900, clientHeight: 600 };

describe('canScrollVertically', () => {
  it('false при нулевой дельте — колесо не крутится, решения не требуется', () => {
    expect(canScrollVertically(middleBox, 0)).toBe(false);
  });

  it('false без переполнения: список задач помещается целиком', () => {
    expect(canScrollVertically(fitsBox, 100)).toBe(false);
    expect(canScrollVertically(fitsBox, -100)).toBe(false);
  });

  it('вверху: вниз можно, вверх нельзя', () => {
    expect(canScrollVertically(topBox, 100)).toBe(true);
    expect(canScrollVertically(topBox, -100)).toBe(false);
  });

  it('внизу: вверх можно, вниз нельзя', () => {
    expect(canScrollVertically(bottomBox, -100)).toBe(true);
    expect(canScrollVertically(bottomBox, 100)).toBe(false);
  });

  it('в середине: обе стороны доступны', () => {
    expect(canScrollVertically(middleBox, 100)).toBe(true);
    expect(canScrollVertically(middleBox, -100)).toBe(true);
  });

  it('дельта на грани переполнения не выезжает за пределы (300px ровно)', () => {
    expect(canScrollVertically({ ...topBox, scrollTop: 299 }, 100)).toBe(true);
    expect(canScrollVertically({ ...topBox, scrollTop: 300 }, 100)).toBe(false);
  });
});

describe('canScrollHorizontally', () => {
  const fits: ScrollStrip = { scrollLeft: 0, scrollWidth: 1280, clientWidth: 1280 };
  const left: ScrollStrip = { scrollLeft: 0, scrollWidth: 1800, clientWidth: 1280 };
  const right: ScrollStrip = { scrollLeft: 520, scrollWidth: 1800, clientWidth: 1280 };

  it('false при нулевой дельте', () => {
    expect(canScrollHorizontally(left, 0)).toBe(false);
  });

  it('false когда столбцы помещаются без скролла', () => {
    expect(canScrollHorizontally(fits, 100)).toBe(false);
    expect(canScrollHorizontally(fits, -100)).toBe(false);
  });

  it('у левого края: вправо можно, влево нельзя', () => {
    expect(canScrollHorizontally(left, 100)).toBe(true);
    expect(canScrollHorizontally(left, -100)).toBe(false);
  });

  it('у правого края: влево можно, вправо нельзя', () => {
    expect(canScrollHorizontally(right, -100)).toBe(true);
    expect(canScrollHorizontally(right, 100)).toBe(false);
  });
});

describe('horizontalDeltaFrom', () => {
  it('вертикальная дельта переезжает в горизонталь', () => {
    expect(horizontalDeltaFrom(120, 0)).toBe(120);
    expect(horizontalDeltaFrom(-120, 0)).toBe(-120);
  });

  it('тачпад-жест с двумя составляющими складывается', () => {
    expect(horizontalDeltaFrom(100, 40)).toBe(140);
    expect(horizontalDeltaFrom(100, -40)).toBe(60);
  });

  it('противоположные и равные дельты гасят друг друга', () => {
    expect(horizontalDeltaFrom(100, -100)).toBe(0);
    expect(horizontalDeltaFrom(0, 0)).toBe(0);
  });
});
// ============================================================
// [END: Unit-тесты прокрутки доски колесом мыши]
// ============================================================
