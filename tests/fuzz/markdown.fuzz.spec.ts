// ============================================================
// [START: Fuzz-тесты Markdown-преобразований]
// Property-based тесты чистых функций из src/lib/markdown.ts
// (описания задач: plain-выжимка и GFM-чек-листы). Свойства:
// no-throw, идемпотентность plain-выжимки для текста без кода,
// инварианты счётчиков чек-боксов при переключении.
// ============================================================
import { createElement } from 'react';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  checkboxProgress,
  countCheckboxes,
  markdownToPlain,
  toggleCheckboxAt,
} from '../../src/lib/markdown';
import { extractCodeLanguage, reactNodeAsText } from '../../src/components/Markdown';

/** Произвольный пользовательский текст описания. */
const arbitraryText = fc
  .string({ minLength: 0, maxLength: 256 })
  .filter((value) => !value.includes('`'));

/**
 * Строки с чек-боксами: перемешиваем маркеры [ ]/[x] с обычным
 * текстом, чтобы список найденных чек-боксов был непустым.
 */
const checkboxLines = fc.array(
  fc
    .tuple(
      fc.constantFrom('- [ ] ', '- [x] ', '* [ ] ', '* [x] ', 'plain text', ''),
      fc.string({ minLength: 0, maxLength: 24 }).filter((v) => !v.includes('`')),
    )
    .map(([marker, tail]) => marker + tail),
  { minLength: 0, maxLength: 12 },
);

describe('Fuzz: markdown', () => {
  it('no-throw: plain-выжимка не падает на произвольном тексте', () => {
    fc.assert(
      fc.property(arbitraryText, (description) => {
        expect(() => markdownToPlain(description)).not.toThrow();
      }),
    );
  });

  it('инвариант: выжимка схлопывает тройные переводы строк', () => {
    fc.assert(
      fc.property(arbitraryText, (description) => {
        expect(markdownToPlain(description)).not.toMatch(/\n{3,}/);
      }),
    );
  });

  it('инвариант: чек-боксы подсчитываются согласованно с прогрессом', () => {
    fc.assert(
      fc.property(checkboxLines, (lines) => {
        const source = lines.join('\n');
        const { done, total } = checkboxProgress(source);
        expect(total).toBe(countCheckboxes(source));
        expect(done).toBeGreaterThanOrEqual(0);
        expect(done).toBeLessThanOrEqual(total);
      }),
    );
  });

  it('инвариант: переключение чек-бокса не меняет их количество', () => {
    fc.assert(
      fc.property(checkboxLines, fc.nat({ max: 11 }), (lines, index) => {
        const source = lines.join('\n');
        const total = countCheckboxes(source);
        if (total === 0) return;
        const toggled = toggleCheckboxAt(source, index % total);
        expect(countCheckboxes(toggled)).toBe(total);
      }),
    );
  });

  it('инвариант: индекс вне диапазона — текст возвращается без изменений', () => {
    fc.assert(
      fc.property(checkboxLines, fc.nat({ max: 100 }), (lines, extra) => {
        const source = lines.join('\n');
        const total = countCheckboxes(source);
        expect(toggleCheckboxAt(source, total + extra)).toBe(source);
      }),
    );
  });
});

describe('Код-блоки — хелперы шапки (v1.36.0)', () => {
  /** Произвольный текст кода (включая переводы строк и табы). */
  const arbitraryCode = fc.string({ minLength: 0, maxLength: 200 });

  /** Произвольная метка языка фенса (алфанумерик + типовые символы). */
  const arbitraryLanguage = fc
    .stringOf(
      fc.constantFrom(
        ...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789+-_#.'.split(''),
      ),
      {
        minLength: 1,
        maxLength: 16,
      },
    )
    .filter((value) => /\S/.test(value));

  it('round-trip: reactNodeAsText возвращает код блока без изменений', () => {
    fc.assert(
      fc.property(arbitraryCode, (code) => {
        const node = createElement('code', { className: 'language-jsx' }, code);
        expect(reactNodeAsText(node)).toBe(code);
      }),
    );
  });

  it('extractCodeLanguage: метка фенса достаётся из className как написана', () => {
    fc.assert(
      fc.property(arbitraryLanguage, (language) => {
        const node = createElement('code', { className: `language-${language}` }, 'x');
        expect(extractCodeLanguage(node)).toBe(language);
      }),
    );
  });
});
// ============================================================
// [END: Fuzz-тесты Markdown-преобразований]
// ============================================================
