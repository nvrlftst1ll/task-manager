// ============================================================
// [START: Диалог экспорта задачи/доски в zip-архив (v1.25.0)]
// Выбор формата файла задачи (Markdown или JSON) и запуск экспорта:
// Electron — системный диалог сохранения (main-процесс собирает
// архив и пишет файл), браузерный фолбэк — скачивание. Состояние —
// uiStore.exportDialog, открывается из меню доски в сайдбаре и из
// окна деталей задачи.
// ============================================================
import { useState } from 'react';
import type { ExportFormat } from '../types';
import { getTaskApi } from '../lib/api';
import { useTranslation } from '../lib/i18n';
import { useSessionStore } from '../store/sessionStore';
import { useUiStore } from '../store/uiStore';
import { Modal } from './Modal';
import { IconExportBox } from './icons';

export function ExportDialog() {
  const dialog = useUiStore((s) => s.exportDialog);
  const closeDialog = useUiStore((s) => s.closeExportDialog);
  const showToast = useUiStore((s) => s.showToast);
  const profile = useSessionStore((s) => s.profile);
  const { t } = useTranslation();
  const [format, setFormat] = useState<ExportFormat>('markdown');
  const [running, setRunning] = useState(false);

  const isBoard = dialog?.kind === 'board';

  const handleExport = async () => {
    if (dialog === null || profile === null) return;
    setRunning(true);
    try {
      const result = await getTaskApi().export.run({
        kind: dialog.kind,
        id: dialog.id,
        ownerId: profile.id,
        format,
      });
      if (result === null) {
        showToast(t('export.cancelled'), 'info');
      } else {
        // В Electron result — путь к файлу; в браузере — имя скачанного
        showToast(
          getTaskApi().platform === 'browser'
            ? t('export.browserDone', { file: result })
            : t('export.done', { file: result }),
        );
      }
      closeDialog();
    } catch (error) {
      console.error('[export] ошибка экспорта:', error);
      showToast(
        error instanceof Error ? error.message : t('export.failed'),
        'error',
      );
    } finally {
      setRunning(false);
    }
  };

  return (
    <Modal
      open={dialog !== null}
      title={isBoard ? t('export.boardTitle') : t('export.taskTitle')}
      onClose={closeDialog}
      width={480}
    >
      {dialog !== null && (
        <div className="export-dialog">
          <p className="export-dialog__hint">
            {isBoard
              ? t('export.hintBoard', { name: dialog.name })
              : t('export.hintTask', { name: dialog.name })}
          </p>

          <div className="field">
            <span className="field__label">{t('export.format')}</span>
            <div className="segmented" role="radiogroup" aria-label={t('export.format')}>
              <button
                type="button"
                role="radio"
                aria-checked={format === 'markdown'}
                className={`segmented__btn${format === 'markdown' ? ' segmented__btn--active' : ''}`}
                onClick={() => setFormat('markdown')}
              >
                {t('export.formatMd')}
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={format === 'json'}
                className={`segmented__btn${format === 'json' ? ' segmented__btn--active' : ''}`}
                onClick={() => setFormat('json')}
              >
                {t('export.formatJson')}
              </button>
            </div>
            <p className="field__hint">
              {format === 'markdown'
                ? t('export.mdHint')
                : t('export.jsonHint')}
            </p>
          </div>

          <footer className="modal__foot">
            <button type="button" className="btn" onClick={closeDialog}>
              {t('common.cancel')}
            </button>
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => void handleExport()}
              disabled={running}
            >
              <IconExportBox size={14} />
              {running ? t('export.running') : t('export.run')}
            </button>
          </footer>
        </div>
      )}
    </Modal>
  );
}
// ============================================================
// [END: Диалог экспорта]
// ============================================================
