// ============================================================
// [START: Модальная форма задачи (создание и редактирование)]
// Валидация — чистая функция validateTaskForm: ошибки показываются
// у полей; ошибка от main-процесса (IPC) — общей строкой формы.
// Внутренний компонент монтируется только при открытии, поэтому
// локальное состояние формы инициализируется без эффектов.
// v1.25.0: окно 80% от размеров приложения + вложения — файлы
// кнопкой/drag&drop/из буфера обмена; картинки из буфера в поле
// описания вставляются markdown-ссылкой attachment:<id>; сама
// загрузка — после сохранения задачи (в режиме создания задачи
// ещё нет). Удалённые existing-вложения вычитаются тем же
// сохранением.
// ============================================================
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { PRIORITIES, type Priority, type Task, type TaskAttachment } from '../types';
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
import {
  attachmentMarkdown,
  readAttachmentFile,
  type PendingAttachment,
} from '../lib/attachments';
import { getTaskApi } from '../lib/api';
import { useColumnsStore } from '../store/columnsStore';
import { useTagsStore } from '../store/tagsStore';
import { useTasksStore } from '../store/tasksStore';
import { useUiStore } from '../store/uiStore';
import { AttachmentsField, appendPendingFiles } from './AttachmentsField';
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

  // Вложения (v1.25.0): сохранённые (редактирование), новые
  // (читаются в pending и грузятся после сохранения задачи) и
  // список удалённых существующих
  const [existingAttachments, setExistingAttachments] = useState<TaskAttachment[]>([]);
  const [pending, setPending] = useState<PendingAttachment[]>([]);
  const [removedExisting, setRemovedExisting] = useState<Set<string>>(new Set());
  const descriptionRef = useRef<HTMLTextAreaElement | null>(null);

  // Загрузка сохранённых вложений редактируемой задачи (создание —
  // пусто: у задачи ещё нет id)
  useEffect(() => {
    if (task === null) return;
    let cancelled = false;
    getTaskApi()
      .attachments.list(task.id)
      .then((list) => {
        if (!cancelled) setExistingAttachments(list);
      })
      .catch((error) => console.error('[attachments] не удалось прочитать вложения:', error));
    return () => {
      cancelled = true;
    };
  }, [task]);

  // Вставка из буфера обмена (v1.25.0): картинки в поле описания —
  // markdown-ссылкой attachment:<id> (вставка в позицию курсора),
  // прочие файлы и вставка вне описания — в поле вложений. Вставка
  // текста не перехватывается — она работает как обычно
  useEffect(() => {
    const handlePaste = (event: globalThis.ClipboardEvent) => {
      const files = event.clipboardData?.files;
      if (files === undefined || files.length === 0) return;
      event.preventDefault();
      const list = Array.from(files);
      const target = event.target;
      const inDescription =
        target instanceof HTMLElement && target.id === 'task-form-description';
      // Позицию курсора фиксируем ДО await: чтение файла асинхронно,
      // а выделение textarea за это время может измениться
      const cursor = descriptionRef.current?.selectionStart ?? values.description.length;
      // Читаем файлы РОВНО ОДИН раз: id pending-вложений и markdown-
      // ссылок в описании обязаны совпадать
      void Promise.all(
        list.map((file) =>
          readAttachmentFile(file).catch((error) => {
            console.error('[attachments] не удалось прочитать файл:', error);
            showToast(
              error instanceof Error ? error.message : t('toast.attachmentReadFailed'),
              'error',
            );
            return null;
          }),
        ),
      ).then((read) => {
        const added = read.filter((a): a is PendingAttachment => a !== null);
        if (added.length === 0) return;
        setPending((prev) => [...prev, ...added]);
        if (!inDescription) return;
        // Ссылки — только на картинки: у прочих файлов нет превью,
        // они остаются в списке вложений
        const insertion = added
          .filter((a) => a.mime.startsWith('image/'))
          .map((a) => `\n${attachmentMarkdown(a.name, a.id)}\n`)
          .join('');
        if (insertion === '') return;
        setValues((prev) => ({
          ...prev,
          description:
            prev.description.slice(0, cursor) + insertion + prev.description.slice(cursor),
        }));
      });
    };
    document.addEventListener('paste', handlePaste);
    return () => document.removeEventListener('paste', handlePaste);
    // values.description — только для фолбэка позиции курсора
  }, [values.description, showToast, t]);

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

  /** Добавляет выбранные файлы в pending (кнопка/drag&drop поля). */
  const addFiles = (files: File[]) => {
    void appendPendingFiles(files, pending, (next) => setPending(next));
  };

  /** Убирает сохранённое вложение (вычитается при сохранении). */
  const removeExistingAttachment = (id: string) => {
    setRemovedExisting((prev) => new Set(prev).add(id));
    setExistingAttachments((prev) => prev.filter((a) => a.id !== id));
  };

  /** Убирает ещё не загруженное вложение. */
  const removePendingAttachment = (id: string) => {
    setPending((prev) => prev.filter((a) => a.id !== id));
  };

  /**
   * Загружает новые вложения и удаляет вычеркнутые ПОСЛЕ сохранения
   * задачи: в режиме создания задачи до сохранения ещё нет id.
   * Ошибка загрузки не отменяет сохранение — тост сообщит о ней.
   * @param taskId id сохранённой задачи
   */
  const syncAttachments = async (taskId: string): Promise<void> => {
    try {
      for (const id of removedExisting) {
        await getTaskApi().attachments.remove(id);
      }
      for (const attachment of pending) {
        await getTaskApi().attachments.add(taskId, {
          id: attachment.id,
          name: attachment.name,
          mime: attachment.mime,
          data: attachment.data,
        });
      }
    } catch (error) {
      console.error('[attachments] не удалось сохранить вложения:', error);
      showToast(t('toast.attachmentsSaveFailed'), 'error');
    }
  };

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
        const created = await createTask(input);
        await syncAttachments(created.id);
        showToast(t('toast.taskCreated'));
      } else if (task) {
        await updateTask(task.id, input);
        await syncAttachments(task.id);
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
              className={`input input--area input--area-lg${
                errors.description ? ' input--error' : ''
              }`}
              id="task-form-description"
              ref={descriptionRef}
              value={values.description}
              onChange={(e) => setField({ description: e.target.value })}
              placeholder={t('taskForm.descriptionPlaceholder')}
              rows={8}
              aria-invalid={Boolean(errors.description)}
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

        {errors.description && <span className="field__error">{errors.description}</span>}
        <p className="field__hint">{t('taskForm.markdownHint')}</p>
        <p className="field__hint">{t('taskForm.pasteHint')}</p>
      </div>
      {/*
      ============================================================
      [END: Поле описания — редактор Markdown с предпросмотром]
      ============================================================
      */}

      {/*
      ============================================================
      [START: Поле вложений — файлы, картинки, скриншоты (v1.25.0)]
      Кнопка выбора файлов + drag&drop + вставка из буфера (глобальный
      paste-обработчик выше); новые файлы грузятся после сохранения
      задачи, удалённые существующие — вычитаются там же
      ============================================================
      */}
      <AttachmentsField
        existing={existingAttachments}
        pending={pending}
        onAddFiles={addFiles}
        onRemoveExisting={removeExistingAttachment}
        onRemovePending={removePendingAttachment}
      />
      {/*
      ============================================================
      [END: Поле вложений]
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
    <Modal
      open={open}
      title={title}
      onClose={closeForm}
      width="80vw"
      className="modal--card-form modal--wide"
    >
      {open && <TaskForm key={formTaskId ?? 'create'} mode={mode} task={task} />}
    </Modal>
  );
}
// ============================================================
// [END: Модальная форма задачи]
// ============================================================
