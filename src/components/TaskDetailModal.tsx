// ============================================================
// [START: Модал деталей задачи]
// Просмотр всех полей + быстрые действия: смена столбца
// (селект из columnsStore + кнопка «Вернуть в To Do»),
// редактирование (переход в форму), удаление (диалог подтверждения).
// Для выполненных задач (в isDone-столбце) — кнопка «В архив».
// Чек-боксы чек-листов в описании интерактивны: клик переключает
// маркер [ ]/[x] в тексте описания через updateTask (чистая
// логика — toggleCheckboxAt из src/lib/markdown.ts).
// Чипы тегов кликабельны: открывают палитру выбора цвета тега
// (тегиStore.setColor текущего владельца — оптимистично, чип
// перекрашивается мгновенно; ошибка — тост и откат стора).
// ============================================================
import { useCallback, useMemo } from 'react';
import { colorToHex } from '../lib/color';
import { formatDeadlineFull } from '../lib/format';
import { useTranslation } from '../lib/i18n';
import { toggleCheckboxAt } from '../lib/markdown';
import { resolveTagColor } from '../lib/tags';
import { useColumnsStore } from '../store/columnsStore';
import { useSessionStore } from '../store/sessionStore';
import { useTagsStore } from '../store/tagsStore';
import { useTasksStore } from '../store/tasksStore';
import { useUiStore } from '../store/uiStore';
import { MarkdownView } from './Markdown';
import { Modal } from './Modal';
import { Select, ColumnDot, type SelectOption } from './Select';
import { TagChip } from './TagChip';
import { IconArchive, IconPencil, IconRotateCcw, IconTrash } from './icons';
import type { TagColorValue } from '../types';

export function TaskDetailModal() {
  const detailTaskId = useUiStore((s) => s.detailTaskId);
  const closeDetail = useUiStore((s) => s.closeDetail);
  const openForm = useUiStore((s) => s.openForm);
  const askDelete = useUiStore((s) => s.askDelete);
  const moveTask = useTasksStore((s) => s.moveTask);
  const archiveTask = useTasksStore((s) => s.archiveTask);
  const updateTask = useTasksStore((s) => s.updateTask);
  const columns = useColumnsStore((s) => s.columns);
  const task = useTasksStore((s) => s.tasks.find((t) => t.id === detailTaskId) ?? null);
  // Цвета тегов текущего владельца + профиль для ownerId записи
  const tagColors = useTagsStore((s) => s.tagColors);
  const setTagColor = useTagsStore((s) => s.setColor);
  const profile = useSessionStore((s) => s.profile);
  const { t, language } = useTranslation();

  /**
   * Выбор цвета тега в палитре чипа: оптимистичная запись стора
   * (тост и откат — внутри setColor при ошибке; reject гасим —
   * ошибка уже показана, попап закрыт).
   */
  const pickTagColor = (tag: string, color: TagColorValue) => {
    if (!profile) return;
    setTagColor(profile.id, tag, color).catch(() => undefined);
  };

  // Стабильное замыкание для MarkdownView (perfomance-review F6):
  // инлайн-колбэк побеждал memo и пересоздавал components-объект,
  // заставляя react-markdown перепарсить описание на каждый рендер
  const handleToggleCheckbox = useCallback(
    (index: number) => {
      if (!task) return;
      void updateTask(task.id, {
        description: toggleCheckboxAt(task.description, index),
      });
    },
    [task, updateTask],
  );

  // Быстрое действие доступно, только если дефолтный столбец To Do существует
  const canReturnToTodo =
    task !== null && task.columnId !== 'todo' && columns.some((c) => c.id === 'todo');
  // «В архив» — только для выполненных задач (в столбце с isDone)
  const canArchive = task !== null && columns.some((c) => c.id === task.columnId && c.isDone);

  // Опции списка столбцов: точка цвета + название (стиль shadcn)
  const columnOptions = useMemo<ReadonlyArray<SelectOption<string>>>(
    () =>
      columns.map((column) => ({
        value: column.id,
        label: column.title,
        icon: <ColumnDot color={colorToHex(column.color)} />,
      })),
    [columns],
  );

  return (
    <Modal open={Boolean(task)} title={t('detail.title')} onClose={closeDetail} className="modal--task-detail">
      {task && (
        <div className="detail">
          <h4 className="detail__title">{task.title}</h4>

          <div className="field">
            <span className="field__label">{t('detail.column')}</span>
            <div className="detail__column">
              {/* Селект смены столбца в стиле shadcn: смена переносит
                  задачу сразу (как прежний нативный select) */}
              <Select
                value={task.columnId}
                onChange={(value) => void moveTask(task.id, value)}
                options={columnOptions}
                ariaLabel={t('taskForm.columnAria')}
              />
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
                      <TagChip
                        key={tag}
                        tag={tag}
                        color={resolveTagColor(tag, tagColors)}
                        onPickColor={(color) => pickTagColor(tag, color)}
                      />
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
              {/* Разметка рендерится безопасно — без сырого HTML (см. Markdown.tsx).
                  Чек-боксы чек-листов кликабельны: колбэк стабилен между
                  рендерами без изменения задачи (useCallback) — memo
                  MarkdownView держится и не перепарсивает описание.
                  Модал не перемонтируется: описание меняется текстом,
                  остальные поля (селект столбца и т.д.) сохраняют состояние. */}
              <div className="detail__desc">
                <MarkdownView
                  text={task.description}
                  onToggleCheckbox={handleToggleCheckbox}
                />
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
            <button type="button" className="btn btn--danger-ghost" onClick={() => askDelete(task.id)}>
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
