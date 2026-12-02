// ============================================================
// [START: Unit-тесты цветовых профилей]
// Проверяется ядро поведения: справочник COLOR_PROFILES, маппинг
// PROFILE_BASE_THEME (закреплённый базовый режим), дефолт настроек
// и чистые функции src/lib/theme.ts — расчёт итогового data-theme
// и значения data-profile (без DOM и React).
// ============================================================
import { describe, expect, it } from 'vitest';
import { COLOR_PROFILES, DEFAULT_SETTINGS, PROFILE_BASE_THEME } from '../../src/types';
import { resolveProfileAttr, resolveThemeMode } from '../../src/lib/theme';

describe('COLOR_PROFILES — справочник значений', () => {
  it('содержит ровно 4 профиля в порядке карточек настроек', () => {
    expect(COLOR_PROFILES).toEqual(['default', 'graphite', 'forest', 'ocean']);
  });
});

describe('PROFILE_BASE_THEME — закреплённый базовый режим', () => {
  it('graphite — светлый, forest/ocean — тёмные', () => {
    expect(PROFILE_BASE_THEME.graphite).toBe('light');
    expect(PROFILE_BASE_THEME.forest).toBe('dark');
    expect(PROFILE_BASE_THEME.ocean).toBe('dark');
  });
});

describe('DEFAULT_SETTINGS — цветовой профиль', () => {
  it("по умолчанию 'default' (прежнее поведение темы)", () => {
    expect(DEFAULT_SETTINGS.colorProfile).toBe('default');
  });
});

describe('resolveThemeMode — итоговый data-theme', () => {
  it("default + system следует теме ОС", () => {
    expect(resolveThemeMode('system', 'default', true)).toBe('dark');
    expect(resolveThemeMode('system', 'default', false)).toBe('light');
  });

  it('default + явная тема не зависит от ОС', () => {
    expect(resolveThemeMode('dark', 'default', false)).toBe('dark');
    expect(resolveThemeMode('light', 'default', true)).toBe('light');
  });

  it('graphite закрепляет светлый режим независимо от темы и ОС', () => {
    expect(resolveThemeMode('system', 'graphite', true)).toBe('light');
    expect(resolveThemeMode('dark', 'graphite', true)).toBe('light');
    expect(resolveThemeMode('light', 'graphite', false)).toBe('light');
  });

  it('forest закрепляет тёмный режим независимо от темы и ОС', () => {
    expect(resolveThemeMode('system', 'forest', false)).toBe('dark');
    expect(resolveThemeMode('light', 'forest', false)).toBe('dark');
    expect(resolveThemeMode('light', 'forest', true)).toBe('dark');
  });

  it('ocean закрепляет тёмный режим независимо от темы и ОС', () => {
    expect(resolveThemeMode('system', 'ocean', false)).toBe('dark');
    expect(resolveThemeMode('light', 'ocean', false)).toBe('dark');
    expect(resolveThemeMode('dark', 'ocean', false)).toBe('dark');
  });
});

describe('resolveProfileAttr — значение data-profile', () => {
  it("default → null (атрибут удаляется, палитра базовой темы)", () => {
    expect(resolveProfileAttr('default')).toBeNull();
  });

  it('профили → собственное имя', () => {
    expect(resolveProfileAttr('graphite')).toBe('graphite');
    expect(resolveProfileAttr('forest')).toBe('forest');
    expect(resolveProfileAttr('ocean')).toBe('ocean');
  });
});
// ============================================================
// [END: Unit-тесты цветовых профилей]
// ============================================================
