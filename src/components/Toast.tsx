// ============================================================
// [START: Стек всплывающих уведомлений (тостов)]
// Тосты и плавающая кнопка (FAB) живут в одном правом нижнем
// углу: пока кнопка видима, контейнер получает модификатор
// toasts--raised и поднимается над ней (см. global.css). Когда
// кнопка скрыта (настройки/онбординг/загрузка) — тосты в самом
// углу, пересечений нет.
// ============================================================
import { useUiStore } from '../store/uiStore';
import { useSessionStore } from '../store/sessionStore';
import { useTasksStore } from '../store/tasksStore';
import { isFabVisible } from '../lib/fab';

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
        <div key={toast.id} className={`toast toast--${toast.type}`}>
          {toast.message}
        </div>
      ))}
    </div>
  );
}
// ============================================================
// [END: Стек всплывающих уведомлений (тостов)]
// ============================================================
