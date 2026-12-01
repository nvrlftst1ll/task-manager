// ============================================================
// [START: Unit-тесты логики порядка столбцов доски]
// Чистые функции src/lib/columns.ts: оптимистичная перестановка
// moveColumn (итог drag & drop столбца), извлечение orderedIds
// и валидация assertReorderIds (используется обоими бэкендами).
// ============================================================
import { describe, expect, it } from 'vitest';
import { assertReorderIds, moveColumn, orderedIdsFrom } from '../../src/lib/columns';
import type { BoardColumn } from '../../src/types';

/** Строит столбцы-заглушки только с id (moveColumn больше не нужно). */
function makeColumns(...ids: string[]): { id: string }[] {
  return ids.map((id) => ({ id }));
}

/** Полноценный BoardColumn для проверки сохранения остальных полей. */
function makeColumn(id: string, title: string, position: number): BoardColumn {
  return {
    id,
    title,
    position,
    color: 'teal',
    isDone: false,
    createdAt: '2026-12-02T00:00:00.000Z',
  };
}

describe('moveColumn', () => {
  it('переставляет первый столбец в конец', () => {
    const columns = makeColumns('a', 'b', 'c', 'd');
    expect(moveColumn(columns, 'a', 'd').map((c) => c.id)).toEqual(['b', 'c', 'd', 'a']);
  });

  it('переставляет последний столбец в начало', () => {
    const columns = makeColumns('a', 'b', 'c', 'd');
    expect(moveColumn(columns, 'd', 'a').map((c) => c.id)).toEqual(['d', 'a', 'b', 'c']);
  });

  it('переставляет столбец через один (средний → середина)', () => {
    const columns = makeColumns('a', 'b', 'c', 'd', 'e');
    expect(moveColumn(columns, 'b', 'd').map((c) => c.id)).toEqual(['a', 'c', 'd', 'b', 'e']);
  });

  it('соседняя перестановка вперёд и назад', () => {
    expect(moveColumn(makeColumns('a', 'b', 'c'), 'a', 'b').map((c) => c.id)).toEqual([
      'b',
      'a',
      'c',
    ]);
    expect(moveColumn(makeColumns('a', 'b', 'c'), 'c', 'b').map((c) => c.id)).toEqual([
      'a',
      'c',
      'b',
    ]);
  });

  it('dragId === overId — тот же ссылочный объект (no-op)', () => {
    const columns = makeColumns('a', 'b', 'c');
    expect(moveColumn(columns, 'b', 'b')).toBe(columns);
  });

  it('неизвестный dragId или overId — тот же ссылочный объект', () => {
    const columns = makeColumns('a', 'b', 'c');
    expect(moveColumn(columns, 'ghost', 'b')).toBe(columns);
    expect(moveColumn(columns, 'a', 'ghost')).toBe(columns);
    expect(moveColumn(columns, 'ghost', 'another')).toBe(columns);
  });

  it('не мутирует исходный массив и сохраняет остальные поля столбцов', () => {
    const a = makeColumn('todo', 'To Do', 0);
    const b = makeColumn('done', 'Done', 2);
    const columns = [a, b];

    const reordered = moveColumn(columns, 'done', 'todo');

    expect(columns.map((c) => c.id)).toEqual(['todo', 'done']); // исходный не тронут
    expect(reordered).toEqual([
      { ...b, position: 2 },
      { ...a, position: 0 },
    ]); // поля (title/color/isDone/createdAt) сохранены
    expect(reordered[0]).toBe(b); // сами объекты переиспользуются
  });
});

describe('orderedIdsFrom', () => {
  it('извлекает id в порядке массива', () => {
    expect(orderedIdsFrom(makeColumns('todo', 'in_progress', 'done'))).toEqual([
      'todo',
      'in_progress',
      'done',
    ]);
  });

  it('пустой список столбцов — пустой список id', () => {
    expect(orderedIdsFrom([])).toEqual([]);
  });
});

describe('assertReorderIds', () => {
  it('точное совпадение набора id — проходит (в любом порядке)', () => {
    expect(() => assertReorderIds(['a', 'b', 'c'], makeColumns('a', 'b', 'c'))).not.toThrow();
    expect(() => assertReorderIds(['c', 'a', 'b'], makeColumns('a', 'b', 'c'))).not.toThrow();
  });

  it('пропущен id — ошибка', () => {
    expect(() => assertReorderIds(['a', 'b'], makeColumns('a', 'b', 'c'))).toThrow(
      'Список столбцов для сортировки неполон',
    );
  });

  it('лишний id — ошибка', () => {
    expect(() => assertReorderIds(['a', 'b', 'c', 'ghost'], makeColumns('a', 'b', 'c'))).toThrow(
      'Список столбцов для сортировки неполон',
    );
  });

  it('подмена id (та же длина) — «Столбец не найден»', () => {
    expect(() => assertReorderIds(['a', 'b', 'ghost'], makeColumns('a', 'b', 'c'))).toThrow(
      'Столбец не найден',
    );
  });

  it('дубликат id — ошибка', () => {
    // та же длина, что и у существующих, — срабатывает ветка дубля
    expect(() => assertReorderIds(['a', 'a', 'c'], makeColumns('a', 'b', 'c'))).toThrow(
      'Дубликат столбца в списке сортировки',
    );
  });

  it('пустой список при существующих столбцах — ошибка', () => {
    expect(() => assertReorderIds([], makeColumns('a', 'b'))).toThrow(
      'Список столбцов для сортировки неполон',
    );
  });

  it('пустой список на пустой доске — проходит', () => {
    expect(() => assertReorderIds([], [])).not.toThrow();
  });
});
// ============================================================
// [END: Unit-тесты логики порядка столбцов доски]
// ============================================================
