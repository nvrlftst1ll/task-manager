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
// v1.31.0: лимит описания 10000 символов; текст сверх лимита при
// вводе автоматически упаковывается в .txt-вложение и переносится
// в поле вложений (файл-продолжение накапливает излишек).
// v1.31.1: кнопка копирования под правым нижним углом поля описания
// — в буфер уходит весь текст: содержимое поля плюс излишек за
// лимитом из файла-продолжения.
// v1.34.0: черновик незакрытой формы. Случайное закрытие формы
// СОЗДАНИЯ (Esc, клик мимо окна, крестик — всё через onClose
// модала) с введённым контентом не теряет данные: задача
// автоматически сохраняется с тегом «черновик» и тостом. Кнопка
// «Отмена» — осознанный отказ, черновик НЕ создаёт (регуляторный
// путь: способ осознанно выбросить набранное). Логика сборки
// значений — чистая, src/lib/draftTask.ts.
// ============================================================
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { PRIORITIES, type Priority, type Task, type TaskAttachment } from '../types';
import {
  MAX_DESCRIPTION_LENGTH,
  MAX_TAGS_COUNT,
  toTaskInput,
  validateTaskForm,
  type FormErrors,
  type TaskFormValues,
} from '../lib/validation';
import { hasDraftContent, hasUnsavedEdits, toDraftValues } from '../lib/draftTask';
import { colorToHex } from '../lib/color';
import { isoToLocalInput } from '../lib/format';
import { useTranslation } from '../lib/i18n';
import { resolveTagColor } from '../lib/tags';
import {
  attachmentMarkdown,
  readAttachmentFile,
  textToPendingAttachment,
  uniqueAttachmentName,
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
import { IconCopy, IconPlus } from './icons';

/** Режим поля описания: редактирование Markdown-текста или предпросмотр. */
type DescriptionMode = 'editor' | 'preview';

/**
 * Пустая форма создания: столбец по умолчанию — ПЕРВЫЙ столбец
 * активной доски (v1.42.0: наборы у досок свои, литерального
 * 'todo' больше не существует). Пустая строка невозможна: форма
 * открывается при загруженной доске; селект всё равно валидирует
 * непустой выбор.
 */
function emptyValues(defaultColumnId: string): TaskFormValues {
  return {
    title: '',
    description: '',
    deadline: '',
    priority: 'medium',
    tags: [],
    columnId: defaultColumnId,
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
  /**
   * Регистрирует обработчик «случайного» закрытия (Esc/клик мимо/
   * крестик — onClose модала, v1.34.0): форма знает свои значения,
   * обёртка — нет, поэтому форма публикует обработчик в ref
   * обёртки на время жизни. null при размонтировании — закрытие
   * возвращается к чистому closeForm.
   */
  registerDiscard: (handler: (() => void) | null) => void;
}

/** Ключ перевода подписи приоритета (радио-кнопки формы и чипы). */
const PRIORITY_KEYS: Record<Priority, 'priority.low' | 'priority.medium' | 'priority.high'> = {
  low: 'priority.low',
  medium: 'priority.medium',
  high: 'priority.high',
};

/** Содержимое формы: живёт только пока открыто окно. */
function TaskForm({ mode, task, registerDiscard }: TaskFormProps) {
  const closeForm = useUiStore((s) => s.closeForm);
  const showToast = useUiStore((s) => s.showToast);
  const createTask = useTasksStore((s) => s.createTask);
  const updateTask = useTasksStore((s) => s.updateTask);
  const columns = useColumnsStore((s) => s.columns);
  // Чипы тегов в форме только тонированы (не кликабельны — свой поток)
  const tagColors = useTagsStore((s) => s.tagColors);
  const { t } = useTranslation();

  const [values, setValues] = useState<TaskFormValues>(() =>
    task ? valuesFromTask(task) : emptyValues(columns[0]?.id ?? ''),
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
  // Файл-продолжение описания (v1.31.0): id уже созданного файла и
  // накопленный текст излишка — refs, чтобы допечатывания за
  // лимитом дописывались в тот же файл, а не плодили новые
  const spillIdRef = useRef<string | null>(null);
  const spillTextRef = useRef('');

  const setField = (patch: Partial<TaskFormValues>) => setValues((prev) => ({ ...prev, ...patch }));

  /**
   * Записывает описание с переливом излишка (v1.31.0): поле хранит
   * первые MAX_DESCRIPTION_LENGTH символов; текст сверх лимита
   * автоматически упаковывается в .txt и переносится в поле
   * вложений. Файл-продолжение один на форму — допечатывания за
   * лимитом дописываются в его содержимое (id стабилен), потерять
   * текст невозможно; тост при создании файла объясняет перенос.
   */
  const setDescription = useCallback(
    (raw: string) => {
      if (raw.length <= MAX_DESCRIPTION_LENGTH) {
        setValues((prev) => ({ ...prev, description: raw }));
        return;
      }
      const kept = raw.slice(0, MAX_DESCRIPTION_LENGTH);
      spillTextRef.current += raw.slice(MAX_DESCRIPTION_LENGTH);
      setValues((prev) => ({ ...prev, description: kept }));

      const spillId = spillIdRef.current;
      const known = spillId === null ? undefined : pending.find((a) => a.id === spillId);
      if (spillId !== null && known !== undefined) {
        // файл-продолжение уже создан — дописываем в него излишек
        setPending(
          pending.map((a) =>
            a.id === spillId
              ? textToPendingAttachment(spillTextRef.current, known.name, spillId)
              : a,
          ),
        );
        return;
      }
      const name = uniqueAttachmentName(t('taskForm.descriptionOverflowName'), [
        ...existingAttachments.map((a) => a.name),
        ...pending.map((a) => a.name),
      ]);
      const file = textToPendingAttachment(spillTextRef.current, name);
      spillIdRef.current = file.id;
      setPending([...pending, file]);
      showToast(
        t('taskForm.descriptionOverflowToast', { max: MAX_DESCRIPTION_LENGTH, name }),
        'info',
      );
    },
    [pending, existingAttachments, t, showToast],
  );

  /**
   * Копирует описание в буфер обмена (v1.31.1): кнопка под правым
   * нижним углом поля. Копируется весь текст описания — содержимое
   * поля плюс излишек за лимитом, накопленный в файле-продолжении
   * (v1.31.0), поэтому вставка 12000 символов копируется обратно
   * целиком, без тихого обрезания по MAX_DESCRIPTION_LENGTH.
   * Буфер — Async Clipboard API с execCommand-фолбэком (как
   * копирование диагностики в настройках). Пустое описание не
   * копируется — кнопка под ним отключена.
   */
  const copyDescription = useCallback(async () => {
    const text = values.description + spillTextRef.current;
    if (text === '') return;
    try {
      // Основной путь — Async Clipboard API; при отказе (нет прав/
      // нет user-activation) — скрытая textarea + execCommand
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(text);
          showToast(t('toast.descriptionCopied'));
          return;
        }
      } catch {
        // падаем в execCommand-фолбэк ниже
      }
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand('copy');
      document.body.removeChild(textarea);
      if (copied) showToast(t('toast.descriptionCopied'));
    } catch (error) {
      console.error('[taskForm] не удалось скопировать описание:', error);
    }
  }, [values.description, t, showToast]);

  // Загрузка сохранённых вложений редактируемой задачи (создание —
  // пусто: у задачи ещё нет id)
  useEffect(() => {
    if (task === null) return;
    let cancelled = false;
    getTaskApi()
      .attachments.list(task.id)
      .then((list) => {
        if (cancelled) return;
        setExistingAttachments(list);
        // Легаси-описание длиннее лимита (v1.31.0): излишек сразу
        // уезжает в файл-продолжение — как при живом вводе;
        // spillIdRef !== null — уже перенесено, повтор не нужен
        if (task.description.length <= MAX_DESCRIPTION_LENGTH || spillIdRef.current !== null) {
          return;
        }
        const name = uniqueAttachmentName(
          t('taskForm.descriptionOverflowName'),
          list.map((a) => a.name),
        );
        const overflow = task.description.slice(MAX_DESCRIPTION_LENGTH);
        spillTextRef.current = overflow;
        const file = textToPendingAttachment(overflow, name);
        spillIdRef.current = file.id;
        setValues((prev) => ({
          ...prev,
          description: task.description.slice(0, MAX_DESCRIPTION_LENGTH),
        }));
        setPending((prev) => [...prev, file]);
        showToast(
          t('taskForm.descriptionOverflowToast', { max: MAX_DESCRIPTION_LENGTH, name }),
          'info',
        );
      })
      .catch((error) => console.error('[attachments] не удалось прочитать вложения:', error));
    return () => {
      cancelled = true;
    };
  }, [task, t, showToast]);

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
      const inDescription = target instanceof HTMLElement && target.id === 'task-form-description';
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
        // Текущий текст берём из DOM (за время чтения файла пользователь
        // мог печатать); вставка идёт через setDescription — при полном
        // поле излишек автоматически уедет в .txt-продолжение (v1.31.0)
        const current = descriptionRef.current?.value ?? values.description;
        setDescription(current.slice(0, cursor) + insertion + current.slice(cursor));
      });
    };
    document.addEventListener('paste', handlePaste);
    return () => document.removeEventListener('paste', handlePaste);
    // values.description — только для фолбэка позиции курсора
  }, [values.description, showToast, t, setDescription]);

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
    // Файл-продолжение удалён пользователем: новая переполненность
    // начнёт новый файл — без воскрешения удалённого текста (v1.31.0)
    if (spillIdRef.current === id) {
      spillIdRef.current = null;
      spillTextRef.current = '';
    }
  };

  /**
   * Загружает новые вложения и удаляет вычеркнутые ПОСЛЕ сохранения
   * задачи: в режиме создания задачи до сохранения ещё нет id.
   * Ошибка загрузки не отменяет сохранение — тост сообщит о ней.
   * useCallback: с v1.34.0 входит в зависимости discardForm.
   * @param taskId id сохранённой задачи
   */
  const syncAttachments = useCallback(
    async (taskId: string): Promise<void> => {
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
    },
    [removedExisting, pending, t, showToast],
  );

  /*
  ============================================================
  [START: Сохранение формы (общее для сабмита и подтверждения)]
  ============================================================
  */
  /**
   * Сохраняет форму: валидация → create/update → вложения → тост.
   * Общий путь для кнопки «Создать/Сохранить» и «Сохранить» из
   * диалога несохранённых правок (v1.35.0). НЕ закрывает форму —
   * вызывающие стороны решают сами (сабмит закрывает при успехе,
   * диалог закрывает только при успехе, иначе остаётся в форме
   * с подсвеченными ошибками).
   * @returns true, если сохранение прошло успешно
   */
  const persistForm = useCallback(async (): Promise<boolean> => {
    // Страховка (v1.31.0): описание длиннее лимита без нормализации
    // (легаси-данные) — излишек уезжает в .txt, повторный вызов
    // сохраняет задачу с уже обрезанным полем
    if (values.description.length > MAX_DESCRIPTION_LENGTH) {
      setDescription(values.description);
      setErrors({});
      return false;
    }

    const fieldErrors = validateTaskForm(values);
    setErrors(fieldErrors);
    if (Object.values(fieldErrors).some(Boolean)) return false;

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
      return true;
    } catch (error) {
      // Ошибка серверной валидации (IPC) или записи в БД — в общую строку формы
      setErrors({
        form: error instanceof Error ? error.message : t('taskForm.saveFailed'),
      });
      return false;
    } finally {
      setSaving(false);
    }
  }, [values, mode, task, t, setDescription, createTask, updateTask, syncAttachments, showToast]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (await persistForm()) closeForm();
  };
  /*
  ============================================================
  [END: Сохранение формы]
  ============================================================
  */

  /*
  ============================================================
  [START: Защита от потери ввода при закрытии без сабмита]
  ============================================================
  */
  /** Диалог «есть несохранённые правки» (редактирование, v1.35.0). */
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  /**
   * Закрытие формы БЕЗ сабмита — защита «случайных» путей
   * (Esc/клик мимо/крестик — всё через onClose модала):
   *
   * СОЗДАНИЕ (v1.34.0): с введённым контентом задача автоматически
   * сохраняется как черновик (тег «черновик», подстановка
   * названия, дедуп тега, мусорный дедлайн отбрасывается —
   * toDraftValues гарантирует серверную валидацию). Окно
   * закрывается сразу, сохранение идёт в фоне, тост подтверждает.
   *
   * РЕДАКТИРОВАНИЕ (v1.35.0): при несохранённых правках — диалог
   * подтверждения: автоприменение опасно (полусделанные правки
   * перезаписали бы ИСХОДНЫЕ данные — в отличие от создания, где
   * автодрафт ничего не разрушает), поэтому выбор явный:
   * «Сохранить» / «Выйти без сохранения» / «Продолжить
   * редактирование». Без правок окно закрывается сразу.
   *
   * Кнопка «Отмена» — осознанный отказ: сюда не попадает (её
   * onClick зовёт closeForm напрямую), черновик/диалог не
   * показываются. Ошибка сохранения черновика — тост (данные,
   * увы, теряются вместе с закрытым окном — путь нештатный:
   * assertTaskInput проходят и подставное название, и обрезанный
   * сверхдлинный).
   */
  const discardForm = useCallback(() => {
    // Сабмит уже в полёте: задача сохраняется штатно — черновик
    // рядом породил бы дубликат (нетерпеливый Esc при медленном IPC)
    if (saving) {
      closeForm();
      return;
    }
    // Диалог уже спрашивает (Esc при открытом диалоге — форма
    // Modal-стека закрывается раньше, чем ответит пользователь)
    if (confirmDiscard) return;
    const draftTag = t('draft.tag');
    if (mode === 'create') {
      if (hasDraftContent(values.title, values.description, pending.length)) {
        const input = toTaskInput(toDraftValues(values, draftTag, t('draft.defaultTitle')));
        // Закрываем немедленно: значения/вложения захвачены замыканием,
        // стор-действия живут без компонента
        closeForm();
        void createTask(input)
          .then((created) => {
            showToast(t('toast.draftSaved', { tag: draftTag }));
            // Вложения черновика грузятся тем же потоком, что и при
            // сабмите; ошибка каждого — тост (syncAttachments)
            return syncAttachments(created.id);
          })
          .catch((error) => {
            console.error('[draft] не удалось сохранить черновик:', error);
            showToast(t('toast.draftSaveFailed'), 'error');
          });
        return;
      }
      closeForm();
      return;
    }
    // Редактирование: правки есть → спросить; нет → закрыть
    if (
      task !== null &&
      hasUnsavedEdits(values, task, pending, spillIdRef.current, removedExisting.size)
    ) {
      setConfirmDiscard(true);
      return;
    }
    closeForm();
  }, [
    mode,
    saving,
    confirmDiscard,
    values,
    pending,
    task,
    removedExisting,
    t,
    closeForm,
    createTask,
    syncAttachments,
    showToast,
  ]);

  /** «Сохранить» из диалога: общий путь сохранения; ошибка валидации возвращает в форму. */
  const confirmSave = useCallback(async () => {
    setConfirmDiscard(false);
    if (await persistForm()) closeForm();
  }, [persistForm, closeForm]);

  // Публикуем обработчик в обёртку: Modal слушает Esc/клик мимо/
  // крестик ДО того, как форма смонтировала свои значения. Обновляем
  // регистрацию при каждом изменении зависимостей (замыкание должно
  // видеть актуальные значения), снимаем при размонтировании —
  // закрытие возвращается к чистому closeForm (форма уже закрыта)
  useEffect(() => {
    registerDiscard(discardForm);
    return () => registerDiscard(null);
  }, [discardForm, registerDiscard]);
  /*
  ============================================================
  [END: Защита от потери ввода при закрытии без сабмита]
  ============================================================
  */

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
              className="input input--area input--area-lg"
              id="task-form-description"
              ref={descriptionRef}
              value={values.description}
              onChange={(e) => setDescription(e.target.value)}
              onKeyDown={(event) => {
                // Табуляция в поле описания (v1.36.0): привычные
                // отступы кода/списков прямо в редакторе. Модификаторы
                // (Ctrl/Cmd/Alt — combos) и Shift+Tab (назад по фокусу)
                // проходят нативно; stopPropagation глушит фокус-трап
                // модала — Tab «принадлежит» полю, пока в нём печатают
                if (
                  event.key !== 'Tab' ||
                  event.shiftKey ||
                  event.ctrlKey ||
                  event.metaKey ||
                  event.altKey
                ) {
                  return;
                }
                event.preventDefault();
                event.stopPropagation();
                // execCommand сохраняет нативный undo-стек поля и
                // fired'ит input → onChange → setDescription (перелив
                // за лимит учтётся сам); фолбэк для окружений без
                // execCommand — ручная вставка через состояние
                const inserted = document.execCommand('insertText', false, '\t');
                if (!inserted) {
                  const area = event.currentTarget;
                  const start = area.selectionStart;
                  const end = area.selectionEnd;
                  setDescription(area.value.slice(0, start) + '\t' + area.value.slice(end));
                  // Курсор за вставленным символом: после controlled-
                  // обновления value React пересинхронизирует поле
                  requestAnimationFrame(() => {
                    area.selectionStart = area.selectionEnd = start + 1;
                  });
                }
              }}
              placeholder={t('taskForm.descriptionPlaceholder')}
              rows={8}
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

        {/*
        Копирование описания (v1.31.1): кнопка под правым нижним
        углом поля — сработает и в редакторе, и в предпросмотре.
        Пустое описание копировать нечего — кнопка отключена
        */}
        <div className="field__desc-foot">
          <button
            type="button"
            className="btn field__desc-copy"
            onClick={() => void copyDescription()}
            disabled={values.description.trim() === ''}
          >
            <IconCopy size={15} />
            {t('taskForm.copyDescription')}
          </button>
        </div>

        {descMode === 'editor' && values.description.length > 0 && (
          <p className="field__hint">
            {t('taskForm.descriptionCounter', {
              count: values.description.length,
              max: MAX_DESCRIPTION_LENGTH,
            })}
          </p>
        )}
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

      {/*
      ============================================================
      [START: Диалог несохранённых правок (редактирование, v1.35.0)]
      ============================================================
      Вложенный модал поверх формы (стек Modal: фокус-трап верхнего,
      Esc закрывает диалог, не касаясь формы — guard confirmDiscard
      в discardForm гасит Esc формы на время диалога). Esc/клик
      мимо самого диалога = «Продолжить редактирование»
      */}
      <Modal
        open={confirmDiscard}
        title={t('editGuard.title')}
        onClose={() => setConfirmDiscard(false)}
        width={440}
      >
        {confirmDiscard && (
          <div>
            <p className="confirm__text">{t('editGuard.text', { title: task?.title ?? '' })}</p>
            <footer className="modal__foot">
              <button
                type="button"
                className="btn btn--danger-ghost"
                onClick={() => {
                  // Осознанный выход без сохранения: исходная задача
                  // не тронута (updateTask не вызывался)
                  setConfirmDiscard(false);
                  closeForm();
                }}
              >
                {t('editGuard.discard')}
              </button>
              <button type="button" className="btn" onClick={() => setConfirmDiscard(false)}>
                {t('editGuard.continue')}
              </button>
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => void confirmSave()}
                disabled={saving}
              >
                {saving ? t('common.saving') : t('common.save')}
              </button>
            </footer>
          </div>
        )}
      </Modal>
      {/*
      ============================================================
      [END: Диалог несохранённых правок]
      ============================================================
      */}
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

  // Обработчик «случайного» закрытия формы (v1.34.0): публикуется
  // смонтированной TaskForm (черновик), между сессиями — null →
  // чистое закрытие. Стабильный сеттер: ref мутируется без рендеров
  const discardRef = useRef<(() => void) | null>(null);
  const registerDiscard = useCallback((handler: (() => void) | null) => {
    discardRef.current = handler;
  }, []);

  const title = mode === 'create' ? t('taskForm.newTitle') : t('taskForm.editTitle');

  return (
    <Modal
      open={open}
      title={title}
      onClose={() => (discardRef.current !== null ? discardRef.current() : closeForm())}
      width="80vw"
      className="modal--card-form modal--wide"
    >
      {open && (
        <TaskForm
          key={formTaskId ?? 'create'}
          mode={mode}
          task={task}
          registerDiscard={registerDiscard}
        />
      )}
    </Modal>
  );
}
// ============================================================
// [END: Модальная форма задачи]
// ============================================================
