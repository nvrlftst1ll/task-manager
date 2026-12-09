// ============================================================
// [START: Стек всплывающих уведомлений (тостов)]
// Тосты и плавающая кнопка (FAB) живут в одном правом нижнем
// углу: пока кнопка видима, контейнер получает модификатор
// toasts--raised и поднимается над ней (см. global.css). Когда
// кнопка скрыта (настройки/онбординг/загрузка) — тосты в самом
// углу, пересечений нет.
// v1.21.0: у каждого тоста есть выходная анимация — автоскрытие
// переводит его в фазу toast--out (180 мс), и только после неё
// элемент удаляется из стора (раньше тост исчезал мгновенно).
// Таймер автоскрытия живёт в компоненте ToastItem, а не в сторе:
// фаза выхода — визуальное состояние конкретного узла.
// ============================================================
import { useEffect, useState } from 'react';
import { useUiStore, type Toast } from '../store/uiStore';
import { useSessionStore } from '../store/sessionStore';
import { useTasksStore } from '../store/tasksStore';
import { isFabVisible } from '../lib/fab';
import { prefersReducedMotion } from '../hooks/useClosing';

/** Автоскрытие тоста (мс) — как в прежнем сторе. */
const TOAST_AUTO_HIDE_MS = 2800;
/** Длительность выходной анимации (CSS: toast-out 0.18s). */
const TOAST_EXIT_MS = 190;

/** Один тост: таймер автоскрытия + выходная анимация. */
function ToastItem({ toast }: { toast: Toast }) {
  const dismissToast = useUiStore((s) => s.dismissToast);
  // Фаза выхода: таймер сработал — класс toast--out, после
  // анимации элемент удаляется из стора
  const [hiding, setHiding] = useState(false);

  // Автоскрытие: через 2.8 с тост начинает уходить (при
  // prefers-reduced-motion — удаляется сразу, без анимации)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (prefersReducedMotion()) {
        dismissToast(toast.id);
        return;
      }
      setHiding(true);
    }, TOAST_AUTO_HIDE_MS);
    return () => window.clearTimeout(timer);
  }, [toast.id, dismissToast]);

  // Конец выходной анимации — удаление из стора
  useEffect(() => {
    if (!hiding) return;
    const timer = window.setTimeout(() => dismissToast(toast.id), TOAST_EXIT_MS);
    return () => window.clearTimeout(timer);
  }, [hiding, toast.id, dismissToast]);

  return (
    <div className={`toast toast--${toast.type}${hiding ? ' toast--out' : ''}`}>
      {toast.message}
    </div>
  );
}

export function ToastStack() {
  const toasts = useUiStore((s) => s.toasts);
  // Та же чистая логика, что и у Fab в App: тосты и кнопка
  // согласованной видимости не конфликтуют в углу
  const settingsOpen = useUiStore((s) => s.settingsOpen);
  const hasProfile = useSessionStore((s) => s.profile !== null);
  const onboarded = useSessionStore((s) => s.onboarded);
  const loading = useTasksStore((s) => s.loading);
  const fabVisible = isFabVisible({ settingsOpen, onboarded, loading, hasProfile });

  if (toasts.length === 0) return null;

  return (
    <div
      className={fabVisible ? 'toasts toasts--raised' : 'toasts'}
      role="status"
      aria-live="polite"
    >
      {toasts.map((toast) => (
        <ToastItem key={toast.id} toast={toast} />
      ))}
    </div>
  );
}
// ============================================================
// [END: Стек всплывающих уведомлений (тостов)]
// ============================================================
