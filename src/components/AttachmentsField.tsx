// ============================================================
// [START: Поле вложений задачи (v1.25.0)]
// Единый UI для формы задачи и окна деталей: кнопка выбора файлов,
// drag & drop, вставка из буфера (картинки и файлы), список с
// превью картинок и строками файлов, удаление. Два источника
// данных: сохранённые вложения (existing) и ещё не загруженные
// (pending) — форма грузит pending после сохранения задачи,
// детали работают с existing напрямую.
// ============================================================
import { useRef, type ChangeEvent, type DragEvent } from 'react';
import type { TaskAttachment } from '../types';
import {
  formatAttachmentSize,
  readAttachmentFile,
  type PendingAttachment,
} from '../lib/attachments';
import { classifyFileKind } from '../lib/fileKinds';
import { getCurrentLanguage, t, useTranslation } from '../lib/i18n';
import { useUiStore } from '../store/uiStore';
import { AttachmentImage } from './AttachmentImage';
import { IconFile, IconImage, IconPaperclip, IconX } from './icons';

interface AttachmentsFieldProps {
  /** Сохранённые вложения задачи (окно деталей/редактирование). */
  existing: ReadonlyArray<TaskAttachment>;
  /**
   * Открыть вложение в окне просмотра (v1.39.0): клик по строке.
   * Не передан (форма задачи) — строки не кликабельны: pending
   * вложения ещё не сохранены, смотреть нечего.
   */
  onOpenAttachment?: (attachment: TaskAttachment) => void;
  /** Ещё не загруженные вложения (состояние формы создания). */
  pending: ReadonlyArray<PendingAttachment>;
  /** Выбрать файлы (input/drop/paste) — форма складывает их в pending. */
  onAddFiles: (files: File[]) => void;
  /** Удалить сохранённое вложение. */
  onRemoveExisting: (id: string) => void;
  /** Убрать ещё не загруженное вложение. */
  onRemovePending: (id: string) => void;
  /** Подпись поля (переопределяется окном деталей). */
  label?: string;
  /** Идентификатор поля для aria. */
  id?: string;
}

/** Достаёт файлы из DataTransfer (drop) с фильтром по типу «не директория». */
function filesFromDataTransfer(dataTransfer: DataTransfer): File[] {
  return Array.from(dataTransfer.files);
}
export function AttachmentsField({
  existing,
  pending,
  onAddFiles,
  onRemoveExisting,
  onRemovePending,
  onOpenAttachment,
  label,
  id = 'task-attachments',
}: AttachmentsFieldProps) {
  const { t } = useTranslation();
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Вставка из буфера обмена (Ctrl+V) слушается РОДИТЕЛЕМ поля:
  // форма задачи вставляет картинки в описание markdown-ссылкой,
  // окно деталей — сразу сохраняет вложения. Здесь — только
  // выбор файлов кнопкой и drag & drop

  const handleInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (event.target.files !== null && event.target.files.length > 0) {
      onAddFiles(Array.from(event.target.files));
    }
    // Сброс: тот же файл можно выбрать повторно после удаления
    event.target.value = '';
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.currentTarget.classList.remove('attachments--drag');
    const files = filesFromDataTransfer(event.dataTransfer);
    if (files.length > 0) onAddFiles(files);
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.currentTarget.classList.add('attachments--drag');
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.currentTarget.classList.remove('attachments--drag');
  };

  /** Удаление вложения из списка (existing или pending). */
  const removeLabel = (name: string) => t('attachments.removeLabel', { name });

  return (
    <div className="field">
      <div className="field__head">
        <span className="field__label" id={`${id}-label`}>
          {label ?? t('taskForm.attachments', { count: existing.length + pending.length })}
        </span>
        <button
          type="button"
          className="btn btn--ghost attachments__add"
          onClick={() => inputRef.current?.click()}
          aria-labelledby={`${id}-label`}
        >
          <IconPaperclip size={14} />
          {t('attachments.add')}
        </button>
      </div>

      <div
        className={
          existing.length + pending.length === 0 ? 'attachments attachments--empty' : 'attachments'
        }
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        aria-labelledby={`${id}-label`}
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          className="sr-only"
          onChange={handleInputChange}
          aria-label={t('attachments.add')}
          tabIndex={-1}
        />

        {existing.length + pending.length === 0 && (
          <p className="attachments__empty">{t('attachments.empty')}</p>
        )}

        {existing.length + pending.length > 0 && (
          <ul className="attachments__list">
            {existing.map((attachment) => {
              // v1.39.0: просматриваемые вложения открываются кликом
              // по строке («other» — файлы без просмотрщика — нет)
              const viewable =
                onOpenAttachment !== undefined &&
                classifyFileKind(attachment.name, attachment.mime) !== 'other';
              const openLabel = t('attachments.openLabel', { name: attachment.name });
              return (
                <li
                  key={attachment.id}
                  className={
                    viewable ? 'attachments__item attachments__item--viewable' : 'attachments__item'
                  }
                  onClick={viewable ? () => onOpenAttachment?.(attachment) : undefined}
                  role={viewable ? 'button' : undefined}
                  tabIndex={viewable ? 0 : undefined}
                  aria-label={viewable ? openLabel : undefined}
                  title={viewable ? openLabel : undefined}
                  onKeyDown={
                    viewable
                      ? (event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            onOpenAttachment?.(attachment);
                          }
                        }
                      : undefined
                  }
                >
                  {attachment.mime.startsWith('image/') ? (
                    <span className="attachments__thumb">
                      <AttachmentImage id={attachment.id} alt={attachment.name} />
                    </span>
                  ) : (
                    <span className="attachments__icon">
                      <IconFile size={16} />
                    </span>
                  )}
                  <span className="attachments__meta">
                    <span className="attachments__name" title={attachment.name}>
                      {attachment.name}
                    </span>
                    <span className="attachments__size">
                      {formatAttachmentSize(attachment.size)}
                    </span>
                  </span>
                  <button
                    type="button"
                    className="icon-btn attachments__remove"
                    onClick={(event) => {
                      // Клик по крестику не открывает просмотрщик
                      event.stopPropagation();
                      onRemoveExisting(attachment.id);
                    }}
                    aria-label={removeLabel(attachment.name)}
                    title={removeLabel(attachment.name)}
                  >
                    <IconX size={13} />
                  </button>
                </li>
              );
            })}

            {pending.map((attachment) => (
              <li key={attachment.id} className="attachments__item attachments__item--pending">
                {attachment.dataUrl !== null ? (
                  <span className="attachments__thumb">
                    <img src={attachment.dataUrl} alt={attachment.name} />
                  </span>
                ) : attachment.mime.startsWith('image/') ? (
                  <span className="attachments__icon">
                    <IconImage size={16} />
                  </span>
                ) : (
                  <span className="attachments__icon">
                    <IconFile size={16} />
                  </span>
                )}
                <span className="attachments__meta">
                  <span className="attachments__name" title={attachment.name}>
                    {attachment.name}
                  </span>
                  <span className="attachments__size">{formatAttachmentSize(attachment.size)}</span>
                </span>
                <button
                  type="button"
                  className="icon-btn attachments__remove"
                  onClick={() => onRemovePending(attachment.id)}
                  aria-label={removeLabel(attachment.name)}
                  title={removeLabel(attachment.name)}
                >
                  <IconX size={13} />
                </button>
              </li>
            ))}
          </ul>
        )}

        <p className="attachments__hint">{t('attachments.hint')}</p>
      </div>
    </div>
  );
}

/**
 * Читает выбранные файлы в PendingAttachment и добавляет их в список
 * (общая логика формы): слишком большие файлы отклоняются тостом.
 * @param files файлы из input/drop/paste
 * @param current уже добавленные pending-вложения
 * @param onReady колбэк с обновлённым списком
 */
export async function appendPendingFiles(
  files: File[],
  current: ReadonlyArray<PendingAttachment>,
  onReady: (next: PendingAttachment[]) => void,
): Promise<void> {
  const { showToast } = useUiStore.getState();
  const added: PendingAttachment[] = [];
  for (const file of files) {
    try {
      added.push(await readAttachmentFile(file));
    } catch (error) {
      console.error('[attachments] не удалось прочитать файл:', error);
      showToast(
        error instanceof Error
          ? error.message
          : t(getCurrentLanguage(), 'toast.attachmentReadFailed'),
        'error',
      );
    }
  }
  if (added.length > 0) onReady([...current, ...added]);
}
// ============================================================
// [END: Поле вложений задачи]
// ============================================================
