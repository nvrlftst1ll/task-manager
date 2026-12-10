// ============================================================
// [START: Подтверждение удаления доски/папки (v1.25.0)]
// Доска удаляется вместе с задачами и вложениями; папка — с
// переносом досок в корень сайдбара. Состояние — uiStore.
// boardDeleteConfirm, действия — boardsStore.
// ============================================================
import { useState } from 'react';
import { useTranslation } from '../lib/i18n';
import { useBoardsStore } from '../store/boardsStore';
import { useSessionStore } from '../store/sessionStore';
import { useUiStore } from '../store/uiStore';
import { Modal } from './Modal';

export function BoardDeleteConfirm() {
  const confirm = useUiStore((s) => s.boardDeleteConfirm);
  const cancel = useUiStore((s) => s.cancelBoardDelete);
  const showToast = useUiStore((s) => s.showToast);
  const removeFolder = useBoardsStore((s) => s.removeFolder);
  const removeBoard = useBoardsStore((s) => s.removeBoard);
  const activeBoardId = useBoardsStore((s) => s.activeBoardId);
  const boards = useBoardsStore((s) => s.boards);
  const profile = useSessionStore((s) => s.profile);
  const { t } = useTranslation();
  const [deleting, setDeleting] = useState(false);

  const handleConfirm = async () => {
    if (confirm === null || profile === null) return;
    setDeleting(true);
    try {
      if (confirm.kind === 'folder') {
        await removeFolder(confirm.id);
        showToast(t('toast.folderDeleted'));
      } else {
        const wasActive = activeBoardId === confirm.id;
        const hadSingleBoard = boards.length <= 1;
        await removeBoard(confirm.id);
        showToast(
          hadSingleBoard
            ? t('toast.boardDeletedRecreated')
            : wasActive
              ? t('toast.boardDeletedSwitched')
              : t('toast.boardDeleted'),
        );
      }
      cancel();
    } catch (error) {
      console.error('[boards] ошибка удаления:', error);
      showToast(t('boards.deleteFailed'), 'error');
    } finally {
      setDeleting(false);
    }
  };

  const isBoard = confirm?.kind === 'board';
  const title = isBoard ? t('boards.deleteBoardTitle') : t('boards.deleteFolderTitle');
  const text = isBoard
    ? t('boards.deleteBoardText', { name: confirm?.name ?? '' })
    : t('boards.deleteFolderText', { name: confirm?.name ?? '' });

  return (
    <Modal open={confirm !== null} title={title} onClose={cancel} width={440}>
      {confirm !== null && (
        <div>
          <p className="confirm__text">{text}</p>
          <footer className="modal__foot">
            <button type="button" className="btn" onClick={cancel}>
              {t('common.cancel')}
            </button>
            <button
              type="button"
              className="btn btn--danger"
              onClick={() => void handleConfirm()}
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
// [END: Подтверждение удаления доски/папки]
// ============================================================
