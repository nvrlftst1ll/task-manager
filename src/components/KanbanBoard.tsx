// ============================================================
// [START: Канбан-доска (DndContext + DragOverlay)]
// Столбцы приходят из columnsStore (динамические). Перетаскивание
// Pointer-сенсором (порог 6px отделяет клик от drag) и с клавиатуры
// (Space — старт, стрелки — перемещение, Enter — бросить).
// Drop в столбец = перенос задачи через moveTask(taskId, columnId).
// В конце доски — плитка «Добавить столбец»; меню «⋮» в заголовке
// столбца открывает переименование и удаление.
// ============================================================
import { useState } from 'react';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import type { BoardColumn, Task } from '../types';
import { useTranslation } from '../lib/i18n';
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

export function KanbanBoard({ tasks }: { tasks: Task[] }) {
  const columns = useColumnsStore((s) => s.columns);
  const moveTask = useTasksStore((s) => s.moveTask);
  const { t } = useTranslation();
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);
  const [columnForm, setColumnForm] = useState<ColumnFormState>(null);
  const [deleteTarget, setDeleteTarget] = useState<BoardColumn | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { keyboardCodes: KEYBOARD_CODES }),
  );

  const activeTask = activeTaskId ? (tasks.find((t) => t.id === activeTaskId) ?? null) : null;
  const activeTaskIsDone = activeTask
    ? columns.some((c) => c.id === activeTask.columnId && c.isDone)
    : false;

  const handleDragStart = (event: DragStartEvent) => {
    setActiveTaskId(String(event.active.id));
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveTaskId(null);
    const over = event.over;
    if (!over) return;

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
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={() => setActiveTaskId(null)}
    >
      <div className="board">
        {columns.map((column) => (
          <TaskColumn
            key={column.id}
            column={column}
            tasks={tasks.filter((t) => t.columnId === column.id)}
            onRename={() => setColumnForm({ mode: 'rename', column })}
            onDelete={() => setDeleteTarget(column)}
          />
        ))}

        <button
          type="button"
          className="board-add"
          onClick={() => setColumnForm({ mode: 'create' })}
        >
          <IconPlus size={16} />
          {t('board.addColumn')}
        </button>
      </div>

      {/* Полупрозрачная копия карточки «в руке» */}
      <DragOverlay>
        {activeTask ? <TaskCardView task={activeTask} overlay isDone={activeTaskIsDone} /> : null}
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
