// ============================================================
// [START: Чистое разрешение палитры приложения (тема → цвета)]
// Изоморфный модуль без DOM/Electron/Node API: используется
// main-процессом (экран заставки и фон окна до первого пейнта —
// см. electron/ipc/themePalette.ts и electron/ipc/windows.ts) и
// потенциально renderer'ом. Логика зеркалит resolveThemeMode из
// theme.ts (кастомная тема → профиль → базовая тема/system) и
// customThemeCssVars (акцент кастомной темы = цвет шрифта,
// контраст считается по яркости акцента), поэтому заставка
// гарантированно совпадает с оформлением, выбранным в настройках.
// ============================================================
import { isDarkColor, mixHex, normalizeHexColor } from './color';
import { customThemeBaseMode } from './theme';
import { PROFILE_BASE_THEME, type ColorProfile, type CustomTheme, type Settings } from '../types';

/** Итоговая палитра текущего оформления (тема/профиль/кастомная тема). */
export interface AppPalette {
  /** Базовый режим темы. */
  mode: 'light' | 'dark';
  /** Фон приложения (окно до первого пейнта, фон заставки). */
  bg: string; // canonical #rrggbb
  /** Акцент текущего оформления (градиент логотипа заставки). */
  accent: string; // canonical #rrggbb
  /** Контрастный цвет иконки на акцентной заливке. */
  fg: string; // white-ish or dark ink
}

/**
 * Дефолтная тёмная палитра: значения базовой тёмной темы global.css
 * (--bg/--accent/--accent-contrast). Фолбэк для любых ошибок чтения
 * настроек и для страницы заставки без query-параметров.
 */
export const DEFAULT_APP_PALETTE: AppPalette = {
  mode: 'dark',
  bg: '#0f172a',
  accent: '#10b981',
  fg: '#052e21',
};

/**
 * Палитры готовых цветовых профилей — точные значения --bg/--accent
 * из блоков [data-profile] в global.css (дублированы сюда, потому что
 * CSS-переменные из main-процесса недоступны).
 */
const PROFILE_PALETTES: Record<Exclude<ColorProfile, 'default'>, { bg: string; accent: string }> = {
  graphite: { bg: '#f7f7f7', accent: '#393e46' },
  forest: { bg: '#181c14', accent: '#ecdfcc' },
  ocean: { bg: '#27374d', accent: '#dde6ed' },
  glacier: { bg: '#f2f2f0', accent: '#0c66e4' },
  sandstone: { bg: '#f2f1ef', accent: '#1c1917' },
  rosegold: { bg: '#ffeee4', accent: '#1c1917' },
};

/** Палитры профиля 'default' по базовому режиму (global.css, :root и [data-theme='dark']). */
const BASE_PALETTES: Record<'light' | 'dark', { bg: string; accent: string }> = {
  light: { bg: '#f1f5f9', accent: '#059669' },
  dark: { bg: '#0f172a', accent: '#10b981' },
};

/**
 * Контрастный цвет на акцентной заливке — зеркало правила
 * --accent-contrast из customThemeCssVars: тёмный акцент → белый,
 * светлый → сильно затемнённый акцент с оттенком палитры
 * (фиксированный #fff на светлом акценте делал текст невидимым —
 * дефект VLM-ревью v1.13.0).
 * @param accent канонический #rrggbb
 */
function accentInk(accent: string): string {
  return isDarkColor(accent) ? '#ffffff' : mixHex(accent, '#000000', 0.8);
}

/**
 * Вычисляет палитру текущего оформления для заставки и фона окон.
 * Порядок разрешения зеркалит resolveThemeMode (src/lib/theme.ts):
 * 1. активная пользовательская тема — режим по яркости её фона,
 *    bg = appBg, акцент = цвет шрифта (customThemeCssVars эмитит
 *    accent: font — монохромный акцент, как у профиля «Графит»);
 * 2. цветовой профиль ≠ 'default' — статическая палитра профиля,
 *    режим закреплён PROFILE_BASE_THEME;
 * 3. профиль 'default' — базовая светлая/тёмная тема; 'system'
 *    следует prefers-color-scheme ОС (nativeTheme в main).
 * @param options.settings настройки темы (theme/colorProfile/activeCustomThemeId)
 * @param options.customTheme активная пользовательская тема (null — не выбрана)
 * @param options.prefersDark системная настройка тёмной темы
 * @returns палитра с каноническими #rrggbb-значениями
 */
export function resolveAppPalette(options: {
  settings: Pick<Settings, 'theme' | 'colorProfile' | 'activeCustomThemeId'>;
  customTheme: CustomTheme | null;
  prefersDark: boolean;
}): AppPalette {
  const { settings, customTheme, prefersDark } = options;

  // 1. Пользовательская тема сильнее профиля (как в resolveThemeMode)
  if (customTheme !== null) {
    const accent = normalizeHexColor(customTheme.colors.font) ?? BASE_PALETTES.dark.accent;
    return {
      mode: customThemeBaseMode(customTheme.colors),
      bg: normalizeHexColor(customTheme.colors.appBg) ?? BASE_PALETTES.dark.bg,
      accent,
      fg: accentInk(accent),
    };
  }

  // 2. Готовый профиль закрепляет и режим, и палитру
  if (settings.colorProfile !== 'default') {
    const profile = settings.colorProfile;
    const palette = PROFILE_PALETTES[profile];
    return {
      mode: PROFILE_BASE_THEME[profile],
      bg: palette.bg,
      accent: palette.accent,
      fg: accentInk(palette.accent),
    };
  }

  // 3. Профиль 'default': явная тема, 'system' — по настройке ОС
  const mode = settings.theme === 'system' ? (prefersDark ? 'dark' : 'light') : settings.theme;
  const base = BASE_PALETTES[mode];
  return { mode, bg: base.bg, accent: base.accent, fg: accentInk(base.accent) };
}
// ============================================================
// [END: Чистое разрешение палитры приложения (тема → цвета)]
// ============================================================
