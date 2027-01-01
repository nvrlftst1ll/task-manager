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
import { useSettingsStore } from '../store/settingsStore';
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
  // v1.37.0: при включённой корзине доска/папка уезжает туда (папка —
  // с поддеревом), «безвозвратно» — прежнее поведение
  const toTrash = useSettingsStore((s) => s.settings.trashRetention) !== 'off';
  const { t } = useTranslation();
  const [deleting, setDeleting] = useState(false);

  const handleConfirm = async () => {
    if (confirm === null || profile === null) return;
    setDeleting(true);
    try {
      if (confirm.kind === 'folder') {
        await removeFolder(confirm.id);
        showToast(t(toTrash ? 'toast.folderTrashed' : 'toast.folderDeleted'));
      } else {
        const wasActive = activeBoardId === confirm.id;
        const hadSingleBoard = boards.length <= 1;
        await removeBoard(confirm.id);
        // v1.37.0: в корзине главная новость — «можно восстановить»;
        // пересоздание последней доски видно в сайдбаре сразу
        showToast(
          toTrash
            ? t(hadSingleBoard ? 'toast.boardTrashedRecreated' : 'toast.boardTrashed')
            : hadSingleBoard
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
    ? t(toTrash ? 'boards.deleteBoardTrashText' : 'boards.deleteBoardText', {
        name: confirm?.name ?? '',
      })
    : t(toTrash ? 'boards.deleteFolderTrashText' : 'boards.deleteFolderText', {
        name: confirm?.name ?? '',
      });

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
