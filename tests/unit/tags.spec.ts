// ============================================================
// [START: Unit-тесты чистой логики цветов тегов]
// pickDefaultTagColor: детерминизм (один тег — один цвет в любой
// сессии/окне), распределение разных тегов по палитре, корректность
// пустой строки; TAG_COLORS: состав и уникальность; resolveTagColor:
// приоритет явного override'а над дефолтом.
// ============================================================
import { describe, expect, it } from 'vitest';
import { pickDefaultTagColor, resolveTagColor, TAG_COLORS } from '../../src/lib/tags';
import type { TagColor } from '../../src/types';

describe('TAG_COLORS — палитра тегов', () => {
  it('ровно 8 уникальных цветов', () => {
    expect(TAG_COLORS).toHaveLength(8);
    expect(new Set(TAG_COLORS).size).toBe(8);
  });

  it('включает все 5 цветов столбцов + 3 расширения', () => {
    for (const columnColor of ['emerald', 'amber', 'rose', 'teal', 'slate'] as const) {
      expect(TAG_COLORS).toContain(columnColor);
    }
    for (const extra of ['orange', 'purple', 'pink'] as const) {
      expect(TAG_COLORS).toContain(extra);
    }
  });

  it('синие/индиго оттенки в палитре запрещены', () => {
    const forbidden = ['blue', 'indigo', 'sky', 'cyan'] as const;
    for (const color of forbidden) {
      expect(TAG_COLORS).not.toContain(color);
    }
  });
});

describe('pickDefaultTagColor — детерминированный дефолт', () => {
  it('один и тот же тег всегда даёт один и тот же цвет', () => {
    const tags = ['работа', 'дом', 'a', '', 'zzz', 'Тег с пробелами', '🎉'];
    for (const tag of tags) {
      const first = pickDefaultTagColor(tag);
      for (let i = 0; i < 5; i += 1) {
        expect(pickDefaultTagColor(tag)).toBe(first);
      }
    }
  });

  it('пустая строка допустима и даёт цвет из палитры', () => {
    const color = pickDefaultTagColor('');
    expect(TAG_COLORS).toContain(color);
  });

  it('результат всегда входит в палитру', () => {
    for (let i = 0; i < 100; i += 1) {
      expect(TAG_COLORS).toContain(pickDefaultTagColor(`тег №${i}`));
      expect(TAG_COLORS).toContain(pickDefaultTagColor(`tag-${i}`));
    }
  });

  it('разные теги равномерно покрывают всю палитру (8/8)', () => {
    const seen = new Set<TagColor>();
    for (let i = 0; i < 500; i += 1) {
      seen.add(pickDefaultTagColor(`tag-${i}`));
    }
    expect(seen.size).toBe(TAG_COLORS.length);
  });

  it('однобуквенные соседние теги дают разные цвета', () => {
    // полином 31 перемешивает даже близкие строки — иначе все теги
    // «a»/«b»/«c» сидели бы в одном цвете
    const colors = ['a', 'b', 'c', 'd', 'e'].map((tag) => pickDefaultTagColor(tag));
    expect(new Set(colors).size).toBeGreaterThan(1);
  });
});

describe('resolveTagColor — итоговый цвет чипа', () => {
  it('явный override бьёт дефолт', () => {
    const overrides: Record<string, TagColor> = { работа: 'purple' };
    expect(resolveTagColor('работа', overrides)).toBe('purple');
  });

  it('без override — детерминированный дефолт', () => {
    const overrides: Record<string, TagColor> = { работа: 'purple' };
    expect(resolveTagColor('дом', overrides)).toBe(pickDefaultTagColor('дом'));
    expect(resolveTagColor('дом', {})).toBe(pickDefaultTagColor('дом'));
  });

  it('override одного тега не влияет на другие', () => {
    const overrides: Record<string, TagColor> = { работа: 'orange' };
    expect(resolveTagColor('работа', overrides)).toBe('orange');
    expect(resolveTagColor('работа2', overrides)).toBe(pickDefaultTagColor('работа2'));
  });
});
// ============================================================
// [END: Unit-тесты чистой логики цветов тегов]
// ============================================================
