// ============================================================
// [START: Unit-тесты чистой логики корзины (src/lib/trash.ts)]
// Сроки хранения (окна в мс), моменты автоматической чистки,
// остаток дней (с инжектом «сейчас») и подбор имени при
// восстановлении (суффикс « (2)» против живых имён).
// ============================================================
import { describe, expect, it } from 'vitest';
import {
  DAY_MS,
  MONTH_MS,
  pluralizeDays,
  trashDaysLeft,
  trashExpiry,
  trashRetentionMs,
  uniqueRestoredName,
} from '../../src/lib/trash';
import { TRASH_RETENTIONS } from '../../src/types';

describe('trashRetentionMs — окна хранения', () => {
  it("'off' — безвозвратно: окна нет (null)", () => {
    expect(trashRetentionMs('off')).toBeNull();
  });

  it('дневные окна: 7/14/30 дней', () => {
    expect(trashRetentionMs('7d')).toBe(7 * DAY_MS);
    expect(trashRetentionMs('14d')).toBe(14 * DAY_MS);
    expect(trashRetentionMs('30d')).toBe(30 * DAY_MS);
  });

  it('месячные окна: 30-дневный месяц (6m/12m)', () => {
    expect(trashRetentionMs('6m')).toBe(6 * MONTH_MS);
    expect(trashRetentionMs('12m')).toBe(12 * MONTH_MS);
    expect(MONTH_MS).toBe(30 * DAY_MS);
  });

  it('все значения настройки дают окно либо null (полный перебор)', () => {
    for (const retention of TRASH_RETENTIONS) {
      const windowMs = trashRetentionMs(retention);
      if (retention === 'off') expect(windowMs).toBeNull();
      else expect(typeof windowMs === 'number' && windowMs > 0).toBe(true);
    }
  });
});

describe('trashExpiry — момент автоматической чистки', () => {
  const deletedAt = '2027-01-01T00:00:00.000Z';

  it('deletedAt + окно хранения', () => {
    expect(trashExpiry(deletedAt, '7d')).toBe('2027-01-08T00:00:00.000Z');
    expect(trashExpiry(deletedAt, '30d')).toBe('2027-01-31T00:00:00.000Z');
    expect(trashExpiry(deletedAt, '12m')).toBe('2027-12-27T00:00:00.000Z'); // 360 дней
  });

  it("'off' — срока нет", () => {
    expect(trashExpiry(deletedAt, 'off')).toBeNull();
  });
});

describe('trashDaysLeft — остаток дней (с инжектом «сейчас»)', () => {
  const deletedAt = '2027-01-01T00:00:00.000Z';
  // expiredAt (30d) = 2027-01-31T00:00:00.000Z
  const expiryMs = Date.parse('2027-01-31T00:00:00.000Z');

  it('ровно сутки до чистки — «осталось 1» (округление вверх)', () => {
    expect(trashDaysLeft(deletedAt, '30d', expiryMs - DAY_MS)).toBe(1);
  });

  it('25 часов до чистки — «осталось 2» (ceil до целых дней)', () => {
    expect(trashDaysLeft(deletedAt, '30d', expiryMs - 25 * 3_600_000)).toBe(2);
  });

  it('29 суток с небольшим — «осталось 30»', () => {
    expect(trashDaysLeft(deletedAt, '30d', expiryMs - 29 * DAY_MS - 1000)).toBe(30);
  });

  it('истёкшие и «безвозвратно» — null', () => {
    expect(trashDaysLeft(deletedAt, '30d', expiryMs)).toBeNull();
    expect(trashDaysLeft(deletedAt, '30d', expiryMs + DAY_MS)).toBeNull();
    expect(trashDaysLeft(deletedAt, 'off', expiryMs - 1000)).toBeNull();
  });

  it('остаток всегда положителен для неистёкших (полный перебор)', () => {
    for (const retention of TRASH_RETENTIONS) {
      const now = Date.now();
      const left = trashDaysLeft(new Date(now - 1000).toISOString(), retention, now);
      if (retention === 'off') expect(left).toBeNull();
      else expect(left).toBeGreaterThanOrEqual(1);
    }
  });
});

describe('uniqueRestoredName — имя при восстановлении', () => {
  it('свободное имя возвращается как есть', () => {
    expect(uniqueRestoredName('Релиз', ['Спринт', 'Бэклог'])).toBe('Релиз');
    expect(uniqueRestoredName('Релиз', [])).toBe('Релиз');
  });

  it('конфликт — суффикс « (2)»', () => {
    expect(uniqueRestoredName('Релиз', ['Релиз'])).toBe('Релиз (2)');
  });

  it('сравнение без учёта регистра', () => {
    expect(uniqueRestoredName('релиз', ['РЕЛИЗ'])).toBe('релиз (2)');
  });

  it('« (2)» занят — берётся « (3)»', () => {
    expect(uniqueRestoredName('Релиз', ['Релиз', 'Релиз (2)'])).toBe('Релиз (3)');
    expect(uniqueRestoredName('Релиз', ['Релиз', 'Релиз (2)', 'Релиз (3)'])).toBe('Релиз (4)');
  });

  it('чужие имена не мешают', () => {
    expect(uniqueRestoredName('Релиз', ['Спринт (2)', 'Бэклог (3)'])).toBe('Релиз');
  });

  it('результат никогда не совпадает с занятыми (без учёта регистра)', () => {
    const taken = ['Релиз', 'РЕЛИЗ (2)', 'релиз (3)'];
    expect(uniqueRestoredName('Релиз', taken)).toBe('Релиз (4)');
  });
});

describe('pluralizeDays — формы слова «день»', () => {
  it('русские формы: 1 день, 2 дня, 5 дней, 11 дней, 21 день', () => {
    expect(pluralizeDays(1, 'ru')).toBe('день');
    expect(pluralizeDays(2, 'ru')).toBe('дня');
    expect(pluralizeDays(4, 'ru')).toBe('дня');
    expect(pluralizeDays(5, 'ru')).toBe('дней');
    expect(pluralizeDays(11, 'ru')).toBe('дней');
    expect(pluralizeDays(14, 'ru')).toBe('дней');
    expect(pluralizeDays(21, 'ru')).toBe('день');
    expect(pluralizeDays(22, 'ru')).toBe('дня');
    expect(pluralizeDays(25, 'ru')).toBe('дней');
  });

  it('английские формы: 1 day, 2 days', () => {
    expect(pluralizeDays(1, 'en')).toBe('day');
    expect(pluralizeDays(2, 'en')).toBe('days');
    expect(pluralizeDays(30, 'en')).toBe('days');
  });

  it('по умолчанию — русский', () => {
    expect(pluralizeDays(3)).toBe('дня');
  });
});
// ============================================================
// [END: Unit-тесты чистой логики корзины]
// ============================================================
