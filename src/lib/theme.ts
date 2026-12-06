// ============================================================
// [START: Чистая логика разрешения темы и цветового профиля]
// Функции без побочных эффектов: используются хуком useTheme
// (renderer) и unit-тестами. Здесь нет ни DOM, ни хранилищ —
// только вычисление итогового data-theme/data-profile и набора
// CSS-переменных пользовательской темы, поэтому ядро поведения
// профилей и кастомных тем проверяется без запуска React.
// ============================================================
import { hexToRgb, isDarkColor, mixHex } from './color';
import { CUSTOM_THEME_COLOR_KEYS, type CustomTheme, type CustomThemeColors, type ColorProfile, PROFILE_BASE_THEME, type ThemeMode } from '../types';

/**
 * Вычисляет итоговый режим data-theme на <html>: активная
 * пользовательская тема (customTheme ≠ null) закрепляет базовый
 * режим по яркости своего фона (тёмный фон → тёмная база и
 * наоборот); цветовой профиль ≠ 'default' закрепляет собственный
 * базовый режим (graphite/glacier/sandstone — светлый, forest/ocean
 * — тёмный) независимо от настройки theme и системной темы; профиль
 * 'default' — прежнее поведение: явная тема light/dark, а system
 * следует prefers-color-scheme ОС.
 * @param theme настройка темы из Settings
 * @param colorProfile выбранный цветовой профиль
 * @param prefersDark текущее значение matchMedia('(prefers-color-scheme: dark)')
 * @param customTheme активная пользовательская тема (null — не выбрана)
 * @returns 'light' | 'dark' — значение атрибута data-theme
 */
export function resolveThemeMode(
  theme: ThemeMode,
  colorProfile: ColorProfile,
  prefersDark: boolean,
  customTheme: CustomTheme | null = null,
): 'light' | 'dark' {
  // Пользовательская тема сильнее профиля: режим считает её фон
  if (customTheme !== null) return customThemeBaseMode(customTheme.colors);
  // Профиль закрепляет базовый режим — тема/ОС не влияют
  if (colorProfile !== 'default') return PROFILE_BASE_THEME[colorProfile];
  if (theme === 'system') return prefersDark ? 'dark' : 'light';
  return theme;
}

/**
 * Вычисляет значение атрибута data-profile на <html>: 'custom' для
 * активной пользовательской темы (палитра применяется инлайн-
 * переменными, атрибут маркирует состояние для отладки/тестов),
 * имя профиля для готовой палитры либо null для 'default'
 * (атрибут удаляется — палитру целиком задаёт базовая тема).
 * @param colorProfile выбранный цветовой профиль
 * @param customTheme активная пользовательская тема (null — не выбрана)
 * @returns 'custom', имя профиля или null для 'default'
 */
export function resolveProfileAttr(
  colorProfile: ColorProfile,
  customTheme: CustomTheme | null = null,
): string | null {
  if (customTheme !== null) return 'custom';
  return colorProfile === 'default' ? null : colorProfile;
}

/**
 * Базовый режим пользовательской темы: тёмный фон — тёмная база
 * (color-scheme: dark, тени и производные акценты как у тёмной
 * темы), светлый — светлая. Порог 0.5 относительной яркости WCAG.
 * @param colors цвета пользовательской темы
 * @returns 'light' | 'dark'
 */
export function customThemeBaseMode(colors: CustomThemeColors): 'light' | 'dark' {
  return isDarkColor(colors.appBg) ? 'dark' : 'light';
}

/** Имена CSS-переменных, применяемых пользовательской темой (без «--»). */
export const CUSTOM_THEME_VARS: readonly string[] = [
  'bg',
  'bg-deep',
  'panel',
  'panel-alt',
  'column-bg',
  'modal-bg',
  'list-bg',
  'border',
  'border-strong',
  'text',
  'text-muted',
  'accent',
  'accent-strong',
  'accent-soft',
  'accent-contrast',
  'titlebar-bg',
  'overlay',
];

/**
 * Вычисляет CSS-переменные пользовательской темы: шесть настроенных
 * поверхностей плюс производные (границы, вторичный текст, акцент,
 * оверлей, шапка) — смешением с цветом шрифта/фона, чтобы палитра
 * оставалась согласованной при любом выборе. Акцент монохромный —
 * цвет шрифта (как у профиля «Графит»): в базовой палитре проекта
 * нет обязательного акцента, а произвольный цвет подтекста мог бы
 * конфликтовать с выбранными поверхностями. Направление
 * accent-strong/titlebar зависит от базового режима (тёмная база —
 * светлее, светлая — темнее).
 * @param colors шесть цветов пользовательской темы
 * @param baseMode базовый режим (по умолчанию считается из фона)
 * @returns Record «имя переменной без --» → готовое CSS-значение
 */
export function customThemeCssVars(
  colors: CustomThemeColors,
  baseMode: 'light' | 'dark' = customThemeBaseMode(colors),
): Record<string, string> {
  const dark = baseMode === 'dark';
  const { appBg, columns, cards, font, modals, lists } = colors;
  return {
    // Настроенные поверхности
    bg: appBg,
    'bg-deep': mixHex(appBg, dark ? '#ffffff' : '#000000', 0.06),
    panel: cards,
    'panel-alt': mixHex(columns, cards, 0.35),
    'column-bg': columns,
    'modal-bg': modals,
    'list-bg': lists,
    // Производные: границы и вторичный текст — смеси с цветом шрифта
    border: mixHex(appBg, font, 0.16),
    'border-strong': mixHex(appBg, font, 0.32),
    text: font,
    'text-muted': mixHex(appBg, font, 0.66),
    // Монохромный акцент: цвет шрифта (dark — светлее, light — темнее)
    accent: font,
    'accent-strong': dark ? mixHex(font, '#ffffff', 0.24) : mixHex(font, '#000000', 0.16),
    'accent-soft': mixHex(appBg, font, 0.12),
    // Контрастный текст на акцентных заливках (FAB, primary-кнопки,
    // тост успеха, бейдж архива): по яркости акцента (= цвет шрифта) —
    // тёмный акцент → белый текст, светлый → сильно затемнённый цвет
    // шрифта с оттенком палитры (в VLM-ревью v1.13.0 фиксированный
    // #fff на светлом акценте делал надпись FAB невидимой)
    'accent-contrast': isDarkColor(font) ? '#ffffff' : mixHex(font, '#000000', 0.8),
    'titlebar-bg': mixHex(appBg, font, dark ? 0.1 : 0.04),
    // Оверлей: полупрозрачный цвет шрифта
    overlay: withAlpha(font, 0.45),
  };
}

/** Формирует rgba(r, g, b, a) из hex (невалидный — нейтральный тёмный). */
function withAlpha(hex: string, alpha: number): string {
  const rgb = hexToRgb(hex) ?? { r: 15, g: 23, b: 42 };
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha})`;
}

/** Ключи цветов темы (переэкспорт для UI и тестов). */
export { CUSTOM_THEME_COLOR_KEYS };
// ============================================================
// [END: Чистая логика разрешения темы и цветового профиля]
// ============================================================
