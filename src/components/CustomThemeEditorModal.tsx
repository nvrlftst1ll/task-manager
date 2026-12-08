// ============================================================
// [START: Редактор пользовательской темы оформления]
// Модальная форма из настроек: имя + шесть цветов (фон приложения,
// столбцы, карточки, шрифт, модальные окна, списки). Каждый цвет —
// строка-кнопка со свотчем; клик разворачивает общий ColorPicker
// (с hex-подсказками поверхностей) инлайн под строкой, применённый
// цвет сразу попадает в драйфт. Драйфт живёт в preview стора тем:
// useTheme применяет его к <html> пока редактор открыт — доска за
// модалкой перекрашивается в реальном времени. «Сохранить» пишет
// тему (create/update) и делает её активной; «Отмена»/закрытие
// сбрасывают preview — интерфейс возвращается к прежним цветам.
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
import { COLOR_SUGGESTIONS, NEW_THEME_COLORS } from '../lib/palettes';
import { isDarkColor, mixHex } from '../lib/color';
import { useTranslation } from '../lib/i18n';
import { useCustomThemesStore } from '../store/customThemesStore';
import { useSettingsStore } from '../store/settingsStore';
import { useUiStore } from '../store/uiStore';
import { ColorPicker } from './ColorPicker';
import { Modal } from './Modal';

interface CustomThemeEditorModalProps {
  open: boolean;
  /** Редактируемая тема; null — создание новой. */
  theme: CustomTheme | null;
  onClose: () => void;
  /**
   * Стартовые значения режима создания (v1.20.0, клонирование
   * встроенной темы): имя-подсказка и цвета, с которыми открывается
   * форма. Используется только при theme === null; null — прежнее
   * поведение (NEW_THEME_COLORS + пустое имя).
   */
  initial?: { name: string; colors: CustomThemeColors } | null;
}

/** Ключ слота с развёрнутым пикером: цвет поверхности или второй цвет градиента. */
type PickerSlot = keyof CustomThemeColors | 'appGradientTo' | 'columnGradientTo';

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
  initial?: { name: string; colors: CustomThemeColors } | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const themes = useCustomThemesStore((s) => s.themes);
  const setPreview = useCustomThemesStore((s) => s.setPreview);
  const saveCustomTheme = useCustomThemesStore((s) => s.save);
  const updateSettings = useSettingsStore((s) => s.update);
  const showToast = useUiStore((s) => s.showToast);

  // Создание: стартовые значения — клон встроенной темы (initial,
  // v1.20.0) либо нейтральная светлая база NEW_THEME_COLORS
  const [name, setName] = useState(theme?.name ?? initial?.name ?? '');
  const [colors, setColors] = useState<CustomThemeColors>(
    theme?.colors ?? initial?.colors ?? NEW_THEME_COLORS,
  );
  // Эффекты столбцов: у тем до v1.19.0 поля нет — нейтральные
  // значения (непрозрачно, без размытия)
  const [effects, setEffects] = useState<ColumnBackgroundEffects>(
    theme?.columnEffects ?? DEFAULT_COLUMN_EFFECTS,
  );
  // Градиенты: null = выключен (в тему не пишется)
  const [appGradient, setAppGradient] = useState<SurfaceGradient | null>(
    theme?.appBgGradient ?? null,
  );
  const [columnGradient, setColumnGradient] = useState<SurfaceGradient | null>(
    theme?.columnGradient ?? null,
  );
  /** Слот с развёрнутым пикером (null — все свёрнуты). */
  const [openColor, setOpenColor] = useState<PickerSlot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Живой предпросмотр: каждый драйфт применяется к <html>
  // через preview стора (useTheme), снятие — при размонтировании
  // (Отмена/закрытие/сохранение)
  useEffect(() => {
    setPreview({ colors, columnEffects: effects, appBgGradient: appGradient, columnGradient: columnGradient });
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
          effects.opacity === DEFAULT_COLUMN_EFFECTS.opacity && effects.blur === DEFAULT_COLUMN_EFFECTS.blur
            ? undefined
            : effects,
        appBgGradient: appGradient ?? undefined,
        columnGradient: columnGradient ?? undefined,
      });
      // Сохранённая тема сразу становится активной — пользователь
      // видит именно её; preview снимается после применения настроек
      await updateSettings({ activeCustomThemeId: saved.id });
      setPreview(null);
      showToast(t('toast.customThemeSaved', { name: saved.name }));
      onClose();
    } catch (submitError) {
      // Ошибка API (гонка с другим окном и т.п.) — инлайн у поля
      console.error('[theme-editor] ошибка сохранения:', submitError);
      setError(
        submitError instanceof Error ? submitError.message : t('themeEditor.saveFailed'),
      );
    } finally {
      setSaving(false);
    }
  };

  const applyColor = (key: keyof CustomThemeColors, color: string) => {
    setColors((prev) => (prev[key] === color ? prev : { ...prev, [key]: color }));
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
          ))}
        </div>
      </div>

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
              onChange={(e) =>
                setEffects((prev) => ({ ...prev, opacity: Number(e.target.value) }))
              }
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
                        onChange={(e) => {
                          const angle = Number(e.target.value);
                          if (key === 'app') {
                            setAppGradient((prev) => (prev === null ? prev : { ...prev, angle }));
                          } else {
                            setColumnGradient((prev) => (prev === null ? prev : { ...prev, angle }));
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
