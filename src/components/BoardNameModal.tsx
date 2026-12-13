// ============================================================
// [START: Диалог имени доски/папки (v1.25.0)]
// Универсальная форма создания/переименования: имя + папка
// (только при создании доски — селект «Без папки»/папки владельца).
// Состояние живёт в uiStore.boardNameDialog, действия — boardsStore.
// ============================================================
import { useMemo, useState, type FormEvent } from 'react';
import { validateBoardTitle } from '../lib/validation';
import { useTranslation } from '../lib/i18n';
import { folderPath } from '../lib/boardsTree';
import { useBoardsStore } from '../store/boardsStore';
import { useUiStore, type BoardNameDialog as BoardNameDialogState } from '../store/uiStore';
import { Modal } from './Modal';
import { Select, type SelectOption } from './Select';

export function BoardNameModal() {
  const dialog = useUiStore((s) => s.boardNameDialog);
  const closeDialog = useUiStore((s) => s.closeBoardNameDialog);
  const showToast = useUiStore((s) => s.showToast);
  const folders = useBoardsStore((s) => s.folders);
  const createFolder = useBoardsStore((s) => s.createFolder);
  const renameFolder = useBoardsStore((s) => s.renameFolder);
  const createBoard = useBoardsStore((s) => s.createBoard);
  const renameBoard = useBoardsStore((s) => s.renameBoard);
  const { t } = useTranslation();

  const [name, setName] = useState('');
  const [folderId, setFolderId] = useState<string>('__root__');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // Черновик синхронизируется с диалогом при каждом его открытии
  // (идентичность объекта: каждое открытие создаёт новое состояние)
  const [syncedFor, setSyncedFor] = useState<BoardNameDialogState | null>(null);
  if (dialog !== null && syncedFor !== dialog) {
    setSyncedFor(dialog);
    setName(dialog.initialName);
    setFolderId(dialog.folderId ?? '__root__');
    setError(null);
  }

  const isBoard = dialog !== null && (dialog.mode === 'create-board' || dialog.mode === 'rename-board');
  const isCreate = dialog !== null && dialog.mode.startsWith('create');

  // Опции селекта папок (только при создании доски): вложенные
  // папки показываются путями («Работа / 2025») — одноимённые папки
  // разных уровней различимы (v1.26.2)
  const folderOptions = useMemo<ReadonlyArray<SelectOption<string>>>(
    () => [
      { value: '__root__', label: t('boards.withoutFolder') },
      ...folders.map((folder) => ({
        value: folder.id,
        label: folderPath(folders, folder.id) || folder.name,
      })),
    ],
    [folders, t],
  );

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (dialog === null) return;
    const titleError = validateBoardTitle(name);
    if (titleError !== null) {
      setError(titleError);
      return;
    }
    setSaving(true);
    try {
      if (dialog.mode === 'create-folder') {
        // folderId — родитель (null/'' — верхний уровень сайдбара)
        const parent =
          dialog.folderId !== null && dialog.folderId !== '' ? dialog.folderId : null;
        await createFolder(name.trim(), parent);
        showToast(t('toast.folderCreated'));
      } else if (dialog.mode === 'rename-folder' && dialog.targetId !== null) {
        await renameFolder(dialog.targetId, name.trim());
        showToast(t('toast.folderRenamed'));
      } else if (dialog.mode === 'create-board') {
        await createBoard(name.trim(), folderId === '__root__' ? null : folderId);
        showToast(t('toast.boardCreated'));
      } else if (dialog.mode === 'rename-board' && dialog.targetId !== null) {
        await renameBoard(dialog.targetId, name.trim());
        showToast(t('toast.boardRenamed'));
      }
      closeDialog();
    } catch (submitError) {
      // Ошибка уникальности названия (доска/папка уже существует) и
      // прочие ошибки API — инлайн у поля
      setError(submitError instanceof Error ? submitError.message : t('boards.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  const title =
    dialog === null
      ? ''
      : dialog.mode === 'create-folder'
        ? t('boards.createFolderTitle')
        : dialog.mode === 'rename-folder'
          ? t('boards.renameFolderTitle')
          : dialog.mode === 'create-board'
            ? t('boards.createBoardTitle')
            : t('boards.renameBoardTitle');

  return (
    <Modal open={dialog !== null} title={title} onClose={closeDialog} width={440}>
      {dialog !== null && (
        <form className="form" onSubmit={(e) => void handleSubmit(e)} noValidate>
          <label className="field">
            <span className="field__label">{t('boards.nameLabel')}</span>
            <input
              className={`input${error !== null ? ' input--error' : ''}`}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError(null);
              }}
              placeholder={isBoard ? t('boards.boardPlaceholder') : t('boards.folderPlaceholder')}
              autoFocus
              maxLength={40}
              aria-invalid={error !== null}
            />
            {error !== null && <span className="field__error">{error}</span>}
          </label>

          {dialog.mode === 'create-board' && (
            <div className="field">
              <span className="field__label">{t('boards.folderLabel')}</span>
              <Select
                value={folderId}
                onChange={(value) => setFolderId(value)}
                options={folderOptions}
                ariaLabel={t('boards.folderLabel')}
              />
            </div>
          )}

          <footer className="modal__foot">
            <button type="button" className="btn" onClick={closeDialog}>
              {t('common.cancel')}
            </button>
            <button type="submit" className="btn btn--primary" disabled={saving}>
              {saving
                ? t('common.saving')
                : isCreate
                  ? t('common.create')
                  : t('common.save')}
            </button>
          </footer>
        </form>
      )}
    </Modal>
  );
}
// ============================================================
// [END: Диалог имени доски/папки]
// ============================================================
