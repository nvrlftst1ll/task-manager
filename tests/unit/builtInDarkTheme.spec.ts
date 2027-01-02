// ============================================================
// [START: Контракт встроенной тёмной темы (v1.40.0)]
// «Настоящая» тёмная собрана по задаче-вложению (скриншоты
// редактора тем): шесть базовых цветов пользователя + эффект
// столбцов 60%. Контракт: CSS-литералы [data-theme='dark'] в
// global.css и слотного блока :not([data-profile]) — это РОВНО те
// значения, которые customThemeCssVars (src/lib/theme.ts) эмитит
// для кастомной темы с этими цветами. Тест фиксирует литералы с
// обеих сторон: меняется формула производных или палитра —
// рассинхронизация встроенной темы с редактором тем ловится тут,
// а не глазом пользователя.
// ============================================================
import { describe, expect, it } from 'vitest';
import { customThemeCssVars } from '../../src/lib/theme';
import {
  BASE_DARK_CLONE_COLORS,
  baseThemeCloneExtras,
  clonePaletteFor,
  PROFILE_SWATCHES,
} from '../../src/lib/palettes';
import { resolveAppPalette, DEFAULT_APP_PALETTE } from '../../src/lib/appPalette';
import type { CustomThemeColors } from '../../src/types';

/** Шесть цветов темы пользователя из задачи-вложения. */
const USER_DARK_COLORS: CustomThemeColors = {
  appBg: '#171717',
  columns: '#3b3b3b',
  cards: '#212121',
  font: '#ffffff',
  modals: '#191919',
  lists: '#2c2c2c',
};

/** Эффекты столбцов темы пользователя: прозрачность 60%, без размытия. */
const USER_COLUMN_EFFECTS = { opacity: 60, blur: 0 };

/**
 * Литералы CSS: [data-theme='dark'] (базовые переменные) +
 * [data-theme='dark']:not([data-profile]) (слоты поверхностей).
 * Значения скопированы из global.css вручную — при правке CSS
 * обновить и здесь: расхождение с customThemeCssVars = баг.
 */
const DARK_CSS_LITERALS: Record<string, string> = {
  bg: '#171717',
  'bg-deep': '#252525',
  panel: '#212121',
  'panel-alt': '#323232',
  'column-bg': '#3b3b3b',
  'column-surface': 'rgba(59, 59, 59, 0.6)',
  'column-blur': 'none',
  'modal-bg': '#191919',
  'list-bg': '#2c2c2c',
  border: '#3c3c3c',
  'border-strong': '#616161',
  text: '#ffffff',
  'text-muted': '#b0b0b0',
  accent: '#ffffff',
  'accent-strong': '#ffffff',
  'accent-soft': '#333333',
  'accent-contrast': '#333333',
  'titlebar-bg': '#2e2e2e',
  overlay: 'rgba(255, 255, 255, 0.45)',
  'sidebar-bg': '#212121',
  'sidebar-surface': '#212121',
  'btn-bg': '#212121',
  'task-detail-bg': '#191919',
  'card-form-bg': '#191919',
  'settings-bg': '#191919',
  'outline-window': '#3c3c3c',
  'outline-column': '#3c3c3c',
  'outline-card': '#3c3c3c',
  'outline-btn': '#616161',
  'toast-bg': '#191919',
  'toast-fg': '#ffffff',
};

describe('встроенная тёмная тема v1.40.0 — 1:1 с темой пользователя', () => {
  it('клон тёмной темы несёт ровно шесть цветов задачи', () => {
    expect(BASE_DARK_CLONE_COLORS).toEqual(USER_DARK_COLORS);
    expect(clonePaletteFor('default', 'dark')).toEqual(USER_DARK_COLORS);
  });

  it('CSS-литералы совпадают с производными customThemeCssVars', () => {
    const vars = customThemeCssVars(USER_DARK_COLORS, 'dark', {
      columnEffects: USER_COLUMN_EFFECTS,
    });
    for (const [name, literal] of Object.entries(DARK_CSS_LITERALS)) {
      expect(vars[name], `--${name}`).toBe(literal);
    }
  });

  it('эффект столбцов клона тёмной темы — прозрачность 60%', () => {
    expect(baseThemeCloneExtras('dark')).toEqual({ columnEffects: USER_COLUMN_EFFECTS });
    expect(baseThemeCloneExtras('light')).toEqual({});
  });

  it('палитра заставки/фона окна следует базовой тёмной', () => {
    expect(DEFAULT_APP_PALETTE).toEqual({
      mode: 'dark',
      bg: '#171717',
      accent: '#ffffff',
      fg: '#333333',
    });
    const palette = resolveAppPalette({
      settings: { theme: 'dark', colorProfile: 'default', activeCustomThemeId: null },
      customTheme: null,
      prefersDark: false,
    });
    expect(palette).toEqual({ mode: 'dark', bg: '#171717', accent: '#ffffff', fg: '#333333' });
  });

  it('превью профилей не задето обновлением (лес/океан свои)', () => {
    expect(PROFILE_SWATCHES.forest[0]).toBe('#181c14');
    expect(PROFILE_SWATCHES.ocean[0]).toBe('#27374d');
  });
});
// ============================================================
// [END: Контракт встроенной тёмной темы]
// ============================================================
