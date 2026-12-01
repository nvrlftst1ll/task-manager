// ============================================================
// [START: Unit-тесты видимости плавающей кнопки (FAB)]
// Чистая функция src/lib/fab.ts: кнопка видна только на доске
// вошедшего профиля — не в настройках, не во время онбординга,
// не при загрузке задач и не на экране входа.
// ============================================================
import { describe, expect, it } from 'vitest';
import { isFabVisible } from '../../src/lib/fab';

/** Базовое состояние: профиль вошёл, доска готова, загрузки нет. */
const BOARD = { settingsOpen: false, onboarded: true, loading: false, hasProfile: true } as const;

describe('isFabVisible', () => {
  it('на готовой доске после онбординга кнопка видна', () => {
    expect(isFabVisible(BOARD)).toBe(true);
  });

  it('видна и на пустой доске: число задач не входит в условия', () => {
    // Пустое состояние — тот же набор флагов, кнопка остаётся
    expect(isFabVisible(BOARD)).toBe(true);
  });

  it('скрыта на экране настроек', () => {
    expect(isFabVisible({ ...BOARD, settingsOpen: true })).toBe(false);
  });

  it('скрыта, пока онбординг профиля не пройден (в т. ч. до загрузки)', () => {
    expect(isFabVisible({ ...BOARD, onboarded: false })).toBe(false);
  });

  it('скрыта во время загрузки задач', () => {
    expect(isFabVisible({ ...BOARD, loading: true })).toBe(false);
  });

  it('скрыта без активного профиля (экран входа)', () => {
    expect(isFabVisible({ ...BOARD, hasProfile: false })).toBe(false);
  });

  it('скрыта без профиля, даже если остальные флаги «зелёные»', () => {
    expect(
      isFabVisible({ settingsOpen: false, onboarded: true, loading: false, hasProfile: false }),
    ).toBe(false);
  });

  it('скрыта при любом сочетании из нескольких причин', () => {
    expect(
      isFabVisible({ settingsOpen: true, onboarded: false, loading: true, hasProfile: true }),
    ).toBe(false);
    expect(
      isFabVisible({ settingsOpen: true, onboarded: true, loading: true, hasProfile: true }),
    ).toBe(false);
    expect(
      isFabVisible({ settingsOpen: false, onboarded: false, loading: true, hasProfile: true }),
    ).toBe(false);
    expect(
      isFabVisible({ settingsOpen: true, onboarded: false, loading: false, hasProfile: false }),
    ).toBe(false);
  });
});
// ============================================================
// [END: Unit-тесты видимости плавающей кнопки (FAB)]
// ============================================================
