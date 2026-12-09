// ============================================================
// [START: DateTimePicker — календарь+время в стиле приложения]
// Полная замена нативного <input type="datetime-local">: его
// системный попап (голубые акценты Chrome) не перекрашивается
// под темы/профили приложения. Компонент повторяет структуру
// нативного пикера — календарь слева, колонки часов/минут
// справа, внизу «Очистить»/«Сегодня» — но рисуется целиком
// нашими токенами: list-bg, accent+accent-contrast, радиусы
// и тени как у селектов.
// Архитектура как у Select: триггер-кнопка в стиле .select-trigger
// и ПОРТАЛ в body с fixed-позиционированием по rect триггера
// (z-index 70 — над оверлеем модала 60, под тостами 80/100);
// при нехватке места ниже — переворот вверх (translateY(-100%)).
// Значение — строка того же формата, что и у нативного input:
// '' либо 'ГГГГ-ММ-ДДTЧЧ:ММ' (см. isoToLocalInput в lib/format),
// поэтому валидация и IPC-слой формы не меняются.
// Клавиатура: Esc закрывает пикер, не модал (stopPropagation до
// window-обработчика); ←→↑↓ двигают выбранный день (живой коммит,
// как в нативном пикере), PageUp/PageDown листают месяцы,
// Enter закрывает. Фокус — на активном дне сетки (roving).
// v1.21.0: закрытие — выходная анимация (dtp--closing, 130 мс):
// панель доигрывает fade-out на прежнем месте (как селекты).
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
} from 'react';
import { createPortal } from 'react-dom';
import { useClosing } from '../hooks/useClosing';
import { useTranslation } from '../lib/i18n';
import { IconCalendar, IconChevronDown, IconChevronLeft, IconChevronRight } from './icons';

interface DateTimePickerProps {
  /** Текущее значение: '' | 'ГГГГ-ММ-ДДTЧЧ:ММ' (формат datetime-local). */
  value: string;
  /** Выбор значения (живой: каждый клик по дню/времени коммитит). */
  onChange: (value: string) => void;
  /** aria-label триггера и диалога. */
  ariaLabel?: string;
  /** Ошибка валидации: красная рамка триггера. */
  error?: boolean;
  className?: string;
}

/** Зазор между триггером и панелью (px). */
const PANEL_GAP = 6;
/** Отступ панели от краёв окна (px). */
const VIEWPORT_MARGIN = 8;
/** Оценочная высота панели (px) — решение «вниз или вверх». */
const PANEL_HEIGHT = 320;
/** Фиксированная ширина панели (px) — clamp по горизонтали. */
const PANEL_WIDTH = 372;
/** Длительность выходной анимации панели (CSS: select-menu-out 0.12s). */
const PANEL_EXIT_MS = 130;
/** Количество недель в сетке месяца (6×7 = 42 дня). */
const WEEKS_COUNT = 6;
/** Геометрия колонок времени: высота пункта и видимых строк. */
const TIME_ITEM_HEIGHT = 28;
const TIME_VISIBLE_ITEMS = 7;

interface PanelPosition {
  left: number;
  top: number;
  flipUp: boolean;
}

/** Позиция панели по rect триггера: вниз, при нехватке места — вверх. */
function computePosition(rect: DOMRect): PanelPosition {
  const spaceBelow = window.innerHeight - rect.bottom - VIEWPORT_MARGIN - PANEL_GAP;
  const spaceAbove = rect.top - VIEWPORT_MARGIN - PANEL_GAP;
  const flipUp = spaceBelow < PANEL_HEIGHT && spaceAbove > spaceBelow;
  const left = Math.max(
    VIEWPORT_MARGIN,
    Math.min(rect.left, window.innerWidth - PANEL_WIDTH - VIEWPORT_MARGIN),
  );
  const top = flipUp ? rect.top - PANEL_GAP : rect.bottom + PANEL_GAP;
  return { left, top, flipUp };
}

const pad = (n: number): string => String(n).padStart(2, '0');

/** 'ГГГГ-ММ-ДДTЧЧ:ММ' → Date (локальная зона) | null. */
function parseLocalValue(value: string): Date | null {
  if (value === '') return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Date → 'ГГГГ-ММ-ДДTЧЧ:ММ' (обратная к parseLocalValue). */
function toLocalValue(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

/** Один и тот же календарный день (без времени). */
function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/** 42 дня сетки: с понедельника недели, содержащей 1-е число месяца. */
function monthGrid(view: Date): Date[] {
  const first = new Date(view.getFullYear(), view.getMonth(), 1);
  // getDay(): 0=вс…6=сб → смещение до понедельника (0=пн…6=вс)
  const shift = (first.getDay() + 6) % 7;
  return Array.from(
    { length: WEEKS_COUNT * 7 },
    (_, i) => new Date(first.getFullYear(), first.getMonth(), 1 - shift + i),
  );
}

/** Первая буква в верхний регистр («декабрь» → «Декабрь»). */
function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Локаль Intl для языка интерфейса (как в lib/format). */
function localeOf(language: 'ru' | 'en'): string {
  return language === 'en' ? 'en-US' : 'ru-RU';
}

/**
 * Пикер даты и времени: триггер в стиле селекта + портальная
 * панель «календарь + колонки времени». Единственная точка
 * использования — поле «Дедлайн» формы задачи.
 */
export function DateTimePicker({
  value,
  onChange,
  ariaLabel,
  error,
  className,
}: DateTimePickerProps) {
  const { t, language } = useTranslation();
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<PanelPosition | null>(null);
  /** Первый день просматриваемого месяца (сбрасывается при открытии). */
  const [viewMonth, setViewMonth] = useState<Date>(() => new Date());
  /** Снимок «сейчас» на момент открытия: сегодня + время по умолчанию. */
  const [now, setNow] = useState<Date>(() => new Date());
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const hoursRef = useRef<HTMLDivElement | null>(null);
  const minutesRef = useRef<HTMLDivElement | null>(null);
  const panelId = useId();

  // Выходная анимация (v1.21.0): панель доигрывает fade-out и
  // размонтируется через 130 мс после закрытия
  const { mounted, closing } = useClosing(open, PANEL_EXIT_MS);

  const selected = useMemo(() => parseLocalValue(value), [value]);

  /** Лейбл триггера: «8 дек. 2026 г., 03:37» / «Dec 8, 2026, 3:37 AM». */
  const triggerLabel = useMemo(() => {
    if (!selected) return '';
    return new Intl.DateTimeFormat(localeOf(language), {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(selected);
  }, [selected, language]);

  /** Заголовок месяца: «Декабрь 2026» / «December 2026». */
  const monthTitle = useMemo(() => {
    const month = capitalize(
      new Intl.DateTimeFormat(localeOf(language), { month: 'long' }).format(viewMonth),
    );
    return `${month} ${viewMonth.getFullYear()}`;
  }, [language, viewMonth]);

  /** Подписи дней недели с понедельника: «Пн…Вс» / «Mo…Su». */
  const weekdayLabels = useMemo(() => {
    const fmt = new Intl.DateTimeFormat(localeOf(language), { weekday: 'short' });
    // 1 января 2024 — понедельник; берём 7 дней подряд
    return Array.from({ length: 7 }, (_, i) =>
      capitalize(fmt.format(new Date(2024, 0, 1 + i)).slice(0, 2)),
    );
  }, [language]);

  /** Недельные строки сетки текущего месяца просмотра. */
  const weeks = useMemo(() => {
    const grid = monthGrid(viewMonth);
    return Array.from({ length: WEEKS_COUNT }, (_, w) => grid.slice(w * 7, w * 7 + 7));
  }, [viewMonth]);

  // «Активные» часы/минуты: у пустого значения подсвечиваем
  // текущее время (как нативный пикер при открытии)
  const activeHour = selected ? selected.getHours() : now.getHours();
  const activeMinute = selected ? selected.getMinutes() : now.getMinutes();

  /** База коммитов: выбранная дата либо «сейчас». */
  const commitBase = useCallback((): Date => selected ?? now, [selected, now]);

  /** Открыть панель: позиция по rect триггера, месяц — от значения. */
  const openPanel = useCallback(() => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    setNow(new Date());
    setPosition(computePosition(rect));
    const base = parseLocalValue(value) ?? new Date();
    setViewMonth(new Date(base.getFullYear(), base.getMonth(), 1));
    setOpen(true);
  }, [value]);

  /** Закрыть панель, опционально вернув фокус триггеру. Позиция
   *  НЕ сбрасывается: выходную анимацию панель доигрывает на
   *  прежнем месте; свежая позиция — при следующем открытии. */
  const closePanel = useCallback((focusTrigger = true) => {
    setOpen(false);
    if (focusTrigger) triggerRef.current?.focus();
  }, []);

  /** Фокус на активный день (после применения значения/рендера). */
  const focusActiveDay = useCallback(() => {
    requestAnimationFrame(() => {
      gridRef.current?.querySelector<HTMLButtonElement>('[data-active="true"]')?.focus();
    });
  }, []);

  /** Коммит дня: сохранить дату, довести месяц до вида дня. */
  const commitDay = useCallback(
    (day: Date) => {
      const base = commitBase();
      const next = new Date(
        day.getFullYear(),
        day.getMonth(),
        day.getDate(),
        base.getHours(),
        base.getMinutes(),
      );
      onChange(toLocalValue(next));
      setViewMonth(new Date(next.getFullYear(), next.getMonth(), 1));
    },
    [commitBase, onChange],
  );

  /** Коммит времени: сохранить часы/минуты текущей (или новой) даты. */
  const commitTime = useCallback(
    (hour: number, minute: number) => {
      const base = commitBase();
      const next = new Date(base.getFullYear(), base.getMonth(), base.getDate(), hour, minute);
      onChange(toLocalValue(next));
    },
    [commitBase, onChange],
  );

  /** Сдвиг выбранного дня на delta дней (клавиши-стрелки). */
  const shiftSelectedDay = useCallback(
    (delta: number) => {
      const base = commitBase();
      const next = new Date(
        base.getFullYear(),
        base.getMonth(),
        base.getDate() + delta,
        base.getHours(),
        base.getMinutes(),
      );
      onChange(toLocalValue(next));
      setViewMonth(new Date(next.getFullYear(), next.getMonth(), 1));
      focusActiveDay();
    },
    [commitBase, onChange, focusActiveDay],
  );

  /** Перевести месяц просмотра (кнопки шапки / PageUp/PageDown). */
  const shiftMonth = useCallback((delta: number) => {
    setViewMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() + delta, 1));
  }, []);

  // Клик вне панели и триггера закрывает пикер (mousedown — до
  // click, чтобы клик по другому триггеру не открывал второй)
  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (panelRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      closePanel(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [open, closePanel]);

  // Esc на document: гасим всплытие ДО window-обработчика модала —
  // открытым пикером Esc закрывает календарь, но не форму задачи
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        closePanel();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, closePanel]);

  // Пересчёт позиции на скролл/ресайз (capture ловит скролл
  // вложенных контейнеров, включая .modal__body)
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

  // После открытия: фокус на активный день + прокрутка колонок
  // времени к подсвеченным значениям (портал рендерится в том
  // же коммите, rAF даёт браузеру отрисовать список до скролла)
  useEffect(() => {
    if (!open) return;
    requestAnimationFrame(() => {
      gridRef.current?.querySelector<HTMLButtonElement>('[data-active="true"]')?.focus();
      hoursRef.current
        ?.querySelector<HTMLButtonElement>('[data-active="true"]')
        ?.scrollIntoView({ block: 'center' });
      minutesRef.current
        ?.querySelector<HTMLButtonElement>('[data-active="true"]')
        ?.scrollIntoView({ block: 'center' });
    });
  }, [open]);

  /** Клавиатура триггера: открытие стрелками/Enter/Space. */
  const handleTriggerKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (
      event.key === 'ArrowDown' ||
      event.key === 'ArrowUp' ||
      event.key === 'Enter' ||
      event.key === ' '
    ) {
      event.preventDefault();
      if (!open) openPanel();
    }
  };

  /** Клавиатура панели: дни, месяцы, закрытие. */
  const handlePanelKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    switch (event.key) {
      case 'ArrowLeft':
        event.preventDefault();
        shiftSelectedDay(-1);
        break;
      case 'ArrowRight':
        event.preventDefault();
        shiftSelectedDay(1);
        break;
      case 'ArrowUp':
        event.preventDefault();
        shiftSelectedDay(-7);
        break;
      case 'ArrowDown':
        event.preventDefault();
        shiftSelectedDay(7);
        break;
      case 'PageUp':
        event.preventDefault();
        shiftMonth(-1);
        break;
      case 'PageDown':
        event.preventDefault();
        shiftMonth(1);
        break;
      case 'Enter':
        // День уже закоммичен кликом/стрелками — Enter закрывает
        event.preventDefault();
        closePanel();
        break;
      case 'Tab':
        closePanel();
        break;
      default:
        break;
    }
  };

  const triggerClass =
    `select-trigger dtp-trigger${open ? ' select-trigger--open' : ''}` +
    `${error ? ' select-trigger--error' : ''}` +
    `${className ? ` ${className}` : ''}`;

  const panelStyle: CSSProperties | undefined = position
    ? {
        left: position.left,
        top: position.top,
        transform: position.flipUp ? 'translateY(-100%)' : undefined,
      }
    : undefined;

  /** Полная дата для aria-label дня («8 декабря 2026 г.»). */
  const ariaDateLabel = (day: Date): string =>
    new Intl.DateTimeFormat(localeOf(language), {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(day);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={triggerClass}
        onClick={() => (open ? closePanel() : openPanel())}
        onKeyDown={handleTriggerKeyDown}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={ariaLabel}
      >
        <span className="select-trigger__value">
          <span className="select-trigger__icon dtp-trigger__icon">
            <IconCalendar size={14} />
          </span>
          <span
            className={
              selected ? 'select-trigger__text' : 'select-trigger__text dtp-trigger__placeholder'
            }
          >
            {selected ? triggerLabel : t('dateTimePicker.placeholder')}
          </span>
        </span>
        <IconChevronDown size={14} className="select-trigger__chevron" />
      </button>

      {mounted &&
        position &&
        createPortal(
          <div ref={panelRef} className="select-popover" style={panelStyle}>
            <div
              className={closing ? 'dtp dtp--closing' : 'dtp'}
              role="dialog"
              id={panelId}
              aria-label={ariaLabel}
              onKeyDown={handlePanelKeyDown}
            >
              {/*
              ============================================================
              [START: Календарь — шапка месяца + сетка дней + футер]
              ============================================================
              */}
              <div className="dtp-calendar">
                <div className="dtp-head">
                  <button
                    type="button"
                    className="dtp-nav"
                    onClick={() => shiftMonth(-1)}
                    aria-label={t('dateTimePicker.prevMonth')}
                  >
                    <IconChevronLeft size={14} />
                  </button>
                  <div className="dtp-head__title" aria-live="polite">
                    {monthTitle}
                  </div>
                  <button
                    type="button"
                    className="dtp-nav"
                    onClick={() => shiftMonth(1)}
                    aria-label={t('dateTimePicker.nextMonth')}
                  >
                    <IconChevronRight size={14} />
                  </button>
                </div>

                <div className="dtp-weekdays" aria-hidden="true">
                  {weekdayLabels.map((label) => (
                    <span key={label} className="dtp-weekday">
                      {label}
                    </span>
                  ))}
                </div>

                <div className="dtp-grid" ref={gridRef} role="grid">
                  {weeks.map((week, weekIndex) => (
                    <div className="dtp-week" role="row" key={weekIndex}>
                      {week.map((day) => {
                        const outside = day.getMonth() !== viewMonth.getMonth();
                        const isSelected = selected !== null && isSameDay(day, selected);
                        const isToday = isSameDay(day, now);
                        // Активный день (цель фокуса/стрелок) — выбранный,
                        // а при пустом значении — сегодняшний
                        const isActive = isSelected || (selected === null && isToday);
                        return (
                          <button
                            key={day.getTime()}
                            type="button"
                            role="gridcell"
                            data-active={isActive || undefined}
                            aria-selected={isSelected}
                            aria-label={ariaDateLabel(day)}
                            tabIndex={isActive ? 0 : -1}
                            className={
                              `dtp-day${outside ? ' dtp-day--outside' : ''}` +
                              `${isToday ? ' dtp-day--today' : ''}` +
                              `${isSelected ? ' dtp-day--selected' : ''}`
                            }
                            onClick={() => commitDay(day)}
                          >
                            {day.getDate()}
                          </button>
                        );
                      })}
                    </div>
                  ))}
                </div>

                <div className="dtp-foot">
                  <button
                    type="button"
                    className="dtp-foot__btn dtp-foot__btn--clear"
                    onClick={() => {
                      onChange('');
                      closePanel();
                    }}
                  >
                    {t('dateTimePicker.clear')}
                  </button>
                  <button
                    type="button"
                    className="dtp-foot__btn dtp-foot__btn--today"
                    onClick={() => {
                      const base = commitBase();
                      commitDay(
                        new Date(
                          now.getFullYear(),
                          now.getMonth(),
                          now.getDate(),
                          base.getHours(),
                          base.getMinutes(),
                        ),
                      );
                    }}
                  >
                    {t('dateTimePicker.today')}
                  </button>
                </div>
              </div>
              {/*
              ============================================================
              [END: Календарь]
              ============================================================
              */}

              {/*
              ============================================================
              [START: Время — колонки часов и минут]
              ============================================================
              */}
              <div className="dtp-time">
                <div className="dtp-time__col">
                  <div className="dtp-time__label">{t('dateTimePicker.hour')}</div>
                  <div
                    className="dtp-time__list"
                    ref={hoursRef}
                    style={{ maxHeight: TIME_ITEM_HEIGHT * TIME_VISIBLE_ITEMS }}
                    role="listbox"
                    aria-label={t('dateTimePicker.hour')}
                  >
                    {Array.from({ length: 24 }, (_, hour) => (
                      <button
                        key={hour}
                        type="button"
                        role="option"
                        aria-selected={hour === activeHour}
                        data-active={hour === activeHour || undefined}
                        className={`dtp-time__item${hour === activeHour ? ' dtp-time__item--selected' : ''}`}
                        onClick={() => commitTime(hour, activeMinute)}
                      >
                        {pad(hour)}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="dtp-time__col">
                  <div className="dtp-time__label">{t('dateTimePicker.minute')}</div>
                  <div
                    className="dtp-time__list"
                    ref={minutesRef}
                    style={{ maxHeight: TIME_ITEM_HEIGHT * TIME_VISIBLE_ITEMS }}
                    role="listbox"
                    aria-label={t('dateTimePicker.minute')}
                  >
                    {Array.from({ length: 60 }, (_, minute) => (
                      <button
                        key={minute}
                        type="button"
                        role="option"
                        aria-selected={minute === activeMinute}
                        data-active={minute === activeMinute || undefined}
                        className={`dtp-time__item${minute === activeMinute ? ' dtp-time__item--selected' : ''}`}
                        onClick={() => commitTime(activeHour, minute)}
                      >
                        {pad(minute)}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              {/*
              ============================================================
              [END: Время]
              ============================================================
              */}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
// ============================================================
// [END: DateTimePicker]
// ============================================================
