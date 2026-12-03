// ============================================================
// [START: Кастомный title bar для frameless-окна]
// Вся полоса — drag-область (-webkit-app-region: drag), кнопки
// управления окном и чип профиля — no-drag. В браузерном режиме
// кнопки заблокированы (управление окном доступно только в Electron).
// В полноэкранном режиме (F11) шапка не рендерится вовсе: доска
// получает весь экран, а в правом верхнем углу остаётся компактная
// кнопка выхода (.fullscreen-exit); при входе показывается тост-хинт.
// Чип профиля (аватар + имя) появляется только при активной сессии:
// клик открывает дропдаун с данными профиля и кнопкой «Выйти»
// (паттерн меню столбца: закрытие по клику вне и Esc).
// ============================================================
import { useEffect, useRef, useState } from 'react';
import { getTaskApi } from '../lib/api';
import { formatDateLong } from '../lib/format';
import { useTranslation } from '../lib/i18n';
import { useSessionStore } from '../store/sessionStore';
import { useUiStore } from '../store/uiStore';
import { IconLogOut, IconMinus, IconRestore, IconSettings, IconSquare, IconX } from './icons';

/**
 * Считает инициалы имени: первые буквы первых двух слов (для
 * одного слова — первая буква), uppercase, максимум 2 символа.
 * @param name отображаемое имя профиля
 */
function getInitials(name: string): string {
  const tokens = name
    .trim()
    .split(/\s+/)
    .filter((token) => token.length > 0);
  if (tokens.length === 0) return '';
  const first = tokens[0].charAt(0);
  const second = tokens.length > 1 ? tokens[1].charAt(0) : '';
  return `${first}${second}`.toUpperCase();
}

export function TitleBar() {
  const [maximized, setMaximized] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const profile = useSessionStore((s) => s.profile);
  const signOut = useSessionStore((s) => s.signOut);
  const openSettings = useUiStore((s) => s.openSettings);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const profileMenuRef = useRef<HTMLDivElement | null>(null);
  const { t, language } = useTranslation();

  useEffect(() => {
    // В браузерном фолбэке window-контроллера нет — onStateChange отсутствует
    const unsubscribe = getTaskApi().window?.onStateChange((state) => {
      setMaximized(state.maximized);
      setFullscreen(state.fullscreen);
    });
    return () => unsubscribe?.();
  }, []);

  // Единственная подсказка при входе в полноэкранный режим: тост
  // напоминает, как выйти (F11). Срабатывает только на реальном
  // переходе false → true; в браузерном фолбэке fullscreen недостижим
  // (window-контроллера нет), поэтому тост не показывается
  const prevFullscreenRef = useRef(false);
  useEffect(() => {
    if (fullscreen && !prevFullscreenRef.current) {
      useUiStore.getState().showToast(t('toast.fullscreenEnter'));
    }
    prevFullscreenRef.current = fullscreen;
  }, [fullscreen, t]);

  // Клик вне дропдауна профиля или Esc закрывают его (как меню столбца)
  useEffect(() => {
    if (!profileMenuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(event.target as Node)) {
        setProfileMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setProfileMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [profileMenuOpen]);

  const controls = getTaskApi().window;
  const inDesktop = Boolean(controls);

  // Полноэкранный режим (F11): шапка не рендерится — доска получает
  // весь экран. Единственный след интерфейса — компактная кнопка
  // выхода в правом верхнем углу (в браузерном фолбэке fullscreen
  // недостижим, кнопка не нужна). Тост-подсказку показывает
  // ToastStack (эффект выше), а не сама шапка
  if (fullscreen) {
    return inDesktop ? (
      <button
        type="button"
        className="fullscreen-exit"
        onClick={() => controls?.toggleFullscreen()}
        aria-label={t('titlebar.exitFullscreen')}
        title={t('titlebar.exitFullscreen')}
      >
        <IconRestore size={16} />
      </button>
    ) : null;
  }

  return (
    <header className="titlebar" onDoubleClick={() => controls?.toggleMaximize()}>
      <div className="titlebar__left">
        {/* Иконка приложения (public/icon.png): тот же ассет, что и в
            окне/установщике; alt пуст — рядом текстовое название */}
        <img className="titlebar__logo" src="icon.png" alt="" aria-hidden="true" draggable={false} />
        <span className="titlebar__title">Task Manager</span>
        {!inDesktop && <span className="titlebar__mode">{t('titlebar.browserMode')}</span>}
      </div>

      <div className="titlebar__right">
        {/* Шестерёнка настроек: справа перед чипом профиля — в том
            числе на экране входа (язык можно сменить до регистрации).
            Кликабельна в drag-зоне шапки (no-drag в CSS) */}
        <button
          type="button"
          className="titlebar__btn titlebar__settings-btn"
          onClick={openSettings}
          aria-label={t('titlebar.settings')}
          title={t('titlebar.settings')}
        >
          <IconSettings size={15} />
        </button>

        {profile && (
          <div className="titlebar__profile-wrap" ref={profileMenuRef}>
            <button
              type="button"
              className={`titlebar__profile${profileMenuOpen ? ' titlebar__profile--open' : ''}`}
              onClick={() => setProfileMenuOpen((open) => !open)}
              aria-haspopup="menu"
              aria-expanded={profileMenuOpen}
              title={profile.name}
            >
              <span
                className={`titlebar__avatar titlebar__avatar--${profile.avatarColor}`}
                aria-hidden="true"
              >
                {getInitials(profile.name)}
              </span>
              <span className="titlebar__profile-name">{profile.name}</span>
            </button>

            {profileMenuOpen && (
              <div className="titlebar__profile-dropdown" role="menu">
                <div className="titlebar__profile-head">
                  <span className="titlebar__profile-head-name">{profile.name}</span>
                  <span className="titlebar__profile-head-email">{profile.email}</span>
                  <span className="titlebar__profile-head-since">
                    {t('profile.since', { date: formatDateLong(profile.createdAt, language) })}
                  </span>
                </div>
                <button
                  type="button"
                  role="menuitem"
                  className="titlebar__profile-logout"
                  onClick={() => {
                    setProfileMenuOpen(false);
                    signOut();
                  }}
                >
                  <IconLogOut size={14} />
                  {t('profile.signOut')}
                </button>
              </div>
            )}
          </div>
        )}

        <div className="titlebar__controls">
          <button
            type="button"
            className="titlebar__btn"
            onClick={() => controls?.minimize()}
            disabled={!inDesktop}
            aria-label={t('titlebar.minimize')}
            title={t('titlebar.minimizeShort')}
          >
            <IconMinus size={14} />
          </button>
          <button
            type="button"
            className="titlebar__btn"
            onClick={() => controls?.toggleMaximize()}
            disabled={!inDesktop}
            aria-label={maximized ? t('titlebar.restore') : t('titlebar.maximize')}
            title={maximized ? t('titlebar.restoreShort') : t('titlebar.maximizeShort')}
          >
            {maximized ? <IconRestore size={13} /> : <IconSquare size={13} />}
          </button>
          <button
            type="button"
            className="titlebar__btn titlebar__btn--close"
            onClick={() => controls?.close()}
            disabled={!inDesktop}
            aria-label={t('titlebar.close')}
            title={t('titlebar.closeShort')}
          >
            <IconX size={14} />
          </button>
        </div>
      </div>
    </header>
  );
}
// ============================================================
// [END: Кастомный title bar]
// ============================================================
