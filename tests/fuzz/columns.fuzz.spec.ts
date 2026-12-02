// ============================================================
// [START: Fuzz-тесты порядка столбцов]
// Property-based тесты чистой логики reorder из src/lib/columns.ts
// (drag & drop столбцов канбан-доски). Свойства: перестановка
// сохраняет множество id, no-op возвращает исходную ссылку,
// валидация reorder принимает точные перестановки и только их.
// ============================================================
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { assertReorderIds, moveColumn, orderedIdsFrom } from '../../src/lib/columns';

/** Уникальный id столбца. */
const arbitraryId = fc
  .string({ minLength: 1, maxLength: 16 })
  .filter((value) => value.trim().length > 0);

/** Доска: столбцы с уникальными id. */
const arbitraryBoard = fc
  .array(arbitraryId, { minLength: 0, maxLength: 10 })
  .filter((ids) => new Set(ids).size === ids.length)
  .map((ids) => ids.map((id) => ({ id })));

describe('Fuzz: columns', () => {
  it('инвариант: moveColumn — та же длина и то же множество id (перестановка)', () => {
    fc.assert(
      fc.property(arbitraryBoard, arbitraryId, arbitraryId, (columns, dragId, overId) => {
        const moved = moveColumn(columns, dragId, overId);
        expect(moved.length).toBe(columns.length);
        expect(new Set(moved.map((column) => column.id))).toEqual(
          new Set(columns.map((column) => column.id)),
        );
      }),
    );
  });

  it('инвариант: неизвестный или совпадающий id — исходная ссылка (no-op)', () => {
    fc.assert(
      fc.property(arbitraryBoard, arbitraryId, arbitraryId, (columns, dragId, overId) => {
        const knownDrag = columns.some((column) => column.id === dragId);
        const knownOver = columns.some((column) => column.id === overId);
        const sameSlot = knownDrag && knownOver && dragId === overId;
        if (!knownDrag || !knownOver || sameSlot) {
          expect(moveColumn(columns, dragId, overId)).toBe(columns);
        }
      }),
    );
  });

  it('инвариант: moveColumn переставляет ровно один столбец', () => {
    fc.assert(
      fc.property(arbitraryBoard, arbitraryId, arbitraryId, (columns, dragId, overId) => {
        const moved = moveColumn(columns, dragId, overId);
        if (moved === columns) return;
        // Каждый столбец, кроме перемещаемого, сохранил соседей слева
        const before = columns.map((column) => column.id);
        const after = moved.map((column) => column.id);
        const withoutDrag = (list: string[]): string[] => list.filter((id) => id !== dragId);
        expect(withoutDrag(after)).toEqual(withoutDrag(before));
      }),
    );
  });

  it('инвариант: orderedIdsFrom повторяет порядок столбцов', () => {
    fc.assert(
      fc.property(arbitraryBoard, (columns) => {
        expect(orderedIdsFrom(columns)).toEqual(columns.map((column) => column.id));
      }),
    );
  });

  it('инвариант: assertReorderIds принимает точную перестановку, порицает всё остальное', () => {
    fc.assert(
      fc.property(arbitraryBoard, (columns) => {
        const ids = columns.map((column) => column.id);
        if (ids.length === 0) return;
        // Точная перестановка (циклический сдвиг) валидна
        const rotated = [...ids.slice(1), ids[0]];
        expect(() => assertReorderIds(rotated, columns)).not.toThrow();
        // Дубликат id отбрасывается
        expect(() => assertReorderIds([...rotated, rotated[0]], columns)).toThrow();
        // Пропуск столбца отбрасывается
        expect(() => assertReorderIds(rotated.slice(0, -1), columns)).toThrow();
        // Чужой id отбрасывается
        expect(() => assertReorderIds([...rotated.slice(0, -1), 'foreign-id'], columns)).toThrow();
      }),
    );
  });
});
// ============================================================
// [END: Fuzz-тесты порядка столбцов]
// ============================================================
