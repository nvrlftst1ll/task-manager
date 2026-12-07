// ============================================================
// [START: Канбан-доска (DndContext + DragOverlay)]
// Столбцы приходят из columnsStore (динамические). Перетаскивание
// Pointer-сенсором (порог 6px отделяет клик от drag) и с клавиатуры
// (Space — старт, стрелки — перемещение, Enter — бросить).
// Drop в столбец = перенос задачи через moveTask(taskId, columnId).
// Перетаскивание самого столбца (за грип в заголовке) —
// SortableContext с горизонтальной стратегией: optimistic-порядок
// через moveColumn и сохранение через columns.reorder(orderedIds).
// В конце доски — плитка «Добавить столбец» (вне сортировки);
// меню «⋮» в заголовке столбца открывает переименование и удаление.
//
// Прокрутка столбцов КОЛЕСОМ МЫШИ: пока курсор над списком карточек
// и список может промотаться по вертикали — колесо скроллит задачи
// (нативное поведение); когда вертикака недоступна (список исчерпан
// или курсор вне списка — заголовки, зазоры) — дельта колеса
// перенаправляется в горизонтальную прокрутку доски. Слушатель —
// нативный addEventListener с passive: false (React-синтетика
// регистрирует wheel как passive и не даёт preventDefault).
// ============================================================
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  rectIntersection,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  horizontalListSortingStrategy,
  sortableKeyboardCoordinates,
} from '@dnd-kit/sortable';
import type { BoardColumn, Task } from '../types';
import { useTranslation } from '../lib/i18n';
import { isCustomColor } from '../lib/color';
import { moveColumn, orderedIdsFrom } from '../lib/columns';
import {
  canScrollHorizontally,
  canScrollVertically,
  horizontalDeltaFrom,
} from '../lib/boardScroll';
import { useTasksStore } from '../store/tasksStore';
import { useColumnsStore } from '../store/columnsStore';
import { TaskColumn } from './TaskColumn';
import { TaskCardView } from './TaskCard';
import { ColumnFormModal, type ColumnFormState } from './ColumnFormModal';
import { ColumnConfirmDialog } from './ColumnConfirmDialog';
import { IconPlus } from './icons';

// Space стартует и завершает клавиатурное перетаскивание; Enter
// оставлен карточке (открыть детали), Esc — отмена drag
const KEYBOARD_CODES = {
  start: ['Space'],
  cancel: ['Escape'],
  end: ['Space'],
  up: ['ArrowUp'],
  down: ['ArrowDown'],
  left: ['ArrowLeft'],
  right: ['ArrowRight'],
};

/** Стабильная ссылка на «пустой столбец»: без неё каждый ре-рендер доски создавал бы новый [], ломая useMemo в TaskColumn. */
const EMPTY_TASKS: Task[] = [];

export function KanbanBoard({ tasks }: { tasks: Task[] }) {
  const columns = useColumnsStore((s) => s.columns);
  const moveTask = useTasksStore((s) => s.moveTask);
  const reorderColumns = useColumnsStore((s) => s.reorder);
  const { t } = useTranslation();
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);
  const [activeColumnId, setActiveColumnId] = useState<string | null>(null);
  const [columnForm, setColumnForm] = useState<ColumnFormState>(null);
  const [deleteTarget, setDeleteTarget] = useState<BoardColumn | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);

  // Перенаправление вертикального колеса в горизонтальную прокрутку
  // столбцов. Слушатель живёт на .board (не на документе): события из
  // модалок и дропдаунов вне доски сюда не попадают. Пересоздания не
  // требует — читает состояние из DOM на каждом событии.
  useEffect(() => {
    const board = boardRef.current;
    if (!board) return;

    const onWheel = (event: WheelEvent) => {
      if (event.defaultPrevented) return;
      // Сугубо горизонтальный жест (тачпад, наклон колеса): браузер
      // и так скроллит .board по deltaX — не вмешиваемся
      if (event.deltaY === 0) return;

      // Колесо над списком карточек: пока задачи могут промотаться
      // по вертикали — отдаём дельту им (нативный скролл)
      const target = event.target;
      const list =
        target instanceof Element ? target.closest('.board-col__list') : null;
      if (list instanceof HTMLElement && canScrollVertically(list, event.deltaY)) {
        return;
      }

      // Вертикаль исчерпана (или курсор вне списков): дельта колеса
      // едет в горизонтальную прокрутку доски, если ей есть куда
      const delta = horizontalDeltaFrom(event.deltaY, event.deltaX);
      if (delta === 0 || !canScrollHorizontally(board, delta)) return;
      event.preventDefault();
      board.scrollLeft += delta;
    };

    board.addEventListener('wheel', onWheel, { passive: false });
    return () => board.removeEventListener('wheel', onWheel);
  }, []);

  // sortableKeyboardCoordinates: стрелки переносят перетаскиваемый
  // элемент к соседнему droppable (для столбцов — соседний столбец),
  // а не на фиксированный шаг пикселей
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      keyboardCodes: KEYBOARD_CODES,
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  /** Коллизии: для drag столбца — ближайший центр (предсказуемый порядок в горизонтали), для карточек — прежний rectIntersection. */
  const collisionDetection: CollisionDetection = useCallback((args) => {
    if (args.active.data.current?.type === 'column') {
      return closestCenter(args);
    }
    return rectIntersection(args);
  }, []);

  const activeTask = activeTaskId ? (tasks.find((t) => t.id === activeTaskId) ?? null) : null;
  const activeTaskIsDone = activeTask
    ? columns.some((c) => c.id === activeTask.columnId && c.isDone)
    : false;
  const activeColumn = activeColumnId
    ? (columns.find((c) => c.id === activeColumnId) ?? null)
    : null;
  const activeColumnTaskCount = activeColumn
    ? tasks.filter((t) => t.columnId === activeColumn.id).length
    : 0;

  // ============================================================
  // [START: Группировка задач по столбцам (perfomance-review F2)]
  // Раньше каждый столбец получал tasks.filter(...) — новый массив
  // на каждый ре-рендер доски (identity churn): useMemo(sortTasks)
  // внутри TaskColumn никогда не срабатывал, а memo карточек
  // побежддался. Один проход по tasks строит Map со СТАБИЛЬНЫМИ
  // ссылками на массивы столбцов, пока сам tasks не изменился:
  // ре-рендер доски по посторонней причине (drag start/end, модалки)
  // больше не пересортировывает столбцы и не ре-рендерит карточки.
  // ============================================================
  const tasksByColumn = useMemo(() => {
    const map = new Map<string, Task[]>();
    for (const task of tasks) {
      const bucket = map.get(task.columnId);
      if (bucket) bucket.push(task);
      else map.set(task.columnId, [task]);
    }
    return map;
  }, [tasks]);
  // ============================================================
  // [END: Группировка задач по столбцам]
  // ============================================================

  const handleDragStart = (event: DragStartEvent) => {
    // Перетаскивание столбца помечаем отдельным id, чтобы DragOverlay
    // показал компактный «призрак» столбца, а не карточку
    if (event.active.data.current?.type === 'column') {
      setActiveColumnId(String(event.active.id));
      return;
    }
    setActiveTaskId(String(event.active.id));
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const isColumnDrag = event.active.data.current?.type === 'column';
    if (isColumnDrag) setActiveColumnId(null);
    else setActiveTaskId(null);

    const over = event.over;
    if (!over) return;

    if (isColumnDrag) {
      const dragId = String(event.active.id);
      const overId = String(over.id);
      // бросили на место — порядок не менялся
      if (overId === dragId) return;
      const reordered = moveColumn(columns, dragId, overId);
      if (reordered === columns) return;
      // тост и откат уже выполнены в сторе; проброс погашен здесь
      void reorderColumns(orderedIdsFrom(reordered)).catch(() => undefined);
      return;
    }

    // существующая логика карточек — без изменений
    const taskId = String(event.active.id);
    const targetColumnId = String(over.id);
    if (!columns.some((column) => column.id === targetColumnId)) return;

    // no-op, если карточку бросили в её же столбец
    const task = useTasksStore.getState().tasks.find((t) => t.id === taskId);
    if (task && task.columnId !== targetColumnId) {
      void moveTask(taskId, targetColumnId);
    }
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collisionDetection}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={() => {
        setActiveTaskId(null);
        setActiveColumnId(null);
      }}
    >
      <div className="board" ref={boardRef}>
        {/* SortableContext: перетаскивание столбцов за грип; items —
            id столбцов в текущем порядке. Плитка «Добавить столбец»
            не участвует в сортировке (вне контекста и без useSortable) */}
        <SortableContext
          items={columns.map((column) => column.id)}
          strategy={horizontalListSortingStrategy}
        >
          {columns.map((column) => (
            <TaskColumn
              key={column.id}
              column={column}
              tasks={tasksByColumn.get(column.id) ?? EMPTY_TASKS}
              onRename={() => setColumnForm({ mode: 'rename', column })}
              onDelete={() => setDeleteTarget(column)}
            />
          ))}
        </SortableContext>

        <button
          type="button"
          className="board-add"
          onClick={() => setColumnForm({ mode: 'create' })}
        >
          <IconPlus size={16} />
          {t('board.addColumn')}
        </button>
      </div>

      {/* Полупрозрачная копия «в руке»: карточка либо компактный
          призрак столбца (заголовок и счётчик) при drag столбца */}
      <DragOverlay>
        {activeTask ? (
          <TaskCardView task={activeTask} overlay isDone={activeTaskIsDone} />
        ) : activeColumn ? (
          <div className="board-col__ghost">
            {/* Кастомный hex — класс *--custom + инлайн-переменная цвета */}
            <span
              className={`board-col__dot board-col__dot--${
                isCustomColor(activeColumn.color) ? 'custom' : activeColumn.color
              }`}
              style={
                isCustomColor(activeColumn.color)
                  ? ({ '--custom-color': activeColumn.color } as CSSProperties)
                  : undefined
              }
              aria-hidden="true"
            />
            <span className="board-col__ghost-title">{activeColumn.title}</span>
            <span className="board-col__ghost-count">{activeColumnTaskCount}</span>
          </div>
        ) : null}
      </DragOverlay>

      {/* Модальные слои доски: создание/переименование и удаление столбцов */}
      <ColumnFormModal state={columnForm} onClose={() => setColumnForm(null)} />
      <ColumnConfirmDialog column={deleteTarget} onClose={() => setDeleteTarget(null)} />
    </DndContext>
  );
}
// ============================================================
// [END: Канбан-доска]
// ============================================================
