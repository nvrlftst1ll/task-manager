// ============================================================
// [START: Модал деталей задачи]
// Просмотр всех полей + быстрые действия: смена столбца
// (селект из columnsStore + кнопка «Вернуть в To Do»),
// редактирование (переход в форму), удаление (диалог подтверждения).
// Для выполненных задач (в isDone-столбце) — кнопка «В архив».
// ============================================================
import { formatDeadlineFull } from '../lib/format';
import { useTranslation } from '../lib/i18n';
import { useColumnsStore } from '../store/columnsStore';
import { useTasksStore } from '../store/tasksStore';
import { useUiStore } from '../store/uiStore';
import { MarkdownView } from './Markdown';
import { Modal } from './Modal';
import { IconArchive, IconPencil, IconRotateCcw, IconTrash } from './icons';

export function TaskDetailModal() {
  const detailTaskId = useUiStore((s) => s.detailTaskId);
  const closeDetail = useUiStore((s) => s.closeDetail);
  const openForm = useUiStore((s) => s.openForm);
  const askDelete = useUiStore((s) => s.askDelete);
  const moveTask = useTasksStore((s) => s.moveTask);
  const archiveTask = useTasksStore((s) => s.archiveTask);
  const columns = useColumnsStore((s) => s.columns);
  const task = useTasksStore((s) => s.tasks.find((t) => t.id === detailTaskId) ?? null);
  const { t, language } = useTranslation();

  // Быстрое действие доступно, только если дефолтный столбец To Do существует
  const canReturnToTodo =
    task !== null && task.columnId !== 'todo' && columns.some((c) => c.id === 'todo');
  // «В архив» — только для выполненных задач (в столбце с isDone)
  const canArchive = task !== null && columns.some((c) => c.id === task.columnId && c.isDone);

  return (
    <Modal open={Boolean(task)} title={t('detail.title')} onClose={closeDetail}>
      {task && (
        <div className="detail">
          <h4 className="detail__title">{task.title}</h4>

          <div className="field">
            <span className="field__label">{t('detail.column')}</span>
            <div className="detail__column">
              <select
                className="select"
                value={task.columnId}
                onChange={(e) => void moveTask(task.id, e.target.value)}
                aria-label={t('taskForm.columnAria')}
              >
                {columns.map((column) => (
                  <option key={column.id} value={column.id}>
                    {column.title}
                  </option>
                ))}
              </select>
              {canReturnToTodo && (
                <button
                  type="button"
                  className="btn btn--ghost"
                  onClick={() => void moveTask(task.id, 'todo')}
                >
                  <IconRotateCcw size={14} />
                  {t('detail.returnToTodo')}
                </button>
              )}
            </div>
          </div>

          <dl className="detail__rows">
            <div className="detail__row">
              <dt>{t('detail.priority')}</dt>
              <dd>
                <span className={`chip chip--prio-${task.priority}`}>
                  {t(`priority.${task.priority}`)}
                </span>
              </dd>
            </div>
            <div className="detail__row">
              <dt>{t('detail.deadline')}</dt>
              <dd>
                {task.deadline
                  ? formatDeadlineFull(task.deadline, language)
                  : t('detail.deadlineNotSet')}
              </dd>
            </div>
            <div className="detail__row">
              <dt>{t('detail.tags')}</dt>
              <dd>
                {task.tags.length > 0
                  ? task.tags.map((tag) => (
                      <span key={tag} className="task-card__tag">
                        #{tag}
                      </span>
                    ))
                  : t('detail.noTags')}
              </dd>
            </div>
            <div className="detail__row">
              <dt>{t('detail.created')}</dt>
              <dd>{formatDeadlineFull(task.createdAt, language)}</dd>
            </div>
            <div className="detail__row">
              <dt>{t('detail.updated')}</dt>
              <dd>{formatDeadlineFull(task.updatedAt, language)}</dd>
            </div>
          </dl>

          {/*
          ============================================================
          [START: Описание задачи — рендер Markdown]
          ============================================================
          */}
          {task.description.trim() !== '' && (
            <div className="field">
              <span className="field__label">{t('detail.description')}</span>
              {/* Разметка рендерится безопасно — без сырого HTML (см. Markdown.tsx) */}
              <div className="detail__desc">
                <MarkdownView text={task.description} />
              </div>
            </div>
          )}
          {/*
          ============================================================
          [END: Описание задачи — рендер Markdown]
          ============================================================
          */}

          <footer className="modal__foot">
            {canArchive && task && (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  // Архивируем и закрываем детали: задача уходит с доски
                  closeDetail();
                  void archiveTask(task.id);
                }}
              >
                <IconArchive size={14} />
                {t('detail.archive')}
              </button>
            )}
            <button type="button" className="btn btn--danger" onClick={() => askDelete(task.id)}>
              <IconTrash size={14} />
              {t('common.delete')}
            </button>
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => openForm('edit', task.id)}
            >
              <IconPencil size={14} />
              {t('detail.edit')}
            </button>
          </footer>
        </div>
      )}
    </Modal>
  );
}
// ============================================================
// [END: Модал деталей задачи]
// ============================================================
