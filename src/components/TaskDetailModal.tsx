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
// v1.25.0: окно 80% от размеров приложения; вложения — файлы,
// картинки и скриншоты из буфера (загружаются сразу — задача
// существует); кнопка экспорта задачи в zip-архив.
// v1.32.1: кнопка «Скопировать описание» под правым нижним углом
// блока описания — та же семантика, что у кнопки в форме задачи
// (v1.31.1): в буфер уходит сохранённый текст поля.
// ============================================================
import { useCallback, useEffect, useMemo, useState } from 'react';
import { colorToHex } from '../lib/color';
import { formatDeadlineFull } from '../lib/format';
import { useTranslation } from '../lib/i18n';
import { toggleCheckboxAt } from '../lib/markdown';
import { resolveTagColor } from '../lib/tags';
import { readAttachmentFile } from '../lib/attachments';
import { classifyFileKind } from '../lib/fileKinds';
import { useViewerStore } from '../store/viewerStore';
import { getTaskApi } from '../lib/api';
import { useColumnsStore } from '../store/columnsStore';
import { useSessionStore } from '../store/sessionStore';
import { useTagsStore } from '../store/tagsStore';
import { useTasksStore } from '../store/tasksStore';
import { useUiStore } from '../store/uiStore';
import { AttachmentsField } from './AttachmentsField';
import { MarkdownView } from './Markdown';
import { Modal } from './Modal';
import { Select, ColumnDot, type SelectOption } from './Select';
import { TagChip } from './TagChip';
import {
  IconArchive,
  IconCopy,
  IconExportBox,
  IconPencil,
  IconRotateCcw,
  IconTrash,
} from './icons';
import type { TagColorValue, TaskAttachment } from '../types';

export function TaskDetailModal() {
  const detailTaskId = useUiStore((s) => s.detailTaskId);
  const closeDetail = useUiStore((s) => s.closeDetail);
  const openForm = useUiStore((s) => s.openForm);
  const askDelete = useUiStore((s) => s.askDelete);
  const openExportDialog = useUiStore((s) => s.openExportDialog);
  const showToast = useUiStore((s) => s.showToast);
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

  // Вложения открытой задачи (v1.25.0): задача существует — файлы
  // загружаются сразу, удаление применяется немедленно
  const [attachments, setAttachments] = useState<TaskAttachment[]>([]);

  useEffect(() => {
    if (detailTaskId === null) {
      setAttachments([]);
      return;
    }
    let cancelled = false;
    getTaskApi()
      .attachments.list(detailTaskId)
      .then((list) => {
        if (!cancelled) setAttachments(list);
      })
      .catch((error) => console.error('[attachments] не удалось прочитать вложения:', error));
    return () => {
      cancelled = true;
    };
  }, [detailTaskId]);

  // Вставка из буфера обмена (v1.25.0): скриншоты и файлы из буфера
  // сразу становятся вложениями открытой задачи; текст не трогаем
  useEffect(() => {
    if (detailTaskId === null) return;
    const handlePaste = (event: globalThis.ClipboardEvent) => {
      const files = event.clipboardData?.files;
      if (files === undefined || files.length === 0) return;
      event.preventDefault();
      void addFiles(Array.from(files));
    };
    document.addEventListener('paste', handlePaste);
    return () => document.removeEventListener('paste', handlePaste);
    // addFiles замыкает detailTaskId — пересоздаём подписку при смене задачи
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detailTaskId, attachments]);

  /** Загружает файлы как вложения открытой задачи (кнопка/drop/paste). */
  const addFiles = async (files: File[]) => {
    if (detailTaskId === null) return;
    let uploaded = 0;
    for (const file of files) {
      try {
        const pending = await readAttachmentFile(file);
        await getTaskApi().attachments.add(detailTaskId, {
          id: pending.id,
          name: pending.name,
          mime: pending.mime,
          data: pending.data,
        });
        uploaded += 1;
      } catch (error) {
        console.error('[attachments] не удалось загрузить файл:', error);
        showToast(
          error instanceof Error ? error.message : t('toast.attachmentSaveFailed'),
          'error',
        );
      }
    }
    if (uploaded > 0) {
      try {
        setAttachments(await getTaskApi().attachments.list(detailTaskId));
      } catch (error) {
        console.error('[attachments] не удалось обновить список:', error);
      }
    }
  };

  /** Удаляет вложение немедленно (задача сохранена — можно сразу). */
  const removeAttachment = async (id: string) => {
    try {
      await getTaskApi().attachments.remove(id);
      setAttachments((prev) => prev.filter((a) => a.id !== id));
    } catch (error) {
      console.error('[attachments] не удалось удалить вложение:', error);
      showToast(t('toast.attachmentDeleteFailed'), 'error');
    }
  };

  /**
   * Выбор цвета тега в палитре чипа: оптимистичная запись стора
   * (тост и откат — внутри setColor при ошибке; reject гасим —
   * ошибка уже показана, попап закрыт).
   */
  const pickTagColor = (tag: string, color: TagColorValue) => {
    if (!profile) return;
    setTagColor(profile.id, tag, color).catch(() => undefined);
  };

  // v1.39.0: открытие окна просмотра вложения из списка (клик по
  // строке): вид определяет просмотрщик — картинка (лайтбокс с
  // листанием всех картинок задачи), текст (правка + сохранение),
  // pdf, видео/аудио (нативный плеер). «other» не кликабелен.
  const openAttachmentViewer = (id: string, name: string, mime: string) => {
    if (detailTaskId === null) return;
    const kind = classifyFileKind(name, mime);
    if (kind === 'other') return;
    const openViewer = useViewerStore.getState().open;
    if (kind === 'image') openViewer({ kind: 'image', taskId: detailTaskId, attachmentId: id });
    else if (kind === 'text') openViewer({ kind: 'text', taskId: detailTaskId, attachmentId: id });
    else if (kind === 'pdf') openViewer({ kind: 'pdf', taskId: detailTaskId, attachmentId: id });
    else openViewer({ kind: 'media', taskId: detailTaskId, attachmentId: id });
  };

  // v1.39.0: правка текстового вложения в окне просмотра меняет его
  // размер — перечитываем список, когда ревизия выросла
  const attachmentRevision = useViewerStore((s) => s.attachmentRevision);
  useEffect(() => {
    if (detailTaskId === null) return;
    getTaskApi()
      .attachments.list(detailTaskId)
      .then(setAttachments)
      .catch(() => undefined);
  }, [detailTaskId, attachmentRevision]);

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

  /**
   * Копирует описание в буфер обмена (v1.32.1): кнопка под правым
   * нижним углом блока описания — зеркало кнопки формы задачи
   * (v1.31.1). В буфер уходит сохранённый текст поля
   * (task.description) — ровно то, что показывает блок; файл-
   * продолжение (перелив v1.31.0) остаётся обычным вложением и в
   * копию не подмешивается — как и в форме на сохранённой задаче.
   * Буфер — Async Clipboard API с execCommand-фолбэком (паттерн
   * копирования диагностики в настройках). Блок описания рендерится
   * только на непустом тексте — состояния «копировать нечего» нет.
   */
  const copyDescription = useCallback(async () => {
    if (!task) return;
    const text = task.description;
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
      console.error('[taskDetail] не удалось скопировать описание:', error);
    }
  }, [task, t, showToast]);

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
    <Modal
      open={Boolean(task)}
      title={t('detail.title')}
      onClose={closeDetail}
      width="80vw"
      className="modal--task-detail modal--wide"
    >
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
                  mediaTaskId={detailTaskId ?? undefined}
                />
              </div>
              {/* Копирование описания (v1.32.1): та же композиция, что
                  в форме задачи — ряд .field__desc-foot прижимает
                  кнопку к правому нижнему углу блока описания */}
              <div className="field__desc-foot">
                <button
                  type="button"
                  className="btn field__desc-copy"
                  onClick={() => void copyDescription()}
                >
                  <IconCopy size={15} />
                  {t('detail.copyDescription')}
                </button>
              </div>
            </div>
          )}
          {/*
          ============================================================
          [END: Описание задачи — рендер Markdown]
          ============================================================
          */}

          {/*
          ============================================================
          [START: Вложения задачи (v1.25.0)]
          ============================================================
          */}
          <AttachmentsField
            existing={attachments}
            pending={[]}
            onAddFiles={(files) => void addFiles(files)}
            onRemoveExisting={(id) => void removeAttachment(id)}
            onRemovePending={() => undefined}
            label={t('attachments.title', { count: attachments.length })}
            id="detail-attachments"
            onOpenAttachment={(attachment) =>
              openAttachmentViewer(attachment.id, attachment.name, attachment.mime)
            }
          />
          {/*
          ============================================================
          [END: Вложения задачи]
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
            {task && (
              <button
                type="button"
                className="btn btn--ghost"
                onClick={() => openExportDialog({ kind: 'task', id: task.id, name: task.title })}
              >
                <IconExportBox size={14} />
                {t('detail.export')}
              </button>
            )}
            <button
              type="button"
              className="btn btn--danger-ghost"
              onClick={() => askDelete(task.id)}
            >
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
