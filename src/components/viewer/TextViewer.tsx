// ============================================================
// [START: Просмотр текстовых файлов (v1.39.0)]
// Привычный редактор: textarea с содержимым файла, счётчик
// символов, «Сохранить» (только для вложений — правки уходят в
// данные вложения через attachments.updateData). Локальные файлы
// с диска и вложения не в UTF-8 открываются только для чтения.
// Markdown-файлы получают переключатель «Предпросмотр» (рендер —
// общий компонент Markdown).
// ============================================================
import { useMemo, useState } from 'react';
import { getTaskApi } from '../../lib/api';
import { fileExtension } from '../../lib/fileKinds';
import { useTranslation } from '../../lib/i18n';
import { useUiStore } from '../../store/uiStore';
import { useViewerStore } from '../../store/viewerStore';
import { MarkdownView } from '../Markdown';
import { IconEye } from '../icons';

interface TextViewerProps {
  /** Имя файла (для заголовка и предпросмотра md). */
  name: string;
  /** Исходный текст (UTF-8; декодирует вызывающая сторона). */
  initialText: string;
  /** id вложения для сохранения; null — только чтение (файл с диска). */
  attachmentId: string | null;
  /** Причина read-only — пояснение в интерфейсе. */
  readOnlyReason?: string;
}

export function TextViewer({ name, initialText, attachmentId, readOnlyReason }: TextViewerProps) {
  const { t } = useTranslation();
  const editable = attachmentId !== null;
  const [text, setText] = useState(initialText);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState(false);
  const showToast = useUiStore((s) => s.showToast);
  const markAttachmentSaved = useViewerStore((s) => s.markAttachmentSaved);

  const isMarkdown = useMemo(() => {
    const ext = fileExtension(name);
    return ext === 'md' || ext === 'markdown';
  }, [name]);

  /**
   * Tab в поле — табуляция (как в поле описания задачи, v1.36.0):
   * execCommand insertText сохраняет нативный undo-стек; фокус-трап
   * модала при этом не уводит фокус — Tab «принадлежит» полю.
   */
  const handleTab = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Tab' || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    document.execCommand('insertText', false, '\t');
  };

  /** Сохранение правок в данные вложения (size пересчитает бэкенд). */
  const save = async () => {
    if (attachmentId === null) return;
    setSaving(true);
    try {
      const data = new TextEncoder().encode(text);
      await getTaskApi().attachments.updateData(attachmentId, data);
      setDirty(false);
      markAttachmentSaved();
      showToast(t('viewer.textSaved'));
    } catch (error) {
      console.error('[viewer] не удалось сохранить текст:', error);
      showToast(error instanceof Error ? error.message : t('viewer.textSaveFailed'), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="viewer viewer--text">
      <div className="viewer__text-head">
        <span className="viewer__meta">{t('viewer.textChars', { count: text.length })}</span>
        {readOnlyReason !== undefined && (
          <span className="viewer__readonly-note">{readOnlyReason}</span>
        )}
        <span className="viewer__toolbar-spacer" aria-hidden="true" />
        {isMarkdown && (
          <button
            type="button"
            className={preview ? 'btn' : 'btn btn--ghost'}
            onClick={() => setPreview((value) => !value)}
            aria-pressed={preview}
          >
            <IconEye size={15} />
            {t('viewer.textPreview')}
          </button>
        )}
        {editable && (
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => void save()}
            disabled={!dirty || saving}
          >
            {saving ? t('common.saving') : t('common.save')}
          </button>
        )}
      </div>
      {preview ? (
        <div className="viewer__text-preview">
          <MarkdownView text={text} />
        </div>
      ) : (
        <textarea
          className="viewer__textarea"
          value={text}
          readOnly={!editable}
          spellCheck={false}
          aria-label={t('viewer.textAreaAria', { name })}
          onKeyDown={handleTab}
          onChange={(event) => {
            setText(event.target.value);
            setDirty(true);
          }}
        />
      )}
    </div>
  );
}
// ============================================================
// [END: Просмотр текстовых файлов]
// ============================================================
