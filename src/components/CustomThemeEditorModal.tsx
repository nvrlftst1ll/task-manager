// ============================================================
// [START: Редактор пользовательской темы оформления]
// Модальная форма из настроек: имя + настройки, разложенные по
// вкладкам поверхностей (v1.24.0). Драйфт живёт в preview стора
// тем: useTheme применяет его к <html> пока редактор открыт —
// доска за модалкой перекрашивается в реальном времени.
// «Сохранить» пишет тему в библиотеку, НЕ активируя её (v1.21.0):
// оформление меняется только явным выбором карточки в сетке своих
// тем — исключение — правка уже активной темы (она остаётся
// активной, изменения применяются сразу). «Отмена»/закрытие
// сбрасывают preview — интерфейс возвращается к прежним цветам.
// v1.21.0: стартовые значения создания — снимок текущего
// оформления (initial из SettingsModal): активная своя тема
// целиком либо клон текущего профиля/базовой темы.
//
// v1.24.0 — редактор переверстан во вкладки; настройки каждой
// поверхности (цвет + прозрачность/размытие + градиент) живут
// в её вкладке, а не в общих секциях внизу:
//  * «Основа» — карточки, шрифт, модальные окна, списки;
//  * «Фон» — цвет фона приложения + его градиент; v1.28.0 — и
//    эффекты (прозрачность 0–100%, размытие 0–30px): прозрачный
//    фон раскрывает окно (на Windows 10 сквозь него виден рабочий
//    стол), размытие смягчает просвечивающий фон; v1.29.0 — размытие
//    гауссово и НАСТОЯЩЕЕ: рабочий стол за окном размывает DWM
//    (через IPC из useTheme), CSS backdrop-filter на .app-shell сам
//    по себе за прозрачным фоном ничего не размывал;
//  * «Столбцы» — цвет столбцов + эффекты (прозрачность 0–100%,
//    размытие 0–30px, «стекло»/glassmorphism v1.19.0) + градиент;
//  * «Сайдбар» — НОВОЕ (v1.24.0): цвет фона сайдбара (слот
//    «Авто» = цвет карточек) + прозрачность/размытие + градиент —
//    зеркально столбцам;
//  * «Детали» — слоты тонкой настройки v1.22.0 (окна, кнопки и
//    обводки, уведомления и шапка).
// Значения по умолчанию (непрозрачно/без размытия/без градиентов)
// не пишутся в тему: старые темы открываются с нейтральными
// настройками, вид неотличим от созданных до v1.19.0/v1.24.0/v1.28.0.
//
// v1.32.0 — окно редактора занимает 80% окна приложения (80vw ×
// 80vh, класс .ct-editor-modal у Modal, зеркально окну настроек
// v1.20.0) и поделено пополам: слева панель редактора (было узким
// 480px-окном), справа — окно живого предпросмотра (ThemePreviewPane,
// запрос: «на правую половину добавь окно предпросмотра»):
// миниатюра приложения из настоящих классов (шапка, сайдбар, доска,
// попап, тост), перекрашивается тем же preview-драйфтом.
// ============================================================
import { useEffect, useState, type FormEvent } from 'react';
import {
  CUSTOM_THEME_COLOR_KEYS,
  DEFAULT_APP_BG_EFFECTS,
  DEFAULT_COLUMN_EFFECTS,
  DEFAULT_SIDEBAR_EFFECTS,
  type ColumnBackgroundEffects,
  type CustomTheme,
  type CustomThemeColors,
  type CustomThemeSlotKey,
  type HexColor,
  type SurfaceEffects,
  type SurfaceGradient,
} from '../types';
import {
  COLUMN_BLUR_RANGE,
  COLUMN_OPACITY_RANGE,
  GRADIENT_ANGLE_RANGE,
  isCustomThemeNameUnique,
  MAX_CUSTOM_THEME_NAME_LENGTH,
  validateCustomThemeName,
} from '../lib/validation';
import { COLOR_SUGGESTIONS, NEW_THEME_COLORS, SLOT_SUGGESTIONS } from '../lib/palettes';
import { customThemeCssVars } from '../lib/theme';
import { isDarkColor, mixHex } from '../lib/color';
import { useTranslation, type TranslationKey } from '../lib/i18n';
import { useCustomThemesStore } from '../store/customThemesStore';
import { useUiStore } from '../store/uiStore';
import { ColorPicker } from './ColorPicker';
import { Modal } from './Modal';
import { IconCalendar, IconMinus, IconRotateCcw, IconSquare, IconX } from './icons';

interface CustomThemeEditorModalProps {
  open: boolean;
  /** Редактируемая тема; null — создание новой. */
  theme: CustomTheme | null;
  onClose: () => void;
  /**
   * Стартовые значения режима создания: клон встроенной темы
   * (v1.20.0) либо снимок текущего оформления (v1.21.0 — цвета
   * + эффекты + градиенты; v1.24.0 — и настройки сайдбара).
   * Используется только при theme === null; null — нейтральная
   * светлая база NEW_THEME_COLORS (страховочный путь, из UI не
   * встречается).
   */
  initial?: {
    name: string;
    colors: CustomThemeColors;
    columnEffects?: ColumnBackgroundEffects;
    appBgGradient?: SurfaceGradient;
    appBgEffects?: SurfaceEffects;
    columnGradient?: SurfaceGradient;
    sidebarEffects?: SurfaceEffects;
    sidebarGradient?: SurfaceGradient;
  } | null;
}

/** Ключ слота с развёрнутым пикером: цвет поверхности, слот тонкой настройки или второй цвет градиента. */
type PickerSlot =
  keyof CustomThemeColors | 'appGradientTo' | 'columnGradientTo' | 'sidebarGradientTo';

/** Вкладки редактора (v1.24.0): порядок в сегмент-контроле. */
type EditorTab = 'base' | 'background' | 'columns' | 'sidebar' | 'details';

/** Вкладки редактора: ключ + i18n-название (v1.24.0). */
const EDITOR_TABS: ReadonlyArray<{ key: EditorTab; labelKey: TranslationKey }> = [
  { key: 'base', labelKey: 'themeEditor.tab.base' },
  { key: 'background', labelKey: 'themeEditor.tab.background' },
  { key: 'columns', labelKey: 'themeEditor.tab.columns' },
  { key: 'sidebar', labelKey: 'themeEditor.tab.sidebar' },
  { key: 'details', labelKey: 'themeEditor.tab.details' },
];

/** Цвета вкладки «Основа»: appBg и columns живут в своих вкладках. */
const BASE_TAB_KEYS = ['cards', 'font', 'modals', 'lists'] as const;

/** Группы опциональных слотов (v1.22.0) — порядок во вкладке «Детали». */
const SLOT_GROUPS: ReadonlyArray<{
  labelKey: TranslationKey;
  keys: readonly CustomThemeSlotKey[];
}> = [
  {
    labelKey: 'themeEditor.groupWindows',
    keys: ['taskDetail', 'cardForm', 'settingsWindow', 'windowOutline'],
  },
  {
    labelKey: 'themeEditor.groupButtons',
    keys: ['buttons', 'buttonOutline', 'columnOutline', 'cardOutline'],
  },
  {
    labelKey: 'themeEditor.groupExtras',
    keys: ['toast', 'titleBar'],
  },
];

/** Слот тонкой настройки → переменная customThemeCssVars (для «Авто»-значения). */
const SLOT_VAR: Record<CustomThemeSlotKey, string> = {
  buttons: 'btn-bg',
  taskDetail: 'task-detail-bg',
  cardForm: 'card-form-bg',
  settingsWindow: 'settings-bg',
  windowOutline: 'outline-window',
  columnOutline: 'outline-column',
  buttonOutline: 'outline-btn',
  cardOutline: 'outline-card',
  toast: 'toast-bg',
  titleBar: 'titlebar-bg',
  sidebar: 'sidebar-bg',
};

/** Ключи i18n названий слотов. */
const SLOT_LABELS: Record<CustomThemeSlotKey, TranslationKey> = {
  buttons: 'themeEditor.slot.buttons',
  taskDetail: 'themeEditor.slot.taskDetail',
  cardForm: 'themeEditor.slot.cardForm',
  settingsWindow: 'themeEditor.slot.settingsWindow',
  windowOutline: 'themeEditor.slot.windowOutline',
  columnOutline: 'themeEditor.slot.columnOutline',
  buttonOutline: 'themeEditor.slot.buttonOutline',
  cardOutline: 'themeEditor.slot.cardOutline',
  toast: 'themeEditor.slot.toast',
  titleBar: 'themeEditor.slot.titleBar',
  sidebar: 'themeEditor.slot.sidebar',
};

/** Стартовый градиент поверхности: лёгкий сдвиг базового цвета по яркости, диагональ. */
function defaultGradient(base: string): SurfaceGradient {
  return {
    to: mixHex(base, isDarkColor(base) ? '#ffffff' : '#000000', 0.28),
    angle: 135,
  };
}

/** Содержимое редактора: живёт только пока модалка открыта. */
function CustomThemeEditor({
  theme,
  initial = null,
  onClose,
}: {
  theme: CustomTheme | null;
  initial?: {
    name: string;
    colors: CustomThemeColors;
    columnEffects?: ColumnBackgroundEffects;
    appBgGradient?: SurfaceGradient;
    appBgEffects?: SurfaceEffects;
    columnGradient?: SurfaceGradient;
    sidebarEffects?: SurfaceEffects;
    sidebarGradient?: SurfaceGradient;
  } | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const themes = useCustomThemesStore((s) => s.themes);
  const setPreview = useCustomThemesStore((s) => s.setPreview);
  const saveCustomTheme = useCustomThemesStore((s) => s.save);
  const showToast = useUiStore((s) => s.showToast);

  // Создание: стартовые значения — снимок текущего оформления
  // (initial, v1.21.0) либо нейтральная светлая база
  const [name, setName] = useState(theme?.name ?? initial?.name ?? '');
  const [colors, setColors] = useState<CustomThemeColors>(
    theme?.colors ?? initial?.colors ?? NEW_THEME_COLORS,
  );
  // Эффекты столбцов: у тем до v1.19.0 поля нет — нейтральные
  // значения (непрозрачно, без размытия); в режиме создания
  // переносятся из снимка текущего оформления (v1.21.0)
  const [effects, setEffects] = useState<ColumnBackgroundEffects>(
    theme?.columnEffects ?? initial?.columnEffects ?? DEFAULT_COLUMN_EFFECTS,
  );
  // Эффекты сайдбара (v1.24.0): те же правила — у тем до v1.24.0
  // поля нет, нейтральные значения
  const [sidebarEffects, setSidebarEffects] = useState<SurfaceEffects>(
    theme?.sidebarEffects ?? initial?.sidebarEffects ?? DEFAULT_SIDEBAR_EFFECTS,
  );
  // Градиенты: null = выключен (в тему не пишется)
  const [appGradient, setAppGradient] = useState<SurfaceGradient | null>(
    theme?.appBgGradient ?? initial?.appBgGradient ?? null,
  );
  // Эффекты фона приложения (v1.28.0): у тем до v1.28.0 поля нет —
  // нейтральные значения (непрозрачно, без размытия); в режиме
  // создания переносятся из снимка текущего оформления
  const [appBgEffects, setAppBgEffects] = useState<SurfaceEffects>(
    theme?.appBgEffects ?? initial?.appBgEffects ?? DEFAULT_APP_BG_EFFECTS,
  );
  const [columnGradient, setColumnGradient] = useState<SurfaceGradient | null>(
    theme?.columnGradient ?? initial?.columnGradient ?? null,
  );
  const [sidebarGradient, setSidebarGradient] = useState<SurfaceGradient | null>(
    theme?.sidebarGradient ?? initial?.sidebarGradient ?? null,
  );
  /** Активная вкладка редактора (v1.24.0). */
  const [tab, setTab] = useState<EditorTab>('base');
  /** Слот с развёрнутым пикером (null — все свёрнуты). */
  const [openColor, setOpenColor] = useState<PickerSlot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Живой предпросмотр: каждый драйфт применяется к <html>
  // через preview стора (useTheme), снятие — при размонтировании
  // (Отмена/закрытие/сохранение)
  useEffect(() => {
    setPreview({
      colors,
      columnEffects: effects,
      appBgGradient: appGradient,
      appBgEffects,
      columnGradient: columnGradient,
      sidebarEffects,
      sidebarGradient: sidebarGradient,
    });
    return () => setPreview(null);
  }, [
    colors,
    effects,
    appGradient,
    appBgEffects,
    columnGradient,
    sidebarEffects,
    sidebarGradient,
    setPreview,
  ]);

  /**
   * Клиентская проверка: формат имени + уникальность среди других
   * тем (редактируемая исключается).
   */
  const validate = (): string | null => {
    const nameError = validateCustomThemeName(name);
    if (nameError !== null) return nameError;
    if (!isCustomThemeNameUnique(name, themes, theme?.id)) {
      return t('themeEditor.duplicate', { name: name.trim() });
    }
    return null;
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();

    const validationError = validate();
    setError(validationError);
    if (validationError !== null) return;

    setSaving(true);
    try {
      const saved = await saveCustomTheme({
        id: theme?.id,
        name: name.trim(),
        colors,
        // Нейтральные настройки не пишутся: тема без эффектов
        // совпадает с созданной до v1.19.0/v1.24.0/v1.28.0 (и наоборот)
        columnEffects:
          effects.opacity === DEFAULT_COLUMN_EFFECTS.opacity &&
          effects.blur === DEFAULT_COLUMN_EFFECTS.blur
            ? undefined
            : effects,
        appBgEffects:
          appBgEffects.opacity === DEFAULT_APP_BG_EFFECTS.opacity &&
          appBgEffects.blur === DEFAULT_APP_BG_EFFECTS.blur
            ? undefined
            : appBgEffects,
        sidebarEffects:
          sidebarEffects.opacity === DEFAULT_SIDEBAR_EFFECTS.opacity &&
          sidebarEffects.blur === DEFAULT_SIDEBAR_EFFECTS.blur
            ? undefined
            : sidebarEffects,
        appBgGradient: appGradient ?? undefined,
        columnGradient: columnGradient ?? undefined,
        sidebarGradient: sidebarGradient ?? undefined,
      });
      // v1.21.0: сохранённая тема НЕ активируется автоматически —
      // оформление меняется только явным выбором карточки в сетке
      // своих тем. Правка уже активной темы применяется сама:
      // activeCustomThemeId остаётся на ней, стор тем обновился,
      // и useTheme перекрасит интерфейс после снятия preview
      setPreview(null);
      showToast(t('toast.customThemeSaved', { name: saved.name }));
      onClose();
    } catch (submitError) {
      // Ошибка API (гонка с другим окном и т.п.) — инлайн у поля
      console.error('[theme-editor] ошибка сохранения:', submitError);
      setError(submitError instanceof Error ? submitError.message : t('themeEditor.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  const applyColor = (key: keyof CustomThemeColors, color: string) => {
    setColors((prev) => (prev[key] === color ? prev : { ...prev, [key]: color }));
  };

  /** «Авто»-значение слота: что бы эмитила customThemeCssVars для
   *  текущего драйфта базовых шести (кнопки → карточки, окна →
   *  модалки, сайдбар → карточки, обводки → производные границы) —
   *  им же сидируется пикер при раскрытии слота в «Авто». */
  const autoValueOf = (slot: CustomThemeSlotKey): string =>
    customThemeCssVars(colors)[SLOT_VAR[slot]] ?? '#ffffff';

  /** Сброс слота в «Авто»: поле удаляется из драйфта — в тему не
   *  пишется, значение выводится из базовых шести. */
  const resetSlot = (slot: CustomThemeSlotKey) => {
    setColors((prev) => {
      if (prev[slot] === undefined) return prev;
      const next = { ...prev };
      delete next[slot];
      return next;
    });
    setOpenColor((prev) => (prev === slot ? null : prev));
  };

  /** Развёрнутый пикер второго цвета градиента поверхности (null — выключен). */
  const gradientToOf = (slot: PickerSlot): string | null => {
    if (slot === 'appGradientTo') return appGradient?.to ?? null;
    if (slot === 'columnGradientTo') return columnGradient?.to ?? null;
    if (slot === 'sidebarGradientTo') return sidebarGradient?.to ?? null;
    return null;
  };

  /** Применить второй цвет градиента из пикера (hex из пикера — валиден). */
  const applyGradientTo = (slot: PickerSlot, color: string) => {
    const to = color as HexColor;
    if (slot === 'appGradientTo') {
      setAppGradient((prev) => (prev === null ? prev : { ...prev, to }));
    } else if (slot === 'columnGradientTo') {
      setColumnGradient((prev) => (prev === null ? prev : { ...prev, to }));
    } else if (slot === 'sidebarGradientTo') {
      setSidebarGradient((prev) => (prev === null ? prev : { ...prev, to }));
    }
  };

  // -------- строки-кнопки с инлайн-пикером (переиспользуются
  // всеми вкладками; до v1.24.0 жили инлайн в теле формы) --------

  /** Строка базового цвета поверхности (обязательное значение). */
  const renderBaseColorRow = (key: (typeof CUSTOM_THEME_COLOR_KEYS)[number]) => (
    <div key={key} className="ct-slot">
      <button
        type="button"
        className={`ct-row${openColor === key ? ' ct-row--open' : ''}`}
        aria-expanded={openColor === key}
        onClick={() => setOpenColor((prev) => (prev === key ? null : key))}
      >
        <span className="ct-row__dot" style={{ background: colors[key] }} aria-hidden="true" />
        <span className="ct-row__label">{t(`themeEditor.color.${key}`)}</span>
        <span className="ct-row__hex">{colors[key]}</span>
      </button>
      {openColor === key && (
        <div className="ct-row__picker">
          <ColorPicker
            value={colors[key]}
            presets={COLOR_SUGGESTIONS[key]}
            onChange={(color) => applyColor(key, color)}
            onDone={() => setOpenColor(null)}
          />
        </div>
      )}
    </div>
  );

  /** Строка слота тонкой настройки («Авто» = производная + сброс). */
  const renderSlotRow = (slot: CustomThemeSlotKey) => {
    const value = colors[slot];
    const isAuto = value === undefined;
    const autoValue = autoValueOf(slot);
    return (
      <div key={slot} className="ct-slot">
        <div className="ct-slot__line">
          <button
            type="button"
            className={`ct-row${openColor === slot ? ' ct-row--open' : ''}`}
            aria-expanded={openColor === slot}
            onClick={() => setOpenColor((prev) => (prev === slot ? null : slot))}
          >
            <span
              className={`ct-row__dot${isAuto ? ' ct-row__dot--auto' : ''}`}
              style={isAuto ? undefined : { background: value }}
              aria-hidden="true"
            />
            <span className="ct-row__label">{t(SLOT_LABELS[slot])}</span>
            <span className={`ct-row__hex${isAuto ? ' ct-row__hex--auto' : ''}`}>
              {isAuto ? `${t('themeEditor.auto')} · ${autoValue}` : value}
            </span>
          </button>
          {!isAuto && (
            <button
              type="button"
              className="icon-btn ct-slot__reset"
              aria-label={t('themeEditor.autoReset')}
              title={t('themeEditor.autoReset')}
              onClick={() => resetSlot(slot)}
            >
              <IconRotateCcw size={13} />
            </button>
          )}
        </div>
        {openColor === slot && (
          <div className="ct-row__picker">
            <ColorPicker
              value={isAuto ? autoValue : value}
              presets={SLOT_SUGGESTIONS[slot]}
              onChange={(color) => applyColor(slot, color)}
              onDone={() => setOpenColor(null)}
            />
          </div>
        )}
      </div>
    );
  };

  /** Слайдер эффекта поверхности с табличным значением справа. */
  const renderSlider = (
    label: string,
    value: number,
    unit: '' | '%' | 'px',
    range: { readonly min: number; readonly max: number },
    onChange: (next: number) => void,
  ) => (
    <label className="ct-slider">
      <span className="ct-slider__head">
        <span>{label}</span>
        <span className="ct-slider__value">
          {value}
          {unit}
        </span>
      </span>
      <input
        type="range"
        className="range"
        min={range.min}
        max={range.max}
        step={1}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-label={label}
      />
    </label>
  );

  /** Карточка градиента поверхности: тумблер + второй цвет + угол.
   *  Включённый градиент применяется поверх базового цвета. */
  const renderGradientCard = (options: {
    label: string;
    base: string;
    gradient: SurfaceGradient | null;
    slot: PickerSlot;
    onToggle: (next: SurfaceGradient | null) => void;
    onAngle: (angle: number) => void;
  }) => {
    const { label, base, gradient, slot, onToggle, onAngle } = options;
    const to = gradientToOf(slot);
    return (
      <div className="ct-gradient">
        <label className="ct-gradient__head">
          <span>{label}</span>
          <input
            type="checkbox"
            className="switch"
            role="switch"
            checked={gradient !== null}
            aria-label={label}
            onChange={(e) => onToggle(e.target.checked ? defaultGradient(base) : null)}
          />
        </label>
        {gradient !== null && to !== null && (
          <div className="ct-gradient__body">
            {/* Второй цвет градиента: та же строка-свотч, что у
                поверхностей; первый стоп — базовый цвет */}
            <div className="ct-slot">
              <button
                type="button"
                className={`ct-row${openColor === slot ? ' ct-row--open' : ''}`}
                aria-expanded={openColor === slot}
                onClick={() => setOpenColor((prev) => (prev === slot ? null : slot))}
              >
                <span className="ct-row__dot" style={{ background: to }} aria-hidden="true" />
                <span className="ct-row__label">{t('themeEditor.gradientTo')}</span>
                <span className="ct-row__hex">{to}</span>
              </button>
              {openColor === slot && (
                <div className="ct-row__picker">
                  <ColorPicker
                    value={to}
                    presets={COLOR_SUGGESTIONS.appBg}
                    onChange={(color) => applyGradientTo(slot, color)}
                    onDone={() => setOpenColor(null)}
                  />
                </div>
              )}
            </div>
            <label className="ct-slider">
              <span className="ct-slider__head">
                <span>{t('themeEditor.gradientAngle')}</span>
                <span className="ct-slider__value">{gradient.angle}°</span>
              </span>
              <input
                type="range"
                className="range"
                min={GRADIENT_ANGLE_RANGE.min}
                max={GRADIENT_ANGLE_RANGE.max}
                step={5}
                value={gradient.angle}
                onChange={(e) => onAngle(Number(e.target.value))}
                aria-label={t('themeEditor.gradientAngle')}
              />
            </label>
          </div>
        )}
      </div>
    );
  };

  /** Секция «цвета» вкладки: строки в общем контейнере ct-rows. */
  const renderColorsField = (children: React.ReactNode) => (
    <div className="field">
      <span className="field__label">{t('themeEditor.colors')}</span>
      <div className="ct-rows" role="group" aria-label={t('themeEditor.colors')}>
        {children}
      </div>
    </div>
  );

  return (
    <form className="form ct-editor-layout" onSubmit={(e) => void handleSubmit(e)} noValidate>
      {/* v1.32.0 — окно редактора занимает 80% окна приложения
          (класс .ct-editor-modal у Modal) и поделено пополам: слева
          панель редактора (имя + вкладки + панель активной вкладки +
          футер, собственный скролл), справа — сцена живого
          предпросмотра (ThemePreviewPane) */}
      <div className="ct-editor-pane">
        <label className="field">
          <span className="field__label">{t('themeEditor.name')}</span>
          <input
            className={`input${error ? ' input--error' : ''}`}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('themeEditor.namePlaceholder')}
            maxLength={MAX_CUSTOM_THEME_NAME_LENGTH}
            autoFocus
            aria-invalid={Boolean(error)}
          />
          {error && <span className="field__error">{error}</span>}
        </label>

        {/* v1.24.0 — сегмент-контрол вкладок: настройки разложены по
          поверхностям. Переключение сворачивает открытый пикер
          (строки других вкладок размонтируются) */}
        <div className="ct-tabs" role="tablist" aria-label={t('themeEditor.tabsLabel')}>
          {EDITOR_TABS.map(({ key, labelKey }) => (
            <button
              key={key}
              type="button"
              role="tab"
              id={`ct-tab-${key}`}
              aria-selected={tab === key}
              className={`ct-tab${tab === key ? ' ct-tab--active' : ''}`}
              onClick={() => {
                setTab(key);
                setOpenColor(null);
              }}
            >
              {t(labelKey)}
            </button>
          ))}
        </div>

        <div role="tabpanel" aria-labelledby={`ct-tab-${tab}`}>
          {tab === 'base' && renderColorsField(BASE_TAB_KEYS.map(renderBaseColorRow))}

          {tab === 'background' && (
            <>
              {renderColorsField(renderBaseColorRow('appBg'))}
              {/* v1.28.0 — эффекты фона приложения: прозрачность + размытие,
                зеркально столбцам/сайдбару */}
              <div className="field">
                <span className="field__label">{t('themeEditor.bgEffects')}</span>
                <div className="ct-effects">
                  {renderSlider(
                    t('themeEditor.bgOpacity'),
                    appBgEffects.opacity,
                    '%',
                    COLUMN_OPACITY_RANGE,
                    (opacity) => setAppBgEffects((prev) => ({ ...prev, opacity })),
                  )}
                  {renderSlider(
                    t('themeEditor.bgBlur'),
                    appBgEffects.blur,
                    'px',
                    COLUMN_BLUR_RANGE,
                    (blur) => setAppBgEffects((prev) => ({ ...prev, blur })),
                  )}
                </div>
                <p className="settings__hint">{t('themeEditor.bgEffectsHint')}</p>
              </div>
              {renderGradientCard({
                label: t('themeEditor.gradientBg'),
                base: colors.appBg,
                gradient: appGradient,
                slot: 'appGradientTo',
                onToggle: setAppGradient,
                onAngle: (angle) =>
                  setAppGradient((prev) => (prev === null ? prev : { ...prev, angle })),
              })}
              <p className="settings__hint">{t('themeEditor.gradientsHint')}</p>
            </>
          )}

          {tab === 'columns' && (
            <>
              {renderColorsField(renderBaseColorRow('columns'))}
              <div className="field">
                <span className="field__label">{t('themeEditor.effects')}</span>
                <div className="ct-effects">
                  {renderSlider(
                    t('themeEditor.columnOpacity'),
                    effects.opacity,
                    '%',
                    COLUMN_OPACITY_RANGE,
                    (opacity) => setEffects((prev) => ({ ...prev, opacity })),
                  )}
                  {renderSlider(
                    t('themeEditor.columnBlur'),
                    effects.blur,
                    'px',
                    COLUMN_BLUR_RANGE,
                    (blur) => setEffects((prev) => ({ ...prev, blur })),
                  )}
                </div>
                <p className="settings__hint">{t('themeEditor.effectsHint')}</p>
              </div>
              {renderGradientCard({
                label: t('themeEditor.gradientColumns'),
                base: colors.columns,
                gradient: columnGradient,
                slot: 'columnGradientTo',
                onToggle: setColumnGradient,
                onAngle: (angle) =>
                  setColumnGradient((prev) => (prev === null ? prev : { ...prev, angle })),
              })}
            </>
          )}

          {/* v1.24.0 — сайдбар: цвет (слот «Авто» = карточки) +
            прозрачность/размытие + градиент, зеркально столбцам */}
          {tab === 'sidebar' && (
            <>
              {renderColorsField(renderSlotRow('sidebar'))}
              <div className="field">
                <span className="field__label">{t('themeEditor.sidebarEffects')}</span>
                <div className="ct-effects">
                  {renderSlider(
                    t('themeEditor.sidebarOpacity'),
                    sidebarEffects.opacity,
                    '%',
                    COLUMN_OPACITY_RANGE,
                    (opacity) => setSidebarEffects((prev) => ({ ...prev, opacity })),
                  )}
                  {renderSlider(
                    t('themeEditor.sidebarBlur'),
                    sidebarEffects.blur,
                    'px',
                    COLUMN_BLUR_RANGE,
                    (blur) => setSidebarEffects((prev) => ({ ...prev, blur })),
                  )}
                </div>
                <p className="settings__hint">{t('themeEditor.sidebarEffectsHint')}</p>
              </div>
              {renderGradientCard({
                label: t('themeEditor.sidebarGradient'),
                base: colors.sidebar ?? colors.cards,
                gradient: sidebarGradient,
                slot: 'sidebarGradientTo',
                onToggle: setSidebarGradient,
                onAngle: (angle) =>
                  setSidebarGradient((prev) => (prev === null ? prev : { ...prev, angle })),
              })}
            </>
          )}

          {/* v1.22.0 — группы слотов тонкой настройки. Каждый слот
            имеет состояние «Авто» (пунктирная точка + курсив):
            значение не задано и выводится из базовых цветов;
            кнопка-сброс рядом со строкой возвращает слот в «Авто».
            Пикер в «Авто» сидируется производным значением —
            предпросмотр показывает его как есть */}
          {tab === 'details' &&
            SLOT_GROUPS.map((group) => (
              <div className="field" key={group.labelKey}>
                <span className="field__label">{t(group.labelKey)}</span>
                <div className="ct-rows" role="group" aria-label={t(group.labelKey)}>
                  {group.keys.map(renderSlotRow)}
                </div>
              </div>
            ))}
        </div>

        <footer className="modal__foot">
          <button
            type="button"
            className="btn"
            onClick={() => {
              // Отмена: preview снимется при размонтировании — доска
              // вернётся к активной теме/профилю
              onClose();
            }}
          >
            {t('common.cancel')}
          </button>
          <button type="submit" className="btn btn--primary" disabled={saving}>
            {saving ? t('common.saving') : t('common.save')}
          </button>
        </footer>
      </div>

      {/* Правая половина окна — предпросмотр (v1.32.0) */}
      <ThemePreviewPane />
    </form>
  );
}

/**
 * Правая половина окна редактора — живой предпросмотр (v1.32.0,
 * запрос: «на правую половину добавь окно предпросмотра»).
 * Миниатюра всего приложения: шапка-тайтлбар, сайдбар, доска со
 * столбцами и карточками, всплывающее окно и тост. Элементы —
 * настоящие классы приложения (board-col, task-card, chip, btn,
 * toast), а цвета читаются из тех же CSS-переменных, что драйфт
 * редактора льёт на <html> через preview-стор: правая половина
 * перекрашивается в реальном времени вместе с доской за окном.
 * Фон сцены — --bg-surface/--bg-gradient с эффектами вкладки
 * «Фон» (прозрачность/размытие), сайдбар и столбцы — свои слоты со
 * своими эффектами, попап — --modal-bg, тост — --toast-bg. Сцена
 * декоративна: интерактивных элементов нет (кнопки — span с
 * классом .btn), весь блок aria-hidden — фокус-трап модала в сцену
 * не заходит, Tab идёт по элементам редактора.
 */
function ThemePreviewPane() {
  const { t } = useTranslation();
  return (
    <aside className="ct-preview-pane">
      <span className="pv__label">{t('themeEditor.preview')}</span>

      <div className="ctp" aria-hidden="true">
        {/* Шапка окна: слот «Шапка» (--titlebar-bg) */}
        <header className="ctp__titlebar">
          <span className="ctp__logo" />
          <span className="ctp__titlebar-title">Task Manager</span>
          <span className="ctp__controls">
            <IconMinus size={9} />
            <IconSquare size={8} />
            <IconX size={9} />
          </span>
        </header>

        <div className="ctp__body">
          {/* Сайдбар: слот «Сайдбар» с прозрачностью/размытием */}
          <nav className="ctp__sidebar">
            <span className="ctp__sidebar-label">{t('sidebar.boards')}</span>
            <span className="ctp__boarditem ctp__boarditem--active">
              <span className="ctp__boarditem-dot ctp__boarditem-dot--amber" />
              {t('boards.defaultName')}
            </span>
            <span className="ctp__boarditem">
              <span className="ctp__boarditem-dot ctp__boarditem-dot--teal" />
              {t('boards.createBoardTitle')}
            </span>
            <span className="ctp__archive">{t('search.archive')}</span>
            <span className="ctp__profile">
              <span className="ctp__profile-avatar">AB</span>
              {t('settings.tabProfile')}
            </span>
          </nav>

          {/* Доска: фон приложения + столбцы (свои поверхности и
              эффекты) с настоящими карточками задач */}
          <div className="ctp__board">
            <section className="board-col board-col--amber ctp__col">
              <header className="board-col__head">
                <span className="board-col__dot board-col__dot--amber" />
                <h2 className="board-col__title">{t('settings.previewColumn')}</h2>
                <span className="board-col__count">2</span>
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
                    </div>
                  </article>
                </li>
                <li className="task-card-wrap">
                  <article className="task-card">
                    <div className="task-card__top">
                      <span className="chip chip--prio-low">{t('priority.low')}</span>
                    </div>
                    <h4 className="task-card__title">{t('board.newTask')}</h4>
                  </article>
                </li>
              </ul>
            </section>

            <section className="board-col board-col--emerald ctp__col">
              <header className="board-col__head">
                <span className="board-col__dot board-col__dot--emerald" />
                <h2 className="board-col__title">{t('card.done')}</h2>
                <span className="board-col__count">1</span>
              </header>
              <ul className="board-col__list">
                <li className="task-card-wrap">
                  <article className="task-card">
                    <div className="task-card__top">
                      <span className="chip chip--prio-low">{t('priority.low')}</span>
                    </div>
                    <h4 className="task-card__title">{t('settings.previewTag')}</h4>
                  </article>
                </li>
              </ul>
            </section>

            {/* Всплывающее окно поверх доски: слот «Модальные окна»
                (--modal-bg) + кнопка (слот «Кнопки», --btn-bg) */}
            <div className="ctp__dialog">
              <span className="ctp__dialog-title">{t('themeEditor.slot.taskDetail')}</span>
              <p className="ctp__dialog-text">{t('settings.previewTaskDesc')}.</p>
              <div className="ctp__dialog-actions">
                <span className="btn">{t('common.cancel')}</span>
                <span className="btn btn--primary">{t('common.save')}</span>
              </div>
            </div>

            {/* Тост: слоты «Тост» (--toast-bg/--toast-fg) */}
            <span className="toast toast--success ctp__toast">{t('settings.previewToast')}</span>
          </div>
        </div>
      </div>

      <p className="settings__hint">{t('themeEditor.previewHint')}</p>
    </aside>
  );
}

/** Обёртка над базовым Modal: заголовок зависит от режима. */
export function CustomThemeEditorModal({
  open,
  theme,
  initial = null,
  onClose,
}: CustomThemeEditorModalProps) {
  const { t } = useTranslation();
  const title = theme === null ? t('themeEditor.newTitle') : t('themeEditor.editTitle');

  return (
    <Modal open={open} title={title} onClose={onClose} width="80vw" className="ct-editor-modal">
      {open && <CustomThemeEditor theme={theme} initial={initial} onClose={onClose} />}
    </Modal>
  );
}
// ============================================================
// [END: Редактор пользовательской темы оформления]
// ============================================================
