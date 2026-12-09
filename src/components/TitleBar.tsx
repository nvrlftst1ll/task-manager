// ============================================================
// [START: Кастомный title bar для frameless-окна]
// Вся полоса — drag-область (-webkit-app-region: drag), кнопки
// управления окном — no-drag. В браузерном режиме кнопки
// заблокированы (управление окном доступно только в Electron).
// В полноэкранном режиме (F11) шапка не рендерится вовсе: доска
// получает весь экран, а в правом верхнем углу остаётся компактная
// кнопка выхода (.fullscreen-exit); при входе показывается тост-хинт.
// v1.22.0: чип профиля и шестерёнка настроек переехали в сайдбар
// рабочего стола (AppSidebar). На экране входа сайдбара нет —
// шестерёнка остаётся в шапке (язык можно сменить до регистрации),
// поэтому она рендерится только без активного профиля.
// ============================================================
import { useEffect, useRef, useState } from 'react';
import { getTaskApi } from '../lib/api';
import { useTranslation } from '../lib/i18n';
import { useSessionStore } from '../store/sessionStore';
import { useUiStore } from '../store/uiStore';
import { IconMinus, IconRestore, IconSettings, IconSquare, IconX } from './icons';

export function TitleBar() {
  const [maximized, setMaximized] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const profile = useSessionStore((s) => s.profile);
  const openSettings = useUiStore((s) => s.openSettings);
  const { t } = useTranslation();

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

  const controls = getTaskApi().window;
  const inDesktop = Boolean(controls);

  // Полноэкранный режим (F11): шапка не рендерится — доска получает
  // весь экран. Единственный след интерфейса — компактная кнопка
  // выхода в правом верхнем углу (в браузерном фолбэке fullscreen
  // недостижим, кнопка не нужна). Тост-подсказку показывает ToastStack
  // (эффект выше), а не сама шапка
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
        <img
          className="titlebar__logo"
          src="icon.png"
          alt=""
          aria-hidden="true"
          draggable={false}
        />
        <span className="titlebar__title">Task Manager</span>
        {!inDesktop && <span className="titlebar__mode">{t('titlebar.browserMode')}</span>}
      </div>

      <div className="titlebar__right">
        {/* Шестерёнка настроек — только на экране входа (v1.22.0):
            у вошедшего профиля она живёт в сайдбаре рядом с профилем;
            здесь нужна, чтобы сменить язык до регистрации */}
        {profile === null && (
          <button
            type="button"
            className="titlebar__btn titlebar__settings-btn"
            onClick={openSettings}
            aria-label={t('titlebar.settings')}
            title={t('titlebar.settings')}
          >
            <IconSettings size={15} />
          </button>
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
