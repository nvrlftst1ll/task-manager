// ============================================================
// [START: Модальное окно настроек]
// Открывается кнопкой-шестерёнкой в title bar (uiStore.settingsOpen)
// и закрывается по Esc/клику по оверлею/крестику. Секции: внешний
// вид (тема radio-карточками + цветовой профиль + язык), уведомления
// (тумблер + порог), данные (экспорт JSON) и опасная зона (удаление
// всех задач с вложенным подтверждением). Все изменения применяются
// немедленно (settingsStore.update, оптимистично с откатом); тосты —
// только на экспорт и сброс данных.
// ============================================================
import { useMemo, useState } from 'react';
import {
  COLOR_PROFILES,
  CUSTOM_THEME_COLOR_KEYS,
  DEADLINE_THRESHOLDS,
  LANGUAGES,
  type ColorProfile,
  type CustomTheme,
  type Language,
  type ThemeMode,
} from '../types';
import { useTranslation, type TranslationKey } from '../lib/i18n';
import { useSettingsStore } from '../store/settingsStore';
import { useSessionStore } from '../store/sessionStore';
import { useTasksStore } from '../store/tasksStore';
import { useCustomThemesStore } from '../store/customThemesStore';
import { useUiStore } from '../store/uiStore';
import { CustomThemeEditorModal } from './CustomThemeEditorModal';
import { Modal } from './Modal';
import { Select, type SelectOption } from './Select';
import {
  IconBell,
  IconClock,
  IconDatabase,
  IconDownload,
  IconMoon,
  IconPencil,
  IconPlus,
  IconSun,
  IconMonitor,
  IconTrash,
} from './icons';

/** Имя файла экспорта (имена файлов не локализуются). */
const EXPORT_FILENAME = 'task-manager-tasks.json';

/**
 * Мини-превью палитр профилей для карточек настроек: те же 4 цвета,
 * что в [data-profile='...'] в global.css ('default' без записи —
 * его превью живое, из переменных базовой темы CSS-классом).
 */
const PROFILE_SWATCHES: Record<Exclude<ColorProfile, 'default'>, readonly string[]> = {
  graphite: ['#f7f7f7', '#eeeeee', '#393e46', '#929aab'],
  forest: ['#181c14', '#3c3d37', '#697565', '#ecdfcc'],
  ocean: ['#27374d', '#526d82', '#9db2bf', '#dde6ed'],
  glacier: ['#f2f2f0', '#ffffff', '#0c66e4', '#6b6e76'],
  sandstone: ['#f2f1ef', '#fafaf9', '#1c1917', '#78716c'],
};

/** Ключ перевода названия каждого профиля (словарь ru/en). */
const PROFILE_LABELS: Record<ColorProfile, TranslationKey> = {
  default: 'profile.default',
  graphite: 'profile.graphite',
  forest: 'profile.forest',
  ocean: 'profile.ocean',
  glacier: 'profile.glacier',
  sandstone: 'profile.sandstone',
};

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
  const customThemes = useCustomThemesStore((s) => s.themes);
  const removeCustomTheme = useCustomThemesStore((s) => s.remove);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  /** Редактор тем: null — закрыт, иначе тема (null-тема = создание). */
  const [editorTheme, setEditorTheme] = useState<CustomTheme | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  /** Тема в диалоге подтверждения удаления. */
  const [deleteTheme, setDeleteTheme] = useState<CustomTheme | null>(null);
  const [deletingTheme, setDeletingTheme] = useState(false);

  // Опции порога напоминаний: «N ч» с иконкой часов (стиль shadcn)
  const thresholdOptions = useMemo<ReadonlyArray<SelectOption>>(
    () =>
      DEADLINE_THRESHOLDS.map((hours) => ({
        value: String(hours),
        label: t('settings.thresholdHours', { hours }),
        icon: <IconClock size={15} />,
      })),
    [t],
  );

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

  /** Карточки профилей: null у 'default' — превью темы CSS-классом. */
  const profileOptions: ReadonlyArray<{
    profile: ColorProfile;
    label: string;
    swatches: readonly string[] | null;
  }> = COLOR_PROFILES.map((profile) => ({
    profile,
    label: t(PROFILE_LABELS[profile]),
    swatches: profile === 'default' ? null : PROFILE_SWATCHES[profile],
  }));

  /** Открывает редактор на создание новой темы. */
  const openCreateTheme = () => {
    setEditorTheme(null);
    setEditorOpen(true);
  };

  /** Открывает редактор на редактирование существующей темы. */
  const openEditTheme = (theme: CustomTheme) => {
    setEditorTheme(theme);
    setEditorOpen(true);
  };

  /** Подтверждённое удаление темы (+ сброс активной, если она). */
  const confirmDeleteTheme = async () => {
    if (deleteTheme === null) return;
    setDeletingTheme(true);
    try {
      await removeCustomTheme(deleteTheme.id);
      // Бэкенд уже сбросил активную тему в БД (транзакция remove);
      // синхронизируем локальный стор настроек, чтобы карточки
      // профилей корректно показали выбор
      if (settings.activeCustomThemeId === deleteTheme.id) {
        await update({ activeCustomThemeId: null });
      }
      showToast(t('toast.customThemeDeleted'));
    } catch (error) {
      console.error('[settings] ошибка удаления темы:', error);
      // тост уже показан экшеном стора
    } finally {
      setDeletingTheme(false);
      setDeleteTheme(null);
    }
  };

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
        dismissible={!confirmOpen && !editorOpen && deleteTheme === null}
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

            {/* Профиль ≠ тема: готовая палитра поверх базовой темы.
                Карточки темы остаются активными — настройка theme
                сохраняется и вернётся в силу при выборе «Стандарт».
                Клик также сбрасывает активную свою тему: визуально
                применяется выбранная готовая палитра */}
            <div className="field">
              <span className="field__label">{t('settings.colorProfile')}</span>
              <div
                className="theme-cards profile-cards"
                role="radiogroup"
                aria-label={t('settings.colorProfile')}
              >
                {profileOptions.map((option) => {
                  // Карточка активна только когда своя тема НЕ выбрана
                  const active =
                    settings.activeCustomThemeId === null &&
                    settings.colorProfile === option.profile;
                  return (
                    <button
                      key={option.profile}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      aria-label={option.label}
                      className={`theme-card profile-card${active ? ' theme-card--active' : ''}`}
                      onClick={() =>
                        void update({
                          colorProfile: option.profile,
                          activeCustomThemeId: null,
                        })
                      }
                    >
                      {/* Превью: «Стандарт» — живые цвета базовой темы
                          (CSS-классом), профили — их фиксированные палитры */}
                      <span
                        className={`profile-card__swatches${
                          option.swatches === null ? ' profile-card__swatches--theme' : ''
                        }`}
                        aria-hidden="true"
                      >
                        {option.swatches === null
                          ? [0, 1, 2, 3].map((index) => (
                              <span key={index} className="profile-card__dot" />
                            ))
                          : option.swatches.map((color) => (
                              <span
                                key={color}
                                className="profile-card__dot"
                                style={{ background: color }}
                              />
                            ))}
                      </span>
                      <span>{option.label}</span>
                    </button>
                  );
                })}
              </div>
              <p className="settings__hint">{t('settings.colorProfileHint')}</p>
            </div>

            {/* ---------- Свои темы: конструктор палитры ---------- */}
            <div className="field">
              <span className="field__label">{t('settings.customThemes')}</span>
              {customThemes.length === 0 ? (
                <p className="ct-empty">{t('settings.customThemeEmpty')}</p>
              ) : (
                <ul className="ct-list">
                  {customThemes.map((theme) => {
                    const active = settings.activeCustomThemeId === theme.id;
                    return (
                      <li
                        key={theme.id}
                        className={`ct-item${active ? ' ct-item--active' : ''}`}
                      >
                        <button
                          type="button"
                          className="ct-item__main"
                          aria-pressed={active}
                          title={theme.name}
                          onClick={() => void update({ activeCustomThemeId: theme.id })}
                        >
                          <span className="ct-item__swatches" aria-hidden="true">
                            {CUSTOM_THEME_COLOR_KEYS.map((key) => (
                              <span
                                key={key}
                                className="ct-item__dot"
                                style={{ background: theme.colors[key] }}
                              />
                            ))}
                          </span>
                          <span className="ct-item__name">{theme.name}</span>
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label={t('themeEditor.editTitle')}
                          title={t('themeEditor.editTitle')}
                          onClick={() => openEditTheme(theme)}
                        >
                          <IconPencil size={15} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label={t('themeEditor.deleteTitle')}
                          title={t('themeEditor.deleteTitle')}
                          onClick={() => setDeleteTheme(theme)}
                        >
                          <IconTrash size={15} />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
              <button type="button" className="btn" onClick={openCreateTheme}>
                <IconPlus size={15} />
                {t('settings.createTheme')}
              </button>
              <p className="settings__hint">{t('settings.customThemesHint')}</p>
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
              <Select
                value={String(settings.deadlineThresholdHours)}
                onChange={(value) =>
                  void update({ deadlineThresholdHours: Number(value) as 1 | 6 | 12 | 24 })
                }
                options={thresholdOptions}
                ariaLabel={t('settings.thresholdAria')}
              />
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

      {/* Редактор своей темы (создание/правка, живой предпросмотр) */}
      <CustomThemeEditorModal
        open={editorOpen}
        theme={editorTheme}
        onClose={() => setEditorOpen(false)}
      />

      {/* Вложенный диалог подтверждения удаления темы */}
      <Modal
        open={deleteTheme !== null}
        title={t('themeEditor.deleteTitle')}
        onClose={() => setDeleteTheme(null)}
        width={440}
      >
        {deleteTheme !== null && (
          <div>
            <p className="confirm__text">
              {t('themeEditor.deleteText', { name: deleteTheme.name })}
            </p>
            <footer className="modal__foot">
              <button type="button" className="btn" onClick={() => setDeleteTheme(null)}>
                {t('common.cancel')}
              </button>
              <button
                type="button"
                className="btn btn--danger"
                onClick={() => void confirmDeleteTheme()}
                disabled={deletingTheme}
              >
                {deletingTheme ? t('common.deleting') : t('common.delete')}
              </button>
            </footer>
          </div>
        )}
      </Modal>
    </>
  );
}
// ============================================================
// [END: Модальное окно настроек]
// ============================================================
