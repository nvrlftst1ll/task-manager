// ============================================================
// [START: Unit-тесты черновика незакрытой формы (src/lib/draftTask.ts)]
// Чистая логика v1.34.0: детект контента, подстановка названия с
// обрезкой по серверному лимиту, дедуп тега черновика
// (case-insensitive, без превышения MAX_TAGS_COUNT), санитайз
// дедлайна (мусор → пустая строка, прошлые — сохраняются: сервер
// допускает) и сборка значений целиком (toDraftValues).
// ============================================================
import { describe, expect, it } from 'vitest';
import {
  draftDeadline,
  draftTitle,
  hasDraftContent,
  hasUnsavedEdits,
  toDraftValues,
  withDraftTag,
} from '../../src/lib/draftTask';
import type { Task } from '../../src/types';
import { isoToLocalInput } from '../../src/lib/format';
import {
  MAX_DESCRIPTION_LENGTH,
  MAX_TAGS_COUNT,
  MAX_TITLE_LENGTH,
  type TaskFormValues,
} from '../../src/lib/validation';

/** Минимальные значения формы для сборки toDraftValues. */
function baseValues(patch: Partial<TaskFormValues> = {}): TaskFormValues {
  return {
    title: '',
    description: '',
    deadline: '',
    priority: 'medium',
    tags: [],
    columnId: 'todo',
    ...patch,
  };
}

describe('hasDraftContent — когда форма ради чего-то стоит', () => {
  it('пустая форма (и пробельные поля) — черновика нет', () => {
    expect(hasDraftContent('', '', 0)).toBe(false);
    expect(hasDraftContent('   ', '\n\t ', 0)).toBe(false);
  });

  it('название или описание — контент есть', () => {
    expect(hasDraftContent('Позвонить', '', 0)).toBe(true);
    expect(hasDraftContent('', 'Детали звонка', 0)).toBe(true);
    expect(hasDraftContent('  Отступ  ', '', 0)).toBe(true);
  });

  it('вложения — контент, даже с пустыми полями (файл-продолжение тоже pending)', () => {
    expect(hasDraftContent('', '', 1)).toBe(true);
    expect(hasDraftContent('', '', 3)).toBe(true);
  });
});

describe('draftTitle — название черновика', () => {
  it('пустое/пробельное — fallback-подстановка', () => {
    expect(draftTitle('', 'Черновик')).toBe('Черновик');
    expect(draftTitle('   ', 'Черновик')).toBe('Черновик');
  });

  it('введённое — с обрезкой пробелов', () => {
    expect(draftTitle('  Позвонить врачу  ', 'Черновик')).toBe('Позвонить врачу');
  });

  it('сверхдлинное обрезается до серверного лимита', () => {
    const long = 'а'.repeat(MAX_TITLE_LENGTH + 50);
    expect(draftTitle(long, 'Черновик')).toHaveLength(MAX_TITLE_LENGTH);
    expect(draftTitle(long, 'Черновик')).toBe('а'.repeat(MAX_TITLE_LENGTH));
  });

  it('ровно в лимите — не обрезается', () => {
    const exact = 'б'.repeat(MAX_TITLE_LENGTH);
    expect(draftTitle(exact, 'Черновик')).toBe(exact);
  });
});

describe('withDraftTag — тег черновика', () => {
  it('добавляется к пустому списку', () => {
    expect(withDraftTag([], 'черновик')).toEqual(['черновик']);
  });

  it('добавляется в конец пользовательских тегов', () => {
    expect(withDraftTag(['работа', 'срочно'], 'черновик')).toEqual([
      'работа',
      'срочно',
      'черновик',
    ]);
  });

  it('не дублируется: точное совпадение', () => {
    expect(withDraftTag(['черновик'], 'черновик')).toEqual(['черновик']);
  });

  it('не дублируется case-insensitive («Черновик» уже есть)', () => {
    expect(withDraftTag(['Черновик', 'работа'], 'черновик')).toEqual(['Черновик', 'работа']);
  });

  it('все места заняты — пользовательские теги не вытесняются', () => {
    const tags = Array.from({ length: MAX_TAGS_COUNT }, (_, i) => `тег-${i}`);
    expect(withDraftTag(tags, 'черновик')).toEqual(tags);
  });

  it('последнее свободное место — тег добавляется ровно в лимит', () => {
    const tags = Array.from({ length: MAX_TAGS_COUNT - 1 }, (_, i) => `тег-${i}`);
    expect(withDraftTag(tags, 'черновик')).toHaveLength(MAX_TAGS_COUNT);
    expect(withDraftTag(tags, 'черновик').at(-1)).toBe('черновик');
  });

  it('исходный массив не мутируется', () => {
    const tags = ['работа'];
    withDraftTag(tags, 'черновик');
    expect(tags).toEqual(['работа']);
  });
});

describe('draftDeadline — дедлайн черновика', () => {
  it('пустой и пробельный — пустая строка (→ null в TaskInput)', () => {
    expect(draftDeadline('')).toBe('');
    expect(draftDeadline('   ')).toBe('');
  });

  it('валидная дата (в том числе прошедшая — сервер допускает) сохраняется', () => {
    expect(draftDeadline('2026-01-01T10:00')).toBe('2026-01-01T10:00');
    expect(draftDeadline('2030-06-15T08:30')).toBe('2030-06-15T08:30');
  });

  it('мусорное значение отбрасывается (toTaskInput кидал бы RangeError)', () => {
    expect(draftDeadline('не-дата')).toBe('');
    expect(draftDeadline('Invalid Date')).toBe('');
  });
});

describe('toDraftValues — сборка значений черновика', () => {
  it('описание без названия: fallback-название + тег черновика', () => {
    const result = toDraftValues(baseValues({ description: 'Идея…' }), 'черновик', 'Черновик');
    expect(result.title).toBe('Черновик');
    expect(result.description).toBe('Идея…');
    expect(result.tags).toEqual(['черновик']);
  });

  it('введённые значения сохраняются, тег добавляется', () => {
    const result = toDraftValues(
      baseValues({ title: ' Отчёт ', description: 'Цифры', priority: 'high', tags: ['работа'] }),
      'черновик',
      'Черновик',
    );
    expect(result.title).toBe('Отчёт');
    expect(result.description).toBe('Цифры');
    expect(result.priority).toBe('high');
    expect(result.tags).toEqual(['работа', 'черновик']);
  });

  it('мусорный дедлайн заменяется пустым, валидный остаётся', () => {
    expect(toDraftValues(baseValues({ deadline: 'мусор' }), 'черновик', 'Черновик').deadline).toBe(
      '',
    );
    expect(
      toDraftValues(baseValues({ deadline: '2030-01-01T09:00' }), 'черновик', 'Черновик').deadline,
    ).toBe('2030-01-01T09:00');
  });

  it('столбец и значения формы проходят без изменений', () => {
    const result = toDraftValues(baseValues({ columnId: 'in-progress' }), 'черновик', 'Черновик');
    expect(result.columnId).toBe('in-progress');
  });
});
// ============================================================
// [START: Unit-тесты детекта несохранённых правок (hasUnsavedEdits)]
// ============================================================

/** Сохранённая задача для сравнения (значения согласованы с formValuesOf). */
function savedTask(patch: Partial<Omit<Task, 'archivedAt'>> = {}): Task {
  return {
    id: 'task-1',
    title: 'Отчёт',
    description: 'Цифры за квартал',
    deadline: '2030-06-15T08:30:00.000Z',
    priority: 'medium' as const,
    tags: ['работа'],
    columnId: 'todo',
    boardId: 'board-1',
    ownerId: 'owner-1',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    archived: false,
    archivedAt: null,
    ...patch,
  };
}

/** Значения формы, открытой на задаче (как valuesFromTask). */
function formValuesOf(task: Task, patch: Partial<TaskFormValues> = {}): TaskFormValues {
  return {
    title: task.title,
    description: task.description,
    deadline: isoToLocalInput(task.deadline),
    priority: task.priority,
    tags: [...task.tags],
    columnId: task.columnId,
    ...patch,
  };
}

describe('hasUnsavedEdits — детект правок формы редактирования', () => {
  it('форма без изменений (инициализация из задачи) — правок нет', () => {
    const task = savedTask();
    expect(hasUnsavedEdits(formValuesOf(task), task, [], null, 0)).toBe(false);
  });

  it('задача без дедлайна и описания — не даёт ложных правок', () => {
    const task = savedTask({ description: '', deadline: null, tags: [] });
    expect(hasUnsavedEdits(formValuesOf(task), task, [], null, 0)).toBe(false);
  });

  it('изменённое название — правки есть', () => {
    const task = savedTask();
    const values = formValuesOf(task, { title: 'Отчёт за год' });
    expect(hasUnsavedEdits(values, task, [], null, 0)).toBe(true);
  });

  it('правка названия одними пробелами — правок нет (сохранение тримит)', () => {
    const task = savedTask();
    const values = formValuesOf(task, { title: `  ${task.title}  ` });
    expect(hasUnsavedEdits(values, task, [], null, 0)).toBe(false);
  });

  it('изменённое описание / приоритет / столбец / дедлайн — правки есть', () => {
    const task = savedTask();
    expect(hasUnsavedEdits(formValuesOf(task, { description: 'Новое' }), task, [], null, 0)).toBe(
      true,
    );
    expect(hasUnsavedEdits(formValuesOf(task, { priority: 'high' }), task, [], null, 0)).toBe(true);
    expect(
      hasUnsavedEdits(formValuesOf(task, { columnId: 'in-progress' }), task, [], null, 0),
    ).toBe(true);
    expect(hasUnsavedEdits(formValuesOf(task, { deadline: '' }), task, [], null, 0)).toBe(true);
  });

  it('теги: добавленный, удалённый и переставленный — правки есть', () => {
    const task = savedTask({ tags: ['работа', 'срочно'] });
    expect(
      hasUnsavedEdits(
        formValuesOf(task, { tags: ['работа', 'срочно', 'новый'] }),
        task,
        [],
        null,
        0,
      ),
    ).toBe(true);
    expect(hasUnsavedEdits(formValuesOf(task, { tags: ['работа'] }), task, [], null, 0)).toBe(true);
    expect(
      hasUnsavedEdits(formValuesOf(task, { tags: ['срочно', 'работа'] }), task, [], null, 0),
    ).toBe(true);
  });

  it('легаси-перелив: описание длиннее лимита не считается правкой при открытии', () => {
    const longDescription = 'а'.repeat(MAX_DESCRIPTION_LENGTH + 500);
    const task = savedTask({ description: longDescription });
    // Форма после эффекта перелива: поле = обрезок, файл = pending
    const values = formValuesOf(task, {
      description: longDescription.slice(0, MAX_DESCRIPTION_LENGTH),
    });
    expect(hasUnsavedEdits(values, task, [{ id: 'spill-file' }], 'spill-file', 0)).toBe(false);
  });

  it('легаси-перелив + реальная правка поверх — правки есть', () => {
    const longDescription = 'а'.repeat(MAX_DESCRIPTION_LENGTH + 500);
    const task = savedTask({ description: longDescription });
    const values = formValuesOf(task, {
      description: 'б' + longDescription.slice(1, MAX_DESCRIPTION_LENGTH),
    });
    expect(hasUnsavedEdits(values, task, [{ id: 'spill-file' }], 'spill-file', 0)).toBe(true);
  });

  it('вложение, добавленное пользователем — правки есть (файл-продолжение исключён)', () => {
    const task = savedTask();
    expect(hasUnsavedEdits(formValuesOf(task), task, [{ id: 'user-file' }], null, 0)).toBe(true);
    // spillId исключает только файл-продолжение, не пользовательские
    expect(
      hasUnsavedEdits(formValuesOf(task), task, [{ id: 'spill' }, { id: 'user' }], 'spill', 0),
    ).toBe(true);
    // один только файл-продолжение — не правка
    expect(hasUnsavedEdits(formValuesOf(task), task, [{ id: 'spill' }], 'spill', 0)).toBe(false);
  });

  it('вычеркнутое сохранённое вложение — правки есть', () => {
    const task = savedTask();
    expect(hasUnsavedEdits(formValuesOf(task), task, [], null, 2)).toBe(true);
  });
});
// ============================================================
// [END: Unit-тесты детекта несохранённых правок]
// ============================================================
