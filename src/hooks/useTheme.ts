// ============================================================
// [START: Хук темы оформления, цветового профиля и своих тем]
// Ставит data-theme и data-profile на <html>. Профиль 'default' —
// прежнее поведение: light/dark, а режим system отслеживает
// системную тему через matchMedia. Любой другой профиль закрепляет
// собственный базовый режим (graphite/glacier/sandstone — светлый,
// forest/ocean — тёмный) и переопределяет палитру селектором
// [data-profile='...']; настройка theme при этом сохраняется и
// вернётся в силу при выборе 'default'. Активная пользовательская
// тема (settings.activeCustomThemeId) сильнее профиля: её шесть
// цветов применяются инлайн-CSS-переменными на <html>
// (data-profile='custom'), базовый режим считается по яркости фона
// темы. Поле preview стора тем — живой предпросмотр редактора:
// пока оно не пусто, применяются его цвета (без сохранения).
// ============================================================
import { useEffect } from 'react';
import {
  CUSTOM_THEME_VARS,
  customThemeCssVars,
  resolveProfileAttr,
  resolveThemeMode,
} from '../lib/theme';
import type { CustomTheme } from '../types';
import { useSettingsStore } from '../store/settingsStore';
import { useCustomThemesStore } from '../store/customThemesStore';

/** Убирает все инлайн-переменные пользовательской темы с <html>. */
function clearCustomVars(root: HTMLElement): void {
  for (const name of CUSTOM_THEME_VARS) {
    root.style.removeProperty(`--${name}`);
  }
}

export function useTheme(): void {
  const theme = useSettingsStore((s) => s.settings.theme);
  const colorProfile = useSettingsStore((s) => s.settings.colorProfile);
  const activeCustomThemeId = useSettingsStore((s) => s.settings.activeCustomThemeId);
  const themes = useCustomThemesStore((s) => s.themes);
  const preview = useCustomThemesStore((s) => s.preview);

  useEffect(() => {
    const root = document.documentElement;
    const media = window.matchMedia('(prefers-color-scheme: dark)');

    const apply = () => {
      // Живой предпросмотр редактора сильнее сохранённой темы;
      // синтетическая тема без id — из цветов превью
      let customTheme: CustomTheme | null = null;
      if (preview !== null) {
        customTheme = { id: '__preview__', name: '', colors: preview, createdAt: '' };
      } else if (activeCustomThemeId !== null) {
        customTheme = themes.find((item) => item.id === activeCustomThemeId) ?? null;
      }

      root.dataset.theme = resolveThemeMode(theme, colorProfile, media.matches, customTheme);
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
      if (customTheme !== null) {
        const vars = customThemeCssVars(customTheme.colors);
        for (const [name, value] of Object.entries(vars)) {
          root.style.setProperty(`--${name}`, value);
        }
      }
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
  }, [theme, colorProfile, activeCustomThemeId, themes, preview]);
}
// ============================================================
// [END: Хук темы оформления, цветового профиля и своих тем]
// ============================================================
