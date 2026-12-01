// ============================================================
// [START: Unit-тесты конвертации Markdown в чистый текст]
// Чистая функция src/lib/markdown.ts: снятие разметки для
// однострочного сниппета описания в карточке задачи.
// ============================================================
import { describe, expect, it } from 'vitest';
import {
  checkboxProgress,
  countCheckboxes,
  markdownToPlain,
  toggleCheckboxAt,
} from '../../src/lib/markdown';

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
// ============================================================
// [START: Unit-тесты интерактивных чек-боксов чек-листов]
// Чистые функции src/lib/markdown.ts: подсчёт и переключение
// маркеров [ ]/[x] для интерактивных чек-листов в деталях
// задачи и значка прогресса в карточке.
// ============================================================
describe('toggleCheckboxAt', () => {
  it('включает первый чек-бокс (индекс 0)', () => {
    expect(toggleCheckboxAt('- [ ] первый\n- [ ] второй', 0)).toBe('- [x] первый\n- [ ] второй');
  });

  it('выключает первый чек-бокс', () => {
    expect(toggleCheckboxAt('- [x] первый\n- [ ] второй', 0)).toBe('- [ ] первый\n- [ ] второй');
  });

  it('переключает средний и последний чек-боксы, остальные не трогает', () => {
    const source = '- [ ] а\n- [ ] б\n- [ ] в';
    expect(toggleCheckboxAt(source, 1)).toBe('- [ ] а\n- [x] б\n- [ ] в');
    expect(toggleCheckboxAt(source, 2)).toBe('- [ ] а\n- [ ] б\n- [x] в');
  });

  it('переключает только запрошенный чек-бокс, соседние маркеры сохраняет', () => {
    const source = '- [x] готово\n- [ ] не готово\n- [x] тоже готово';
    expect(toggleCheckboxAt(source, 0)).toBe('- [ ] готово\n- [ ] не готово\n- [x] тоже готово');
  });

  it('счётчик учитывает только пункты списков: [ ] вне списка не считается', () => {
    const source = 'Текст с [ ] скобками\n\n- [ ] пункт';
    expect(toggleCheckboxAt(source, 0)).toBe('Текст с [ ] скобками\n\n- [x] пункт');
  });

  it('поддерживает разные маркеры списков: - / * / + / 1. / 1)', () => {
    const source = ['* [ ] звёздочка', '+ [ ] плюс', '1. [ ] номер'].join('\n');
    expect(toggleCheckboxAt(source, 1)).toBe('* [ ] звёздочка\n+ [x] плюс\n1. [ ] номер');
    expect(toggleCheckboxAt(source, 2)).toBe('* [ ] звёздочка\n+ [ ] плюс\n1. [x] номер');
  });

  it('вложенные списки: отступы до 3 уровней считаются и сохраняются', () => {
    const source = [
      '- [ ] верхний',
      '  - [ ] второй уровень',
      '    - [ ] третий уровень',
      '      - [ ] четвёртый уровень',
      '- [ ] снова верхний',
    ].join('\n');
    expect(toggleCheckboxAt(source, 2)).toBe(
      [
        '- [ ] верхний',
        '  - [ ] второй уровень',
        '    - [x] третий уровень',
        '      - [ ] четвёртый уровень',
        '- [ ] снова верхний',
      ].join('\n'),
    );
    // вложенные идут в порядке документа — индекс 3 это четвёртый
    expect(toggleCheckboxAt(source, 3)).toBe(
      [
        '- [ ] верхний',
        '  - [ ] второй уровень',
        '    - [ ] третий уровень',
        '      - [x] четвёртый уровень',
        '- [ ] снова верхний',
      ].join('\n'),
    );
  });

  it('[X] в верхнем регистре: выключение даёт [ ], включение нормализует к [x]', () => {
    // выключение: [X] → [ ]
    expect(toggleCheckboxAt('- [X] верхний регистр', 0)).toBe('- [ ] верхний регистр');
    // включение после выключения: [ ] → [x] (строчный x, не [X])
    const off = toggleCheckboxAt('- [X] верхний регистр', 0);
    expect(toggleCheckboxAt(off, 0)).toBe('- [x] верхний регистр');
  });

  it('маркеры внутри fenced-кода (``` и ~~~) не считаются', () => {
    const source = [
      '- [ ] до кода',
      '```js',
      '- [ ] в коде не считается',
      '```',
      '- [ ] после кода',
      '~~~',
      '- [x] и тут код',
      '~~~',
    ].join('\n');
    // индекс 1 — «после кода», содержимое блока пропущено
    expect(toggleCheckboxAt(source, 1)).toBe(
      [
        '- [ ] до кода',
        '```js',
        '- [ ] в коде не считается',
        '```',
        '- [x] после кода',
        '~~~',
        '- [x] и тут код',
        '~~~',
      ].join('\n'),
    );
    // индекс 0 — «до кода»
    expect(toggleCheckboxAt(source, 0)).toBe(source.replace('- [ ] до кода', '- [x] до кода'));
  });

  it('индекс вне диапазона — текст не меняется (равенство содержимого)', () => {
    const source = '- [ ] один\n- [ ] два';
    expect(toggleCheckboxAt(source, 2)).toBe(source);
    expect(toggleCheckboxAt(source, -1)).toBe(source);
    expect(toggleCheckboxAt(source, 99)).toBe(source);
  });

  it('нет чек-боксов — текст не меняется', () => {
    expect(toggleCheckboxAt('Обычное описание без списков', 0)).toBe(
      'Обычное описание без списков',
    );
    expect(toggleCheckboxAt('', 0)).toBe('');
    expect(toggleCheckboxAt('- пункт без чек-бокса', 0)).toBe('- пункт без чек-бокса');
  });

  it('последовательность переключений туда-обратно возвращает исходный текст', () => {
    const source = '- [ ] а\n- [ ] б\n- [x] в';
    let text = source;
    text = toggleCheckboxAt(text, 0); // включить а
    text = toggleCheckboxAt(text, 1); // включить б
    text = toggleCheckboxAt(text, 2); // выключить в
    expect(text).toBe('- [x] а\n- [x] б\n- [ ] в');
    text = toggleCheckboxAt(text, 0);
    text = toggleCheckboxAt(text, 1);
    text = toggleCheckboxAt(text, 2);
    expect(text).toBe(source);
  });

  it('не меняет входную строку (иммутабельность)', () => {
    const source = '# Заголовок\n\n- [ ] первый\n- [x] второй';
    const snapshot = String(source);

    const result = toggleCheckboxAt(source, 0);

    expect(source).toBe(snapshot);
    expect(source).toBe('# Заголовок\n\n- [ ] первый\n- [x] второй');
    // результат переключения — новая строка с изменённым маркером
    expect(result).toBe('# Заголовок\n\n- [x] первый\n- [x] второй');
    expect(result).not.toBe(source);
  });

  it('смешанный документ: текст вокруг чек-листа не меняется', () => {
    const source = [
      '# План релиза',
      '',
      'Сделать **всё** и `код`.',
      '',
      '- [ ] пункт 1',
      '- [ ] пункт 2',
      '',
      '```bash',
      'echo [x] не чек-бокс',
      '```',
    ].join('\n');
    const result = toggleCheckboxAt(source, 1);
    expect(result).toBe(source.replace('- [ ] пункт 2', '- [x] пункт 2'));
  });
});

describe('countCheckboxes', () => {
  it('считает маркеры чек-листа в порядке документа', () => {
    expect(countCheckboxes('- [ ] а\n- [x] б\n- [X] в')).toBe(3);
  });

  it('0 для текста без чек-боксов', () => {
    expect(countCheckboxes('')).toBe(0);
    expect(countCheckboxes('Текст и [ ] скобки не в списке')).toBe(0);
    expect(countCheckboxes('- обычный пункт')).toBe(0);
  });

  it('маркеры внутри fenced-кода не считаются', () => {
    const source = [
      '- [ ] до',
      '```',
      '- [ ] в коде',
      '- [x] тоже в коде',
      '```',
      '- [ ] после',
    ].join('\n');
    expect(countCheckboxes(source)).toBe(2);
  });

  it('вложенные списки считаются (отступы до 3 уровней)', () => {
    const source = ['- [ ] один', '  - [x] два', '    - [ ] три', '      - [X] четыре'].join('\n');
    expect(countCheckboxes(source)).toBe(4);
  });

  it('поддерживает разные маркеры списков', () => {
    expect(countCheckboxes('* [ ] а\n+ [x] б\n1. [ ] в\n2) [X] г')).toBe(4);
  });
});

describe('checkboxProgress', () => {
  it('считает выполненные и общее число чек-боксов', () => {
    expect(checkboxProgress('- [ ] а\n- [x] б\n- [X] в')).toEqual({ done: 2, total: 3 });
    expect(checkboxProgress('- [ ] а\n- [ ] б')).toEqual({ done: 0, total: 2 });
    expect(checkboxProgress('- [x] а')).toEqual({ done: 1, total: 1 });
  });

  it('нет чек-боксов — { done: 0, total: 0 }', () => {
    expect(checkboxProgress('Просто текст')).toEqual({ done: 0, total: 0 });
    expect(checkboxProgress('```\n- [x] в коде\n```')).toEqual({ done: 0, total: 0 });
  });
});
// ============================================================
// [END: Unit-тесты интерактивных чек-боксов чек-листов]
// ============================================================
// ============================================================
// [END: Unit-тесты конвертации Markdown в чистый текст]
// ============================================================
