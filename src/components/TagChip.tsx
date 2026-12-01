// ============================================================
// [START: Чип тега с цветом]
// Единый рендер тега во всех местах доски: цветная точка +
// тонированная подложка + цветной текст (класс tag-chip--{color}).
// Цвет передаёт вызывающая сторона (resolveTagColor: override
// владельца либо детерминированный дефолт).
// Режимы:
//  - статичный чип (span): карточка, архив, пункты меню столбца;
//  - чип с крестиком удаления: редактор тегов в форме задачи;
//  - интерактивный чип (кнопка + попап-палитра): детали задачи —
//    клик открывает ряд свотчей TAG_COLORS, выбор вызывает
//    onPickColor. Попап закрывается по клику вне, Esc (без
//    закрытия самого модала — stopPropagation) и после выбора.
// ============================================================
import { useEffect, useRef, useState } from 'react';
import type { TagColor } from '../types';
import { TAG_COLORS } from '../lib/tags';
import { useTranslation } from '../lib/i18n';
import { IconX } from './icons';

interface TagChipProps {
  /** Текст тега (без решётки — она добавляется при рендере). */
  tag: string;
  /** Итоговый цвет чипа (результат resolveTagColor вызывающей стороны). */
  color: TagColor;
  /** Клик по чипу открывает палитру выбора цвета (детали задачи). */
  onPickColor?: (color: TagColor) => void;
  /** Крестик удаления чипа (редактор тегов в форме задачи). */
  onRemove?: () => void;
  /** Доступное имя крестика удаления (локализованное). */
  removeLabel?: string;
}

/** Чип тега: `#тег` с цветной точкой, подложкой и текстом. */
export function TagChip({ tag, color, onPickColor, onRemove, removeLabel }: TagChipProps) {
  const { t } = useTranslation();
  const [pickerOpen, setPickerOpen] = useState(false);
  const wrapRef = useRef<HTMLSpanElement | null>(null);

  // Клик вне палитры или Esc закрывают её (только пока открыта).
  // Esc с stopPropagation: обработчик Esc модала слушает window,
  // который ВЫШЕ document во всплытии, — пока открыта палитра,
  // Esc не должен закрывать само окно деталей
  useEffect(() => {
    if (!pickerOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setPickerOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [pickerOpen]);

  // Интерактивен только чип с палитрой (onPickColor передан)
  const interactive = onPickColor !== undefined;

  /** Точка + текст тега — общее содержимое всех режимов. */
  const label = (
    <>
      <span className="tag-chip__dot" aria-hidden="true" />
      {`#${tag}`}
    </>
  );

  return (
    <span className="tag-chip-wrap" ref={wrapRef}>
      {interactive ? (
        <button
          type="button"
          className={`tag-chip tag-chip--${color}`}
          onClick={() => setPickerOpen((open) => !open)}
          title={t('tags.pickColor')}
          aria-haspopup="true"
          aria-expanded={pickerOpen}
        >
          {label}
        </button>
      ) : (
        <span className={`tag-chip tag-chip--${color}`}>
          {label}
          {/* Крестик удаления живёт внутри чипа редактора тегов формы */}
          {onRemove && (
            <button
              type="button"
              className="tag-chip__x"
              onClick={onRemove}
              aria-label={removeLabel ?? `#${tag}`}
            >
              <IconX size={11} />
            </button>
          )}
        </span>
      )}

      {/* Палитра цветов тега: ряд свотчей под чипом (детали задачи) */}
      {interactive && pickerOpen && (
        <div className="tag-chip__swatches" role="group" aria-label={t('tags.pickColor')}>
          {TAG_COLORS.map((option) => (
            <button
              key={option}
              type="button"
              className={`tag-chip__swatch tag-chip__swatch--${option}${
                option === color ? ' tag-chip__swatch--active' : ''
              }`}
              aria-pressed={option === color}
              aria-label={t(`color.${option}`)}
              title={t(`color.${option}`)}
              onClick={() => {
                // Выбор закрывает палитру — как пункты меню столбца
                setPickerOpen(false);
                onPickColor?.(option);
              }}
            />
          ))}
        </div>
      )}
    </span>
  );
}
// ============================================================
// [END: Чип тега с цветом]
// ============================================================
