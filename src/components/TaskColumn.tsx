// ============================================================
// [START: Колонка канбан-доски]
// Droppable-зона столбца: карточки можно бросить в любой столбец,
// при наведении столбец подсвечивается. В заголовке — меню «⋮»
// (переименовать / удалить), закрывающееся по клику вне и Esc.
// У столбца с isDone дополнительно есть кнопка «Архивировать
// выполненные» с дропдауном: все выполненные или по одному тегу.
// ============================================================
import { useEffect, useMemo, useRef, useState } from 'react';
import { useDroppable } from '@dnd-kit/core';
import type { BoardColumn, Task } from '../types';
import { collectTagCounts, pluralizeTasks } from '../lib/archive';
import { sortTasks } from '../lib/filters';
import { useTranslation } from '../lib/i18n';
import { useColumnsStore } from '../store/columnsStore';
import { useTasksStore } from '../store/tasksStore';
import { TaskCard } from './TaskCard';
import { IconArchive, IconMoreVertical } from './icons';

interface TaskColumnProps {
  column: BoardColumn;
  tasks: Task[];
  /** Открыть модал переименования столбца. */
  onRename: () => void;
  /** Открыть диалог удаления столбца. */
  onDelete: () => void;
}

export function TaskColumn({ column, tasks, onRename, onDelete }: TaskColumnProps) {
  const { setNodeRef, isOver } = useDroppable({ id: column.id });
  const columnsCount = useColumnsStore((s) => s.columns.length);
  const archiveDoneTasks = useTasksStore((s) => s.archiveDoneTasks);
  const { t, language } = useTranslation();
  const sorted = useMemo(() => sortTasks(tasks), [tasks]);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [archiveMenuOpen, setArchiveMenuOpen] = useState(false);
  const archiveMenuRef = useRef<HTMLDivElement | null>(null);

  // Клик вне меню или Esc закрывают дропдаун (только пока он открыт)
  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  // Тот же паттерн закрытия для дропдауна «Архивировать выполненные»
  useEffect(() => {
    if (!archiveMenuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (archiveMenuRef.current && !archiveMenuRef.current.contains(event.target as Node)) {
        setArchiveMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setArchiveMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [archiveMenuOpen]);

  // Ограничения удаления: Done защищён семантикой, последний столбец — инвариантом доски
  const deleteDisabled = column.isDone || columnsCount <= 1;
  const deleteTitle = column.isDone
    ? t('column.deleteDoneDisabled')
    : columnsCount <= 1
      ? t('column.deleteLastDisabled')
      : t('column.deleteTitle');

  /** Выбор пункта меню: закрыть дропдаун и вызвать действие. */
  const runMenuAction = (action: () => void) => {
    setMenuOpen(false);
    action();
  };

  /**
   * Выбор пункта массовой архивации: закрыть дропдаун и вызвать
   * действие с тегом (undefined = «все выполненные»).
   */
  const runArchiveAction = (tag?: string) => {
    setArchiveMenuOpen(false);
    void archiveDoneTasks(tag);
  };

  // Теги выполненных задач этого столбца — для пунктов дропдауна
  // (все задачи столбца с isDone считаются выполненными)
  const doneTagCounts = useMemo(() => collectTagCounts(tasks), [tasks]);

  return (
    <section
      ref={setNodeRef}
      data-column-id={column.id}
      className={`board-col board-col--${column.color}${isOver ? ' board-col--over' : ''}`}
      aria-label={t('column.aria', { title: column.title })}
    >
      <div className={`board-col__strip board-col__strip--${column.color}`} aria-hidden="true" />

      <header className="board-col__head">
        <span className={`board-col__dot board-col__dot--${column.color}`} aria-hidden="true" />
        <h2 className="board-col__title">{column.title}</h2>
        <span className="board-col__count">{sorted.length}</span>

        {column.isDone && sorted.length > 0 && (
          <div className="board-col__archive" ref={archiveMenuRef}>
            <button
              type="button"
              className={`icon-btn board-col__menu-btn${archiveMenuOpen ? ' board-col__menu-btn--open' : ''}`}
              onClick={() => setArchiveMenuOpen((open) => !open)}
              aria-label={t('column.archiveDone')}
              aria-haspopup="menu"
              aria-expanded={archiveMenuOpen}
              title={t('column.archiveDone')}
            >
              <IconArchive size={14} />
            </button>

            {archiveMenuOpen && (
              <div className="board-col__dropdown board-col__dropdown--archive" role="menu">
                <span className="board-col__dropdown-head">{t('column.archiveDone')}</span>
                <button
                  type="button"
                  role="menuitem"
                  className="board-col__dropdown-item"
                  onClick={() => runArchiveAction()}
                >
                  {t('column.archiveAllDone', { count: sorted.length })}
                </button>
                {doneTagCounts.map(({ tag, count }) => (
                  <button
                    key={tag}
                    type="button"
                    role="menuitem"
                    className="board-col__dropdown-item"
                    onClick={() => runArchiveAction(tag)}
                  >
                    <span className="task-card__tag">#{tag}</span>
                    {count} {pluralizeTasks(count, language)}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="board-col__menu" ref={menuRef}>
          <button
            type="button"
            className={`icon-btn board-col__menu-btn${menuOpen ? ' board-col__menu-btn--open' : ''}`}
            onClick={() => setMenuOpen((open) => !open)}
            aria-label={t('column.menu', { title: column.title })}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
          >
            <IconMoreVertical size={14} />
          </button>

          {menuOpen && (
            <div className="board-col__dropdown" role="menu">
              <button
                type="button"
                role="menuitem"
                className="board-col__dropdown-item"
                onClick={() => runMenuAction(onRename)}
              >
                {t('column.rename')}
              </button>
              <button
                type="button"
                role="menuitem"
                className="board-col__dropdown-item board-col__dropdown-item--danger"
                disabled={deleteDisabled}
                title={deleteTitle}
                onClick={() => {
                  if (!deleteDisabled) runMenuAction(onDelete);
                }}
              >
                {t('common.delete')}
              </button>
            </div>
          )}
        </div>
      </header>

      <div className="board-col__list">
        {sorted.length === 0 ? (
          <p className="board-col__empty">{t('column.empty')}</p>
        ) : (
          sorted.map((task) => <TaskCard key={task.id} task={task} isDone={column.isDone} />)
        )}
      </div>
    </section>
  );
}
// ============================================================
// [END: Колонка канбан-доски]
// ============================================================
