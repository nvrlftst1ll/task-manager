// ============================================================
// [START: Чип тега с цветом]
// Единый рендер тега во всех местах доски: цветная точка +
// тонированная подложка + цветной текст. Цвет передаёт вызывающая
// сторона (resolveTagColor: override владельца — именованный пресет
// ИЛИ кастомный hex — либо детерминированный дефолт).
// Режимы:
//  - статичный чип (span): карточка, архив, пункты меню столбца;
//  - чип с крестиком удаления: редактор тегов в форме задачи;
//  - интерактивный чип (кнопка + попап-палитра): детали задачи —
//    клик открывает ColorPicker (пресеты TAG_COLORS + свой цвет),
//    выбор вызывает onPickColor. Попап закрывается по клику вне,
//    Esc (без закрытия самого модала — stopPropagation) и после
//    выбора. Кастомный hex рендерится классом tag-chip--custom
//    с инлайновой переменной --chip-color (color-mix в CSS).
//    v1.21.0: закрытие палитры — выходная анимация (fade-out
//    130 мс, доигрывает на прежнем месте).
//    v1.22.0: решётка больше не добавляется к имени тега — на
//    карточках теги писались как «#Важное»; цвет/подложка/рамка
//    чипа вычисляются из оттенка точки (см. .tag-chip в global.css).
// ============================================================
import { useEffect, useState, type CSSProperties } from 'react';
import type { TagColorValue } from '../types';
import { TAG_COLORS } from '../lib/tags';
import { isCustomColor } from '../lib/color';
import { useTranslation } from '../lib/i18n';
import { usePopoverFlip } from '../hooks/usePopoverFlip';
import { useClosing } from '../hooks/useClosing';
import { ColorPicker } from './ColorPicker';
import { IconX } from './icons';

interface TagChipProps {
  /** Текст тега (рендерится как есть, без решётки). */
  tag: string;
  /** Итоговый цвет чипа: именованный пресет либо кастомный `#rrggbb`. */
  color: TagColorValue;
  /** Клик по чипу открывает пикер цвета (детали задачи). */
  onPickColor?: (color: TagColorValue) => void;
  /** Крестик удаления чипа (редактор тегов в форме задачи). */
  onRemove?: () => void;
  /** Доступное имя крестика удаления (локализованное). */
  removeLabel?: string;
}

/** Чип тега: точка + имя тега с тонированной подложкой. */
export function TagChip({ tag, color, onPickColor, onRemove, removeLabel }: TagChipProps) {
  const { t } = useTranslation();
  const [pickerOpen, setPickerOpen] = useState(false);
  // Флип попапа: у правого края/низа видимой области палитра
  // раскрывается влево/вверх (side → класс-модификатор),
  // остаток выхода добирается сдвигом (shift → transform)
  const { wrapRef, popRef, side, shift } = usePopoverFlip<HTMLSpanElement, HTMLDivElement>(
    pickerOpen,
    'bl',
  );

  // Выходная анимация (v1.21.0): палитра доигрывает fade-out
  // (130 мс) и размонтируется после неё
  const paletteAnim = useClosing(pickerOpen, 130);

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
  }, [pickerOpen, wrapRef]);

  // Интерактивен только чип с палитрой (onPickColor передан)
  const interactive = onPickColor !== undefined;

  // Кастомный hex — свой класс и инлайновая переменная цвета;
  // именованный пресет — прежний модификатор tag-chip--{color}
  const isCustom = isCustomColor(color);
  const chipClassName = isCustom ? 'tag-chip tag-chip--custom' : `tag-chip tag-chip--${color}`;
  const chipStyle = isCustom ? ({ '--chip-color': color } as CSSProperties) : undefined;

  /** Точка + имя тега — общее содержимое всех режимов (v1.22.0:
   *  без решётки — тег пишется своим именем, цвет несёт точка). */
  const label = (
    <>
      <span className="tag-chip__dot" aria-hidden="true" />
      {tag}
    </>
  );

  return (
    <span className="tag-chip-wrap" ref={wrapRef}>
      {interactive ? (
        <button
          type="button"
          className={chipClassName}
          style={chipStyle}
          onClick={() => setPickerOpen((open) => !open)}
          title={t('tags.pickColor')}
          aria-haspopup="true"
          aria-expanded={pickerOpen}
        >
          {label}
        </button>
      ) : (
        <span className={chipClassName} style={chipStyle}>
          {label}
          {/* Крестик удаления живёт внутри чипа редактора тегов формы */}
          {onRemove && (
            <button
              type="button"
              className="tag-chip__x"
              onClick={onRemove}
              aria-label={removeLabel ?? tag}
            >
              <IconX size={11} />
            </button>
          )}
        </span>
      )}

      {/* Пикер цвета тега под чипом (детали задачи): пресеты + свой hex.
          Панель .cp сама рисует рамку/фон — обёртка только позиционирует;
          сторона раскрытия — по месту на экране (флип у краёв) */}
      {interactive && paletteAnim.mounted && (
        <div
          className={`tag-chip__palette${side !== 'bl' ? ` tag-chip__palette--${side}` : ''}${
            paletteAnim.closing ? ' tag-chip__palette--out' : ''
          }`}
          ref={popRef}
          role="group"
          aria-label={t('tags.pickColor')}
          style={
            shift.x !== 0 || shift.y !== 0
              ? { transform: `translate(${shift.x}px, ${shift.y}px)` }
              : undefined
          }
        >
          <ColorPicker
            value={color}
            presets={TAG_COLORS}
            onChange={(picked) => onPickColor?.(picked as TagColorValue)}
            onDone={() => setPickerOpen(false)}
          />
        </div>
      )}
    </span>
  );
}
// ============================================================
// [END: Чип тега с цветом]
// ============================================================
