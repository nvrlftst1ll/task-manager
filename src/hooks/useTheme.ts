// ============================================================
// [START: Хук темы оформления, цветового профиля и своих тем]
// Ставит data-theme и data-profile на <html>. Профиль 'default' —
// прежнее поведение: light/dark, а режим system отслеживает
// системную тему через matchMedia. Любой другой профиль закрепляет
// собственный базовый режим (graphite/glacier/sandstone — светлый,
// forest/ocean — тёмный) и переопределяет палитру селектором
// [data-profile='...']. Активная пользовательская тема
// (settings.activeCustomThemeId) сильнее профиля: её шесть
// цветов применяются инлайн-CSS-переменными на <html>
// (data-profile='custom'), базовый режим считается по яркости фона
// темы. Поле preview стора тем — живой предпросмотр редактора:
// пока оно не пусто, применяются его цвета (без сохранения).
//
// v1.21.0: три группы выбора (режим theme / профиль / своя тема)
// стали взаимно исключительными на уровне клика в настройках —
// клик по карте режима пишет colorProfile:'default' и снимает
// activeCustomThemeId. Хук сам по себе приоритетов не меняет:
// preview > своя тема > профиль > режим (настройка theme видна
// только при 'default' — теперь это гарантировано UI).
//
// Шрифт интерфейса (settings.fontFamily): семейство из реестра
// FONT_STACKS подменяет токен --font-sans инлайном на <html>;
// 'system' снимает переопределение (базовый стек из global.css).
// Roboto/Inter/JetBrains Mono/Monaspace Neon встроены в сборку
// (@font-face в global.css, v1.21.0) — стеки срабатывают без
// установки шрифтов в системе.
//
// Кэш темы (app-default-components: тема до первого пейнта):
// каждое применение сбрасывает в localStorage «слепок» итогового
// состояния — data-theme, data-profile, инлайн-переменные, стек
// шрифта. Синхронный скрипт public/theme-bootstrap.js читает его
// в <head> до первого пейнта — без вспышки светлой темы/FOUT.
// ============================================================
import { useEffect } from 'react';
import {
  CUSTOM_THEME_VARS,
  customThemeCssVars,
  resolveProfileAttr,
  resolveThemeMode,
} from '../lib/theme';
import { FONT_STACKS, type CustomTheme } from '../types';
import { useSettingsStore } from '../store/settingsStore';
import { useCustomThemesStore } from '../store/customThemesStore';

/** Ключ localStorage со «слепком» применённой темы (см. public/theme-bootstrap.js). */
export const THEME_CACHE_KEY = 'tm:theme-cache';

/** Убирает все инлайн-переменные пользовательской темы с <html>. */
function clearCustomVars(root: HTMLElement): void {
  for (const name of CUSTOM_THEME_VARS) {
    root.style.removeProperty(`--${name}`);
  }
}

/**
 * Слепок применённого состояния темы для pre-paint-скрипта.
 * Всё — готовые к применению значения, реестры скрипту не нужны.
 */
interface ThemeCacheSnapshot {
  /** Итоговый data-theme ('light' | 'dark'). */
  theme: string;
  /** Итоговый data-profile ('custom' | имя профиля | null). */
  profile: string | null;
  /** Инлайн-CSS-переменные кастомной темы (имя без «--» → значение). */
  vars: Record<string, string> | null;
  /** Стек шрифта для --font-sans либо null (системный из global.css). */
  fontStack: string | null;
}

/**
 * Записывает слепок темы в localStorage (best effort: любые ошибки
 * молча игнорируются — кэш только оптимизация первого пейнта).
 * @param snapshot применённое состояние
 */
function writeThemeCache(snapshot: ThemeCacheSnapshot): void {
  try {
    window.localStorage.setItem(THEME_CACHE_KEY, JSON.stringify(snapshot));
  } catch {
    // localStorage недоступен (приватный режим/квота) — bootstrap
    // просто отработает по умолчанию, это не ошибка приложения
  }
}

export function useTheme(): void {
  const theme = useSettingsStore((s) => s.settings.theme);
  const colorProfile = useSettingsStore((s) => s.settings.colorProfile);
  const activeCustomThemeId = useSettingsStore((s) => s.settings.activeCustomThemeId);
  const fontFamily = useSettingsStore((s) => s.settings.fontFamily);
  const themes = useCustomThemesStore((s) => s.themes);
  const preview = useCustomThemesStore((s) => s.preview);

  useEffect(() => {
    const root = document.documentElement;
    const media = window.matchMedia('(prefers-color-scheme: dark)');

    const apply = () => {
      // Живой предпросмотр редактора сильнее сохранённой темы;
      // синтетическая тема без id — из драйфта (цвета + эффекты
      // столбцов/сайдбара/фона + градиенты, v1.19.0/v1.24.0/v1.28.0)
      let customTheme: CustomTheme | null = null;
      if (preview !== null) {
        customTheme = {
          id: '__preview__',
          name: '',
          colors: preview.colors,
          columnEffects: preview.columnEffects ?? undefined,
          appBgGradient: preview.appBgGradient ?? undefined,
          appBgEffects: preview.appBgEffects ?? undefined,
          columnGradient: preview.columnGradient ?? undefined,
          sidebarEffects: preview.sidebarEffects ?? undefined,
          sidebarGradient: preview.sidebarGradient ?? undefined,
          createdAt: '',
        };
      } else if (activeCustomThemeId !== null) {
        customTheme = themes.find((item) => item.id === activeCustomThemeId) ?? null;
      }

      const dataTheme = resolveThemeMode(theme, colorProfile, media.matches, customTheme);
      root.dataset.theme = dataTheme;
      const profileAttr = resolveProfileAttr(colorProfile, customTheme);
      if (profileAttr === null) {
        // 'default' — атрибут убираем, палитру задаёт базовая тема
        delete root.dataset.profile;
      } else {
        root.dataset.profile = profileAttr;
      }

      // Палитра кастомной темы: инлайн-переменные перекрывают и
      // :root, и профильные селекторы; при смене на встроенную
      // тему все переменные снимаются
      clearCustomVars(root);
      let customVars: Record<string, string> | null = null;
      if (customTheme !== null) {
        customVars = customThemeCssVars(customTheme.colors, undefined, {
          columnEffects: customTheme.columnEffects ?? null,
          appBgGradient: customTheme.appBgGradient ?? null,
          appBgEffects: customTheme.appBgEffects ?? null,
          columnGradient: customTheme.columnGradient ?? null,
          sidebarEffects: customTheme.sidebarEffects ?? null,
          sidebarGradient: customTheme.sidebarGradient ?? null,
        });
        for (const [name, value] of Object.entries(customVars)) {
          root.style.setProperty(`--${name}`, value);
        }
      }

      // Шрифт интерфейса: не-'system' подменяет токен --font-sans,
      // 'system' снимает переопределение (базовый стек из global.css)
      if (fontFamily !== 'system') {
        root.style.setProperty('--font-sans', FONT_STACKS[fontFamily]);
      } else {
        root.style.removeProperty('--font-sans');
      }

      // v1.29.0: нативное гауссово размытие рабочего стола за
      // полупрозрачным фоном (репорт «не работает размытие прозрачного
      // фона»): backdrop-filter на .app-shell размывает только пиксели
      // самого окна — за прозрачным фоном ничего не нарисовано. Реальное
      // размытие того, что просвечивает, заказывает main-процессу ОС
      // (DWM, Windows 10): шлём blur активной темы/живого предпросмотра
      // при каждом применении; 0/без темы — выключить. Браузерный
      // фолбэк без taskApi просто пропускает вызов
      window.taskApi?.window?.setBackgroundBlur?.(customTheme?.appBgEffects?.blur ?? 0);

      // Слепок для pre-paint-скрипта: сохраняем ИТОГОВОЕ состояние,
      // чтобы bootstrap не повторял логику разрешения темы
      writeThemeCache({
        theme: dataTheme,
        profile: profileAttr,
        vars: customVars,
        fontStack: fontFamily !== 'system' ? FONT_STACKS[fontFamily] : null,
      });
    };

    apply();

    // На смену темы ОС реагируем только без кастомной темы/профиля
    // в режиме default + system: закреплённый профиль, своя тема и
    // явные light/dark от ОС не зависят
    if (
      preview === null &&
      activeCustomThemeId === null &&
      colorProfile === 'default' &&
      theme === 'system'
    ) {
      media.addEventListener('change', apply);
      return () => media.removeEventListener('change', apply);
    }
  }, [theme, colorProfile, activeCustomThemeId, fontFamily, themes, preview]);
}
// ============================================================
// [END: Хук темы оформления, цветового профиля и своих тем]
// ============================================================
