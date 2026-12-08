// ============================================================
// [START: Хук флипа попапа относительно видимой области]
// Позиционированные попапы (палитра цвета у чипа тега, меню
// столбца) по умолчанию раскрываются вниз-вправо/вниз-влево от
// якоря. У края окна или внутри прокручиваемого тела модалки
// панель уходит за видимую область и обрезается. Хук после
// монтирования (до пейнта, useLayoutEffect) измеряет панель,
// вычисляет видимую область (пересечение вьюпорта и clip-предков
// с overflow) и выбирает из четырёх сторон ту, что даёт максимум
// видимой площади; остаток выхода за границу добирается сдвигом
// (translate). Сторона отдаётся классом-модификатором, сдвиг —
// числами для style.transform. Изменения окна/скролла/размера
// самого попапа пересчитывают раскладку на лету.
// ============================================================
import { useLayoutEffect, useRef, useState, type RefObject } from 'react';

/** Сторона раскрытия попапа относительно якоря. */
export type PopoverSide = 'bl' | 'br' | 'tl' | 'tr';

/** Линейный сдвиг попапа внутрь видимой области, px. */
export interface PopoverShift {
  x: number;
  y: number;
}

/** Видимая прямоугольная область (left/top/right/bottom). */
interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Отступ попапа от якоря и краёв видимой области, px. */
const GAP = 6;
const EDGE_MARGIN = 8;

/** Пересечение двух прямоугольников (может быть пустым). */
function intersect(a: Box, b: Box): Box {
  return {
    left: Math.max(a.left, b.left),
    top: Math.max(a.top, b.top),
    right: Math.min(a.right, b.right),
    bottom: Math.min(a.bottom, b.bottom),
  };
}

/**
 * Видимая область для попапа: вьюпорт, пересечённый со всеми
 * clip-предками (overflow ≠ visible) по цепочке родителей —
 * так учитывается и прокручиваемое тело модалки, и окно.
 */
function visibleBoxFor(popover: HTMLElement): Box {
  const viewport: Box = {
    left: EDGE_MARGIN,
    top: EDGE_MARGIN,
    right: window.innerWidth - EDGE_MARGIN,
    bottom: window.innerHeight - EDGE_MARGIN,
  };
  let box = viewport;
  let node: HTMLElement | null = popover.parentElement;
  while (node) {
    const style = window.getComputedStyle(node);
    if (style.overflowX !== 'visible' || style.overflowY !== 'visible') {
      const rect = node.getBoundingClientRect();
      box = intersect(box, {
        left: rect.left,
        top: rect.top,
        right: rect.right,
        bottom: rect.bottom,
      });
    }
    node = node.parentElement;
  }
  return box;
}

/** Прямоугольник панели для стороны относительно якоря. */
function candidateRect(side: PopoverSide, anchor: Box, size: { w: number; h: number }): Box {
  const above = side === 'tl' || side === 'tr';
  const rightward = side === 'br' || side === 'tr';
  const left = rightward ? anchor.right - size.w : anchor.left;
  const top = above ? anchor.top - GAP - size.h : anchor.bottom + GAP;
  return { left, top, right: left + size.w, bottom: top + size.h };
}

/**
 * Выбирает сторону раскрытия с максимумом видимой площади панели.
 * Порядок обхода начинается с предпочтительной стороны: при
 * равенстве площадей (строгий >) ничья достаётся ей.
 */
function bestSide(anchor: Box, size: { w: number; h: number }, box: Box, preferred: PopoverSide): PopoverSide {
  const order: PopoverSide[] = ['bl', 'br', 'tl', 'tr'];
  const sides: PopoverSide[] = [preferred, ...order.filter((s) => s !== preferred)];
  let best: PopoverSide = preferred;
  let bestArea = -1;
  for (const side of sides) {
    const rect = candidateRect(side, anchor, size);
    const w = Math.max(0, Math.min(box.right, rect.right) - Math.max(box.left, rect.left));
    const h = Math.max(0, Math.min(box.bottom, rect.bottom) - Math.max(box.top, rect.top));
    const area = w * h;
    if (area > bestArea) {
      bestArea = area;
      best = side;
    }
  }
  return best;
}

/**
 * Минимальный сдвиг, вписывающий прямоугольник в видимую
 * область: сначала по вертикали, затем по горизонтали (сдвиг
 * вверх не должен выносить панель за верх — приоритет края,
 * с которого выход больше).
 */
function shiftIntoBox(rect: Box, box: Box): PopoverShift {
  let y = 0;
  if (rect.bottom > box.bottom) y = box.bottom - rect.bottom;
  if (rect.top + y < box.top) y = box.top - rect.top;
  let x = 0;
  if (rect.right > box.right) x = box.right - rect.right;
  if (rect.left + x < box.left) x = box.left - rect.left;
  return { x: Math.round(x), y: Math.round(y) };
}

/**
 * Флип попапа: возвращает ref'ы якоря и попапа, сторону (класс-
 * модификатор --bl/--br/--tl/--tr) и сдвиг (style.transform).
 * Пока open=false, значения держат последнее состояние —
 * модификатор и transform не влияют на скрытый элемент.
 * Рефы типизированы как RefObject<T> (current: T | null) —
 * совместимо с ref-пропами DOM-элементов.
 * @param open попап открыт
 * @param initial сторона по умолчанию (должна совпадать с базовым CSS)
 */
export function usePopoverFlip<TWrap extends HTMLElement, TPop extends HTMLElement>(
  open: boolean,
  initial: PopoverSide,
): {
  wrapRef: RefObject<TWrap>;
  popRef: RefObject<TPop>;
  side: PopoverSide;
  shift: PopoverShift;
} {
  const wrapRef = useRef<TWrap | null>(null);
  const popRef = useRef<TPop | null>(null);
  const [side, setSide] = useState<PopoverSide>(initial);
  const [shift, setShift] = useState<PopoverShift>({ x: 0, y: 0 });

  useLayoutEffect(() => {
    if (!open) return;
    const reposition = () => {
      const wrap = wrapRef.current;
      const pop = popRef.current;
      if (!wrap || !pop) return;
      const anchorRect = wrap.getBoundingClientRect();
      const anchor: Box = {
        left: anchorRect.left,
        top: anchorRect.top,
        right: anchorRect.right,
        bottom: anchorRect.bottom,
      };
      const size = { w: pop.offsetWidth, h: pop.offsetHeight };
      const box = visibleBoxFor(pop);
      const next = bestSide(anchor, size, box, initial);
      const nextShift = shiftIntoBox(candidateRect(next, anchor, size), box);
      setSide((prev) => (prev === next ? prev : next));
      setShift((prev) => (prev.x === nextShift.x && prev.y === nextShift.y ? prev : nextShift));
    };
    reposition();
    // скролл внутри модалок не всплывает — слушаем с захватом;
    // resize меняет вьюпорт. Размер самого попапа меняется
    // (например, меню столбца вырастает с раскрытым пикером) —
    // ResizeObserver перезапускает раскладку
    window.addEventListener('scroll', reposition, true);
    window.addEventListener('resize', reposition);
    const observer = new ResizeObserver(() => reposition());
    if (popRef.current) observer.observe(popRef.current);
    return () => {
      window.removeEventListener('scroll', reposition, true);
      window.removeEventListener('resize', reposition);
      observer.disconnect();
    };
  }, [open, initial]);

  return { wrapRef, popRef, side, shift };
}
// ============================================================
// [END: Хук флипа попапа относительно видимой области]
// ============================================================
