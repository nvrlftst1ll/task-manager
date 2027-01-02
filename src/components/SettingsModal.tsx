// ============================================================
// [START: Модальное окно настроек]
// Открывается кнопкой-шестерёнкой в title bar (uiStore.settingsOpen)
// и закрывается по Esc/клику по оверлею/крестику.
//
// v1.20.0 — окно переработано из одной вертикальной простыни:
//  * размер — 80% экрана (80vw × 80vh, .settings-modal в global.css);
//  * слева — сайдбар-вкладки (Внешний вид / Уведомления / Профиль /
//    Резервное копирование / О приложении), role="tablist";
//  * вкладка «Внешний вид»: сверху живой предпросмотр компонентов
//    (столбец доски + карточка + кнопки/поля/тумблеры/дропдаун/тост
//    — все реальные классы, перекрашиваются вместе с темой), ниже —
//    выбор темы, профили и свои темы;
//  * свои темы — сетка квадратных карточек (.ct-grid/.ct-card):
//    клик по карточке применяет тему, на карточке — карандаш/корзина;
//  * кнопка «копия» (IconCopy) на карточке встроенного профиля
//    открывает редактор с клоном его палитры: имя-подсказка
//    «Профиль (копия)» и шесть цветов, снятых с global.css
//    (clonePaletteFor в lib/palettes.ts); пользователь доводит
//    клон до своей темы и сохраняет.
// Все изменения применяются немедленно (settingsStore.update,
// оптимистично с откатом); тосты — только на экспорт и сброс данных.
// ============================================================
import { useMemo, useState } from 'react';
import {
  BLUR_SHAPES,
  COLOR_PROFILES,
  DEADLINE_THRESHOLDS,
  FONT_FAMILIES,
  FONT_STACKS,
  LANGUAGES,
  type BlurShape,
  type ColumnBackgroundEffects,
  type ColorProfile,
  type CustomTheme,
  type CustomThemeColors,
  type FontFamily,
  TRASH_RETENTIONS,
  type Language,
  type SurfaceEffects,
  type SurfaceGradient,
  type ThemeMode,
  type TrashRetention,
} from '../types';
import {
  APP_AUTHOR,
  APP_LICENSE,
  APP_REPOSITORY,
  APP_VERSION,
  diagnosticsReport,
} from '../lib/appInfo';
import { getTaskApi } from '../lib/api';
import {
  PROFILE_SWATCHES,
  baseThemeCloneExtras,
  clonePaletteFor,
  profileCloneExtras,
} from '../lib/palettes';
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
import { TagChip } from './TagChip';
import {
  IconArchive,
  IconBell,
  IconCalendar,
  IconCheck,
  IconClock,
  IconCopy,
  IconDatabase,
  IconDownload,
  IconGithub,
  IconInfo,
  IconKeyboard,
  IconLock,
  IconMoon,
  IconMonitor,
  IconPalette,
  IconPencil,
  IconPlus,
  IconRotateCcw,
  IconSun,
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
  openmono: 'settings.fontOpenmono',
  'product-sans': 'settings.fontProductSans',
  'plex-sans': 'settings.fontPlexSans',
  'youtube-marquee': 'settings.fontYoutubeMarquee',
};

/** Ключ перевода значения срока хранения корзины (v1.37.0). */
const TRASH_RETENTION_LABELS: Record<TrashRetention, TranslationKey> = {
  off: 'settings.trashRetentionOff',
  '7d': 'settings.trashRetention7d',
  '14d': 'settings.trashRetention14d',
  '30d': 'settings.trashRetention30d',
  '6m': 'settings.trashRetention6m',
  '12m': 'settings.trashRetention12m',
};

/** Ключ перевода названия каждого профиля (словарь ru/en). */
const PROFILE_LABELS: Record<ColorProfile, TranslationKey> = {
  default: 'profile.default',
  graphite: 'profile.graphite',
  forest: 'profile.forest',
  ocean: 'profile.ocean',
  glacier: 'profile.glacier',
  sandstone: 'profile.sandstone',
  rosegold: 'profile.rosegold',
};

/** Вкладка сайдбара настроек (v1.20.0; v1.22.0 — + хоткеи; v1.37.0 — + данные). */
type SettingsTab =
  'appearance' | 'notifications' | 'hotkeys' | 'profile' | 'data' | 'backup' | 'about';

/** Описание одного хоткея для вкладки (v1.22.0). */
interface HotkeyRow {
  actionKey: TranslationKey;
  descKey: TranslationKey;
  keys: readonly string[];
}

/** Список хоткеев: единая точка с useHotkeys/меню Electron. */
const HOTKEYS: readonly HotkeyRow[] = [
  {
    actionKey: 'hotkeys.newTask',
    descKey: 'hotkeys.newTaskDesc',
    keys: ['Ctrl', 'N'],
  },
  {
    actionKey: 'hotkeys.search',
    descKey: 'hotkeys.searchDesc',
    keys: ['Ctrl', 'F'],
  },
  {
    actionKey: 'hotkeys.settings',
    descKey: 'hotkeys.settingsDesc',
    keys: ['Ctrl', ','],
  },
  {
    actionKey: 'hotkeys.fullscreen',
    descKey: 'hotkeys.fullscreenDesc',
    keys: ['F11'],
  },
  {
    actionKey: 'hotkeys.openDetails',
    descKey: 'hotkeys.openDetailsDesc',
    keys: ['Enter'],
  },
  {
    actionKey: 'hotkeys.kbdDrag',
    descKey: 'hotkeys.kbdDragDesc',
    keys: ['Space', '→ ←'],
  },
  {
    actionKey: 'hotkeys.closeWindows',
    descKey: 'hotkeys.closeWindowsDesc',
    keys: ['Esc'],
  },
];

/**
 * Стартовые значения редактора тем в режиме создания (v1.21.0
 * расширено эффектами/градиентами; v1.24.0 — и настройками
 * сайдбара): снимок ТЕКУЩЕГО оформления — активная своя тема
 * целиком либо клон текущего профиля/базовой темы
 * (clonePaletteFor). Новый драйфт стартует с того, что
 * пользователь видит сейчас, — живой предпросмотр не «слетает»
 * на стандартную палитру при открытии редактора.
 */
interface EditorInitial {
  name: string;
  colors: CustomThemeColors;
  columnEffects?: ColumnBackgroundEffects;
  appBgGradient?: SurfaceGradient;
  appBgEffects?: SurfaceEffects;
  columnGradient?: SurfaceGradient;
  sidebarEffects?: SurfaceEffects;
  sidebarGradient?: SurfaceGradient;
}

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
          disabled={disabled || saving || oldPassword === '' || newPassword === '' || repeat === ''}
        >
          {saving ? t('settings.passwordChanging') : t('settings.passwordSubmit')}
        </button>
      </form>
    </section>
  );
}

/**
 * Живой предпросмотр компонентов (вкладка «Внешний вид», v1.20.0).
 * Все элементы — реальные классы приложения (board-col, task-card,
 * chip, btn, input, switch, segmented, range, select-menu, toast,
 * tag-chip), поэтому предпросмотр перекрашивается вместе с выбранной
 * темой/профилем: фон — --bg, столбец --column-bg, карточка --panel,
 * дропдаун --list-bg, а само окно настроек вокруг — --modal-bg.
 * Столбец чисто декоративный (span-разметка) — aria-hidden.
 */
function AppearancePreview() {
  const { t } = useTranslation();

  return (
    <section className="settings__section pv">
      <h3 className="settings__section-title">
        <IconMonitor size={15} />
        {t('settings.previewTitle')}
      </h3>

      {/* «Сцена» на фоне приложения: слева столбец доски с задачей,
          справа — элементы управления. Переключение темы выше по
          каскаду перекрашивает всё без единого инлайн-стиля */}
      <div className="pv__stage">
        <div className="pv__board">
          <section className="board-col board-col--amber" aria-hidden="true">
            <header className="board-col__head">
              <span className="board-col__dot board-col__dot--amber" />
              <h2 className="board-col__title">{t('settings.previewColumn')}</h2>
              <span className="board-col__count">1</span>
            </header>
            <ul className="board-col__list">
              <li className="task-card-wrap">
                <article className="task-card">
                  <div className="task-card__top">
                    <span className="chip chip--prio-medium">{t('priority.medium')}</span>
                  </div>
                  <h4 className="task-card__title">{t('settings.previewTaskTitle')}</h4>
                  <p className="task-card__desc">{t('settings.previewTaskDesc')}</p>
                  <div className="task-card__meta">
                    <span className="task-card__deadline">
                      <IconCalendar size={13} />
                      {t('settings.previewDeadline')}
                    </span>
                    <TagChip tag={t('settings.previewTag')} color="amber" />
                  </div>
                </article>
              </li>
            </ul>
          </section>
        </div>

        {/* Управление: настоящие кнопки/поля — работают (нажатия
            безвредны), ховер/фокус показывают состояния темы */}
        <div className="pv__controls">
          <span className="pv__label">{t('settings.previewControls')}</span>
          <div className="pv__row">
            <button type="button" className="btn">
              {t('common.cancel')}
            </button>
            <button type="button" className="btn btn--primary">
              {t('common.save')}
            </button>
            <button type="button" className="btn btn--danger">
              {t('common.delete')}
            </button>
          </div>
          <input className="input" placeholder={t('settings.previewTaskTitle')} readOnly />
          <div className="pv__row">
            <input
              type="checkbox"
              className="switch"
              role="switch"
              defaultChecked
              aria-label={t('settings.systemNotifications')}
            />
            <div className="segmented" role="radiogroup" aria-label={t('settings.theme')}>
              <button type="button" className="segmented__btn segmented__btn--active">
                {t('theme.light')}
              </button>
              <button type="button" className="segmented__btn">
                {t('theme.dark')}
              </button>
            </div>
          </div>
          <input
            type="range"
            className="range"
            min={0}
            max={30}
            defaultValue={12}
            aria-label={t('themeEditor.columnBlur')}
          />
          {/* Открытый дропдаун и тост — в один ряд: компактная сцена
              влезает в видимую высоту панели без скролла предпросмотра.
              Дропдаун показывает --list-bg (настраивается своими темами) */}
          <div className="pv__row">
            <div
              className="select-menu pv__menu"
              role="listbox"
              aria-label={t('settings.remindBefore')}
            >
              <button type="button" className="select-option select-option--selected">
                <span className="select-option__icon">
                  <IconClock size={15} />
                </span>
                <span className="select-option__label">
                  {t('settings.thresholdHours', { hours: 24 })}
                </span>
                <IconCheck size={15} />
              </button>
              <button type="button" className="select-option">
                <span className="select-option__icon">
                  <IconClock size={15} />
                </span>
                <span className="select-option__label">
                  {t('settings.thresholdHours', { hours: 6 })}
                </span>
              </button>
            </div>
            <span className="toast toast--success">{t('settings.previewToast')}</span>
          </div>
        </div>
      </div>
      <p className="settings__hint">{t('settings.previewHint')}</p>
    </section>
  );
}

/**
 * Окно настроек приложения: сайдбар-вкладки (внешний вид с живым
 * предпросмотром, уведомления, профиль, резервное копирование,
 * о приложении). Все изменения применяются немедленно.
 */
export function SettingsModal() {
  const settingsOpen = useUiStore((s) => s.settingsOpen);
  const closeSettings = useUiStore((s) => s.closeSettings);
  const openTrash = useUiStore((s) => s.openTrash);
  const showToast = useUiStore((s) => s.showToast);
  // Узкие селекторы вместо всего стора (perfomance-review F5):
  // модал смонтирован всегда и не должен ре-рендериться на каждую
  // мутацию задач — тело дешёвое, но гигиена подписок бесплатна
  const settings = useSettingsStore((s) => s.settings);
  const update = useSettingsStore((s) => s.update);
  const resetSettings = useSettingsStore((s) => s.resetSettings);
  /**
   * Секция «Размытие фона окна» (v1.30.1) — только на Windows:
   * эффекты фона включаются на прозрачном окне Windows 10.
   */
  const isWindows = getTaskApi().platform === 'win32';
  /**
   * Смена формы размытия: настройка сохраняется оптимистично,
   * main-процессу отправляется IPC — окно переключает отрисовку
   * без перезапуска (на не-Win10 вызов тихо игнорируется).
   */
  const changeBlurShape = (shape: BlurShape) => {
    if (shape === settings.blurShape) return;
    void update({ blurShape: shape });
    getTaskApi().window?.setBackgroundBlurShape?.(shape);
  };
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
  /**
   * Стартовые значения режима создания: клон встроенной темы
   * (v1.20.0) либо снимок текущего оформления (v1.21.0);
   * null — редактирование существующей темы.
   */
  const [editorInitial, setEditorInitial] = useState<EditorInitial | null>(null);
  /** Тема в диалоге подтверждения удаления. */
  const [deleteTheme, setDeleteTheme] = useState<CustomTheme | null>(null);
  const [deletingTheme, setDeletingTheme] = useState(false);
  /** Активная вкладка сайдбара; компонент смонтирован всегда —
   *  выбор переживает закрытие/открытие окна. */
  const [activeTab, setActiveTab] = useState<SettingsTab>('appearance');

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

  // Опции срока хранения корзины (v1.37.0): шесть значений настройки
  const retentionOptions = useMemo<ReadonlyArray<SelectOption<TrashRetention>>>(
    () =>
      TRASH_RETENTIONS.map((retention) => ({
        value: retention,
        label: t(TRASH_RETENTION_LABELS[retention]),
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

  /** Сайдбар-вкладки: иконка + подпись (v1.20.0; v1.22.0 — хоткеи). */
  const tabs: ReadonlyArray<{ key: SettingsTab; label: string; icon: JSX.Element }> = [
    { key: 'appearance', label: t('settings.appearance'), icon: <IconPalette size={16} /> },
    { key: 'notifications', label: t('settings.tabNotifications'), icon: <IconBell size={16} /> },
    { key: 'hotkeys', label: t('settings.tabHotkeys'), icon: <IconKeyboard size={16} /> },
    { key: 'profile', label: t('settings.tabProfile'), icon: <IconLock size={16} /> },
    { key: 'data', label: t('settings.tabData'), icon: <IconTrash size={16} /> },
    { key: 'backup', label: t('settings.tabBackup'), icon: <IconDatabase size={16} /> },
    { key: 'about', label: t('settings.about'), icon: <IconInfo size={16} /> },
  ];

  /**
   * Открывает редактор на создание новой темы (v1.21.0: с нуля —
   * с ТОГО, что видно сейчас). Активная своя тема переносится
   * целиком (цвета + эффекты + градиенты), иначе сеется клон
   * текущего профиля/базовой темы — как у «копии» профиля. Раньше
   * драйфт всегда стартовал со стандартной светлой палитры и
   * живой предпросмотр мгновенно перекрашивал приложение в
   * «стандарт» — выглядело как слёт оформления.
   */
  const openCreateTheme = () => {
    const activeTheme =
      settings.activeCustomThemeId !== null
        ? (customThemes.find((item) => item.id === settings.activeCustomThemeId) ?? null)
        : null;
    if (activeTheme !== null) {
      setEditorInitial({
        name: '',
        colors: activeTheme.colors,
        columnEffects: activeTheme.columnEffects,
        appBgGradient: activeTheme.appBgGradient,
        appBgEffects: activeTheme.appBgEffects,
        columnGradient: activeTheme.columnGradient,
        sidebarEffects: activeTheme.sidebarEffects,
        sidebarGradient: activeTheme.sidebarGradient,
      });
    } else {
      const effectiveBase = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
      // Клон профиля несёт и его сигнатурные эффекты (v1.26.0):
      // у «Розового золота» — стеклянные столбцы и градиентный
      // сайдбар, иначе новый драйфт стартовал бы «плоским»
      setEditorInitial({
        name: '',
        colors: clonePaletteFor(settings.colorProfile, effectiveBase),
        ...profileCloneExtras(settings.colorProfile),
        // Сигнатурные эффекты базовой темы (v1.40.0): тёмная —
        // полупрозрачные столбцы 60%, как у встроенной темы
        ...(settings.colorProfile === 'default' ? baseThemeCloneExtras(effectiveBase) : {}),
      });
    }
    setEditorTheme(null);
    setEditorOpen(true);
  };

  /** Открывает редактор на редактирование существующей темы. */
  const openEditTheme = (theme: CustomTheme) => {
    setEditorTheme(theme);
    setEditorInitial(null);
    setEditorOpen(true);
  };

  /**
   * Подбирает свободное имя клона: «Ледник (копия)», при коллизии —
   * «Ледник (копия 2)», «Ледник (копия 3)»… (сравнение как в
   * isCustomThemeNameUnique — без учёта регистра).
   */
  const suggestCloneName = (label: string): string => {
    const suffix = t('settings.cloneSuffix');
    const taken = (candidate: string) =>
      customThemes.some(
        (theme) => theme.name.trim().toLowerCase() === candidate.trim().toLowerCase(),
      );
    const first = `${label} (${suffix})`;
    if (!taken(first)) return first;
    for (let n = 2; ; n += 1) {
      const next = `${label} (${suffix} ${n})`;
      if (!taken(next)) return next;
    }
  };

  /**
   * Кнопка «копия» на карточке встроенной темы/профиля (v1.20.0):
   * редактор создания открывается с клоном палитры. У «Стандарта»
   * палитра следует фактическому режиму (data-theme на <html>) —
   * снимаем её на момент клика; у готовых профилей палитра своя.
   */
  const openCloneTheme = (profile: ColorProfile, label: string) => {
    const effectiveBase = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
    setEditorTheme(null);
    setEditorInitial({
      name: suggestCloneName(label),
      colors: clonePaletteFor(profile, effectiveBase),
      // Сигнатурные эффекты профиля переносятся в клон (v1.26.0):
      // «Розовое золото» без стеклянных столбцов и градиентного
      // сайдбара теряет половину характера
      ...profileCloneExtras(profile),
      // Базовая тёмная несёт свой эффект — столбцы 60% (v1.40.0)
      ...(profile === 'default' ? baseThemeCloneExtras(effectiveBase) : {}),
    });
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
        width="80vw"
        className="settings-modal modal--settings"
        dismissible={!confirmOpen && !editorOpen && deleteTheme === null}
      >
        {/* Сайдбар-вкладки + панель активной вкладки. Тело модала
            (.modal__body) для settings-modal лишено паддинга и
            скролла (правила в global.css) — скроллится только панель */}
        <div className="settings-layout">
          <nav className="settings-nav" role="tablist" aria-label={t('settings.title')}>
            {tabs.map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                id={`settings-tab-${tab.key}`}
                aria-selected={activeTab === tab.key}
                className={`settings-nav__item${activeTab === tab.key ? ' settings-nav__item--active' : ''}`}
                onClick={() => setActiveTab(tab.key)}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            ))}
          </nav>

          <div
            className="settings-pane"
            role="tabpanel"
            id="settings-pane"
            aria-labelledby={`settings-tab-${activeTab}`}
          >
            {/* ---------- Внешний вид ---------- */}
            {activeTab === 'appearance' && (
              <>
                {/* Живой предпросмотр компонентов текущей темы */}
                <AppearancePreview />

                {/* Темы: режим, профили (с клонированием), свои темы */}
                <section className="settings__section">
                  <h3 className="settings__section-title">
                    <IconSun size={15} />
                    {t('settings.themesSection')}
                  </h3>

                  <div className="field">
                    <span className="field__label">{t('settings.theme')}</span>
                    <div className="theme-cards" role="radiogroup" aria-label={t('settings.theme')}>
                      {themeOptions.map((option) => {
                        // Активна карта только когда режим ДЕЙСТВУЕТ:
                        // ни своя тема, ни профиль не перекрывают его
                        // (v1.21.0 — «честное» состояние, как у карточек
                        // профиля; раньше отмеченная карта могла ничего
                        // не менять из-за закреплённого профиля)
                        const modeActive =
                          settings.activeCustomThemeId === null &&
                          settings.colorProfile === 'default' &&
                          settings.theme === option.mode;
                        return (
                          <button
                            key={option.mode}
                            type="button"
                            role="radio"
                            aria-checked={modeActive}
                            aria-label={option.label}
                            className={`theme-card${modeActive ? ' theme-card--active' : ''}`}
                            onClick={() =>
                              void update({
                                theme: option.mode,
                                // v1.21.0: выбор режима снимает профиль и
                                // свою тему — иначе профиль закреплял
                                // собственный базовый режим, и клик по
                                // «Тёмная/Светлая/Системная» не имел
                                // видимого эффекта. Теперь три группы
                                // (режим / профиль / своя тема)
                                // взаимно исключительны — как радиогруппы
                                colorProfile: 'default',
                                activeCustomThemeId: null,
                              })
                            }
                          >
                            {option.icon}
                            <span>{option.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Профиль ≠ режим темы: готовая палитра с собственным
                      закреплённым базовым режимом (лес/океан — тёмный,
                      графит/ледник/песчаник — светлый). Клик выбирает
                      профиль и снимает активную свою тему; выбрать режим
                      после профиля можно всегда — клик по карте режима
                      возвращает «Стандарт» (v1.21.0).
                      Карточка составная (контейнер): клик по основной
                      части выбирает профиль, кнопка «копия» клонирует
                      его палитру в редактор своих тем */}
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
                          <div
                            key={option.profile}
                            className={`theme-card profile-card${active ? ' theme-card--active' : ''}`}
                          >
                            <button
                              type="button"
                              role="radio"
                              aria-checked={active}
                              className="profile-card__main"
                              onClick={() =>
                                void update({
                                  colorProfile: option.profile,
                                  activeCustomThemeId: null,
                                })
                              }
                            >
                              {/* Превью: «Стандарт» — живые цвета базовой
                                  темы (CSS-классом), профили — их
                                  фиксированные палитры */}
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
                              <span className="profile-card__label">{option.label}</span>
                            </button>
                            {/* Клонирование встроенной темы: редактор
                                открывается со снопом её палитры */}
                            <button
                              type="button"
                              className="icon-btn profile-card__clone"
                              aria-label={t('settings.cloneTheme', { name: option.label })}
                              title={t('settings.cloneTheme', { name: option.label })}
                              onClick={() => openCloneTheme(option.profile, option.label)}
                            >
                              <IconCopy size={14} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                    <p className="settings__hint">{t('settings.colorProfileHint')}</p>
                  </div>

                  {/* ---------- Свои темы: сетка квадратных карточек ---------- */}
                  <div className="field">
                    <span className="field__label">{t('settings.customThemes')}</span>
                    {customThemes.length === 0 ? (
                      <p className="ct-empty">{t('settings.customThemeEmpty')}</p>
                    ) : (
                      <ul className="ct-grid">
                        {customThemes.map((theme) => {
                          const active = settings.activeCustomThemeId === theme.id;
                          return (
                            <li
                              key={theme.id}
                              className={`ct-card${active ? ' ct-card--active' : ''}`}
                            >
                              {/* Основная часть карточки (применение темы):
                                  мини-макет из шести цветов темы — фон,
                                  столбец с заголовком и карточками,
                                  модальное окно со списками */}
                              <button
                                type="button"
                                className="ct-card__main"
                                role="radio"
                                aria-checked={active}
                                title={theme.name}
                                onClick={() => void update({ activeCustomThemeId: theme.id })}
                              >
                                <span
                                  className="ct-card__art"
                                  aria-hidden="true"
                                  style={{ background: theme.colors.appBg }}
                                >
                                  <span
                                    className="ct-card__col"
                                    style={{ background: theme.colors.columns }}
                                  >
                                    <span
                                      className="ct-card__coltitle"
                                      style={{ background: theme.colors.font }}
                                    />
                                    <span
                                      className="ct-card__taskcard"
                                      style={{ background: theme.colors.cards }}
                                    >
                                      <span
                                        className="ct-card__line"
                                        style={{ background: theme.colors.font }}
                                      />
                                      <span
                                        className="ct-card__line ct-card__line--short"
                                        style={{ background: theme.colors.font }}
                                      />
                                    </span>
                                    <span
                                      className="ct-card__taskcard"
                                      style={{ background: theme.colors.cards }}
                                    >
                                      <span
                                        className="ct-card__line"
                                        style={{ background: theme.colors.font }}
                                      />
                                    </span>
                                  </span>
                                  <span
                                    className="ct-card__modal"
                                    style={{ background: theme.colors.modals }}
                                  >
                                    <span
                                      className="ct-card__row"
                                      style={{ background: theme.colors.lists }}
                                    />
                                    <span
                                      className="ct-card__row"
                                      style={{ background: theme.colors.lists }}
                                    />
                                    <span
                                      className="ct-card__row ct-card__row--short"
                                      style={{ background: theme.colors.lists }}
                                    />
                                  </span>
                                </span>
                                {/* Имя на затемнении у нижнего края;
                                    справа зарезервировано под действия */}
                                <span className="ct-card__scrim">
                                  {active && (
                                    <IconCheck
                                      size={13}
                                      className="ct-card__check"
                                      aria-hidden="true"
                                    />
                                  )}
                                  <span className="ct-card__name">{theme.name}</span>
                                </span>
                              </button>
                              {/* Действия поверх карточки (вне кнопки
                                  применения): правка и удаление */}
                              <span className="ct-card__actions">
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
                              </span>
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
                </section>

                {/* Размытие фона окна (v1.30.1): форма заливки —
                    совместимая (DWM-прямоугольник, надёжно на Win10)
                    или скруглённая (Composition). Только Windows. */}
                {isWindows && (
                  <section className="settings__section">
                    <h3 className="settings__section-title">
                      <IconMonitor size={15} />
                      {t('settings.blurShapeSection')}
                    </h3>
                    <div className="field">
                      <span className="field__label">{t('settings.blurShape')}</span>
                      <div
                        className="segmented"
                        role="radiogroup"
                        aria-label={t('settings.blurShapeAria')}
                      >
                        {BLUR_SHAPES.map((shape) => (
                          <button
                            key={shape}
                            type="button"
                            role="radio"
                            aria-checked={settings.blurShape === shape}
                            className={`segmented__btn${
                              settings.blurShape === shape ? ' segmented__btn--active' : ''
                            }`}
                            onClick={() => changeBlurShape(shape)}
                          >
                            {t(
                              shape === 'compat'
                                ? 'settings.blurShapeCompat'
                                : 'settings.blurShapeRounded',
                            )}
                          </button>
                        ))}
                      </div>
                      <p className="settings__hint">{t('settings.blurShapeHint')}</p>
                    </div>
                  </section>
                )}

                {/* Язык и шрифт — рядом, на широкую панель */}
                <section className="settings__section">
                  <h3 className="settings__section-title">
                    <IconKeyboard size={15} />
                    {t('settings.langFontSection')}
                  </h3>
                  <div className="settings__two-col">
                    <div className="field">
                      <span className="field__label">{t('settings.language')}</span>
                      <div
                        className="segmented"
                        role="radiogroup"
                        aria-label={t('settings.languageAria')}
                      >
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
                  </div>
                </section>
              </>
            )}

            {/* ---------- Уведомления о дедлайнах ---------- */}
            {activeTab === 'notifications' && (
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
            )}

            {/* ---------- Горячие клавиши (v1.22.0) ---------- */}
            {activeTab === 'hotkeys' && (
              <section className="settings__section">
                <h3 className="settings__section-title">
                  <IconKeyboard size={15} />
                  {t('settings.tabHotkeys')}
                </h3>
                <div className="hotkeys">
                  {HOTKEYS.map((row) => (
                    <div className="hotkeys__row" key={row.actionKey}>
                      <span className="hotkeys__action">
                        <b>{t(row.actionKey)}</b>
                        <span className="hotkeys__desc">{t(row.descKey)}</span>
                      </span>
                      <span className="hotkeys__keys">
                        {row.keys.map((key, index) => (
                          <kbd key={key + String(index)}>{key}</kbd>
                        ))}
                      </span>
                    </div>
                  ))}
                </div>
                <p className="settings__hint">{t('hotkeys.hint')}</p>
              </section>
            )}

            {/* ---------- Профиль: смена пароля ---------- */}
            {/* Без активного профиля секция не имеет смысла (модал
                открыт только внутри приложения — блок теоретически
                недостижим, как у сброса данных) */}
            {activeTab === 'profile' && <PasswordChangeSection disabled={profile === null} />}

            {/* ---------- Данные (v1.37.0): корзина профиля ---------- */}
            {activeTab === 'data' && (
              <>
                <section className="settings__section">
                  <h3 className="settings__section-title">
                    <IconTrash size={15} />
                    {t('settings.trashSection')}
                  </h3>
                  <label className="settings__row">
                    <span>{t('settings.trashRetention')}</span>
                    <Select
                      value={settings.trashRetention}
                      onChange={(value) => void update({ trashRetention: value })}
                      options={retentionOptions}
                      ariaLabel={t('settings.trashRetentionAria')}
                    />
                  </label>
                  <p className="settings__hint">{t('settings.trashHint')}</p>
                  {settings.trashRetention === 'off' && (
                    <p className="settings__hint">{t('settings.trashHintOff')}</p>
                  )}
                </section>

                <section className="settings__section">
                  <h3 className="settings__section-title">
                    <IconArchive size={15} />
                    {t('trash.title')}
                  </h3>
                  <p className="settings__hint">{t('settings.trashOpenHint')}</p>
                  {/* Окно корзины открывается вместо настроек: два
                      стека модалей не наслаиваются, вернуться к
                      настройкам — шестерёнка в сайдбаре */}
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      closeSettings();
                      openTrash();
                    }}
                  >
                    <IconTrash size={15} />
                    {t('settings.openTrash')}
                  </button>
                </section>
              </>
            )}

            {/* ---------- Резервное копирование: экспорт + опасная зона ---------- */}
            {activeTab === 'backup' && (
              <>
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
              </>
            )}

            {/* ---------- О приложении (app-default-components) ---------- */}
            {activeTab === 'about' && (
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
                {/* Кнопки «О приложении»: копирование диагностики для
                    баг-репорта + иконка-кнопка GitHub, открывающая публичный
                    репозиторий проекта в системном браузере (window.open
                    перехватывается setWindowOpenHandler → shell.openExternal) */}
                <div className="settings__about-actions">
                  <button type="button" className="btn" onClick={() => void copyDiagnostics()}>
                    <IconCopy size={15} />
                    {t('settings.copyDiagnostics')}
                  </button>
                  <button
                    type="button"
                    className="icon-btn settings__about-github"
                    aria-label={t('settings.openGitHub')}
                    title={t('settings.openGitHub')}
                    onClick={() => window.open(APP_REPOSITORY, '_blank', 'noopener,noreferrer')}
                  >
                    <IconGithub size={16} />
                  </button>
                </div>
              </section>
            )}
          </div>
        </div>
      </Modal>

      {/* Вложенный диалог подтверждения сброса данных */}
      <DeleteAllConfirm
        open={confirmOpen}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void confirmDeleteAll()}
        deleting={deleting}
      />

      {/* Редактор своей темы (создание/правка/клон, живой предпросмотр) */}
      <CustomThemeEditorModal
        open={editorOpen}
        theme={editorTheme}
        initial={editorInitial}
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
