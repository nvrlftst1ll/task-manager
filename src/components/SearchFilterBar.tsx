// ============================================================
// [START: Панель поиска и фильтров]
// Ctrl+F (и меню «Найти задачи») фокусируют поле через
// searchFocusSignal из ui-стора. Фильтрация происходит в
// BoardPage чистой функцией filterTasks. Фильтр по столбцу
// берёт список из columnsStore (динамические столбцы доски).
// ============================================================
import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { PRIORITIES, type Priority } from '../types';
import { hasActiveFilters, type TaskFilters } from '../lib/filters';
import { colorToHex } from '../lib/color';
import { useTranslation, type TranslationKey } from '../lib/i18n';
import { useColumnsStore } from '../store/columnsStore';
import { useTasksStore } from '../store/tasksStore';
import { useUiStore } from '../store/uiStore';
import { Select, ColumnDot, type SelectOption } from './Select';
import {
  IconArchive,
  IconArrowDown,
  IconArrowUp,
  IconBell,
  IconCalendar,
  IconCircle,
  IconClock,
  IconColumns,
  IconHash,
  IconMinus,
  IconRotateCcw,
  IconSearch,
} from './icons';

interface SearchFilterBarProps {
  filters: TaskFilters;
  onChange: (next: TaskFilters) => void;
  /** Все теги текущих задач (для выпадающего списка). */
  tags: string[];
  visibleCount: number;
  totalCount: number;
}

/** Опции фильтра по дате: значение фильтра → ключ перевода. */
const DATE_OPTIONS: ReadonlyArray<[TaskFilters['date'], TranslationKey]> = [
  ['all', 'filter.allDates'],
  ['today', 'filter.today'],
  ['week', 'filter.week'],
  ['overdue', 'filter.overdue'],
];

/** Иконки пунктов фильтра даты (muted-цвет задаёт CSS селекта). */
const DATE_ICONS: Record<TaskFilters['date'], ReactNode> = {
  all: <IconCalendar size={15} />,
  today: <IconClock size={15} />,
  week: <IconCalendar size={15} />,
  overdue: <IconBell size={15} />,
};

/** Иконки приоритетов: стрелки вверх/вниз и тире (высота приоритета). */
const PRIORITY_ICONS: Record<Priority, ReactNode> = {
  low: <IconArrowDown size={15} />,
  medium: <IconMinus size={15} />,
  high: <IconArrowUp size={15} />,
};

export function SearchFilterBar({
  filters,
  onChange,
  tags,
  visibleCount,
  totalCount,
}: SearchFilterBarProps) {
  const searchRef = useRef<HTMLInputElement>(null);
  const focusSignal = useUiStore((s) => s.searchFocusSignal);
  const columns = useColumnsStore((s) => s.columns);
  const openArchive = useUiStore((s) => s.openArchive);
  const { t } = useTranslation();
  // Архивные задачи не участвуют в счётчиках доски — бейдж архива
  // показывает их число и скрыт, когда архив пуст
  const archivedCount = useTasksStore((s) => s.archived.length);

  // Импульс из хоткея/меню → фокус в поле поиска
  useEffect(() => {
    if (focusSignal > 0) searchRef.current?.focus();
  }, [focusSignal]);

  const set = (patch: Partial<TaskFilters>) => onChange({ ...filters, ...patch });
  const active = hasActiveFilters(filters);

  // Опции списков фильтров: «все» + значения; у столбцов — цветная
  // точка, у приоритетов/дат — иконки. Мемо: columns/tags приходят
  // из стора и меняются реже рендеров тулбара
  const columnOptions = useMemo<ReadonlyArray<SelectOption<string>>>(
    () => [
      // «Все столбцы» — своя иконка: у каждого пункта списка есть
      // ведущая иконка/точка, тексты выровнены по одной линии
      { value: 'all', label: t('filter.allColumns'), icon: <IconColumns size={15} /> },
      ...columns.map((column) => ({
        value: column.id,
        label: column.title,
        icon: <ColumnDot color={colorToHex(column.color)} />,
      })),
    ],
    [columns, t],
  );

  const priorityOptions = useMemo<ReadonlyArray<SelectOption<TaskFilters['priority']>>>(
    () => [
      { value: 'all', label: t('filter.anyPriority'), icon: <IconCircle size={15} /> },
      ...PRIORITIES.map((priority) => ({
        value: priority,
        label: t(`priority.${priority}`),
        icon: PRIORITY_ICONS[priority],
      })),
    ],
    [t],
  );

  const tagOptions = useMemo<ReadonlyArray<SelectOption<string>>>(
    () => [
      { value: 'all', label: t('filter.allTags'), icon: <IconHash size={15} /> },
      ...tags.map((tag) => ({
        value: tag,
        label: `#${tag}`,
        icon: <IconHash size={15} />,
      })),
    ],
    [tags, t],
  );

  const dateOptions = useMemo<ReadonlyArray<SelectOption<TaskFilters['date']>>>(
    () =>
      DATE_OPTIONS.map(([value, labelKey]) => ({
        value,
        label: t(labelKey),
        icon: DATE_ICONS[value],
      })),
    [t],
  );

  return (
    <div className="toolbar">
      <div className="toolbar__row">
        <div className="search">
          <IconSearch size={15} className="search__icon" />
          <input
            ref={searchRef}
            type="search"
            className="search__input"
            placeholder={t('search.placeholder')}
            value={filters.search}
            onChange={(e) => set({ search: e.target.value })}
            aria-label={t('search.label')}
          />
        </div>

        <span className="toolbar__meta" aria-live="polite">
          {t('search.showing', { visible: visibleCount, total: totalCount })}
        </span>

        {active && (
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() =>
              onChange({ search: '', columnId: null, priority: 'all', tag: 'all', date: 'all' })
            }
          >
            <IconRotateCcw size={14} />
            {t('search.reset')}
          </button>
        )}

        <button
          type="button"
          className="btn toolbar__archive-btn"
          onClick={openArchive}
          aria-label={
            archivedCount > 0
              ? t('search.openArchiveCount', { count: archivedCount })
              : t('search.openArchive')
          }
        >
          <IconArchive size={14} />
          {t('search.archive')}
          {archivedCount > 0 && (
            <span className="toolbar__archive-badge" aria-hidden="true">
              {archivedCount}
            </span>
          )}
        </button>
      </div>

      {/* Списки фильтров — селекты в стиле shadcn (портал + иконки +
          галочка выбранного); лейбл попапа дублирует aria-подпись */}
      <div className="toolbar__row toolbar__row--filters">
        <Select
          value={filters.columnId ?? 'all'}
          onChange={(value) => set({ columnId: value === 'all' ? null : value })}
          options={columnOptions}
          label={t('filter.column')}
          ariaLabel={t('filter.column')}
        />

        <Select
          value={filters.priority}
          onChange={(value) => set({ priority: value })}
          options={priorityOptions}
          label={t('filter.priority')}
          ariaLabel={t('filter.priority')}
        />

        <Select
          value={filters.tag}
          onChange={(value) => set({ tag: value })}
          options={tagOptions}
          label={t('filter.tag')}
          ariaLabel={t('filter.tag')}
          disabled={tags.length === 0}
        />

        <Select
          value={filters.date}
          onChange={(value) => set({ date: value })}
          options={dateOptions}
          label={t('filter.date')}
          ariaLabel={t('filter.date')}
        />
      </div>
    </div>
  );
}
// ============================================================
// [END: Панель поиска и фильтров]
// ============================================================
