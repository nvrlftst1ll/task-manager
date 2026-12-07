// ============================================================
// [START: Палитры-превью для настроек и редактора тем]
// Единый источник hex-значений для компонентов UI (ui-design:
// «один источник правды»): раньше карточки профилей в SettingsModal
// и подсказки редактора тем хранили копии палитр независимо —
// риск рассинхронизации с global.css при правках. Runtime-источник
// цветов — CSS-переменные тем в global.css; здесь — только
// статические превью для свотчей и подсказок пикера.
// ============================================================
import type { ColorProfile, CustomThemeColors } from '../types';

/**
 * Мини-превью палитр профилей для карточек настроек: те же 4 цвета,
 * что в [data-profile='...'] в global.css ('default' без записи —
 * его превью живое, из переменных базовой темы CSS-классом).
 */
export const PROFILE_SWATCHES: Record<Exclude<ColorProfile, 'default'>, readonly string[]> = {
  graphite: ['#f7f7f7', '#eeeeee', '#393e46', '#929aab'],
  forest: ['#181c14', '#3c3d37', '#697565', '#ecdfcc'],
  ocean: ['#27374d', '#526d82', '#9db2bf', '#dde6ed'],
  glacier: ['#f2f2f0', '#ffffff', '#0c66e4', '#6b6e76'],
  sandstone: ['#f2f1ef', '#fafaf9', '#1c1917', '#78716c'],
};

/**
 * Стартовые цвета новой темы — светлая базовая палитра приложения
 * (bg/panel-alt/panel/text базовой светлой темы): разумная точка
 * отсчёта, от которой пользователь уводит цвета в любую сторону.
 */
export const NEW_THEME_COLORS: CustomThemeColors = {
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
export const COLOR_SUGGESTIONS: Record<keyof CustomThemeColors, readonly string[]> = {
  appBg: ['#f1f5f9', '#f2f2f0', '#f7f7f7', '#f2f1ef', '#e2e8f0', '#0f172a', '#181c14', '#27374d'],
  columns: ['#f8fafc', '#f5f5f4', '#fafaf9', '#eeeeee', '#e2e8f0', '#1e293b', '#3c3d37', '#526d82'],
  cards: ['#ffffff', '#fdfdfd', '#f8fafc', '#f6f5f3', '#e2e8f0'],
  font: ['#0f172a', '#1d2125', '#1c1917', '#393e46', '#64748b', '#e2e8f0', '#ecdfcc', '#dde6ed'],
  modals: ['#ffffff', '#fdfdfd', '#f8fafc', '#f5f5f4', '#1e293b', '#3c3d37'],
  lists: ['#ffffff', '#fdfdfd', '#f5f5f4', '#fafaf9', '#1e293b', '#526d82'],
};
// ============================================================
// [END: Палитры-превью для настроек и редактора тем]
// ============================================================
