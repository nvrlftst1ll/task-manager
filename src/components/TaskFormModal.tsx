// ============================================================
// [START: Модальная форма задачи (создание и редактирование)]
// Валидация — чистая функция validateTaskForm: ошибки показываются
// у полей; ошибка от main-процесса (IPC) — общей строкой формы.
// Внутренний компонент монтируется только при открытии, поэтому
// локальное состояние формы инициализируется без эффектов.
// ============================================================
import { useMemo, useState, type FormEvent } from 'react';
import { PRIORITIES, type Priority, type Task } from '../types';
import {
  MAX_TAGS_COUNT,
  toTaskInput,
  validateTaskForm,
  type FormErrors,
  type TaskFormValues,
} from '../lib/validation';
import { colorToHex } from '../lib/color';
import { isoToLocalInput } from '../lib/format';
import { useTranslation } from '../lib/i18n';
import { resolveTagColor } from '../lib/tags';
import { useColumnsStore } from '../store/columnsStore';
import { useTagsStore } from '../store/tagsStore';
import { useTasksStore } from '../store/tasksStore';
import { useUiStore } from '../store/uiStore';
import { DateTimePicker } from './DateTimePicker';
import { MarkdownView } from './Markdown';
import { Modal } from './Modal';
import { Select, ColumnDot, type SelectOption } from './Select';
import { TagChip } from './TagChip';
import { IconPlus } from './icons';

/** Режим поля описания: редактирование Markdown-текста или предпросмотр. */
type DescriptionMode = 'editor' | 'preview';

function emptyValues(): TaskFormValues {
  return {
    title: '',
    description: '',
    deadline: '',
    priority: 'medium',
    tags: [],
    columnId: 'todo',
  };
}

function valuesFromTask(task: Task): TaskFormValues {
  return {
    title: task.title,
    description: task.description,
    deadline: isoToLocalInput(task.deadline),
    priority: task.priority,
    tags: [...task.tags],
    columnId: task.columnId,
  };
}

interface TaskFormProps {
  mode: 'create' | 'edit';
  task: Task | null;
}

/** Ключ перевода подписи приоритета (радио-кнопки формы и чипы). */
const PRIORITY_KEYS: Record<Priority, 'priority.low' | 'priority.medium' | 'priority.high'> = {
  low: 'priority.low',
  medium: 'priority.medium',
  high: 'priority.high',
};

/** Содержимое формы: живёт только пока открыто окно. */
function TaskForm({ mode, task }: TaskFormProps) {
  const closeForm = useUiStore((s) => s.closeForm);
  const showToast = useUiStore((s) => s.showToast);
  const createTask = useTasksStore((s) => s.createTask);
  const updateTask = useTasksStore((s) => s.updateTask);
  const columns = useColumnsStore((s) => s.columns);
  // Чипы тегов в форме только тонированы (не кликабельны — свой поток)
  const tagColors = useTagsStore((s) => s.tagColors);
  const { t } = useTranslation();

  const [values, setValues] = useState<TaskFormValues>(() =>
    task ? valuesFromTask(task) : emptyValues(),
  );
  const [errors, setErrors] = useState<FormErrors>({});
  const [tagInput, setTagInput] = useState('');
  const [saving, setSaving] = useState(false);
  // Режим описания: текст живёт в values.description (один state),
  // поэтому при переключении вкладок введённое не теряется
  const [descMode, setDescMode] = useState<DescriptionMode>('editor');

  // Опции списка столбцов: точка цвета столбца + название
  const columnOptions = useMemo<ReadonlyArray<SelectOption<string>>>(
    () =>
      columns.map((column) => ({
        value: column.id,
        label: column.title,
        icon: <ColumnDot color={colorToHex(column.color)} />,
      })),
    [columns],
  );

  const setField = (patch: Partial<TaskFormValues>) => setValues((prev) => ({ ...prev, ...patch }));

  /** Добавляет тег из поля ввода (Enter, запятая или кнопка). */
  const addTag = () => {
    const tag = tagInput.split(',')[0].trim();
    if (tag === '') return;
    if (values.tags.length >= MAX_TAGS_COUNT) {
      setErrors((e) => ({
        ...e,
        tags: t('taskForm.tagsTooMany', { max: MAX_TAGS_COUNT }),
      }));
      return;
    }
    if (!values.tags.includes(tag)) {
      setField({ tags: [...values.tags, tag] });
    }
    setTagInput('');
    setErrors((e) => ({ ...e, tags: undefined }));
  };

  const removeTag = (tag: string) => setField({ tags: values.tags.filter((t) => t !== tag) });

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();

    const fieldErrors = validateTaskForm(values);
    setErrors(fieldErrors);
    if (Object.values(fieldErrors).some(Boolean)) return;

    setSaving(true);
    try {
      // Столбец выбирается в самой форме (селект «Столбец»)
      const input = toTaskInput(values);
      if (mode === 'create') {
        await createTask(input);
        showToast(t('toast.taskCreated'));
      } else if (task) {
        await updateTask(task.id, input);
        showToast(t('toast.taskUpdated'));
      }
      closeForm();
    } catch (error) {
      // Ошибка серверной валидации (IPC) или записи в БД — в общую строку формы
      setErrors({
        form: error instanceof Error ? error.message : t('taskForm.saveFailed'),
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="form" onSubmit={(e) => void handleSubmit(e)} noValidate>
      <label className="field">
        <span className="field__label">{t('taskForm.titleLabel')}</span>
        <input
          className={`input${errors.title ? ' input--error' : ''}`}
          value={values.title}
          onChange={(e) => setField({ title: e.target.value })}
          placeholder={t('taskForm.titlePlaceholder')}
          autoFocus
          aria-invalid={Boolean(errors.title)}
        />
        {errors.title && <span className="field__error">{errors.title}</span>}
      </label>

      {/*
      ============================================================
      [START: Поле описания — редактор Markdown с предпросмотром]
      ============================================================
      */}
      <div className="field">
        <div className="field__head">
          <label className="field__label" htmlFor="task-form-description">
            {t('taskForm.description')}
          </label>
          <div className="segment-tabs" role="tablist" aria-label={t('taskForm.descriptionMode')}>
            <button
              type="button"
              role="tab"
              id="description-tab-editor"
              aria-selected={descMode === 'editor'}
              aria-controls="description-tabpanel"
              className={`segment-tab${descMode === 'editor' ? ' segment-tab--active' : ''}`}
              onClick={() => setDescMode('editor')}
            >
              {t('taskForm.editor')}
            </button>
            <button
              type="button"
              role="tab"
              id="description-tab-preview"
              aria-selected={descMode === 'preview'}
              aria-controls="description-tabpanel"
              className={`segment-tab${descMode === 'preview' ? ' segment-tab--active' : ''}`}
              onClick={() => setDescMode('preview')}
            >
              {t('taskForm.preview')}
            </button>
          </div>
        </div>

        <div
          role="tabpanel"
          id="description-tabpanel"
          aria-labelledby={
            descMode === 'editor' ? 'description-tab-editor' : 'description-tab-preview'
          }
        >
          {descMode === 'editor' ? (
            <textarea
              className="input input--area"
              id="task-form-description"
              value={values.description}
              onChange={(e) => setField({ description: e.target.value })}
              placeholder={t('taskForm.descriptionPlaceholder')}
              rows={3}
            />
          ) : (
            <div className="desc-preview">
              {values.description.trim() === '' ? (
                <p className="desc-preview__empty">{t('taskForm.previewEmpty')}</p>
              ) : (
                <MarkdownView text={values.description} />
              )}
            </div>
          )}
        </div>

        <p className="field__hint">{t('taskForm.markdownHint')}</p>
      </div>
      {/*
      ============================================================
      [END: Поле описания — редактор Markdown с предпросмотром]
      ============================================================
      */}

      <div className="form__row">
        {/*
        ============================================================
        [START: Поле дедлайна — пикер даты и времени]
        Замена нативному <input type="datetime-local">: системный
        попап Chrome не перекрашивается под темы приложения.
        DateTimePicker держит тот же формат значения ('' |
        'ГГГГ-ММ-ДДTЧЧ:ММ') — валидация и IPC не меняются.
        ============================================================
        */}
        <div className="field">
          <span className="field__label">{t('taskForm.deadline')}</span>
          <DateTimePicker
            value={values.deadline}
            onChange={(deadline) => setField({ deadline })}
            ariaLabel={t('taskForm.deadline')}
            error={Boolean(errors.deadline)}
          />
          {errors.deadline && <span className="field__error">{errors.deadline}</span>}
        </div>
        {/*
        ============================================================
        [END: Поле дедлайна]
        ============================================================
        */}

        <div className="field">
          <span className="field__label">{t('taskForm.priority')}</span>
          <div className="segmented" role="radiogroup" aria-label={t('taskForm.priority')}>
            {PRIORITIES.map((priority) => (
              <button
                key={priority}
                type="button"
                role="radio"
                aria-checked={values.priority === priority}
                className={`segmented__btn segmented__btn--${priority}${
                  values.priority === priority ? ' segmented__btn--active' : ''
                }`}
                onClick={() => setField({ priority })}
              >
                {t(PRIORITY_KEYS[priority])}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="field">
        <span className="field__label">{t('taskForm.column')}</span>
        {/* Селект столбца в стиле shadcn: лейбл поля уже над списком,
            попап открывается порталом поверх модальной формы */}
        <Select
          value={values.columnId}
          onChange={(value) => setField({ columnId: value })}
          options={columnOptions}
          ariaLabel={t('taskForm.columnAria')}
          error={Boolean(errors.columnId)}
          className="field__select"
        />
        {errors.columnId && <span className="field__error">{errors.columnId}</span>}
      </div>

      <div className="field">
        <span className="field__label">
          {t('taskForm.tags', { count: values.tags.length, max: MAX_TAGS_COUNT })}
        </span>
        <div className="tags-editor">
          {values.tags.map((tag) => (
            <TagChip
              key={tag}
              tag={tag}
              color={resolveTagColor(tag, tagColors)}
              onRemove={() => removeTag(tag)}
              removeLabel={t('taskForm.removeTag', { tag })}
            />
          ))}
          <div className="tags-editor__input">
            <input
              className="input"
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ',') {
                  e.preventDefault();
                  addTag();
                }
              }}
              placeholder={t('taskForm.tagPlaceholder')}
              aria-label={t('taskForm.tagLabel')}
            />
            <button
              type="button"
              className="icon-btn"
              onClick={addTag}
              aria-label={t('taskForm.addTag')}
            >
              <IconPlus size={14} />
            </button>
          </div>
        </div>
        {errors.tags && <span className="field__error">{errors.tags}</span>}
      </div>

      {errors.form && (
        <div className="form__error" role="alert">
          {errors.form}
        </div>
      )}

      <footer className="modal__foot">
        <button type="button" className="btn" onClick={closeForm}>
          {t('common.cancel')}
        </button>
        <button type="submit" className="btn btn--primary" disabled={saving}>
          {saving
            ? t('common.saving')
            : mode === 'create'
              ? t('taskForm.create')
              : t('common.save')}
        </button>
      </footer>
    </form>
  );
}

/** Обёртка: следит за состоянием ui-стора и монтирует форму. */
export function TaskFormModal() {
  const open = useUiStore((s) => s.formOpen);
  const mode = useUiStore((s) => s.formMode);
  const formTaskId = useUiStore((s) => s.formTaskId);
  const closeForm = useUiStore((s) => s.closeForm);
  const task = useTasksStore((s) => s.tasks.find((t) => t.id === formTaskId) ?? null);
  const { t } = useTranslation();

  const title = mode === 'create' ? t('taskForm.newTitle') : t('taskForm.editTitle');

  return (
    <Modal open={open} title={title} onClose={closeForm} className="modal--card-form">
      {open && <TaskForm key={formTaskId ?? 'create'} mode={mode} task={task} />}
    </Modal>
  );
}
// ============================================================
// [END: Модальная форма задачи]
// ============================================================
