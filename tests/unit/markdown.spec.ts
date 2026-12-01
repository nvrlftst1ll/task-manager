// ============================================================
// [START: Unit-тесты конвертации Markdown в чистый текст]
// Чистая функция src/lib/markdown.ts: снятие разметки для
// однострочного сниппета описания в карточке задачи.
// ============================================================
import { describe, expect, it } from 'vitest';
import { markdownToPlain } from '../../src/lib/markdown';

describe('markdownToPlain', () => {
  it('чистый текст проходит без изменений', () => {
    expect(markdownToPlain('Просто описание без разметки')).toBe('Просто описание без разметки');
  });

  it('снимает жирный и курсив (звёздочки и подчёркивания)', () => {
    expect(markdownToPlain('**жирный** и *курсив*')).toBe('жирный и курсив');
    expect(markdownToPlain('__жирный__ и _курсив_')).toBe('жирный и курсив');
    expect(markdownToPlain('***всё сразу***')).toBe('всё сразу');
  });

  it('не трогает подчёркивания внутри слов (snake_case)', () => {
    expect(markdownToPlain('поле my_var_name не менять')).toBe('поле my_var_name не менять');
  });

  it('инлайн-код оставляет содержимым', () => {
    expect(markdownToPlain('запусти `npm run build` локально')).toBe(
      'запусти npm run build локально',
    );
  });

  it('ссылку заменяет на текст', () => {
    expect(markdownToPlain('см. [документацию](https://example.com/docs)')).toBe(
      'см. документацию',
    );
  });

  it('картинку заменяет на alt', () => {
    expect(markdownToPlain('![Логотип](https://example.com/logo.png)')).toBe('Логотип');
  });

  it('убирает решётки заголовков', () => {
    expect(markdownToPlain('# Заголовок\n## Подзаголовок\n### Мелкий')).toBe(
      'Заголовок\nПодзаголовок\nМелкий',
    );
  });

  it('убирает маркеры списков', () => {
    expect(markdownToPlain('- первый\n* второй\n+ третий\n1. четвёртый\n2) пятый')).toBe(
      'первый\nвторой\nтретий\nчетвёртый\nпятый',
    );
  });

  it('опускает чек-лист-маркеры (без замены на символы)', () => {
    expect(markdownToPlain('- [ ] купить кофе\n- [x] закрыть тикет\n- [X] третий')).toBe(
      'купить кофе\nзакрыть тикет\nтретий',
    );
  });

  it('таблицу превращает в текст: разделитель убран, трубы — пробелы', () => {
    const table = '| Столбец | Значение |\n| --- | --- |\n| Приоритет | Высокий |';
    expect(markdownToPlain(table)).toBe('Столбец Значение\nПриоритет Высокий');
  });

  it('убирает цитаты и горизонтальные линии', () => {
    expect(markdownToPlain('> Цитата\n---\n> Ещё цитата')).toBe('Цитата\nЕщё цитата');
    expect(markdownToPlain('***\n___')).toBe('');
  });

  it('снимает зачёркивание GFM', () => {
    expect(markdownToPlain('~~старая цена~~ 100')).toBe('старая цена 100');
  });

  it('автоссылку в угловых скобках разворачивает в адрес', () => {
    expect(markdownToPlain('см. <https://example.com>')).toBe('см. https://example.com');
  });

  it('содержимое блока кода остаётся как есть, маркеры ``` убираются', () => {
    expect(markdownToPlain('```js\nconst x = 1;\nconsole.log(x);\n```')).toBe(
      'const x = 1;\nconsole.log(x);',
    );
  });

  it('схлопывает лишние переводы строк', () => {
    expect(markdownToPlain('первая\n\n\n\n\nвторая')).toBe('первая\n\nвторая');
  });

  it('пустая строка и одни пробелы дают пустой результат', () => {
    expect(markdownToPlain('')).toBe('');
    expect(markdownToPlain('   \n \n\t')).toBe('');
  });

  it('реалистичное описание со смешанной разметкой', () => {
    const description = [
      '# Релиз 1.2',
      '',
      'Нужно **проверить** сборку и `npm run dist`.',
      '',
      '- [ ] обновить версию',
      '- [x] прогнать тесты',
      '',
      '> дедлайн: [пятница](https://example.com/cal)',
      '',
      '![Схема](https://example.com/scheme.png)',
    ].join('\n');

    const expected = [
      'Релиз 1.2',
      '',
      'Нужно проверить сборку и npm run dist.',
      '',
      'обновить версию',
      'прогнать тесты',
      '',
      'дедлайн: пятница',
      '',
      'Схема',
    ].join('\n');

    expect(markdownToPlain(description)).toBe(expected);
  });

  it('не меняет входную строку (иммутабельность)', () => {
    const source = '# Заголовок\n\n- [x] **готово** и `код` со [ссылкой](https://example.com)';
    const snapshot = String(source);

    const result = markdownToPlain(source);

    expect(source).toBe(snapshot);
    expect(source).toBe(
      '# Заголовок\n\n- [x] **готово** и `код` со [ссылкой](https://example.com)',
    );
    // результат — новая строка, а не возвращённый вход
    expect(result).not.toBe(source);
  });
});
// ============================================================
// [END: Unit-тесты конвертации Markdown в чистый текст]
// ============================================================
