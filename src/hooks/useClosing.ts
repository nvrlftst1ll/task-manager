// ============================================================
// [START: Хук задержанного размонтирования для exit-анимаций]
// Паттерн FAB (fab-out): узел с выходной анимацией не исчезает
// мгновенно — он остаётся в DOM с классом-модификатором «--out»
// до конца анимации и только потом размонтируется. Хук оборачивает
// этот механизм для любых условно-рендеримых оверлеев (модалы,
// попапы селектов, дропдауны, тосты).
//
// Фазы: 'closed' → узла нет; 'open' → узел с входной анимацией;
// 'closing' → узел с выходной анимацией, через exitMs — 'closed'.
// Смена пропа open корректирует фазу ПРЯМО В РЕНДЕРЕ (паттерн React
// «adjusting state when a prop changes»): открытие монтирует узел
// в том же кадре (эффекты [open] — фокус, позиция — видят DOM),
// закрытие переводит в 'closing' без промежуточного кадра.
//
// prefers-reduced-motion: фаза 'closing' пропускается — узел
// размонтируется сразу (выходная анимация не проигрывается).
// ============================================================
import { useEffect, useState } from 'react';

/** Системная настройка «уменьшить движение» (CSS-медиа). */
export function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/** Жизненный цикл условно-рендеримого оверлея. */
type ClosingPhase = 'closed' | 'open' | 'closing';

/**
 * Задержанное размонтирование с фазой выхода.
 * @param open оверлей открыт (проп условия рендера)
 * @param exitMs длительность выходной анимации, мс
 * @returns mounted — рендерить узел; closing — фаза выхода
 *          (модификатор «--out»); phase — для эффектов по фазе
 */
export function useClosing(
  open: boolean,
  exitMs: number,
): {
  mounted: boolean;
  closing: boolean;
  phase: ClosingPhase;
} {
  const [phase, setPhase] = useState<ClosingPhase>(open ? 'open' : 'closed');
  const [prevOpen, setPrevOpen] = useState(open);

  // Корректировка фазы при смене open — во время рендера, без
  // эффекта: setState в рендере заставляет React немедленно
  // перерисовать компонент с новым состоянием (коммит не тратится
  // на промежуточное «старое» состояние)
  if (prevOpen !== open) {
    setPrevOpen(open);
    setPhase(
      open ? 'open' : phase === 'open' ? (prefersReducedMotion() ? 'closed' : 'closing') : phase,
    );
  }

  // Доигрывание выходной анимации: через exitMs узел размонтируется.
  // Повторное открытие в середине анимации отменяет таймер (фаза
  // уже вернулась в 'open', cleanup снимет таймер)
  useEffect(() => {
    if (phase !== 'closing') return;
    const timer = window.setTimeout(() => setPhase('closed'), exitMs);
    return () => window.clearTimeout(timer);
  }, [phase, exitMs]);

  return { mounted: phase !== 'closed', closing: phase === 'closing', phase };
}
// ============================================================
// [END: Хук задержанного размонтирования для exit-анимаций]
// ============================================================
