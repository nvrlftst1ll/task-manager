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
  FONT_FAMILIES,
  FONT_STACKS,
  LANGUAGES,
  type ColorProfile,
  type CustomTheme,
  type FontFamily,
  type Language,
  type ThemeMode,
} from '../types';
import { APP_AUTHOR, APP_LICENSE, APP_VERSION, diagnosticsReport } from '../lib/appInfo';
import { PROFILE_SWATCHES } from '../lib/palettes';
import { useTranslation, type TranslationKey } from '../lib/i18n';
import { validatePassword } from '../lib/auth';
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
  IconCopy,
  IconDatabase,
  IconDownload,
  IconInfo,
  IconLock,
  IconMoon,
  IconPencil,
  IconPlus,
  IconRotateCcw,
  IconSun,
  IconMonitor,
  IconTrash,
} from './icons';

/** Имя файла экспорта (имена файлов не локализуются). */
const EXPORT_FILENAME = 'task-manager-tasks.json';

/** Ключ перевода названия каждого шрифта реестра (словарь ru/en). */
const FONT_LABELS: Record<FontFamily, TranslationKey> = {
  system: 'settings.fontSystem',
  segoe: 'settings.fontSegoe',
  roboto: 'settings.fontRoboto',
  inter: 'settings.fontInter',
  'sf-pro': 'settings.fontSfPro',
  monaspace: 'settings.fontMonaspace',
  jetbrains: 'settings.fontJetbrains',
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
 * Секция «Безопасность»: смена пароля активного профиля.
 * Локальное состояние полей — паттерн AuthScreen: ошибки
 * валидации показываются у полей, ошибка старого пароля —
 * у его поля (сообщение приходит из lib/auth локализованным).
 */
function PasswordChangeSection({ disabled }: { disabled: boolean }) {
  const { t } = useTranslation();
  const changePassword = useSessionStore((s) => s.changePassword);
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [errors, setErrors] = useState<{ old?: string; next?: string; repeat?: string }>({});
  const [saving, setSaving] = useState(false);

  /** Сброс полей и ошибок к исходному состоянию. */
  const resetForm = () => {
    setOldPassword('');
    setNewPassword('');
    setRepeat('');
    setErrors({});
  };

  /** Отправка: локальная валидация → lib/auth (проверка старого
   *  пароля constant-time + ротация соли) → сброс полей. */
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving || disabled) return;

    // Повтор должен совпадать; длина нового — как в AuthScreen
    const nextErrors: typeof errors = {};
    if (repeat !== newPassword) nextErrors.repeat = t('auth.passwordsMismatch');
    const lengthError = validatePassword(newPassword);
    if (lengthError) nextErrors.next = lengthError;
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setSaving(true);
    try {
      await changePassword(oldPassword, newPassword);
      resetForm();
    } catch (error) {
      // Сообщения lib/auth уже локализованы; ошибка старого пароля
      // относится к его полю, прочее (нет сессии) — тоже туда
      setErrors({ old: error instanceof Error ? error.message : String(error) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="settings__section">
      <h3 className="settings__section-title">
        <IconLock size={15} />
        {t('settings.security')}
      </h3>
      <p className="settings__hint">{t('settings.securityHint')}</p>
      <form className="form" onSubmit={submit} noValidate>
        <label className="field">
          <span className="field__label">{t('settings.passwordOld')}</span>
          <input
            className={`input${errors.old ? ' input--error' : ''}`}
            type="password"
            value={oldPassword}
            onChange={(e) => setOldPassword(e.target.value)}
            autoComplete="current-password"
            disabled={disabled || saving}
            aria-invalid={Boolean(errors.old)}
          />
          {errors.old && (
            <span className="field__error" role="alert">
              {errors.old}
            </span>
          )}
        </label>
        <label className="field">
          <span className="field__label">{t('settings.passwordNew')}</span>
          <input
            className={`input${errors.next ? ' input--error' : ''}`}
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder={t('auth.passwordPlaceholder')}
            autoComplete="new-password"
            disabled={disabled || saving}
            aria-invalid={Boolean(errors.next)}
          />
          {errors.next && (
            <span className="field__error" role="alert">
              {errors.next}
            </span>
          )}
        </label>
        <label className="field">
          <span className="field__label">{t('settings.passwordRepeat')}</span>
          <input
            className={`input${errors.repeat ? ' input--error' : ''}`}
            type="password"
            value={repeat}
            onChange={(e) => setRepeat(e.target.value)}
            autoComplete="new-password"
            disabled={disabled || saving}
            aria-invalid={Boolean(errors.repeat)}
          />
          {errors.repeat && (
            <span className="field__error" role="alert">
              {errors.repeat}
            </span>
          )}
        </label>
        <button
          type="submit"
          className="btn"
          disabled={
            disabled || saving || oldPassword === '' || newPassword === '' || repeat === ''
          }
        >
          {saving ? t('settings.passwordChanging') : t('settings.passwordSubmit')}
        </button>
      </form>
    </section>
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
  // Узкие селекторы вместо всего стора (perfomance-review F5):
  // модал смонтирован всегда и не должен ре-рендериться на каждую
  // мутацию задач — тело дешёвое, но гигиена подписок бесплатна
  const settings = useSettingsStore((s) => s.settings);
  const update = useSettingsStore((s) => s.update);
  const resetSettings = useSettingsStore((s) => s.resetSettings);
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

  // Опции шрифта: превью — название семейства, набранное самим
  // шрифтом (app-default-components: селектор с превью и фолбэком)
  const fontOptions = useMemo<ReadonlyArray<SelectOption<FontFamily>>>(
    () =>
      FONT_FAMILIES.map((family) => ({
        value: family,
        label: <span style={{ fontFamily: FONT_STACKS[family] }}>{t(FONT_LABELS[family])}</span>,
      })),
    [t],
  );

  /** Копирует диагностику (версия/платформа) в буфер обмена. */
  const copyDiagnostics = async () => {
    const report = diagnosticsReport();
    try {
      // Основной путь — Async Clipboard API; при отказе (нет прав/
      // нет user-activation) — скрытая textarea + execCommand
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(report);
          showToast(t('toast.diagnosticsCopied'));
          return;
        }
      } catch {
        // падаем в execCommand-фолбэк ниже
      }
      const textarea = document.createElement('textarea');
      textarea.value = report;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand('copy');
      document.body.removeChild(textarea);
      if (copied) showToast(t('toast.diagnosticsCopied'));
    } catch (error) {
      console.error('[settings] не удалось скопировать диагностику:', error);
    }
  };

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

            {/* Шрифт интерфейса: применяется сразу через токен
                --font-sans (до первого пейнта — theme-bootstrap.js) */}
            <div className="field">
              <span className="field__label">{t('settings.fontFamily')}</span>
              <Select
                value={settings.fontFamily}
                onChange={(value) => void update({ fontFamily: value as FontFamily })}
                options={fontOptions}
                ariaLabel={t('settings.fontFamilyAria')}
              />
              <p className="settings__hint">{t('settings.fontHint')}</p>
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

          {/* ---------- Безопасность: смена пароля профиля ---------- */}
          {/* Без активного профиля секция не имеет смысла (модал
              открыт только внутри приложения — блок теоретически
              недостижим, как у сброса данных) */}
          <PasswordChangeSection disabled={profile === null} />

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

          {/* ---------- Опасная зона: сброс данных и настроек ---------- */}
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

            {/* Настройки ≠ данные: отдельная необратимая для
                настроек, но безопасная для данных операция
                (app-default-components: reset to defaults) */}
            <button type="button" className="btn" onClick={() => void resetSettings()}>
              <IconRotateCcw size={15} />
              {t('settings.resetSettings')}
            </button>
            <p className="settings__hint">{t('settings.resetSettingsHint')}</p>
          </section>

          {/* ---------- О приложении (app-default-components) ---------- */}
          <section className="settings__section">
            <h3 className="settings__section-title">
              <IconInfo size={15} />
              {t('settings.about')}
            </h3>
            <dl className="settings__about">
              <div className="settings__about-row">
                <dt>{t('settings.version')}</dt>
                <dd>{APP_VERSION}</dd>
              </div>
              <div className="settings__about-row">
                <dt>{t('settings.license')}</dt>
                <dd>{APP_LICENSE}</dd>
              </div>
              <div className="settings__about-row">
                <dt>{t('settings.author')}</dt>
                <dd>{APP_AUTHOR}</dd>
              </div>
            </dl>
            {/* Публичного репозитория/почты у приватного проекта нет —
                вместо мёртвой ссылки (антипаттерн скилла) копируем
                готовую диагностику для любого канала поддержки */}
            <button type="button" className="btn" onClick={() => void copyDiagnostics()}>
              <IconCopy size={15} />
              {t('settings.copyDiagnostics')}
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
