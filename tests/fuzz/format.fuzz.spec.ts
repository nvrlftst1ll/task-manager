// ============================================================
// [START: Fuzz-тесты форматирования дат]
// Property-based тесты из src/lib/format.ts (карточки и детали
// задач). Свойства: round-trip ISO → локальный ввод → тот же
// момент времени, no-throw на валидных датах для обоих языков.
// ============================================================
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  formatDateLong,
  formatDeadlineFull,
  formatDeadlineShort,
  isoToLocalInput,
} from '../../src/lib/format';

/** Валидный момент времени (дедлайн из datetime-local). */
const arbitraryDate = fc.date({
  min: new Date('2000-01-01T00:00:00Z'),
  max: new Date('2100-01-01T00:00:00Z'),
});

/** Дедлайн с точностью до минут — как из <input type="datetime-local">. */
const arbitraryMinuteDate = arbitraryDate.map(
  (date) => new Date(Math.floor(date.getTime() / 60000) * 60000),
);

/** Оба языка интерфейса. */
const arbitraryLanguage = fc.constantFrom<'ru' | 'en'>('ru', 'en');

describe('Fuzz: format', () => {
  it('round-trip: ISO (точность до минут) → локальный ввод → тот же момент (мс)', () => {
    fc.assert(
      fc.property(arbitraryMinuteDate, (date) => {
        const iso = date.toISOString();
        const localInput = isoToLocalInput(iso);
        // Локальное представление парсится как локальное время
        expect(new Date(localInput).getTime()).toBe(new Date(iso).getTime());
      }),
    );
  });

  it('инвариант: datetime-local обрезает секунды/мс без сдвига более минуты', () => {
    fc.assert(
      fc.property(arbitraryDate, (date) => {
        const original = date.getTime();
        const roundTrip = new Date(isoToLocalInput(date.toISOString())).getTime();
        expect(roundTrip).toBeLessThanOrEqual(original);
        expect(original - roundTrip).toBeLessThan(60000);
      }),
    );
  });

  it('инвариант: локальный ввод имеет формат datetime-local', () => {
    fc.assert(
      fc.property(arbitraryDate, (date) => {
        expect(isoToLocalInput(date.toISOString())).toMatch(
          /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/,
        );
      }),
    );
  });

  it('no-throw: все формatters не падают на валидных датах в обоих языках', () => {
    fc.assert(
      fc.property(arbitraryDate, arbitraryLanguage, (date, language) => {
        const iso = date.toISOString();
        expect(() => {
          formatDeadlineShort(iso, language);
          formatDeadlineFull(iso, language);
          formatDateLong(iso, language);
        }).not.toThrow();
      }),
    );
  });

  it('инвариант: null/мусор дедлайна даёт пустую строку ввода', () => {
    // Мусор фильтруем от случайно валидных дат (например, «2026»)
    const nonDate = fc
      .string({ minLength: 0, maxLength: 24 })
      .filter((value) => value.length === 0 || Number.isNaN(new Date(value).getTime()));
    fc.assert(
      fc.property(fc.oneof(fc.constant(null), nonDate), (value) => {
        expect(isoToLocalInput(value)).toBe('');
      }),
    );
  });
});
// ============================================================
// [END: Fuzz-тесты форматирования дат]
// ============================================================
