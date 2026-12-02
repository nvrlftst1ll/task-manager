// ============================================================
// [START: Fuzz-тесты валидации форм]
// Property-based тесты нормализаторов и валидаторов из
// src/lib/validation.ts. Свойства: лимиты длины, дедупликация
// без учёта регистра, no-throw на произвольных (в т. ч.
// некорректных) входах и канонический fallback цветов столбцов.
// ============================================================
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  MAX_TAG_LENGTH,
  normalizeColumnColor,
  normalizeTags,
  validateTaskForm,
  type TaskFormValues,
} from '../../src/lib/validation';
import type { Priority } from '../../src/types';

/** Произвольный элемент списка тегов — любой тип, как из внешнего API. */
const arbitraryTagEntry = fc.oneof(
  fc.string({ minLength: 0, maxLength: 48 }),
  fc.integer(),
  fc.double(),
  fc.boolean(),
  fc.constant(null),
  fc.constant(undefined),
  fc.record({ tag: fc.string() }),
);

/**
 * Произвольные значения формы: приоритет намеренно может быть
 * некорректным («urgent», '') — валидатор обязан вернуть ошибку
 * поля, а не уронить форму.
 */
const arbitraryForm = fc
  .record({
    title: fc.string({ minLength: 0, maxLength: 300 }),
    description: fc.string({ minLength: 0, maxLength: 3000 }),
    deadline: fc.oneof(fc.constant(''), fc.string({ maxLength: 32 })),
    priority: fc.constantFrom('low', 'medium', 'high', 'urgent', ''),
    tags: fc.array(fc.string({ minLength: 0, maxLength: 48 }), { maxLength: 20 }),
    columnId: fc.string({ maxLength: 64 }),
  })
  .map(
    (values): TaskFormValues => ({
      title: values.title,
      description: values.description,
      deadline: values.deadline,
      priority: values.priority as Priority,
      tags: values.tags,
      columnId: values.columnId,
    }),
  );

describe('Fuzz: validation', () => {
  it('инвариант: normalizeTags не добавляет теги и держит лимит длины', () => {
    fc.assert(
      fc.property(fc.array(arbitraryTagEntry, { maxLength: 100 }), (tags) => {
        const normalized = normalizeTags(tags);
        expect(normalized.length).toBeLessThanOrEqual(tags.length);
        for (const tag of normalized) {
          expect(tag.length).toBeGreaterThanOrEqual(1);
          expect(tag.length).toBeLessThanOrEqual(MAX_TAG_LENGTH);
          expect(tag).toBe(tag.trim());
        }
      }),
    );
  });

  it('инвариант: normalizeTags дедуплицирует без учёта регистра', () => {
    fc.assert(
      fc.property(
        fc.array(fc.string({ minLength: 1, maxLength: 24 }), { maxLength: 30 }),
        (tags) => {
          const normalized = normalizeTags(tags);
          const lowered = normalized.map((tag) => tag.toLowerCase());
          expect(new Set(lowered).size).toBe(lowered.length);
        },
      ),
    );
  });

  it('no-throw: валидация формы не падает на произвольных значениях', () => {
    fc.assert(
      fc.property(arbitraryForm, (values) => {
        expect(() => validateTaskForm(values)).not.toThrow();
      }),
    );
  });

  it('инвариант: цвет столбца всегда сводится к пресету или каноническому hex', () => {
    fc.assert(
      fc.property(
        fc.oneof(fc.string({ maxLength: 32 }), fc.integer(), fc.constant(null), fc.record({})),
        (value) => {
          const color = normalizeColumnColor(value);
          if (color.startsWith('#')) {
            expect(color).toMatch(/^#[0-9a-f]{6}$/);
          } else {
            // Именованный пресет — непустое слово без решётки
            expect(color).toMatch(/^[a-z]+$/);
          }
        },
      ),
    );
  });
});
// ============================================================
// [END: Fuzz-тесты валидации форм]
// ============================================================
