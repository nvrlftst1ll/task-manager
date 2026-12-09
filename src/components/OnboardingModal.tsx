// ============================================================
// [START: Онбординг — приветствие при первом запуске]
// Показывается, пока для ТЕКУЩЕГО профиля не пройден онбординг
// (флаг tm:onboarded:<profileId> в localStorage). Глобальный флаг
// settings.onboarded остаётся в модели настроек для совместимости
// со старыми версиями: если он поднят, App помечает новый профиль
// онбордингнутым автоматически (миграция при активации профиля).
// ============================================================
import { useEffect, useState } from 'react';
import { useTranslation, type TranslationKey } from '../lib/i18n';
import { useSettingsStore } from '../store/settingsStore';
import { useSessionStore } from '../store/sessionStore';
import { useUiStore } from '../store/uiStore';
import { Modal } from './Modal';
import { IconCheck, IconMonitor, IconMoon, IconSun } from './icons';
import type { ThemeMode } from '../types';

/** Клавиши с переводом комбо: у Space-комбо есть русский вариант. */
const COMBO_SPACE_ARROWS: TranslationKey = 'onboarding.comboSpaceArrows';

/** Описание: пара «клавиши → ключ перевода» (клавиши тоже переводятся). */
const HOTKEYS: ReadonlyArray<[string | TranslationKey, TranslationKey]> = [
  ['Ctrl+N', 'onboarding.hotkeyNewTask'],
  ['Ctrl+F', 'onboarding.hotkeySearch'],
  ['Ctrl+,', 'onboarding.hotkeySettings'],
  [COMBO_SPACE_ARROWS, 'onboarding.hotkeyDrag'],
];

export function OnboardingModal() {
  // Узкие селекторы (perfomance-review F5): модал смонтирован всегда
  const settings = useSettingsStore((s) => s.settings);
  const loaded = useSettingsStore((s) => s.loaded);
  const update = useSettingsStore((s) => s.update);
  const { t } = useTranslation();
  const showToast = useUiStore((s) => s.showToast);
  const profile = useSessionStore((s) => s.profile);
  const profileOnboarded = useSessionStore((s) => s.onboarded);
  const completeOnboarding = useSessionStore((s) => s.completeOnboarding);
  // Онбординг привязан к профилю, а не к глобальным настройкам;
  // ждём загрузки настроек, чтобы выбор темы стартовал с актуального
  // значения (как и раньше). Глобальный settings.onboarded (флаг
  // старых версий) сразу исключает показ: миграционный эффект в App
  // всё равно пометит профиль онбордингнутым в следующем кадре —
  // без этой проверки модал успевал смонтироваться на один кадр
  // и мигал при закрытии (стало заметно с выходной анимацией v1.21.0)
  const open = loaded && profile !== null && !profileOnboarded && !settings.onboarded;
  const [theme, setTheme] = useState<ThemeMode>(settings.theme);

  // Если настройки догружаются после монтирования — подтягиваем тему
  useEffect(() => {
    if (open) setTheme(settings.theme);
  }, [open, settings.theme]);

  const finish = async () => {
    // Профильный флаг — источник истины для UI; глобальный settings.onboarded
    // сохраняется для совместимости и миграции новых профилей
    completeOnboarding();
    await update({ onboarded: true, theme });
    showToast(t('toast.welcome'));
  };

  const themeOptions: ReadonlyArray<{ mode: ThemeMode; label: string; icon: JSX.Element }> = [
    { mode: 'light', label: t('theme.light'), icon: <IconSun size={20} /> },
    { mode: 'dark', label: t('theme.dark'), icon: <IconMoon size={20} /> },
    { mode: 'system', label: t('theme.system'), icon: <IconMonitor size={20} /> },
  ];

  return (
    <Modal open={open} title={t('onboarding.title')} onClose={() => undefined} dismissible={false}>
      <div className="onboarding">
        <p className="onboarding__text">{t('onboarding.text')}</p>

        <div className="onboarding__section">
          <span className="field__label">{t('onboarding.themeLabel')}</span>
          <div className="theme-cards">
            {themeOptions.map((option) => (
              <button
                key={option.mode}
                type="button"
                className={`theme-card${theme === option.mode ? ' theme-card--active' : ''}`}
                onClick={() => setTheme(option.mode)}
                aria-pressed={theme === option.mode}
              >
                {option.icon}
                <span>{option.label}</span>
                {theme === option.mode && <IconCheck size={14} className="theme-card__check" />}
              </button>
            ))}
          </div>
        </div>

        <div className="onboarding__section">
          <span className="field__label">{t('onboarding.hotkeys')}</span>
          <ul className="onboarding__hotkeys">
            {HOTKEYS.map(([keys, descriptionKey]) => (
              <li key={String(keys)}>
                {/* TranslationKey — строковый тип, проверка typeof 'string'
                    всегда истинна; переводим только помеченное комбо (ERR-019) */}
                <kbd>{keys === COMBO_SPACE_ARROWS ? t(COMBO_SPACE_ARROWS) : (keys as string)}</kbd>
                <span>{t(descriptionKey)}</span>
              </li>
            ))}
          </ul>
        </div>

        <footer className="modal__foot">
          <button type="button" className="btn btn--primary" onClick={() => void finish()}>
            {t('onboarding.start')}
          </button>
        </footer>
      </div>
    </Modal>
  );
}
// ============================================================
// [END: Онбординг]
// ============================================================
