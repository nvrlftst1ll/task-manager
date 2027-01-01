// ============================================================
// [START: Окно архива выполненных задач]
// Широкий модал поверх доски: поиск по названию/тегам, группы
// по схожим тегам (задача с несколькими тегами видна в каждой
// своей группе), возврат на доску и удаление навсегда. Подтверждение
// удаления — собственный вложенный диалог (по образцу
// ColumnConfirmDialog), поток подтверждений задач не затрагивается.
// ============================================================
import { useEffect, useMemo, useState } from 'react';
import type { Task } from '../types';
import { groupArchivedByTags, pluralizeTasks } from '../lib/archive';
import { formatDeadlineShort } from '../lib/format';
import { useTranslation } from '../lib/i18n';
import { resolveTagColor } from '../lib/tags';
import { useSettingsStore } from '../store/settingsStore';
import { useTagsStore } from '../store/tagsStore';
import { useTasksStore } from '../store/tasksStore';
import { useUiStore } from '../store/uiStore';
import { Modal } from './Modal';
import { TagChip } from './TagChip';
import { IconRotateCcw, IconSearch, IconTrash } from './icons';

/**
 * Вложенный диалог подтверждения окончательного удаления архивной
 * задачи (локальное состояние ArchiveModal, uiStore не затрагивается).
 */
function ArchiveDeleteConfirm({ task, onCancel }: { task: Task | null; onCancel: () => void }) {
  const deleteTask = useTasksStore((s) => s.deleteTask);
  const showToast = useUiStore((s) => s.showToast);
  // v1.37.0: при включённой корзине удаление из архива — мягкое,
  // диалог обещает ровно то, что произойдёт
  const toTrash = useSettingsStore((s) => s.settings.trashRetention) !== 'off';
  const { t } = useTranslation();
  const [deleting, setDeleting] = useState(false);

  /** Подтверждение: удаление задачи из архива (в корзину или навсегда). */
  const confirm = async () => {
    if (!task) return;
    setDeleting(true);
    try {
      await deleteTask(task.id);
      showToast(t(toTrash ? 'toast.taskTrashed' : 'toast.taskDeleted'));
    } catch (error) {
      console.error('[archive] ошибка удаления задачи:', error);
      showToast(t('toast.taskDeleteFailed'), 'error');
    } finally {
      setDeleting(false);
      onCancel();
    }
  };

  return (
    <Modal
      open={Boolean(task)}
      title={t(toTrash ? 'archive.deleteToTrashTitle' : 'archive.deleteTitle')}
      onClose={onCancel}
      width={440}
    >
      {task && (
        <div>
          <p className="confirm__text">
            {t(toTrash ? 'archive.deleteToTrashText' : 'archive.deleteText', {
              title: task.title,
            })}
          </p>
          <footer className="modal__foot">
            <button type="button" className="btn" onClick={onCancel}>
              {t('common.cancel')}
            </button>
            <button
              type="button"
              className="btn btn--danger"
              onClick={() => void confirm()}
              disabled={deleting}
            >
              {deleting
                ? t('common.deleting')
                : t(toTrash ? 'archive.deleteToTrash' : 'archive.deleteForever')}
            </button>
          </footer>
        </div>
      )}
    </Modal>
  );
}

export function ArchiveModal() {
  const open = useUiStore((s) => s.archiveOpen);
  const closeArchive = useUiStore((s) => s.closeArchive);
  const archived = useTasksStore((s) => s.archived);
  const restoreTask = useTasksStore((s) => s.restoreTask);
  // Чипы тегов в архиве только тонированы (не кликабельны)
  const tagColors = useTagsStore((s) => s.tagColors);
  const { t, language } = useTranslation();
  const [query, setQuery] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Task | null>(null);
  // v1.37.0: подпись кнопки удаления зависит от срока хранения
  const toTrash = useSettingsStore((s) => s.settings.trashRetention) !== 'off';

  // При каждом открытии окна поиск сбрасывается — архив показывается целиком
  useEffect(() => {
    if (open) setQuery('');
  }, [open]);

  // Группировка и фильтрация — чистой функцией (покрыта unit-тестами)
  const groups = useMemo(() => groupArchivedByTags(archived, query), [archived, query]);

  return (
    <Modal
      open={open}
      title={t('archive.title')}
      onClose={closeArchive}
      width={720}
      // Пока открыт вложенный диалог удаления — внешний модал не
      // закрывается (Esc/клик по фону достаются только диалогу)
      dismissible={!deleteTarget}
    >
      <div className="archive">
        <div className="archive__head">
          <span className="archive__summary" aria-live="polite">
            {archived.length} {pluralizeTasks(archived.length, language)}
          </span>
          <div className="search archive__search">
            <IconSearch size={15} className="search__icon" />
            <input
              type="search"
              className="search__input"
              placeholder={t('archive.searchPlaceholder')}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label={t('archive.searchLabel')}
            />
          </div>
        </div>

        <div className="archive__list">
          {archived.length === 0 && <p className="archive__empty">{t('archive.empty')}</p>}

          {archived.length > 0 && groups.length === 0 && (
            <p className="archive__empty">{t('archive.notFound')}</p>
          )}

          {groups.map((group) => (
            <section key={group.tag ?? '__untagged__'} className="archive__group">
              <header className="archive__group-head">
                {group.tag !== null ? (
                  <TagChip tag={group.tag} color={resolveTagColor(group.tag, tagColors)} />
                ) : (
                  <span className="archive__group-untagged">{t('archive.untagged')}</span>
                )}
                <span className="archive__group-count">{group.count}</span>
              </header>

              {group.tasks.map((task) => (
                <div key={task.id} className="archive__row">
                  <div className="archive__row-main">
                    <span className="archive__row-title">{task.title}</span>
                    <div className="archive__row-meta">
                      {task.tags.map((tag) => (
                        <TagChip key={tag} tag={tag} color={resolveTagColor(tag, tagColors)} />
                      ))}
                      {task.archivedAt && (
                        <span className="archive__row-date">
                          {t('archive.archivedAt', {
                            date: formatDeadlineShort(task.archivedAt, language),
                          })}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="archive__row-actions">
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => void restoreTask(task.id)}
                      aria-label={t('archive.restoreAria', { title: task.title })}
                      title={t('archive.restore')}
                    >
                      <IconRotateCcw size={14} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn archive__row-delete"
                      onClick={() => setDeleteTarget(task)}
                      aria-label={t(
                        toTrash ? 'archive.deleteToTrashAria' : 'archive.deleteForeverAria',
                        { title: task.title },
                      )}
                      title={t(toTrash ? 'archive.deleteToTrash' : 'archive.deleteForever')}
                    >
                      <IconTrash size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </section>
          ))}
        </div>

        <footer className="modal__foot">
          <button type="button" className="btn" onClick={closeArchive}>
            {t('common.close')}
          </button>
        </footer>
      </div>

      {/* Вложенный диалог подтверждения удаления навсегда */}
      <ArchiveDeleteConfirm task={deleteTarget} onCancel={() => setDeleteTarget(null)} />
    </Modal>
  );
}
// ============================================================
// [END: Окно архива выполненных задач]
// ============================================================
