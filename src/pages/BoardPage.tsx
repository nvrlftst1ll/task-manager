// ============================================================
// [START: Главный экран — канбан-доска с панелью поиска]
// Фильтрация чистой функцией filterTasks (покрыта тестами).
// Доска рендерится только после загрузки И задач, И столбцов.
// Отдельные пустые состояния: нет задач вообще / фильтр ничего
// не нашёл. Пользовательские столбцы показывают доску даже
// без задач (пустое состояние — только для дефолтной доски).
// ============================================================
import { useEffect, useMemo, useState } from 'react';
import { DEFAULT_COLUMN_IDS } from '../types';
import {
  DEFAULT_FILTERS,
  collectTags,
  filterTasks,
  hasActiveFilters,
  type TaskFilters,
} from '../lib/filters';
import { useTranslation } from '../lib/i18n';
import { useTasksStore } from '../store/tasksStore';
import { useColumnsStore } from '../store/columnsStore';
import { useBoardsStore } from '../store/boardsStore';
import { useUiStore } from '../store/uiStore';
import { KanbanBoard } from '../components/KanbanBoard';
import { SearchFilterBar } from '../components/SearchFilterBar';
import { IconPlus, IconRotateCcw } from '../components/icons';

export function BoardPage() {
  const tasks = useTasksStore((s) => s.tasks);
  const loading = useTasksStore((s) => s.loading);
  const columns = useColumnsStore((s) => s.columns);
  const columnsLoading = useColumnsStore((s) => s.loading);
  const boards = useBoardsStore((s) => s.boards);
  const activeBoardId = useBoardsStore((s) => s.activeBoardId);
  const openForm = useUiStore((s) => s.openForm);
  const { t } = useTranslation();
  const [filters, setFilters] = useState<TaskFilters>(DEFAULT_FILTERS);

  // Активная доска (v1.25.0): заголовок над доской — пользователь
  // видит, в какой доске работает (в сайдбаре — только подсветка)
  const activeBoard = boards.find((board) => board.id === activeBoardId) ?? null;

  // Если столбец из активного фильтра удалён — сбрасываем фильтр,
  // чтобы доска не «зависала» в пустом результате
  useEffect(() => {
    setFilters((prev) =>
      prev.columnId !== null && !columns.some((c) => c.id === prev.columnId)
        ? { ...prev, columnId: null }
        : prev,
    );
  }, [columns]);

  const visibleTasks = useMemo(() => filterTasks(tasks, filters), [tasks, filters]);
  const tags = useMemo(() => collectTags(tasks), [tasks]);
  const filtering = hasActiveFilters(filters);
  const nothingFound = tasks.length > 0 && visibleTasks.length === 0 && filtering;

  const ready = !loading && !columnsLoading;
  // Доска без задач имеет смысл, когда пользователь настроил свои столбцы
  const hasCustomColumns = columns.some((c) => !DEFAULT_COLUMN_IDS.includes(c.id));
  const showBoard = ready && !nothingFound && (tasks.length > 0 || hasCustomColumns);

  return (
    <div className="board-page">
      {activeBoard !== null && (
        <header className="board-heading">
          <h2 className="board-heading__title" title={activeBoard.name}>
            {activeBoard.name}
          </h2>
          <span className="board-heading__count">{t('board.taskCount', { count: tasks.length })}</span>
        </header>
      )}
      <SearchFilterBar
        filters={filters}
        onChange={setFilters}
        tags={tags}
        visibleCount={visibleTasks.length}
        totalCount={tasks.length}
      />

      {loading && <div className="board-loading">{t('board.loading')}</div>}

      {ready && tasks.length === 0 && !hasCustomColumns && (
        <div className="empty-state">
          <h3 className="empty-state__title">{t('board.emptyTitle')}</h3>
          <p className="empty-state__text">
            {t('board.emptyText')} <kbd>Ctrl+N</kbd>
          </p>
          <button
            type="button"
            className="btn btn--primary btn--lg"
            onClick={() => openForm('create')}
          >
            <IconPlus size={16} />
            {t('board.newTask')}
          </button>
        </div>
      )}

      {ready && nothingFound && (
        <div className="empty-state">
          <h3 className="empty-state__title">{t('board.nothingFoundTitle')}</h3>
          <p className="empty-state__text">{t('board.nothingFoundText')}</p>
          <button type="button" className="btn" onClick={() => setFilters({ ...DEFAULT_FILTERS })}>
            <IconRotateCcw size={14} />
            {t('board.resetFilters')}
          </button>
        </div>
      )}

      {showBoard && <KanbanBoard tasks={visibleTasks} />}
    </div>
  );
}
// ============================================================
// [END: Главный экран]
// ============================================================
