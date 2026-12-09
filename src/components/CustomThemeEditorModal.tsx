// ============================================================
// [START: Редактор пользовательской темы оформления]
// Модальная форма из настроек: имя + шесть цветов (фон приложения,
// столбцы, карточки, шрифт, модальные окна, списки). Каждый цвет —
// строка-кнопка со свотчем; клик разворачивает общий ColorPicker
// (с hex-подсказками поверхностей) инлайн под строкой, применённый
// цвет сразу попадает в драйфт. Драйфт живёт в preview стора тем:
// useTheme применяет его к <html> пока редактор открыт — доска за
// модалкой перекрашивается в реальном времени. «Сохранить» пишет
// тему в библиотеку, НЕ активируя её (v1.21.0): оформление
// меняется только явным выбором карточки в сетке своих тем —
// исключение — правка уже активной темы (она остаётся активной,
// изменения применяются сразу). «Отмена»/закрытие сбрасывают
// preview — интерфейс возвращается к прежним цветам.
// v1.21.0: стартовые значения создания — снимок текущего
// оформления (initial из SettingsModal): активная своя тема
// целиком либо клон текущего профиля/базовой темы.
//
// v1.19.0 — два новых блока помимо цветов:
//  * «Эффекты столбцов»: слайдеры прозрачности (0–100%) и
//    размытия (0–30px) — «стеклянные» столбцы (glassmorphism);
//  * «Градиенты фона»: для фона приложения и фона столбцов —
//    тумблер + второй цвет (ColorPicker) + угол (0–360°).
// Значения по умолчанию (непрозрачно/без размытия/без градиентов)
// не пишутся в тему: она сохраняется как прежде, а старые темы
// открываются с нейтральными настройками.
// ============================================================
import { useEffect, useState, type FormEvent } from 'react';
import {
  CUSTOM_THEME_COLOR_KEYS,
  DEFAULT_COLUMN_EFFECTS,
  type ColumnBackgroundEffects,
  type CustomTheme,
  type CustomThemeColors,
  type CustomThemeSlotKey,
  type HexColor,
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
import { IconRotateCcw } from './icons';

interface CustomThemeEditorModalProps {
  open: boolean;
  /** Редактируемая тема; null — создание новой. */
  theme: CustomTheme | null;
  onClose: () => void;
  /**
   * Стартовые значения режима создания: клон встроенной темы
   * (v1.20.0) либо снимок текущего оформления (v1.21.0 — цвета
   * + эффекты + градиенты). Используется только при theme ===
   * null; null — нейтральная светлая база NEW_THEME_COLORS
   * (страховочный путь, из UI не встречается).
   */
  initial?: {
    name: string;
    colors: CustomThemeColors;
    columnEffects?: ColumnBackgroundEffects;
    appBgGradient?: SurfaceGradient;
    columnGradient?: SurfaceGradient;
  } | null;
}

/** Ключ слота с развёрнутым пикером: цвет поверхности, слот тонкой настройки или второй цвет градиента. */
type PickerSlot = keyof CustomThemeColors | 'appGradientTo' | 'columnGradientTo';

/** Группы опциональных слотов (v1.22.0) — порядок в редакторе. */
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
    columnGradient?: SurfaceGradient;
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
  // Градиенты: null = выключен (в тему не пишется)
  const [appGradient, setAppGradient] = useState<SurfaceGradient | null>(
    theme?.appBgGradient ?? initial?.appBgGradient ?? null,
  );
  const [columnGradient, setColumnGradient] = useState<SurfaceGradient | null>(
    theme?.columnGradient ?? initial?.columnGradient ?? null,
  );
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
      columnGradient: columnGradient,
    });
    return () => setPreview(null);
  }, [colors, effects, appGradient, columnGradient, setPreview]);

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
        // совпадает с созданной до v1.19.0 (и наоборот)
        columnEffects:
          effects.opacity === DEFAULT_COLUMN_EFFECTS.opacity &&
          effects.blur === DEFAULT_COLUMN_EFFECTS.blur
            ? undefined
            : effects,
        appBgGradient: appGradient ?? undefined,
        columnGradient: columnGradient ?? undefined,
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
   *  модалки, обводки → производные границы) — им же сидируется
   *  пикер при раскрытии слота в «Авто». */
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
    return null;
  };

  /** Применить второй цвет градиента из пикера (hex из пикера — валиден). */
  const applyGradientTo = (slot: PickerSlot, color: string) => {
    const to = color as HexColor;
    if (slot === 'appGradientTo') {
      setAppGradient((prev) => (prev === null ? prev : { ...prev, to }));
    } else if (slot === 'columnGradientTo') {
      setColumnGradient((prev) => (prev === null ? prev : { ...prev, to }));
    }
  };

  return (
    <form className="form" onSubmit={(e) => void handleSubmit(e)} noValidate>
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

      <div className="field">
        <span className="field__label">{t('themeEditor.colors')}</span>
        <div className="ct-rows" role="group" aria-label={t('themeEditor.colors')}>
          {CUSTOM_THEME_COLOR_KEYS.map((key) => (
            <div key={key} className="ct-slot">
              <button
                type="button"
                className={`ct-row${openColor === key ? ' ct-row--open' : ''}`}
                aria-expanded={openColor === key}
                onClick={() => setOpenColor((prev) => (prev === key ? null : key))}
              >
                <span
                  className="ct-row__dot"
                  style={{ background: colors[key] }}
                  aria-hidden="true"
                />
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
          ))}
        </div>
      </div>

      {/* v1.22.0 — группы слотов тонкой настройки. Каждый слот имеет
          состояние «Авто» (пунктирная точка + курсив): значение не
          задано и выводится из базовых цветов; кнопка-сброс рядом
          со строкой возвращает слот в «Авто». Пикер в «Авто» сидируется
          производным значением — предпросмотр показывает его как есть */}
      {SLOT_GROUPS.map((group) => (
        <div className="field" key={group.labelKey}>
          <span className="field__label">{t(group.labelKey)}</span>
          <div className="ct-rows" role="group" aria-label={t(group.labelKey)}>
            {group.keys.map((slot) => {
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
            })}
          </div>
        </div>
      ))}

      {/* Эффекты столбцов: прозрачность + размытие (glassmorphism) */}
      <div className="field">
        <span className="field__label">{t('themeEditor.effects')}</span>
        <div className="ct-effects">
          <label className="ct-slider">
            <span className="ct-slider__head">
              <span>{t('themeEditor.columnOpacity')}</span>
              <span className="ct-slider__value">{effects.opacity}%</span>
            </span>
            <input
              type="range"
              className="range"
              min={COLUMN_OPACITY_RANGE.min}
              max={COLUMN_OPACITY_RANGE.max}
              step={1}
              value={effects.opacity}
              onChange={(e) => setEffects((prev) => ({ ...prev, opacity: Number(e.target.value) }))}
              aria-label={t('themeEditor.columnOpacity')}
            />
          </label>
          <label className="ct-slider">
            <span className="ct-slider__head">
              <span>{t('themeEditor.columnBlur')}</span>
              <span className="ct-slider__value">{effects.blur}px</span>
            </span>
            <input
              type="range"
              className="range"
              min={COLUMN_BLUR_RANGE.min}
              max={COLUMN_BLUR_RANGE.max}
              step={1}
              value={effects.blur}
              onChange={(e) => setEffects((prev) => ({ ...prev, blur: Number(e.target.value) }))}
              aria-label={t('themeEditor.columnBlur')}
            />
          </label>
        </div>
        <p className="settings__hint">{t('themeEditor.effectsHint')}</p>
      </div>

      {/* Градиенты фона: приложение и столбцы */}
      <div className="field">
        <span className="field__label">{t('themeEditor.gradients')}</span>
        <div className="ct-gradients">
          {(
            [
              { key: 'app', label: t('themeEditor.appGradient'), base: colors.appBg },
              { key: 'column', label: t('themeEditor.columnGradient'), base: colors.columns },
            ] as const
          ).map(({ key, label, base }) => {
            const enabled = key === 'app' ? appGradient !== null : columnGradient !== null;
            const gradient = key === 'app' ? appGradient : columnGradient;
            const slot: PickerSlot = key === 'app' ? 'appGradientTo' : 'columnGradientTo';
            const to = gradientToOf(slot);
            return (
              <div key={key} className="ct-gradient">
                <label className="ct-gradient__head">
                  <span>{label}</span>
                  <input
                    type="checkbox"
                    className="switch"
                    role="switch"
                    checked={enabled}
                    aria-label={label}
                    onChange={(e) => {
                      const next = e.target.checked ? defaultGradient(base) : null;
                      if (key === 'app') setAppGradient(next);
                      else setColumnGradient(next);
                    }}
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
                        <span
                          className="ct-row__dot"
                          style={{ background: to }}
                          aria-hidden="true"
                        />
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
                        onChange={(e) => {
                          const angle = Number(e.target.value);
                          if (key === 'app') {
                            setAppGradient((prev) => (prev === null ? prev : { ...prev, angle }));
                          } else {
                            setColumnGradient((prev) =>
                              prev === null ? prev : { ...prev, angle },
                            );
                          }
                        }}
                        aria-label={t('themeEditor.gradientAngle')}
                      />
                    </label>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <p className="settings__hint">{t('themeEditor.gradientsHint')}</p>
      </div>

      <p className="settings__hint">{t('themeEditor.previewHint')}</p>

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
    </form>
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
    <Modal open={open} title={title} onClose={onClose} width={480} className="ct-editor">
      {open && <CustomThemeEditor theme={theme} initial={initial} onClose={onClose} />}
    </Modal>
  );
}
// ============================================================
// [END: Редактор пользовательской темы оформления]
// ============================================================
