// ============================================================
// [START: Fuzz-тесты черновика незакрытой формы (v1.34.0)]
// Property-based тесты из src/lib/draftTask.ts: инварианты
// сборки значений, гарантированно проходящих серверную
// валидацию (assertTaskInput): название непустое и в лимите,
// тегов не больше MAX_TAGS_COUNT, дедлайн либо пуст, либо
// парсится; детект контента согласован с полями; добавление
// тега идемпотентно.
// ============================================================
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  draftDeadline,
  draftTitle,
  hasDraftContent,
  toDraftValues,
  withDraftTag,
} from '../../src/lib/draftTask';
import { MAX_TAGS_COUNT, MAX_TITLE_LENGTH, type TaskFormValues } from '../../src/lib/validation';

/** Произвольный текст поля (печатаемые символы, пустые строки). */
const arbitraryText = fc.oneof(
  fc.constant(''),
  fc.string({ minLength: 1, maxLength: 30 }).filter((s) => s.trim() !== ''),
  fc.string({ minLength: 0, maxLength: 12 }),
);

/** Валидное значение datetime-local. */
const arbitraryDeadline = fc.oneof(
  fc.constant(''),
  fc
    .date({ min: new Date('2000-01-01'), max: new Date('2100-01-01') })
    .map((d) => d.toISOString().slice(0, 16)),
);

/** Список тегов в пределах серверного лимита. */
const arbitraryTags = fc.array(
  fc.string({ minLength: 1, maxLength: 10 }).filter((s) => s.trim() !== ''),
  { maxLength: MAX_TAGS_COUNT },
);

/** Полные значения формы. */
const arbitraryValues = fc.record({
  title: arbitraryText,
  description: arbitraryText,
  deadline: arbitraryDeadline,
  tags: arbitraryTags,
}) as fc.Arbitrary<Pick<TaskFormValues, 'title' | 'description' | 'deadline' | 'tags'>>;

describe('draftTask — инварианты серверной валидации', () => {
  it('draftTitle всегда непустое и не длиннее серверного лимита', () => {
    fc.assert(
      fc.property(arbitraryText, fc.string({ minLength: 1, maxLength: 12 }), (title, fallback) => {
        const result = draftTitle(title, fallback);
        expect(result.length).toBeGreaterThan(0);
        expect(result.length).toBeLessThanOrEqual(Math.max(MAX_TITLE_LENGTH, fallback.length));
      }),
    );
  });

  it('withDraftTag никогда не превышает лимит и не теряет пользовательские теги', () => {
    fc.assert(
      fc.property(arbitraryTags, fc.string({ minLength: 1, maxLength: 10 }), (tags, draftTag) => {
        const result = withDraftTag(tags, draftTag);
        expect(result.length).toBeLessThanOrEqual(MAX_TAGS_COUNT);
        for (const tag of tags) {
          expect(result).toContain(tag);
        }
      }),
    );
  });

  it('withDraftTag идемпотентен: повторное добавление ничего не меняет', () => {
    fc.assert(
      fc.property(arbitraryTags, fc.string({ minLength: 1, maxLength: 10 }), (tags, draftTag) => {
        const once = withDraftTag(tags, draftTag);
        expect(withDraftTag(once, draftTag)).toEqual(once);
      }),
    );
  });

  it('draftDeadline: результат либо пуст, либо парсится Date.parse', () => {
    fc.assert(
      fc.property(
        fc.oneof(fc.constant(''), fc.string({ maxLength: 24 }), arbitraryDeadline),
        (deadline) => {
          const result = draftDeadline(deadline);
          if (result !== '') {
            expect(Number.isNaN(Date.parse(result))).toBe(false);
          }
        },
      ),
    );
  });

  it('toDraftValues: при наличии контента название непустое, теги в лимите, дедлайн валиден', () => {
    fc.assert(
      fc.property(arbitraryValues, (values) => {
        const result = toDraftValues(
          { ...values, priority: 'medium', columnId: 'todo' },
          'черновик',
          'Черновик',
        );
        if (hasDraftContent(values.title, values.description, 0)) {
          expect(result.title.length).toBeGreaterThan(0);
          expect(result.title.length).toBeLessThanOrEqual(
            Math.max(MAX_TITLE_LENGTH, 'Черновик'.length),
          );
        }
        expect(result.tags.length).toBeLessThanOrEqual(MAX_TAGS_COUNT);
        if (result.deadline !== '') {
          expect(Number.isNaN(Date.parse(result.deadline))).toBe(false);
        }
        // дедуп тегов: без дублей (case-insensitive)
        const lowers = result.tags.map((tag) => tag.toLowerCase());
        expect(new Set(lowers).size).toBe(lowers.length);
      }),
    );
  });

  it('hasDraftContent согласован с полями: пустые поля и без вложений — false', () => {
    fc.assert(
      fc.property(arbitraryText, arbitraryText, (title, description) => {
        const emptyBoth = title.trim() === '' && description.trim() === '';
        expect(hasDraftContent(title, description, 0)).toBe(!emptyBoth);
        // любое вложение — всегда контент
        expect(hasDraftContent(title, description, 1)).toBe(true);
      }),
    );
  });
});
// ============================================================
// [END: Fuzz-тесты черновика незакрытой формы]
// ============================================================
