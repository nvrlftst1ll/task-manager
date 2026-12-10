// ============================================================
// [START: Unit-тесты группировки архива по тегам]
// Чистые функции src/lib/archive.ts: группировка, поиск,
// счётчики тегов и русская плюрализация.
// ============================================================
import { describe, expect, it } from 'vitest';
import {
  collectTagCounts,
  groupArchivedByTags,
  pluralTasksEn,
  pluralizeTasks,
} from '../../src/lib/archive';
import type { Task } from '../../src/types';

let idSeq = 0;

/**
 * Создаёт архивную задачу с заданными тегами и моментом архивации.
 * @param title название задачи
 * @param tags теги задачи
 * @param archivedAt момент архивации (ISO 8601)
 */
function makeArchived(title: string, tags: string[], archivedAt: string): Task {
  return {
    id: `arch-${++idSeq}`,
    title,
    description: '',
    deadline: null,
    priority: 'medium',
    tags,
    columnId: 'done',
    boardId: 'board-1',
    ownerId: 'local',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    archived: true,
    archivedAt,
  };
}

describe('groupArchivedByTags', () => {
  it('группирует по тегам; задача с несколькими тегами — в каждой своей группе', () => {
    const common = makeArchived('Релиз', ['работа', 'релиз'], '2026-03-01T10:00:00.000Z');
    const onlyWork = makeArchived('Ревью', ['работа'], '2026-03-02T10:00:00.000Z');
    const untagged = makeArchived('Без тегов', [], '2026-03-03T10:00:00.000Z');

    const groups = groupArchivedByTags([common, onlyWork, untagged], '');

    // «работа» — 2 задачи, «релиз» — 1, «Без тегов» — последняя
    expect(groups.map((g) => g.tag)).toEqual(['работа', 'релиз', null]);
    expect(groups.find((g) => g.tag === 'работа')?.tasks).toHaveLength(2);
    expect(groups.find((g) => g.tag === 'релиз')?.tasks).toEqual([common]);
    expect(groups.find((g) => g.tag === null)?.tasks).toEqual([untagged]);
  });

  it('сортирует группы: по числу задач по убыванию, затем по алфавиту тега', () => {
    const a = makeArchived('A', ['бета'], '2026-03-01T10:00:00.000Z');
    const b = makeArchived('B', ['бета'], '2026-03-02T10:00:00.000Z');
    const c = makeArchived('C', ['альфа'], '2026-03-03T10:00:00.000Z');
    const d = makeArchived('D', ['гамма'], '2026-03-04T10:00:00.000Z');

    // «бета» — 2 задачи; «альфа» и «гамма» — по 1, между собой по алфавиту
    expect(groupArchivedByTags([a, b, c, d], '').map((g) => g.tag)).toEqual([
      'бета',
      'альфа',
      'гамма',
    ]);
  });

  it('группа «Без тегов» всегда последняя, даже если она самая большая', () => {
    const untagged = [
      makeArchived('U1', [], '2026-03-01T10:00:00.000Z'),
      makeArchived('U2', [], '2026-03-02T10:00:00.000Z'),
      makeArchived('U3', [], '2026-03-03T10:00:00.000Z'),
    ];
    const tagged = makeArchived('T', ['тег'], '2026-03-04T10:00:00.000Z');

    const groups = groupArchivedByTags([...untagged, tagged], '');
    expect(groups[groups.length - 1]?.tag).toBeNull();
    expect(groups[groups.length - 1]?.count).toBe(3);
  });

  it('внутри группы задачи по archivedAt: новые выше', () => {
    const older = makeArchived('Старая', ['работа'], '2026-01-01T00:00:00.000Z');
    const newer = makeArchived('Новая', ['работа'], '2026-02-01T00:00:00.000Z');

    const group = groupArchivedByTags([older, newer], '').find((g) => g.tag === 'работа');
    expect(group?.tasks.map((t) => t.title)).toEqual(['Новая', 'Старая']);
  });

  it('count группы равен числу задач в ней', () => {
    const tasks = [
      makeArchived('A', ['тег'], '2026-03-01T10:00:00.000Z'),
      makeArchived('B', ['тег'], '2026-03-02T10:00:00.000Z'),
      makeArchived('C', ['другой'], '2026-03-03T10:00:00.000Z'),
    ];
    const counts = groupArchivedByTags(tasks, '').map((g) => [g.tag, g.count]);
    expect(counts).toContainEqual(['тег', 2]);
    expect(counts).toContainEqual(['другой', 1]);
  });

  it('поиск по названию фильтрует задачи (без учёта регистра)', () => {
    const coffee = makeArchived('Купить кофе', ['дом'], '2026-03-01T10:00:00.000Z');
    const release = makeArchived('Релиз v2', ['работа'], '2026-03-02T10:00:00.000Z');

    const groups = groupArchivedByTags([coffee, release], 'КОФЕ');
    expect(groups).toHaveLength(1);
    expect(groups[0]?.tag).toBe('дом');
    expect(groups[0]?.tasks).toEqual([coffee]);
  });

  it('поиск по тегу оставляет только его группу', () => {
    const work = makeArchived('Ревью', ['работа'], '2026-03-01T10:00:00.000Z');
    const home = makeArchived('Ужин', ['дом'], '2026-03-02T10:00:00.000Z');

    const groups = groupArchivedByTags([work, home], 'работа');
    expect(groups.map((g) => g.tag)).toEqual(['работа']);
    expect(groups[0]?.tasks).toEqual([work]);
  });

  it('поиск, ничего не нашедший, возвращает пустой список групп', () => {
    const task = makeArchived('Задача', ['тег'], '2026-03-01T10:00:00.000Z');
    expect(groupArchivedByTags([task], 'зеппелин')).toEqual([]);
  });

  it('пустой архив — пустой список групп', () => {
    expect(groupArchivedByTags([], '')).toEqual([]);
  });

  it('не мутирует исходный массив', () => {
    const tasks = [
      makeArchived('A', ['x'], '2026-03-01T10:00:00.000Z'),
      makeArchived('B', ['x', 'y'], '2026-03-02T10:00:00.000Z'),
    ];
    const copy = [...tasks];
    groupArchivedByTags(tasks, '');
    expect(tasks).toEqual(copy);
  });
});

describe('collectTagCounts', () => {
  it('считает задачи по тегам и сортирует теги по алфавиту', () => {
    const tasks = [
      makeArchived('A', ['работа', 'релиз'], '2026-03-01T10:00:00.000Z'),
      makeArchived('B', ['работа', 'дом'], '2026-03-02T10:00:00.000Z'),
      makeArchived('C', ['работа'], '2026-03-03T10:00:00.000Z'),
    ];
    expect(collectTagCounts(tasks)).toEqual([
      { tag: 'дом', count: 1 },
      { tag: 'работа', count: 3 },
      { tag: 'релиз', count: 1 },
    ]);
  });

  it('задачи без тегов не создают записей', () => {
    expect(collectTagCounts([makeArchived('A', [], '2026-03-01T10:00:00.000Z')])).toEqual([]);
  });
});

describe('pluralizeTasks', () => {
  it.each([
    [1, 'задача'],
    [2, 'задачи'],
    [4, 'задачи'],
    [5, 'задач'],
    [11, 'задач'],
    [12, 'задач'],
    [21, 'задача'],
    [22, 'задачи'],
    [100, 'задач'],
    [101, 'задача'],
  ])('ru: %d → «%s»', (n, expected) => {
    expect(pluralizeTasks(n)).toBe(expected);
    expect(pluralizeTasks(n, 'ru')).toBe(expected);
  });

  it.each([
    [1, 'task'],
    [0, 'tasks'],
    [2, 'tasks'],
    [5, 'tasks'],
    [11, 'tasks'],
    [21, 'tasks'],
  ])('en: %d → «%s»', (n, expected) => {
    expect(pluralizeTasks(n, 'en')).toBe(expected);
  });

  it('pluralTasksEn различает 1 и остальные', () => {
    expect(pluralTasksEn(1)).toBe('task');
    expect(pluralTasksEn(2)).toBe('tasks');
    // модуль числа: «минус одна задача» — единственное число
    expect(pluralTasksEn(-1)).toBe('task');
  });
});
// ============================================================
// [END: Unit-тесты группировки архива по тегам]
// ============================================================
