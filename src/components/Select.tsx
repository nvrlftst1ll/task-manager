// ============================================================
// [START: Select — список в стиле shadcn/ui]
// Полная замена нативного <select>: триггер-кнопка (значение +
// шеврон) и попап-меню, рендеряемый ПОРТАЛОМ в body с fixed-
// позиционированием по rect триггера. Причины портала:
//  - .modal__body имеет overflow-y: auto — абсолютный попап
//    внутри формы обрезался бы скролл-контейнером;
//  - единый z-index-слой (70) выше оверлея модала (60).
// Попап раскрывается вниз; при нехватке места — вверх (якорь
// верхом к низу триггера + translateY(-100%)). Позиция
// пересчитывается на scroll/resize (фаза capture ловит скролл
// вложенных контейнеров, включая .modal__body).
// Паттерн визуала — dropdown-menu/select из shadcn/ui: карточка
// bg-popover с бордером и радиусом, пункты «иконка + текст +
// галочка выбранного», hover/active — приглушённая подложка,
// групповой лейбл сверху (передаётся свойством label).
// Клавиатура: Enter/Space/стрелки открывают, ↑/↓/Home/End
// двигают активный пункт, Enter/Space выбирают, Esc/Tab
// закрывают (Esc гасится, чтобы не закрыть модал-хозяин),
// работает typeahead по первой букве. Фокус возвращается
// на триггер. ARIA: listbox + option + aria-activedescendant.
// v1.21.0: закрытие — выходная анимация (select-menu--out,
// 130 мс): попап доигрывает fade-out на прежнем месте
// (позиция не сбрасывается до конца размонтирования).
// ============================================================
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { useClosing } from '../hooks/useClosing';
import { IconCheck, IconChevronDown } from './icons';

/** Пункт списка: значение, лейбл, ведущая иконка (16px). */
export interface SelectOption<T extends string = string> {
  value: T;
  label: ReactNode;
  /** Иконка слева (иконки набора icons.tsx; muted-цвет в CSS). */
  icon?: ReactNode;
  disabled?: boolean;
}

/** Цветная точка-«столбец» для пунктов выбора столбца. */
export function ColumnDot({ color }: { color: string }) {
  return <span className="select-option__dot" style={{ background: color }} aria-hidden="true" />;
}

interface SelectProps<T extends string> {
  value: T;
  onChange: (value: T) => void;
  options: readonly SelectOption<T>[];
  /** Лейбл-шапка попапа (групповой, muted) — например «Приоритет». */
  label?: ReactNode;
  ariaLabel?: string;
  disabled?: boolean;
  /** Ошибка валидации: красная рамка триггера. */
  error?: boolean;
  placeholder?: string;
  className?: string;
}

/** Пауза сброса буфера typeahead (мс). */
const TYPEAHEAD_RESET_MS = 500;
/** Максимальная высота списка до прокрутки (px). */
const MENU_MAX_HEIGHT = 240;
/** Зазор между триггером и попапом (px). */
const MENU_GAP = 6;
/** Отступ от краёв окна (px). */
const VIEWPORT_MARGIN = 8;
/** Длительность выходной анимации списка (CSS: select-menu-out 0.12s). */
const MENU_EXIT_MS = 130;

interface MenuPosition {
  left: number;
  top: number;
  minWidth: number;
  maxHeight: number;
  flipUp: boolean;
}

/** Позиция попапа по текущему rect триггера (с переворотом вверх). */
function computePosition(rect: DOMRect): MenuPosition {
  const spaceBelow = window.innerHeight - rect.bottom - VIEWPORT_MARGIN - MENU_GAP;
  const spaceAbove = rect.top - VIEWPORT_MARGIN - MENU_GAP;
  const flipUp = spaceBelow < Math.min(MENU_MAX_HEIGHT, 160) && spaceAbove > spaceBelow;
  const maxHeight = Math.min(MENU_MAX_HEIGHT, flipUp ? spaceAbove : spaceBelow);
  return {
    left: Math.max(
      VIEWPORT_MARGIN,
      Math.min(rect.left, window.innerWidth - rect.width - VIEWPORT_MARGIN),
    ),
    top: flipUp ? rect.top - MENU_GAP : rect.bottom + MENU_GAP,
    minWidth: Math.max(rect.width, 200),
    maxHeight: Math.max(maxHeight, 120),
    flipUp,
  };
}

/**
 * Универсальный селект-список в стиле shadcn/ui. Заменяет
 * нативный <select> во всех местах приложения (фильтры, формы,
 * детали, настройки) — единый вид и поведение списков.
 */
export function Select<T extends string>({
  value,
  onChange,
  options,
  label,
  ariaLabel,
  disabled,
  error,
  placeholder,
  className,
}: SelectProps<T>) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [position, setPosition] = useState<MenuPosition | null>(null);
  const [typeahead, setTypeahead] = useState('');
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const typeaheadTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const menuId = useId();

  // Выходная анимация (v1.21.0): попап доигрывает fade-out и
  // размонтируется через 130 мс после закрытия
  const { mounted, closing } = useClosing(open, MENU_EXIT_MS);

  const selected = useMemo(() => options.find((o) => o.value === value), [options, value]);

  /** Текст лейбла пункта для typeahead (строки; ReactNode пропускаем). */
  const optionText = useCallback(
    (index: number): string => {
      const text = options[index]?.label;
      return typeof text === 'string' ? text.toLowerCase() : '';
    },
    [options],
  );

  /** Открыть попап: позиция по rect триггера, активный — выбранный. */
  const openMenu = useCallback(() => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    setPosition(computePosition(rect));
    const selectedIdx = options.findIndex((o) => o.value === value);
    setActiveIndex(selectedIdx >= 0 ? selectedIdx : 0);
    setTypeahead('');
    setOpen(true);
  }, [options, value]);

  /** Закрыть попап и вернуть фокус триггеру (фокус после рендера).
   *  Позиция НЕ сбрасывается: выходную анимацию (130 мс) список
   *  доигрывает на прежнем месте; свежая позиция посчитается при
   *  следующем открытии (openMenu). */
  const closeMenu = useCallback((focusTrigger = true) => {
    setOpen(false);
    if (focusTrigger) triggerRef.current?.focus();
  }, []);

  /** Выбор пункта: сообщить значение, закрыть, вернуть фокус. */
  const choose = useCallback(
    (option: SelectOption<T>) => {
      if (option.disabled) return;
      onChange(option.value);
      closeMenu();
    },
    [onChange, closeMenu],
  );

  // Клик вне попапа и триггера закрывает список. mousedown (до
  // click): клик по другому триггеру не успевает открыть второй.
  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (menuRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      closeMenu(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [open, closeMenu]);

  // Esc на уровне document: гасим всплытие ДО window — открытым
  // селектом Esc закрывает список, но не модал-хозяина (паттерн
  // TagChip/ColorPicker: обработчик Esc модала слушает window).
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        closeMenu();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, closeMenu]);

  // Пересчёт позиции на скролл/ресайз: capture ловит скролл любых
  // вложенных контейнеров (в т.ч. .modal__body) на пути к window.
  useEffect(() => {
    if (!open) return;
    const reposition = () => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) return;
      setPosition((prev) => {
        const next = computePosition(rect);
        return prev !== null &&
          prev.left === next.left &&
          prev.top === next.top &&
          prev.minWidth === next.minWidth &&
          prev.maxHeight === next.maxHeight &&
          prev.flipUp === next.flipUp
          ? prev
          : next;
      });
    };
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);
    return () => {
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', reposition, true);
    };
  }, [open]);

  // Фокус в список после монтирования портала: клавиши сразу
  // обрабатываются контейнером (ArrowDown и др.)
  useEffect(() => {
    if (open) menuRef.current?.focus();
  }, [open]);

  // Прокрутка активного пункта в зону видимости (клавиатурный nav)
  useEffect(() => {
    if (!open || activeIndex < 0) return;
    const option = listRef.current?.children[activeIndex] as HTMLElement | undefined;
    option?.scrollIntoView({ block: 'nearest' });
  }, [open, activeIndex]);

  /** Typeahead: буфер из нажатых символов, авто-сброс через паузу. */
  const handleTypeahead = useCallback(
    (key: string) => {
      if (key.length !== 1 || !/[\p{L}\p{N}]/u.test(key)) return false;
      const buffer = (typeahead + key).slice(-8);
      const start = activeIndex >= 0 ? (typeahead === '' ? activeIndex + 1 : activeIndex) : 0;
      const count = options.length;
      for (let step = 0; step < count; step += 1) {
        const index = (start + step) % count;
        const text = optionText(index);
        if (text !== '' && text.startsWith(buffer.toLowerCase())) {
          setActiveIndex(index);
          break;
        }
      }
      setTypeahead(buffer);
      if (typeaheadTimer.current) clearTimeout(typeaheadTimer.current);
      typeaheadTimer.current = setTimeout(() => setTypeahead(''), TYPEAHEAD_RESET_MS);
      return true;
    },
    [activeIndex, options, optionText, typeahead],
  );

  // Таймер typeahead гасим при размонтировании
  useEffect(
    () => () => {
      if (typeaheadTimer.current) clearTimeout(typeaheadTimer.current);
    },
    [],
  );

  /** Клавиатура ЗАКРЫТОГО триггера: открытие списком. */
  const handleTriggerKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (
      event.key === 'ArrowDown' ||
      event.key === 'ArrowUp' ||
      event.key === 'Enter' ||
      event.key === ' '
    ) {
      event.preventDefault();
      if (!open) openMenu();
    }
  };

  /** Клавиатура ОТКРЫТОГО списка: nav/выбор/выход. */
  const handleMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Tab') {
      closeMenu();
      return; // Tab оставляет фокус по естественному порядку
    }
    if (handleTypeahead(event.key)) {
      event.preventDefault();
      return;
    }
    const last = options.length - 1;
    let index = activeIndex;
    switch (event.key) {
      case 'ArrowDown':
        index = activeIndex < last ? activeIndex + 1 : 0;
        break;
      case 'ArrowUp':
        index = activeIndex > 0 ? activeIndex - 1 : last;
        break;
      case 'Home':
        index = 0;
        break;
      case 'End':
        index = last;
        break;
      case 'Enter':
      case ' ':
        if (activeIndex >= 0) {
          event.preventDefault();
          const option = options[activeIndex];
          if (option) choose(option);
        }
        return;
      default:
        return; // Esc — в document-обработчике выше
    }
    event.preventDefault();
    if (options[index]?.disabled) {
      // пропускаем недоступные пункты в направлении движения
      const direction = event.key === 'ArrowUp' || event.key === 'End' ? -1 : 1;
      let next = index;
      for (let step = 0; step < options.length; step += 1) {
        if (!options[next]?.disabled) break;
        next = (next + direction + options.length) % options.length;
      }
      index = next;
    }
    setActiveIndex(index);
  };

  const triggerClass =
    `select-trigger${open ? ' select-trigger--open' : ''}` +
    `${error ? ' select-trigger--error' : ''}` +
    `${disabled ? ' select-trigger--disabled' : ''}` +
    `${className ? ` ${className}` : ''}`;

  const popoverStyle: CSSProperties | undefined = position
    ? {
        left: position.left,
        top: position.top,
        minWidth: position.minWidth,
        transform: position.flipUp ? 'translateY(-100%)' : undefined,
      }
    : undefined;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={triggerClass}
        onClick={() => (open ? closeMenu() : openMenu())}
        onKeyDown={handleTriggerKeyDown}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        disabled={disabled}
      >
        <span className="select-trigger__value">
          {selected?.icon ? <span className="select-trigger__icon">{selected.icon}</span> : null}
          <span className="select-trigger__text">
            {selected ? selected.label : (placeholder ?? '')}
          </span>
        </span>
        <IconChevronDown size={14} className="select-trigger__chevron" />
      </button>

      {mounted &&
        position &&
        createPortal(
          <div
            ref={menuRef}
            className="select-popover"
            style={popoverStyle}
            tabIndex={-1}
            role="listbox"
            id={menuId}
            aria-label={ariaLabel}
            aria-activedescendant={activeIndex >= 0 ? `${menuId}-option-${activeIndex}` : undefined}
            onKeyDown={handleMenuKeyDown}
          >
            <div
              className={closing ? 'select-menu select-menu--closing' : 'select-menu'}
              style={{ maxHeight: position.maxHeight }}
              role="presentation"
            >
              {label !== undefined && label !== '' && (
                <div className="select-menu__label" role="presentation">
                  {label}
                </div>
              )}
              <div className="select-menu__list" ref={listRef} role="presentation">
                {options.map((option, index) => {
                  const isSelected = option.value === value;
                  const isActive = index === activeIndex;
                  return (
                    <div
                      key={option.value}
                      id={`${menuId}-option-${index}`}
                      role="option"
                      aria-selected={isSelected}
                      aria-disabled={option.disabled || undefined}
                      className={
                        `select-option${isSelected ? ' select-option--selected' : ''}` +
                        `${isActive ? ' select-option--active' : ''}` +
                        `${option.disabled ? ' select-option--disabled' : ''}`
                      }
                      tabIndex={-1}
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={() => choose(option)}
                    >
                      {option.icon ? (
                        <span className="select-option__icon">{option.icon}</span>
                      ) : null}
                      <span className="select-option__label">{option.label}</span>
                      {isSelected && (
                        <span className="select-option__check">
                          <IconCheck size={14} />
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
// ============================================================
// [END: Select — список в стиле shadcn/ui]
// ============================================================
