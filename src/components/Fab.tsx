// ============================================================
// [START: Плавающая кнопка создания задачи (FAB)]
// Пилюля с иконкой и подписью «Создать задачу» в правом нижнем
// углу доски (видимая подпись — главное действие приложения
// очевидно без наведения). Видимость считает
// чистая функция isFabVisible (src/lib/fab.ts): экран настроек,
// онбординг, загрузка задач. Открытые модалки кнопку НЕ скрывают —
// их оверлей (z-index 60) перекрывает кнопку (z-index 40),
// клики сквозь затемнение невозможны. Стек тостов (z-index 100)
// при видимой кнопке поднимается выше неё (см. ToastStack).
// ============================================================
import { useEffect, useState } from 'react';
import { IconPlus } from './icons';
import { useTranslation } from '../lib/i18n';
import { useUiStore } from '../store/uiStore';

/** Длительность анимаций появления и скрытия кнопки, мс. */
const FAB_ANIMATION_MS = 170;

interface FabProps {
  /** Признак видимости от isFabVisible (модалки не учитываются). */
  visible: boolean;
}

/**
 * Плавающая кнопка «Создать задачу». Узел кнопки монтируется и
 * размонтируется при смене видимости: появление анимируется
 * keyframes fab-in, скрытие — fab-out (scale + opacity, ~170 мс),
 * после чего кнопка уходит из DOM. При prefers-reduced-motion
 * скрытие мгновенное, а анимации отключены в global.css.
 * @param visible показывать кнопку (вычислено через isFabVisible)
 */
export function Fab({ visible }: FabProps) {
  const openForm = useUiStore((s) => s.openForm);
  const { t } = useTranslation();

  // Кнопка остаётся в DOM, пока видна ИЛИ доигрывает анимацию скрытия
  const [rendered, setRendered] = useState(visible);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (visible) {
      setRendered(true);
      setLeaving(false);
      return;
    }
    // prefers-reduced-motion: убираем сразу, без анимации скрытия
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setRendered(false);
      setLeaving(false);
      return;
    }
    setLeaving(true);
    // Таймер размонтирует кнопку после анимации fab-out; чистится,
    // если видимость вернулась раньше конца анимации
    const timer = window.setTimeout(() => setRendered(false), FAB_ANIMATION_MS);
    return () => window.clearTimeout(timer);
  }, [visible]);

  if (!rendered) return null;

  return (
    <button
      type="button"
      className={leaving ? 'fab fab--out' : 'fab'}
      onClick={() => openForm('create')}
      aria-label={t('fab.create')}
      title={t('fab.createTitle')}
    >
      <IconPlus size={22} />
      <span className="fab__label">{t('fab.create')}</span>
    </button>
  );
}
// ============================================================
// [END: Плавающая кнопка создания задачи (FAB)]
// ============================================================
