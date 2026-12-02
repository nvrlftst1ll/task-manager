// ============================================================
// [START: Чистая логика разрешения темы и цветового профиля]
// Функции без побочных эффектов: используются хуком useTheme
// (renderer) и unit-тестами. Здесь нет ни DOM, ни хранилищ —
// только вычисление итогового data-theme/data-profile по
// настройкам, поэтому ядро поведения профилей проверяется
// без запуска React.
// ============================================================
import { PROFILE_BASE_THEME, type ColorProfile, type ThemeMode } from '../types';

/**
 * Вычисляет итоговый режим data-theme на <html>: цветовой профиль
 * ≠ 'default' закрепляет собственный базовый режим (graphite —
 * светлый, forest/ocean — тёмный) независимо от настройки theme и
 * системной темы; профиль 'default' — прежнее поведение: явная
 * тема light/dark, а system следует prefers-color-scheme ОС.
 * @param theme настройка темы из Settings
 * @param colorProfile выбранный цветовой профиль
 * @param prefersDark текущее значение matchMedia('(prefers-color-scheme: dark)')
 * @returns 'light' | 'dark' — значение атрибута data-theme
 */
export function resolveThemeMode(
  theme: ThemeMode,
  colorProfile: ColorProfile,
  prefersDark: boolean,
): 'light' | 'dark' {
  // Профиль закрепляет базовый режим — тема/ОС не влияют
  if (colorProfile !== 'default') return PROFILE_BASE_THEME[colorProfile];
  if (theme === 'system') return prefersDark ? 'dark' : 'light';
  return theme;
}

/**
 * Вычисляет значение атрибута data-profile на <html>: имя профиля
 * для готовой палитры либо null для 'default' (атрибут удаляется —
 * палитру целиком задаёт базовая тема).
 * @param colorProfile выбранный цветовой профиль
 * @returns имя профиля или null для 'default'
 */
export function resolveProfileAttr(colorProfile: ColorProfile): string | null {
  return colorProfile === 'default' ? null : colorProfile;
}
// ============================================================
// [END: Чистая логика разрешения темы и цветового профиля]
// ============================================================
