// ============================================================
// [START: Unit-тесты хелперов код-блоков Markdown (v1.36.0)]
// Чистые функции из src/components/Markdown.tsx: сборка текста
// из React-узлов <pre> (reactNodeAsText) и метка языка фенса из
// className <code> (extractCodeLanguage). Тесты работают без
// DOM: элементы создаются createElement и разбираются напрямую.
// ============================================================
import { createElement, type ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { extractCodeLanguage, reactNodeAsText } from '../../src/components/Markdown';

/** <code className=…>…</code> — как его рендерит react-markdown внутри <pre>. */
function codeElement(className: string | undefined, ...children: ReactNode[]) {
  return createElement('code', className === undefined ? {} : { className }, ...children);
}

describe('reactNodeAsText — текст из дерева React-узлов', () => {
  it('строка и число — как есть', () => {
    expect(reactNodeAsText('Some Text')).toBe('Some Text');
    expect(reactNodeAsText(42)).toBe('42');
  });

  it('null/undefined/boolean — пустая строка (не «null»)', () => {
    expect(reactNodeAsText(null)).toBe('');
    expect(reactNodeAsText(undefined)).toBe('');
    expect(reactNodeAsText(true)).toBe('');
    expect(reactNodeAsText(false)).toBe('');
  });

  it('элемент — рекурсивно по children', () => {
    const node = codeElement('language-jsx', 'export const App = () => {\n\treturn 1;\n}');
    expect(reactNodeAsText(node)).toBe('export const App = () => {\n\treturn 1;\n}');
  });

  it('массив узлов склеивается в порядке следования', () => {
    const node = [codeElement(undefined, 'первый\n'), 'второй', codeElement(undefined, '\nтретий')];
    expect(reactNodeAsText(node)).toBe('первый\nвторой\nтретий');
  });

  it('вложенные элементы с массивами children', () => {
    const inner = createElement('span', {}, ['a', createElement('b', {}, 'b')]);
    expect(reactNodeAsText(createElement('code', {}, inner))).toBe('ab');
  });

  it('многострочный код с табуляцией проходит без изменений', () => {
    const code = 'line1\n\tindented\nline3';
    expect(reactNodeAsText(codeElement(undefined, code))).toBe(code);
  });

  it('пустой элемент — пустая строка', () => {
    expect(reactNodeAsText(codeElement(undefined))).toBe('');
  });
});

describe('extractCodeLanguage — метка языка фенса', () => {
  it('language-jsx → jsx', () => {
    expect(extractCodeLanguage(codeElement('language-jsx', 'x'))).toBe('jsx');
  });

  it('произвольные метки пользователя: JavaScript, ts, md, c++', () => {
    expect(extractCodeLanguage(codeElement('language-JavaScript', 'x'))).toBe('JavaScript');
    expect(extractCodeLanguage(codeElement('language-ts', 'x'))).toBe('ts');
    expect(extractCodeLanguage(codeElement('language-c++', 'x'))).toBe('c++');
  });

  it('блок без метки (пустой className / без className) — пустая строка', () => {
    expect(extractCodeLanguage(codeElement('', 'x'))).toBe('');
    expect(extractCodeLanguage(codeElement(undefined, 'x'))).toBe('');
  });

  it('язык в массиве children (pre получает массив) — читается из первого элемента', () => {
    expect(extractCodeLanguage([codeElement('language-json', '{}')])).toBe('json');
  });

  it('не-элемент (строка) — пустая строка', () => {
    expect(extractCodeLanguage('plain')).toBe('');
  });

  it('прочие классы без префикса language- не читаются как язык', () => {
    expect(extractCodeLanguage(codeElement('highlight mono', 'x'))).toBe('');
  });
});
// ============================================================
// [END: Unit-тесты хелперов код-блоков Markdown]
// ============================================================
