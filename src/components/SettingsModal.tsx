// ============================================================
// [START: Модальное окно настроек]
// Открывается кнопкой-шестерёнкой в title bar (uiStore.settingsOpen)
// и закрывается по Esc/клику по оверлею/крестику. Секции: внешний
// вид (тема radio-карточками + язык), уведомления (тумблер + порог),
// данные (экспорт JSON) и опасная зона (удаление всех задач с
// вложенным подтверждением). Все изменения применяются немедленно
// (settingsStore.update, оптимистично с откатом); тосты — только
// на экспорт и сброс данных.
// ============================================================
import { useState } from 'react';
import { DEADLINE_THRESHOLDS, LANGUAGES, type Language, type ThemeMode } from '../types';
import { useTranslation } from '../lib/i18n';
import { useSettingsStore } from '../store/settingsStore';
import { useSessionStore } from '../store/sessionStore';
import { useTasksStore } from '../store/tasksStore';
import { useUiStore } from '../store/uiStore';
import { Modal } from './Modal';
import {
  IconBell,
  IconDatabase,
  IconDownload,
  IconMoon,
  IconSun,
  IconMonitor,
  IconTrash,
} from './icons';

/** Имя файла экспорта (имена файлов не локализуются). */
const EXPORT_FILENAME = 'task-manager-tasks.json';

/**
 * Вложенный диалог подтверждения сброса данных (локальное состояние
 * SettingsModal — поток подтверждений задач в uiStore не затрагивается;
 * паттерн ArchiveDeleteConfirm).
 */
function DeleteAllConfirm({
  open,
  onCancel,
  onConfirm,
  deleting,
}: {
  open: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  deleting: boolean;
}) {
  const { t } = useTranslation();

  return (
    <Modal
      open={open}
      title={t('settings.deleteAllTitle')}
      onClose={onCancel}
      width={440}
      // Пока вложенный диалог открыт — внешний модал настроек не
      // закрывается (Esc/клик по фону достаются только диалогу)
    >
      <div>
        <p className="confirm__text">{t('settings.deleteAllText')}</p>
        <footer className="modal__foot">
          <button type="button" className="btn" onClick={onCancel}>
            {t('common.cancel')}
          </button>
          <button type="button" className="btn btn--danger" onClick={onConfirm} disabled={deleting}>
            {deleting ? t('common.deleting') : t('settings.deleteAll')}
          </button>
        </footer>
      </div>
    </Modal>
  );
}

/**
 * Окно настроек приложения: тема, язык, уведомления, порог
 * напоминаний, экспорт данных и сброс (удаление всех задач
 * активного профиля вместе с архивом).
 */
export function SettingsModal() {
  const settingsOpen = useUiStore((s) => s.settingsOpen);
  const closeSettings = useUiStore((s) => s.closeSettings);
  const showToast = useUiStore((s) => s.showToast);
  const { settings, update } = useSettingsStore();
  const { t } = useTranslation();
  const profile = useSessionStore((s) => s.profile);
  const tasks = useTasksStore((s) => s.tasks);
  const archived = useTasksStore((s) => s.archived);
  const deleteAllTasks = useTasksStore((s) => s.deleteAllTasks);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  /** Выгружает все задачи (доска + архив) в JSON-файл. */
  const exportJson = () => {
    try {
      const payload = { exportedAt: new Date().toISOString(), tasks: [...tasks, ...archived] };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = EXPORT_FILENAME;
      anchor.click();
      URL.revokeObjectURL(url);
      showToast(t('toast.exportDone', { file: EXPORT_FILENAME }));
    } catch (error) {
      console.error('[settings] ошибка экспорта:', error);
      showToast(t('toast.exportFailed'), 'error');
    }
  };

  /** Подтверждённый сброс: удаляет все задачи и перечитывает списки. */
  const confirmDeleteAll = async () => {
    if (profile === null) return;
    setDeleting(true);
    try {
      const removed = await deleteAllTasks();
      showToast(t('toast.deleteAllDone', { count: removed }));
    } catch (error) {
      console.error('[settings] ошибка удаления задач:', error);
      showToast(t('toast.deleteAllFailed'), 'error');
    } finally {
      setDeleting(false);
      setConfirmOpen(false);
    }
  };

  const themeOptions: ReadonlyArray<{ mode: ThemeMode; label: string; icon: JSX.Element }> = [
    { mode: 'light', label: t('theme.light'), icon: <IconSun size={18} /> },
    { mode: 'dark', label: t('theme.dark'), icon: <IconMoon size={18} /> },
    { mode: 'system', label: t('theme.system'), icon: <IconMonitor size={18} /> },
  ];

  return (
    <>
      {/* Пока открыт вложенный диалог — основной модал не закрыть
          снаружи (Esc/клик по фону достаются только диалогу) */}
      <Modal
        open={settingsOpen}
        title={t('settings.title')}
        onClose={closeSettings}
        width={560}
        className="settings-modal"
        dismissible={!confirmOpen}
      >
        <div className="settings-modal__body">
          {/* ---------- Внешний вид: тема и язык ---------- */}
          <section className="settings__section">
            <h3 className="settings__section-title">
              <IconSun size={15} />
              {t('settings.appearance')}
            </h3>

            <div className="field">
              <span className="field__label">{t('settings.theme')}</span>
              <div className="theme-cards" role="radiogroup" aria-label={t('settings.theme')}>
                {themeOptions.map((option) => (
                  <button
                    key={option.mode}
                    type="button"
                    role="radio"
                    aria-checked={settings.theme === option.mode}
                    aria-label={option.label}
                    className={`theme-card${settings.theme === option.mode ? ' theme-card--active' : ''}`}
                    onClick={() => void update({ theme: option.mode })}
                  >
                    {option.icon}
                    <span>{option.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="field">
              <span className="field__label">{t('settings.language')}</span>
              <div className="segmented" role="radiogroup" aria-label={t('settings.languageAria')}>
                {LANGUAGES.map((language: Language) => (
                  <button
                    key={language}
                    type="button"
                    role="radio"
                    aria-checked={settings.language === language}
                    className={`segmented__btn${
                      settings.language === language ? ' segmented__btn--active' : ''
                    }`}
                    onClick={() => void update({ language })}
                  >
                    {t(language === 'ru' ? 'settings.languageRu' : 'settings.languageEn')}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* ---------- Уведомления о дедлайнах ---------- */}
          <section className="settings__section">
            <h3 className="settings__section-title">
              <IconBell size={15} />
              {t('settings.deadlineNotifications')}
            </h3>
            <label className="settings__row">
              <span>{t('settings.systemNotifications')}</span>
              <input
                type="checkbox"
                className="switch"
                checked={settings.notificationsEnabled}
                onChange={(e) => void update({ notificationsEnabled: e.target.checked })}
                role="switch"
                aria-label={t('settings.systemNotificationsAria')}
              />
            </label>
            <label className="settings__row">
              <span>{t('settings.remindBefore')}</span>
              <select
                className="select"
                value={settings.deadlineThresholdHours}
                onChange={(e) =>
                  void update({
                    deadlineThresholdHours: Number(e.target.value) as 1 | 6 | 12 | 24,
                  })
                }
                aria-label={t('settings.thresholdAria')}
              >
                {DEADLINE_THRESHOLDS.map((hours) => (
                  <option key={hours} value={hours}>
                    {t('settings.thresholdHours', { hours })}
                  </option>
                ))}
              </select>
            </label>
            <p className="settings__hint">{t('settings.notificationsHint')}</p>
          </section>

          {/* ---------- Данные: экспорт ---------- */}
          <section className="settings__section">
            <h3 className="settings__section-title">
              <IconDatabase size={15} />
              {t('settings.data')}
            </h3>
            <p className="settings__hint">{t('settings.dataHint')}</p>
            <button type="button" className="btn" onClick={exportJson}>
              <IconDownload size={15} />
              {t('settings.export')}
            </button>
          </section>

          {/* ---------- Опасная зона: сброс данных ---------- */}
          <section className="settings__section settings__section--danger">
            <h3 className="settings__section-title">
              <IconTrash size={15} />
              {t('settings.dangerZone')}
            </h3>
            {/* Без активного профиля сброс невозможен (модал открыт
                только внутри приложения — блок теоретически недостижим) */}
            <button
              type="button"
              className="btn btn--danger"
              onClick={() => setConfirmOpen(true)}
              disabled={profile === null}
            >
              <IconTrash size={15} />
              {t('settings.deleteAll')}
            </button>
          </section>
        </div>
      </Modal>

      {/* Вложенный диалог подтверждения сброса данных */}
      <DeleteAllConfirm
        open={confirmOpen}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void confirmDeleteAll()}
        deleting={deleting}
      />
    </>
  );
}
// ============================================================
// [END: Модальное окно настроек]
// ============================================================
