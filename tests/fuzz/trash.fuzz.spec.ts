// ============================================================
// [START: Fuzz-тесты чистой логики корзины (v1.37.0)]
// Property-based инварианты src/lib/trash.ts: окно хранения
// положительно для всех значений настройки (кроме «безвозвратно»),
// момент чистки — deletedAt + окно (round-trip), остаток дней
// никогда не отрицателен и монотонен по deletedAt, восстановимое
// имя не конфликтует с занятыми и не ломает исходное имя.
// ============================================================
import fc from 'fast-check';
import { describe, it } from 'vitest';
import {
  DAY_MS,
  trashDaysLeft,
  trashExpiry,
  trashRetentionMs,
  uniqueRestoredName,
} from '../../src/lib/trash';
import { DEFAULT_TRASH_RETENTION, TRASH_RETENTIONS, type TrashRetention } from '../../src/types';

/** Произвольное значение настройки срока хранения. */
const arbitraryRetention = fc.constantFrom(...TRASH_RETENTIONS);

/** Произвольный корректный ISO-момент (без экзотики календаря). */
const arbitraryIso = fc
  .date({ min: new Date('2000-01-01'), max: new Date('2100-01-01') })
  .map((d) => d.toISOString());

/** Значения настройки с окном хранения (все, кроме «безвозвратно»). */
const NON_OFF_RETENTIONS: readonly TrashRetention[] = ['7d', '14d', '30d', '6m', '12m'];

/** Произвольное имя доски/папки (печатаемое, непустое). */
const arbitraryName = fc.string({ minLength: 1, maxLength: 24 }).filter((s) => s.trim() !== '');

/** Произвольный набор занятых имён. */
const arbitraryTaken = fc.array(arbitraryName, { maxLength: 8 });

describe('Fuzz: окна и моменты чистки корзины', () => {
  it('окно положительно для всех сроков, кроме «безвозвратно» (null)', () => {
    fc.assert(
      fc.property(arbitraryRetention, (retention) => {
        const windowMs = trashRetentionMs(retention);
        if (retention === 'off') return windowMs === null;
        return typeof windowMs === 'number' && windowMs > 0 && Number.isFinite(windowMs);
      }),
    );
  });

  it('round-trip: expiry − deletedAt = окно хранения', () => {
    fc.assert(
      fc.property(arbitraryRetention, arbitraryIso, (retention, deletedAt) => {
        const expiry = trashExpiry(deletedAt, retention);
        const windowMs = trashRetentionMs(retention);
        if (windowMs === null) return expiry === null;
        return expiry !== null && Date.parse(expiry) - Date.parse(deletedAt) === windowMs;
      }),
    );
  });

  it('момент чистки позже момента удаления (для не-«off»)', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...(TRASH_RETENTIONS.filter((r) => r !== 'off') as TrashRetention[])),
        arbitraryIso,
        (retention, deletedAt) => {
          const expiry = trashExpiry(deletedAt, retention);
          return expiry !== null && Date.parse(expiry) > Date.parse(deletedAt);
        },
      ),
    );
  });
});

describe('Fuzz: остаток дней', () => {
  it('null ⇔ «безвозвратно» либо истёк; иначе — положительное целое', () => {
    fc.assert(
      fc.property(
        arbitraryRetention,
        arbitraryIso,
        fc.integer({ min: 0, max: 400 * 24 * 3_600_000 }),
        (retention, deletedAt, nowOffset) => {
          // «сейчас» гуляет вокруг момента удаления [0; +400 дней]
          const now = Date.parse(deletedAt) + nowOffset;
          const left = trashDaysLeft(deletedAt, retention, now);
          const expiry = trashExpiry(deletedAt, retention);
          if (expiry === null || Date.parse(expiry) <= now) {
            return left === null;
          }
          return (
            left !== null &&
            Number.isInteger(left) &&
            left >= 1 &&
            left === Math.ceil((Date.parse(expiry) - now) / DAY_MS)
          );
        },
      ),
    );
  });

  it('монотонность: позже удалили — не меньше дней осталось', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...NON_OFF_RETENTIONS),
        arbitraryIso,
        fc.integer({ min: 0, max: 6 * 24 * 3_600_000 }),
        (retention, base, nowOffset) => {
          const now = Date.parse(base) + nowOffset;
          const earlier = new Date(Date.parse(base) - 3 * DAY_MS).toISOString();
          const later = new Date(Date.parse(base) + 3 * DAY_MS).toISOString();
          const leftEarlier = trashDaysLeft(earlier, retention, now);
          const leftLater = trashDaysLeft(later, retention, now);
          if (leftEarlier === null || leftLater === null) return true; // одна из пар истекла
          return leftLater >= leftEarlier;
        },
      ),
    );
  });

  it('дефолт настройки — 30 дней (не «безвозвратно»)', () => {
    fc.assert(
      fc.property(fc.constant(true), () => {
        return (
          DEFAULT_TRASH_RETENTION === '30d' && trashRetentionMs(DEFAULT_TRASH_RETENTION) !== null
        );
      }),
    );
  });
});

describe('Fuzz: имя при восстановлении', () => {
  it('результат никогда не занят (без учёта регистра)', () => {
    fc.assert(
      fc.property(arbitraryName, arbitraryTaken, (name, taken) => {
        const result = uniqueRestoredName(name, taken);
        return !taken.some((value) => value.toLowerCase() === result.toLowerCase());
      }),
    );
  });

  it('результат — исходное имя либо «имя (N)» с N ≥ 2', () => {
    fc.assert(
      fc.property(arbitraryName, arbitraryTaken, (name, taken) => {
        const result = uniqueRestoredName(name, taken);
        if (result === name) return true;
        const match = result.match(/^(.*) \((\d+)\)$/);
        if (match === null) return false;
        return match[1] === name && Number.parseInt(match[2], 10) >= 2;
      }),
    );
  });

  it('идемпотентность: свободное имя результат не меняет', () => {
    fc.assert(
      fc.property(arbitraryName, arbitraryTaken, (name, taken) => {
        const first = uniqueRestoredName(name, taken);
        // «Восстановили, потом снова удалили и восстановили» — вокруг
        // теперь живёт первый результат; новое имя не конфликтует
        const second = uniqueRestoredName(first, taken);
        return second === first || !taken.some((v) => v.toLowerCase() === second.toLowerCase());
      }),
    );
  });
});
// ============================================================
// [END: Fuzz-тесты чистой логики корзины]
// ============================================================
