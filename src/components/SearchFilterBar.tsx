// ============================================================
// [START: Панель поиска и фильтров]
// Ctrl+F (и меню «Найти задачи») фокусируют поле через
// searchFocusSignal из ui-стора. Фильтрация происходит в
// BoardPage чистой функцией filterTasks. Фильтр по столбцу
// берёт список из columnsStore (динамические столбцы доски).
// ============================================================
import { useEffect, useRef } from 'react';
import { PRIORITIES } from '../types';
import { hasActiveFilters, type TaskFilters } from '../lib/filters';
import { useTranslation, type TranslationKey } from '../lib/i18n';
import { useColumnsStore } from '../store/columnsStore';
import { useTasksStore } from '../store/tasksStore';
import { useUiStore } from '../store/uiStore';
import { IconArchive, IconRotateCcw, IconSearch } from './icons';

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

      <div className="toolbar__row toolbar__row--filters">
        <select
          className="select"
          value={filters.columnId ?? 'all'}
          onChange={(e) => set({ columnId: e.target.value === 'all' ? null : e.target.value })}
          aria-label={t('filter.column')}
        >
          <option value="all">{t('filter.allColumns')}</option>
          {columns.map((column) => (
            <option key={column.id} value={column.id}>
              {column.title}
            </option>
          ))}
        </select>

        <select
          className="select"
          value={filters.priority}
          onChange={(e) => set({ priority: e.target.value as TaskFilters['priority'] })}
          aria-label={t('filter.priority')}
        >
          <option value="all">{t('filter.anyPriority')}</option>
          {PRIORITIES.map((priority) => (
            <option key={priority} value={priority}>
              {t(`priority.${priority}`)}
            </option>
          ))}
        </select>

        <select
          className="select"
          value={filters.tag}
          onChange={(e) => set({ tag: e.target.value })}
          aria-label={t('filter.tag')}
          disabled={tags.length === 0}
        >
          <option value="all">{t('filter.allTags')}</option>
          {tags.map((tag) => (
            <option key={tag} value={tag}>
              #{tag}
            </option>
          ))}
        </select>

        <select
          className="select"
          value={filters.date}
          onChange={(e) => set({ date: e.target.value as TaskFilters['date'] })}
          aria-label={t('filter.date')}
        >
          {DATE_OPTIONS.map(([value, labelKey]) => (
            <option key={value} value={value}>
              {t(labelKey)}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
// ============================================================
// [END: Панель поиска и фильтров]
// ============================================================
