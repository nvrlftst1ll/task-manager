// ============================================================
// [START: Unit-тесты валидации]
// Параметризованные прогоны: корректные данные, граничные
// значения и заведомо некорректные входы.
// ============================================================
import { describe, expect, it } from 'vitest';
import {
  MAX_COLUMN_TITLE_LENGTH,
  MAX_DESCRIPTION_LENGTH,
  MAX_TAGS_COUNT,
  MAX_TITLE_LENGTH,
  assertTaskInput,
  isColumnTitleUnique,
  normalizeColumnColor,
  normalizeTags,
  toTaskInput,
  validateColumnTitle,
  validateTaskForm,
  type TaskFormValues,
} from '../../src/lib/validation';

const validForm: TaskFormValues = {
  title: 'Подготовить релиз',
  description: '',
  deadline: '',
  priority: 'medium',
  tags: [],
  columnId: 'todo',
};

describe('validateTaskForm (форма задачи)', () => {
  it('принимает корректную форму без ошибок', () => {
    expect(validateTaskForm(validForm)).toEqual({});
  });

  it('показывает ошибку при пустом названии (только пробелы)', () => {
    const errors = validateTaskForm({ ...validForm, title: '   ' });
    expect(errors.title).toBe('Укажите название задачи');
  });

  it(`показывает ошибку при названии длиннее ${MAX_TITLE_LENGTH} символов`, () => {
    const errors = validateTaskForm({ ...validForm, title: 'а'.repeat(MAX_TITLE_LENGTH + 1) });
    expect(errors.title).toContain('Название');
  });

  it('принимает название ровно в лимите символов', () => {
    const errors = validateTaskForm({ ...validForm, title: 'а'.repeat(MAX_TITLE_LENGTH) });
    expect(errors.title).toBeUndefined();
  });

  it('показывает ошибку при пустом столбце', () => {
    const errors = validateTaskForm({ ...validForm, columnId: '  ' });
    expect(errors.columnId).toBe('Укажите столбец');
  });

  it.each([
    ['некорректная строка', 'не-дата-вовсе', 'Некорректная дата дедлайна'],
    ['дедлайн в прошлом', '2000-01-01T10:00', 'Дедлайн не может быть в прошлом'],
  ])('ошибка дедлайна: %s', (_, deadline, expected) => {
    const errors = validateTaskForm({ ...validForm, deadline });
    expect(errors.deadline).toBe(expected);
  });

  it('принимает дедлайн в будущем', () => {
    const future = new Date(Date.now() + 86_400_000);
    const pad = (n: number) => String(n).padStart(2, '0');
    const local = `${future.getFullYear()}-${pad(future.getMonth() + 1)}-${pad(
      future.getDate(),
    )}T${pad(future.getHours())}:${pad(future.getMinutes())}`;
    expect(validateTaskForm({ ...validForm, deadline: local }).deadline).toBeUndefined();
  });

  it(`ограничивает количество тегов (${MAX_TAGS_COUNT})`, () => {
    const tags = Array.from({ length: MAX_TAGS_COUNT + 1 }, (_, i) => `тег-${i}`);
    const errors = validateTaskForm({ ...validForm, tags });
    expect(errors.tags).toContain('Не больше');
  });

  it(`принимает описание ровно в ${MAX_DESCRIPTION_LENGTH} символов`, () => {
    const errors = validateTaskForm({
      ...validForm,
      description: 'а'.repeat(MAX_DESCRIPTION_LENGTH),
    });
    expect(errors).toEqual({});
  });

  it(`показывает ошибку при описании длиннее ${MAX_DESCRIPTION_LENGTH} символов`, () => {
    const errors = validateTaskForm({
      ...validForm,
      description: 'а'.repeat(MAX_DESCRIPTION_LENGTH + 1),
    });
    expect(errors.description).toBe(`Описание: не больше ${MAX_DESCRIPTION_LENGTH} символов`);
    expect(errors.title).toBeUndefined();
  });
});

describe('assertTaskInput (граница API)', () => {
  it('нормализует корректный вход', () => {
    const result = assertTaskInput({
      title: '  Проверка  ',
      description: undefined,
      deadline: undefined,
      priority: undefined,
      tags: undefined,
    });
    expect(result).toEqual({
      title: 'Проверка',
      description: '',
      deadline: null,
      priority: 'medium',
      tags: [],
      columnId: 'todo',
    });
  });

  it.each([
    ['null', null],
    ['число', 42],
    ['массив', []],
    ['пустой объект', {}],
    ['пустое название', { title: '   ' }],
    ['строковое название', { title: 123 }],
    ['неверный приоритет', { title: 'x', priority: 'urgent' }],
    ['теги не массивом', { title: 'x', tags: 'работа' }],
    ['сломанная дата', { title: 'x', deadline: 'завтра' }],
    ['пустой столбец', { title: 'x', columnId: '' }],
    ['пробельный столбец', { title: 'x', columnId: '   ' }],
    ['нестроковый столбец', { title: 'x', columnId: 42 }],
    ['слишком длинный идентификатор столбца', { title: 'x', columnId: 'c'.repeat(65) }],
    [
      'слишком много тегов',
      { title: 'x', tags: Array.from({ length: MAX_TAGS_COUNT + 1 }, (_, i) => `t${i}`) },
    ],
  ])('отклоняет некорректный вход: %s', (_, input) => {
    expect(() => assertTaskInput(input)).toThrow();
  });

  it('принимает кастомный columnId (существование проверяет репозиторий)', () => {
    const result = assertTaskInput({
      title: 'x',
      columnId: 'b41d6c2a-1f2e-4c3d-9e8a-7b6c5d4e3f21',
    });
    expect(result.columnId).toBe('b41d6c2a-1f2e-4c3d-9e8a-7b6c5d4e3f21');
  });

  it('преобразует дату в ISO 8601', () => {
    const result = assertTaskInput({
      title: 'x',
      description: '',
      deadline: '2026-03-01T10:00:00',
      priority: 'high',
      tags: ['релиз'],
      columnId: 'in_progress',
    });
    expect(result.deadline).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
    expect(result.priority).toBe('high');
    expect(result.columnId).toBe('in_progress');
  });

  it(`принимает описание ровно в ${MAX_DESCRIPTION_LENGTH} символов`, () => {
    const description = 'а'.repeat(MAX_DESCRIPTION_LENGTH);
    const result = assertTaskInput({ title: 'x', description });
    expect(result.description).toBe(description);
  });

  it(`отклоняет описание длиннее ${MAX_DESCRIPTION_LENGTH} символов`, () => {
    expect(() =>
      assertTaskInput({
        title: 'x',
        description: 'а'.repeat(MAX_DESCRIPTION_LENGTH + 1),
      }),
    ).toThrow(`Описание: не больше ${MAX_DESCRIPTION_LENGTH} символов`);
  });
});

describe('normalizeTags', () => {
  it('обрезает пробелы, убирает дубликаты без учёта регистра', () => {
    expect(normalizeTags([' Работа ', 'работа', 'РЕЛИЗ', '', '  '])).toEqual(['Работа', 'РЕЛИЗ']);
  });

  it('пропускает не-строки и слишком длинные теги', () => {
    const mixed: unknown[] = [1, null, 'ок', 'а'.repeat(25), true];
    expect(normalizeTags(mixed)).toEqual(['ок']);
  });
});

describe('toTaskInput', () => {
  it('пустой дедлайн становится null, название обрезается', () => {
    const input = toTaskInput({ ...validForm, title: '  Заголовок  ' });
    expect(input.title).toBe('Заголовок');
    expect(input.deadline).toBeNull();
    expect(input.columnId).toBe('todo');
  });

  it('дедлайн конвертируется в ISO, столбец передаётся из формы', () => {
    const input = toTaskInput({
      ...validForm,
      deadline: '2026-03-01T10:00',
      columnId: 'done',
    });
    expect(input.deadline).toMatch(/^2026-03-01T/);
    expect(input.columnId).toBe('done');
  });

  it('пустой columnId формы подстраховывается дефолтом todo', () => {
    const input = toTaskInput({ ...validForm, columnId: '' });
    expect(input.columnId).toBe('todo');
  });
});

describe('validateColumnTitle (заголовок столбца)', () => {
  it('принимает корректный заголовок и обрезает пробелы сам по себе не меняя', () => {
    expect(validateColumnTitle('Ревью')).toBeNull();
    expect(validateColumnTitle('  Ревью  ')).toBeNull();
  });

  it.each([
    ['пустой', ''],
    ['пробельный', '   '],
  ])('отклоняет %s заголовок', (_, title) => {
    expect(validateColumnTitle(title)).toBe('Укажите название столбца');
  });

  it(`отклоняет заголовок длиннее ${MAX_COLUMN_TITLE_LENGTH} символов`, () => {
    expect(validateColumnTitle('а'.repeat(MAX_COLUMN_TITLE_LENGTH + 1))).toContain('не больше');
  });

  it(`принимает заголовок ровно в ${MAX_COLUMN_TITLE_LENGTH} символов`, () => {
    expect(validateColumnTitle('а'.repeat(MAX_COLUMN_TITLE_LENGTH))).toBeNull();
  });
});

describe('normalizeColumnColor (цвет столбца)', () => {
  it.each(['emerald', 'amber', 'rose', 'teal', 'slate'])('пропускает валидный цвет %s', (color) => {
    expect(normalizeColumnColor(color)).toBe(color);
  });

  it.each([
    ['неизвестная строка', 'indigo'],
    ['число', 42],
    ['null', null],
    ['undefined', undefined],
  ])('невалидный %s превращается в slate', (_, color) => {
    expect(normalizeColumnColor(color)).toBe('slate');
  });

  it('короткий hex с невалидными символами превращается в slate', () => {
    expect(normalizeColumnColor('#GGG')).toBe('slate');
  });

  it('#rgb разворачивается в #rrggbb', () => {
    expect(normalizeColumnColor('#abc')).toBe('#aabbcc');
  });

  it('верхний регистр нормализуется в нижний', () => {
    expect(normalizeColumnColor('#A1B2C3')).toBe('#a1b2c3');
    expect(normalizeColumnColor('#ABC')).toBe('#aabbcc');
  });

  it('hex без решётки допустим', () => {
    expect(normalizeColumnColor('34a853')).toBe('#34a853');
  });

  it('пробелы вокруг hex обрезаются', () => {
    expect(normalizeColumnColor('  #34a853  ')).toBe('#34a853');
  });

  it('длина hex строго 3 или 6 символов, иначе slate', () => {
    expect(normalizeColumnColor('#abcd')).toBe('slate');
    expect(normalizeColumnColor('#aabbccdd')).toBe('slate');
  });

  it('rgb()-синтаксис не принимается (только hex)', () => {
    expect(normalizeColumnColor('rgb(52, 168, 83)')).toBe('slate');
  });
});

describe('isColumnTitleUnique (уникальность заголовков)', () => {
  const columns = [
    { id: 'todo', title: 'To Do' },
    { id: 'done', title: 'Done' },
  ];

  it('одинаковые названия без учёта регистра — дубликат', () => {
    expect(isColumnTitleUnique('to do', columns)).toBe(false);
    expect(isColumnTitleUnique('DONE', columns)).toBe(false);
  });

  it('новое название уникально', () => {
    expect(isColumnTitleUnique('Ревью', columns)).toBe(true);
  });

  it('исключаемый столбец не участвует в сравнении', () => {
    expect(isColumnTitleUnique('To Do', columns, 'todo')).toBe(true);
  });
});
// ============================================================
// [END: Unit-тесты валидации]
// ============================================================
