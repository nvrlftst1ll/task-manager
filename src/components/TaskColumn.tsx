// ============================================================
// [START: Колонка канбан-доски]
// Droppable- и sortable-зона столбца (useSortable даёт и то,
// и другое): карточки можно бросить в любой столбец (подсветка
// isOver), а сам столбец перетаскивается за грип в заголовке
// (порядок сохраняется через columns.reorder). Порог клика
// 6px у PointerSensor отделяет клики по кнопкам меню от drag.
// В заголовке — единое меню «⋮»: переименовать / удалить,
// секция «Цвет» (5 свотчей COLUMN_COLORS — смена цвета
// СУЩЕСТВУЮЩЕГО столбца через columns.setColor) и секция
// «Архивировать выполненные» (у КАЖДОГО столбца): у isDone-столбца
// — «все выполненные» и по тегу, у остальных — отключённый пункт
// с подсказкой. Меню закрывается по клику вне и Esc.
// ============================================================
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { COLUMN_COLORS, type BoardColumn, type ColumnColor, type Task } from '../types';
import { collectTagCounts, pluralizeTasks } from '../lib/archive';
import { sortTasks } from '../lib/filters';
import { useTranslation } from '../lib/i18n';
import { resolveTagColor } from '../lib/tags';
import { useColumnsStore } from '../store/columnsStore';
import { useTagsStore } from '../store/tagsStore';
import { useTasksStore } from '../store/tasksStore';
import { TaskCard } from './TaskCard';
import { TagChip } from './TagChip';
import { IconGrip, IconMoreVertical } from './icons';

interface TaskColumnProps {
  column: BoardColumn;
  tasks: Task[];
  /** Открыть модал переименования столбца. */
  onRename: () => void;
  /** Открыть диалог удаления столбца. */
  onDelete: () => void;
}

export function TaskColumn({ column, tasks, onRename, onDelete }: TaskColumnProps) {
  // useSortable = useDraggable + useDroppable: столбец и принимает
  // карточки, и сам перетаскивается за грип. data.type отличает
  // drag столбца от drag карточки в KanbanBoard
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    isOver,
    isDragging,
    transform,
    transition,
  } = useSortable({
    id: column.id,
    data: { type: 'column' },
    // 150ms — согласовано с CSS-правилом .board-col (transition transform)
    transition: { duration: 150, easing: 'ease' },
  });
  const columnsCount = useColumnsStore((s) => s.columns.length);
  const setColor = useColumnsStore((s) => s.setColor);
  const archiveDoneInColumn = useTasksStore((s) => s.archiveDoneInColumn);
  // Тег-чипы пунктов архивации тонированы цветами владельца
  const tagColors = useTagsStore((s) => s.tagColors);
  const { t, language } = useTranslation();
  const sorted = useMemo(() => sortTasks(tasks), [tasks]);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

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
   * Массовая архивация из меню столбца: скоуп — только этот столбец
   * (undefined = «все выполненные», иначе — задачи с этим тегом).
   */
  const runArchiveAction = (tag?: string) => {
    runMenuAction(() => void archiveDoneInColumn(column.id, tag));
  };

  /**
   * Выбор цвета из секции «Цвет»: меню закрывается (как у других
   * действий), ошибка показывается тостом в самом setColor
   * (reject гасим — unhandled rejection не нужен).
   */
  const runColorAction = (color: ColumnColor) => {
    runMenuAction(() => {
      setColor(column.id, color).catch(() => undefined);
    });
  };

  // Теги задач этого столбца — для пунктов секции архивации
  // (все задачи столбца с isDone считаются выполненными)
  const doneTagCounts = useMemo(() => collectTagCounts(tasks), [tasks]);

  return (
    <section
      ref={setNodeRef}
      data-column-id={column.id}
      className={`board-col board-col--${column.color}${isOver ? ' board-col--over' : ''}${isDragging ? ' board-col--dragging' : ''}`}
      style={{
        // Сдвиг смещаемых столбцов во время сортировки (translateX)
        transform: CSS.Translate.toString(transform),
        transition: transition ?? undefined,
      }}
      aria-label={t('column.aria', { title: column.title })}
    >
      <div className={`board-col__strip board-col__strip--${column.color}`} aria-hidden="true" />

      <header className="board-col__head">
        <button
          type="button"
          ref={setActivatorNodeRef}
          className="board-col__handle"
          title={t('column.dragHandle')}
          aria-label={t('column.dragHandle')}
          {...attributes}
          {...listeners}
        >
          <IconGrip size={14} />
        </button>
        <span className={`board-col__dot board-col__dot--${column.color}`} aria-hidden="true" />
        <h2 className="board-col__title">{column.title}</h2>
        <span className="board-col__count">{sorted.length}</span>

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
            <div className="board-col__dropdown board-col__dropdown--archive" role="menu">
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

              {/* Секция смены цвета СУЩЕСТВУЮЩЕГО столбца: один из
                  свотчей всегда отмечен — «отсутствия» цвета не бывает */}
              <div className="board-col__dropdown-separator" aria-hidden="true" />
              <span className="board-col__dropdown-head">{t('column.colorSection')}</span>
              <div
                className="board-col__swatches"
                role="group"
                aria-label={t('column.colorSection')}
              >
                {COLUMN_COLORS.map((option) => (
                  <button
                    key={option}
                    type="button"
                    role="menuitemradio"
                    aria-checked={column.color === option}
                    aria-label={t(`color.${option}`)}
                    title={t(`color.${option}`)}
                    className={`board-col__swatch board-col__swatch--${option}${
                      column.color === option ? ' board-col__swatch--active' : ''
                    }`}
                    onClick={() => runColorAction(option)}
                  />
                ))}
              </div>

              {/* Секция массовой архивации есть в меню каждого столбца */}
              <div className="board-col__dropdown-separator" aria-hidden="true" />
              <span className="board-col__dropdown-head">{t('column.archiveDone')}</span>

              {column.isDone ? (
                sorted.length > 0 ? (
                  <>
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
                        <TagChip tag={tag} color={resolveTagColor(tag, tagColors)} />
                        {count} {pluralizeTasks(count, language)}
                      </button>
                    ))}
                  </>
                ) : (
                  <button
                    type="button"
                    role="menuitem"
                    className="board-col__dropdown-item"
                    disabled
                  >
                    {t('column.archiveNothing')}
                  </button>
                )
              ) : (
                <button
                  type="button"
                  role="menuitem"
                  className="board-col__dropdown-item"
                  disabled
                  title={t('column.archiveNotAvailableHint')}
                >
                  {t('column.archiveNotAvailable')}
                </button>
              )}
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
