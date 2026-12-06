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
// ============================================================
import { useEffect, useState, type FormEvent } from 'react';
import {
  CUSTOM_THEME_COLOR_KEYS,
  type CustomTheme,
  type CustomThemeColors,
} from '../types';
import {
  isCustomThemeNameUnique,
  MAX_CUSTOM_THEME_NAME_LENGTH,
  validateCustomThemeName,
} from '../lib/validation';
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
}

/**
 * Стартовые цвета новой темы — светлая базовая палитра приложения
 * (bg/panel-alt/panel/text базовой светлой темы): разумная точка
 * отсчёта, от которой пользователь уводит цвета в любую сторону.
 */
const NEW_THEME_COLORS: CustomThemeColors = {
  appBg: '#f1f5f9',
  columns: '#f8fafc',
  cards: '#ffffff',
  font: '#0f172a',
  modals: '#ffffff',
  lists: '#ffffff',
};

/**
 * Hex-подсказки для каждого слота: знакомые поверхности референсов
 * и готовых профилей (фон/столбцы/текст). Клик по подсказке в
 * ColorPicker применяет цвет и закрывает пикер.
 */
const COLOR_SUGGESTIONS: Record<keyof CustomThemeColors, readonly string[]> = {
  appBg: ['#f1f5f9', '#f2f2f0', '#f7f7f7', '#f2f1ef', '#e2e8f0', '#0f172a', '#181c14', '#27374d'],
  columns: ['#f8fafc', '#f5f5f4', '#fafaf9', '#eeeeee', '#e2e8f0', '#1e293b', '#3c3d37', '#526d82'],
  cards: ['#ffffff', '#fdfdfd', '#f8fafc', '#f6f5f3', '#e2e8f0'],
  font: ['#0f172a', '#1d2125', '#1c1917', '#393e46', '#64748b', '#e2e8f0', '#ecdfcc', '#dde6ed'],
  modals: ['#ffffff', '#fdfdfd', '#f8fafc', '#f5f5f4', '#1e293b', '#3c3d37'],
  lists: ['#ffffff', '#fdfdfd', '#f5f5f4', '#fafaf9', '#1e293b', '#526d82'],
};

/** Содержимое редактора: живёт только пока модалка открыта. */
function CustomThemeEditor({ theme, onClose }: { theme: CustomTheme | null; onClose: () => void }) {
  const { t } = useTranslation();
  const themes = useCustomThemesStore((s) => s.themes);
  const setPreview = useCustomThemesStore((s) => s.setPreview);
  const saveCustomTheme = useCustomThemesStore((s) => s.save);
  const updateSettings = useSettingsStore((s) => s.update);
  const showToast = useUiStore((s) => s.showToast);

  const [name, setName] = useState(theme?.name ?? '');
  const [colors, setColors] = useState<CustomThemeColors>(theme?.colors ?? NEW_THEME_COLORS);
  /** Ключ цвета с развёрнутым пикером (null — все свёрнуты). */
  const [openColor, setOpenColor] = useState<keyof CustomThemeColors | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Живой предпросмотр: каждый драйфт-цвет применяется к <html>
  // через preview стора (useTheme), снятие — при размонтировании
  // (Отмена/закрытие/сохранение)
  useEffect(() => {
    setPreview(colors);
    return () => setPreview(null);
  }, [colors, setPreview]);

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
        <p className="settings__hint">{t('themeEditor.previewHint')}</p>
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
    </form>
  );
}

/** Обёртка над базовым Modal: заголовок зависит от режима. */
export function CustomThemeEditorModal({ open, theme, onClose }: CustomThemeEditorModalProps) {
  const { t } = useTranslation();
  const title = theme === null ? t('themeEditor.newTitle') : t('themeEditor.editTitle');

  return (
    <Modal open={open} title={title} onClose={onClose} width={480} className="ct-editor">
      {open && <CustomThemeEditor theme={theme} onClose={onClose} />}
    </Modal>
  );
}
// ============================================================
// [END: Редактор пользовательской темы оформления]
// ============================================================
