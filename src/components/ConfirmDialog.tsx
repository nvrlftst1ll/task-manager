// ============================================================
// [START: Диалог подтверждения удаления]
// ============================================================
import { useState } from 'react';
import { useTranslation } from '../lib/i18n';
import { useTasksStore } from '../store/tasksStore';
import { useUiStore } from '../store/uiStore';
import { Modal } from './Modal';

export function ConfirmDialog() {
  const confirmDeleteId = useUiStore((s) => s.confirmDeleteId);
  const cancelDelete = useUiStore((s) => s.cancelDelete);
  const showToast = useUiStore((s) => s.showToast);
  const deleteTask = useTasksStore((s) => s.deleteTask);
  const task = useTasksStore((s) => s.tasks.find((t) => t.id === confirmDeleteId) ?? null);
  const [deleting, setDeleting] = useState(false);
  const { t } = useTranslation();

  const confirm = async () => {
    if (!task) return;
    setDeleting(true);
    try {
      await deleteTask(task.id);
      showToast(t('toast.taskDeleted'));
    } catch (error) {
      console.error('[delete] ошибка удаления:', error);
      showToast(t('toast.taskDeleteFailed'), 'error');
    } finally {
      setDeleting(false);
      cancelDelete();
    }
  };

  return (
    <Modal
      open={Boolean(task)}
      title={t('confirm.deleteTaskTitle')}
      onClose={cancelDelete}
      width={440}
    >
      {task && (
        <div>
          <p className="confirm__text">{t('confirm.deleteTaskText', { title: task.title })}</p>
          <footer className="modal__foot">
            <button type="button" className="btn" onClick={cancelDelete}>
              {t('common.cancel')}
            </button>
            <button
              type="button"
              className="btn btn--danger"
              onClick={() => void confirm()}
              disabled={deleting}
            >
              {deleting ? t('common.deleting') : t('common.delete')}
            </button>
          </footer>
        </div>
      )}
    </Modal>
  );
}
// ============================================================
// [END: Диалог подтверждения удаления]
// ============================================================
