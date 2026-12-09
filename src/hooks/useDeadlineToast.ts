// ============================================================
// [START: Хук внутренних уведомлений о дедлайнах (v1.22.0)]
// Наблюдатель main-процесса при срабатывании дедлайна показывает
// системное уведомление ОС и дублирует событие в renderer (IPC
// 'deadline:notify'). Хук подписывается через window.taskApi
// (только preload Electron; в браузерном фолбэке поля нет —
// optional chaining пропускает подписку) и показывает тост типа
// info в ТЕКУЩЕЙ цветовой теме (база тоста следует теме с v1.22.0:
// --toast-bg/--toast-fg у кастомных тем, панель/текст — у встроенных).
// ============================================================
import { useEffect } from 'react';
import { useTranslation } from '../lib/i18n';
import { useUiStore } from '../store/uiStore';

export function useDeadlineToast(): void {
  const showToast = useUiStore((s) => s.showToast);
  const { t } = useTranslation();

  useEffect(() => {
    // Браузерный фолбэк: notifications отсутствует — отписка не нужна
    const unsubscribe = window.taskApi?.notifications?.onDeadline?.((info) => {
      showToast(
        info.isOverdue
          ? t('toast.deadlineOverdue', { title: info.title })
          : t('toast.deadlineSoon', { title: info.title }),
        'info',
      );
    });
    return () => unsubscribe?.();
    // t меняется со сменой языка — переподписка даёт актуальный текст
  }, [showToast, t]);
}
// ============================================================
// [END: Хук внутренних уведомлений о дедлайнах]
// ============================================================
