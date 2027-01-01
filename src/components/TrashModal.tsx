// ============================================================
// [START: Окно корзины (v1.37.0)]
// Список удалённых задач, досок и папок профиля: метка вида, имя,
// дата удаления и остаток дней до автоматической чистки (срок —
// вкладка «Данные» настроек). Действия: восстановить (задача
// возвращается на доску, доска — в сайдбар, папка — с поддеревом
// целиком) и удалить навсегда (папка — с содержимым). «Очистить
// корзину» — с вложенным подтверждением. Подтверждения — локальные
// состояния окна, поток подтверждений задач не затрагивается
// (по образцу ArchiveModal).
// ============================================================
import { useEffect, useState } from 'react';
import type { TrashEntry } from '../types';
import { pluralizeDays, trashDaysLeft } from '../lib/trash';
import { formatDateLong } from '../lib/format';
import { useTranslation, type TranslationKey } from '../lib/i18n';
import { useBoardsStore } from '../store/boardsStore';
import { useSettingsStore } from '../store/settingsStore';
import { useTasksStore } from '../store/tasksStore';
import { useTrashStore } from '../store/trashStore';
import { useUiStore } from '../store/uiStore';
import { Modal } from './Modal';
import { IconBoard, IconFolder, IconRotateCcw, IconSquare, IconTrash } from './icons';

/** Иконка вида элемента (карточка-чип слева от имени). */
const KIND_ICONS: Record<TrashEntry['kind'], typeof IconSquare> = {
  task: IconSquare,
  board: IconBoard,
  folder: IconFolder,
};

/** Ключ подписи вида элемента. */
const KIND_LABELS: Record<TrashEntry['kind'], TranslationKey> = {
  task: 'trash.kindTask',
  board: 'trash.kindBoard',
  folder: 'trash.kindFolder',
};

/** Одна строка корзины: вид, имя, даты, остаток дней + действия. */
function TrashRow({ entry, onPurge }: { entry: TrashEntry; onPurge: (entry: TrashEntry) => void }) {
  const { t, language } = useTranslation();
  // Остаток дней зависит от срока хранения настроек (null — окно
  // «безвозвратно» либо элемент истёк и вот-вот вычистится)
  const retention = useSettingsStore((s) => s.settings.trashRetention);
  const ownerId = useTrashStore((s) => s.ownerId);
  const restoreEntry = useTrashStore((s) => s.restoreEntry);
  const loadTasks = useTasksStore((s) => s.load);
  const loadBoards = useBoardsStore((s) => s.load);
  const daysLeft = trashDaysLeft(entry.deletedAt, retention);
  const KindIcon = KIND_ICONS[entry.kind];

  /** Восстановление: корзину обновит стор, доску и дерево — reload. */
  const restore = async () => {
    await restoreEntry(entry.kind, entry.id);
    // Восстановленное сразу видно: перечитываем дерево сайдбара и
    // задачи активной доски (лишний чтение безвредно — редкая
    // операция с подтверждённым результатом)
    void loadBoards(ownerId);
    void loadTasks();
  };

  return (
    <div className="archive__row">
      <span className="trash__kind" aria-hidden="true">
        <KindIcon size={16} />
      </span>
      <div className="archive__row-main">
        <span className="archive__row-title">{entry.name}</span>
        <div className="archive__row-meta">
          <span className="archive__row-date">{t(KIND_LABELS[entry.kind])}</span>
          <span className="archive__row-date">
            {t('trash.deletedAt', { date: formatDateLong(entry.deletedAt, language) })}
          </span>
          {daysLeft !== null && (
            <span className="archive__row-date trash__days">
              {t('trash.daysLeft', {
                count: daysLeft,
                days: pluralizeDays(daysLeft, language),
              })}
            </span>
          )}
        </div>
      </div>
      <div className="archive__row-actions">
        <button
          type="button"
          className="icon-btn"
          onClick={() => void restore()}
          aria-label={t('trash.restoreAria', { name: entry.name })}
          title={t('trash.restore')}
        >
          <IconRotateCcw size={14} />
        </button>
        <button
          type="button"
          className="icon-btn archive__row-delete"
          onClick={() => onPurge(entry)}
          aria-label={t('trash.purgeAria', { name: entry.name })}
          title={t('trash.purge')}
        >
          <IconTrash size={14} />
        </button>
      </div>
    </div>
  );
}

export function TrashModal() {
  const open = useUiStore((s) => s.trashOpen);
  const closeTrash = useUiStore((s) => s.closeTrash);
  const showToast = useUiStore((s) => s.showToast);
  const entries = useTrashStore((s) => s.entries);
  const load = useTrashStore((s) => s.load);
  const purgeEntry = useTrashStore((s) => s.purgeEntry);
  const emptyTrash = useTrashStore((s) => s.emptyTrash);
  const { t } = useTranslation();
  /** Элемент в диалоге «удалить навсегда». */
  const [purgeTarget, setPurgeTarget] = useState<TrashEntry | null>(null);
  const [purging, setPurging] = useState(false);
  /** Диалог «очистить корзину». */
  const [emptyConfirm, setEmptyConfirm] = useState(false);
  const [emptying, setEmptying] = useState(false);

  // Открытие окна: список перечитывается (истёкшие вычистятся на
  // стороне хранилища, чужие удаления появятся), подтверждения
  // сбрасываются — окно всегда начинается с чистого состояния
  useEffect(() => {
    if (open) {
      void load();
      setPurgeTarget(null);
      setEmptyConfirm(false);
    }
  }, [open, load]);

  /** Подтверждённое удаление навсегда (папка — с поддеревом). */
  const confirmPurge = async () => {
    if (purgeTarget === null) return;
    setPurging(true);
    try {
      await purgeEntry(purgeTarget.kind, purgeTarget.id);
    } finally {
      setPurging(false);
      setPurgeTarget(null);
    }
  };

  /** Подтверждённая очистка корзины (тост с числом — здесь). */
  const confirmEmpty = async () => {
    setEmptying(true);
    try {
      const count = await emptyTrash();
      showToast(t('toast.trashEmptied', { count }));
    } catch (error) {
      console.error('[trash] ошибка очистки корзины:', error);
      showToast(t('toast.trashEmptyFailed'), 'error');
    } finally {
      setEmptying(false);
      setEmptyConfirm(false);
    }
  };

  return (
    <Modal
      open={open}
      title={t('trash.title')}
      onClose={closeTrash}
      width={720}
      // Пока открыт вложенный диалог — внешний модал не закрывается
      // (Esc/клик по фону достаются только диалогу)
      dismissible={!purgeTarget && !emptyConfirm}
    >
      <div className="archive trash">
        <div className="archive__head">
          <span className="archive__summary" aria-live="polite">
            {t('trash.summary', { count: entries.length })}
          </span>
        </div>

        <div className="archive__list">
          {entries.length === 0 && <p className="archive__empty">{t('trash.empty')}</p>}
          {entries.map((entry) => (
            <TrashRow key={`${entry.kind}:${entry.id}`} entry={entry} onPurge={setPurgeTarget} />
          ))}
        </div>

        <footer className="modal__foot">
          {entries.length > 0 && (
            <button type="button" className="btn btn--danger" onClick={() => setEmptyConfirm(true)}>
              <IconTrash size={15} />
              {t('trash.emptyButton')}
            </button>
          )}
          <button type="button" className="btn" onClick={closeTrash}>
            {t('common.close')}
          </button>
        </footer>
      </div>

      {/* Вложенный диалог подтверждения «удалить навсегда» */}
      <Modal
        open={purgeTarget !== null}
        title={t('trash.purgeTitle')}
        onClose={() => setPurgeTarget(null)}
        width={440}
      >
        {purgeTarget !== null && (
          <div>
            <p className="confirm__text">{t('trash.purgeText', { name: purgeTarget.name })}</p>
            <footer className="modal__foot">
              <button type="button" className="btn" onClick={() => setPurgeTarget(null)}>
                {t('common.cancel')}
              </button>
              <button
                type="button"
                className="btn btn--danger"
                onClick={() => void confirmPurge()}
                disabled={purging}
              >
                {purging ? t('common.deleting') : t('trash.purge')}
              </button>
            </footer>
          </div>
        )}
      </Modal>

      {/* Вложенный диалог подтверждения «очистить корзину» */}
      <Modal
        open={emptyConfirm}
        title={t('trash.emptyTitle')}
        onClose={() => setEmptyConfirm(false)}
        width={440}
      >
        <div>
          <p className="confirm__text">{t('trash.emptyText', { count: entries.length })}</p>
          <footer className="modal__foot">
            <button type="button" className="btn" onClick={() => setEmptyConfirm(false)}>
              {t('common.cancel')}
            </button>
            <button
              type="button"
              className="btn btn--danger"
              onClick={() => void confirmEmpty()}
              disabled={emptying}
            >
              {emptying ? t('common.deleting') : t('trash.emptyButton')}
            </button>
          </footer>
        </div>
      </Modal>
    </Modal>
  );
}
// ============================================================
// [END: Окно корзины]
// ============================================================
