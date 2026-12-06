// ============================================================
// [START: Unit-тесты пользовательских тем оформления]
// Проверяется ядро без DOM и React: базовый режим по яркости фона
// (customThemeBaseMode), полный набор CSS-переменных с производными
// цветами (customThemeCssVars), приоритет своей темы в
// resolveThemeMode/resolveProfileAttr и границы API-входа
// (assertCustomThemeInput). Смешение цветов — mixHex/isDarkColor
// из lib/color.
// ============================================================
import { describe, expect, it } from 'vitest';
import {
  CUSTOM_THEME_COLOR_KEYS,
  type CustomTheme,
  type CustomThemeColors,
} from '../../src/types';
import {
  CUSTOM_THEME_VARS,
  customThemeBaseMode,
  customThemeCssVars,
  resolveProfileAttr,
  resolveThemeMode,
} from '../../src/lib/theme';
import { isDarkColor, mixHex } from '../../src/lib/color';
import { assertCustomThemeInput, validateCustomThemeName } from '../../src/lib/validation';

/** Светлая тема «как у пользователя»: белый фон, тёмный текст. */
const LIGHT_COLORS: CustomThemeColors = {
  appBg: '#f1f5f9',
  columns: '#f8fafc',
  cards: '#ffffff',
  font: '#0f172a',
  modals: '#ffffff',
  lists: '#ffffff',
};

/** Тёмная тема: тёмный фон, светлый текст. */
const DARK_COLORS: CustomThemeColors = {
  appBg: '#181c14',
  columns: '#3c3d37',
  cards: '#3c3d37',
  font: '#ecdfcc',
  modals: '#3c3d37',
  lists: '#526d82',
};

const lightTheme: CustomTheme = {
  id: 'light-1',
  name: 'Светлая',
  colors: LIGHT_COLORS,
  createdAt: '2026-12-05T00:00:00.000Z',
};

const darkTheme: CustomTheme = {
  id: 'dark-1',
  name: 'Тёмная',
  colors: DARK_COLORS,
  createdAt: '2026-12-05T00:00:00.000Z',
};

describe('isDarkColor — яркость фона', () => {
  it('светлые фоны — не тёмные', () => {
    expect(isDarkColor('#ffffff')).toBe(false);
    expect(isDarkColor('#f1f5f9')).toBe(false);
    expect(isDarkColor('#f2f1ef')).toBe(false);
  });

  it('тёмные фоны — тёмные', () => {
    expect(isDarkColor('#000000')).toBe(true);
    expect(isDarkColor('#0f172a')).toBe(true);
    expect(isDarkColor('#181c14')).toBe(true);
    expect(isDarkColor('#27374d')).toBe(true);
  });
});

describe('mixHex — линейное смешение', () => {
  it('крайние значения дают исходные цвета', () => {
    expect(mixHex('#000000', '#ffffff', 0)).toBe('#000000');
    expect(mixHex('#000000', '#ffffff', 1)).toBe('#ffffff');
  });

  it('середина белого и чёрного — нейтральный серый', () => {
    expect(mixHex('#ffffff', '#000000', 0.5)).toBe('#808080');
  });

  it('ratio клампится в 0..1', () => {
    expect(mixHex('#ffffff', '#000000', -1)).toBe('#ffffff');
    expect(mixHex('#ffffff', '#000000', 2)).toBe('#000000');
  });
});

describe('customThemeBaseMode — базовый режим по фону', () => {
  it('светлый фон → светлая база', () => {
    expect(customThemeBaseMode(LIGHT_COLORS)).toBe('light');
  });

  it('тёмный фон → тёмная база', () => {
    expect(customThemeBaseMode(DARK_COLORS)).toBe('dark');
  });
});

describe('customThemeCssVars — CSS-переменные темы', () => {
  it('содержит все переменные CUSTOM_THEME_VARS без лишних', () => {
    const vars = customThemeCssVars(LIGHT_COLORS);
    expect(Object.keys(vars).sort()).toEqual([...CUSTOM_THEME_VARS].sort());
  });

  it('настроенные поверхности проходят как есть', () => {
    const vars = customThemeCssVars(LIGHT_COLORS);
    expect(vars['bg']).toBe(LIGHT_COLORS.appBg);
    expect(vars['column-bg']).toBe(LIGHT_COLORS.columns);
    expect(vars['panel']).toBe(LIGHT_COLORS.cards);
    expect(vars['text']).toBe(LIGHT_COLORS.font);
    expect(vars['modal-bg']).toBe(LIGHT_COLORS.modals);
    expect(vars['list-bg']).toBe(LIGHT_COLORS.lists);
  });

  it('производные цвета — смеси с фоном/шрифтом, не равны исходным', () => {
    const vars = customThemeCssVars(LIGHT_COLORS);
    // вторичный текст: смесь фона и шрифта 2:1
    expect(vars['text-muted']).toBe(mixHex(LIGHT_COLORS.appBg, LIGHT_COLORS.font, 0.66));
    // границы — тоже смеси (не произвольные константы)
    expect(vars['border']).toBe(mixHex(LIGHT_COLORS.appBg, LIGHT_COLORS.font, 0.16));
    expect(vars['border-strong']).toBe(mixHex(LIGHT_COLORS.appBg, LIGHT_COLORS.font, 0.32));
    // монохромный акцент — цвет шрифта (как у «Графита»)
    expect(vars['accent']).toBe(LIGHT_COLORS.font);
    expect(vars['overlay']).toBe('rgba(15, 23, 42, 0.45)');
  });

  it('направление accent-strong зависит от базового режима', () => {
    const light = customThemeCssVars(LIGHT_COLORS, 'light');
    const dark = customThemeCssVars(DARK_COLORS, 'dark');
    // светлая база — темнее шрифта, тёмная — светлее
    expect(light['accent-strong']).toBe(mixHex(LIGHT_COLORS.font, '#000000', 0.16));
    expect(dark['accent-strong']).toBe(mixHex(DARK_COLORS.font, '#ffffff', 0.24));
  });

  it('accent-contrast контрастен акценту (яркость шрифта решает, не базовый режим)', () => {
    // тёмный шрифт = тёмный акцент → белый текст на заливке
    expect(customThemeCssVars(LIGHT_COLORS)['accent-contrast']).toBe('#ffffff');
    // светлый шрифт = светлый акцент → сильно затемнённый тон шрифта
    expect(customThemeCssVars(DARK_COLORS)['accent-contrast']).toBe(
      mixHex(DARK_COLORS.font, '#000000', 0.8),
    );
    // и в явном light-режиме со светлым шрифтом текст остаётся тёмным
    expect(customThemeCssVars(DARK_COLORS, 'light')['accent-contrast']).toBe(
      mixHex(DARK_COLORS.font, '#000000', 0.8),
    );
  });

  it('базовый режим по умолчанию считается из фона', () => {
    expect(customThemeCssVars(DARK_COLORS)['titlebar-bg']).toBe(
      customThemeCssVars(DARK_COLORS, 'dark')['titlebar-bg'],
    );
  });
});

describe('resolveThemeMode — приоритет своей темы', () => {
  it('своя тема перекрывает профиль и настройку темы', () => {
    expect(resolveThemeMode('dark', 'forest', true, lightTheme)).toBe('light');
    expect(resolveThemeMode('light', 'graphite', false, darkTheme)).toBe('dark');
  });

  it('null — прежнее поведение (профиль/тема/ОС)', () => {
    expect(resolveThemeMode('system', 'default', true, null)).toBe('dark');
    expect(resolveThemeMode('system', 'forest', false, null)).toBe('dark');
    expect(resolveThemeMode('light', 'graphite', true, null)).toBe('light');
  });
});

describe('resolveProfileAttr — data-profile для своей темы', () => {
  it('своя тема → custom', () => {
    expect(resolveProfileAttr('default', lightTheme)).toBe('custom');
    expect(resolveProfileAttr('forest', darkTheme)).toBe('custom');
  });

  it('null → логика профиля', () => {
    expect(resolveProfileAttr('default', null)).toBeNull();
    expect(resolveProfileAttr('glacier', null)).toBe('glacier');
  });
});

describe('CUSTOM_THEME_COLOR_KEYS — состав цветов', () => {
  it('ровно шесть ключей в порядке формы редактора', () => {
    expect(CUSTOM_THEME_COLOR_KEYS).toEqual([
      'appBg',
      'columns',
      'cards',
      'font',
      'modals',
      'lists',
    ]);
  });
});

describe('assertCustomThemeInput — граница API', () => {
  const valid = { name: 'Моя тема', colors: LIGHT_COLORS };

  it('валидный вход нормализуется и передаётся', () => {
    const result = assertCustomThemeInput(valid);
    expect(result).toEqual({ name: 'Моя тема', colors: LIGHT_COLORS });
  });

  it('имя обрезается, hex нормализуется в нижний регистр', () => {
    const result = assertCustomThemeInput({
      name: '  Тема  ',
      colors: { ...LIGHT_COLORS, font: '#0F172A' },
    });
    expect(result.name).toBe('Тема');
    expect(result.colors.font).toBe('#0f172a');
  });

  it('не-объект и мусорные имена отклоняются', () => {
    expect(() => assertCustomThemeInput(null)).toThrow();
    expect(() => assertCustomThemeInput('x')).toThrow();
    expect(() => assertCustomThemeInput({ ...valid, name: '   ' })).toThrow();
    expect(() => assertCustomThemeInput({ ...valid, name: 'x'.repeat(41) })).toThrow();
  });

  it('каждый из шести цветов обязан быть валидным hex', () => {
    for (const key of CUSTOM_THEME_COLOR_KEYS) {
      const colors = { ...LIGHT_COLORS, [key]: 'rgb(1, 2)' };
      expect(() => assertCustomThemeInput({ name: 'T', colors })).toThrow();
    }
    expect(() => assertCustomThemeInput({ name: 'T', colors: null })).toThrow();
    expect(() => assertCustomThemeInput({ name: 'T' })).toThrow();
  });

  it('id опционален, но проверяется при наличии', () => {
    expect(assertCustomThemeInput({ ...valid, id: 'abc' }).id).toBe('abc');
    expect(assertCustomThemeInput(valid).id).toBeUndefined();
    expect(() => assertCustomThemeInput({ ...valid, id: '' })).toThrow();
    expect(() => assertCustomThemeInput({ ...valid, id: 'x'.repeat(65) })).toThrow();
  });
});

describe('validateCustomThemeName — инлайн-ошибки формы', () => {
  it('пустое и слишком длинное имя отклоняются', () => {
    expect(validateCustomThemeName('')).not.toBeNull();
    expect(validateCustomThemeName('  ')).not.toBeNull();
    expect(validateCustomThemeName('x'.repeat(41))).not.toBeNull();
    expect(validateCustomThemeName('Рабочая')).toBeNull();
  });
});
// ============================================================
// [END: Unit-тесты пользовательских тем оформления]
// ============================================================
