// ============================================================
// [START: Unit-тесты localStorage-адаптера]
// Адаптер работает с внедрённым хранилищем: вместо window.localStorage
// подставляется Map-заглушка — тесты не зависят от браузера.
// Задачи изолированы по владельцу: list/listArchived фильтруются,
// мутации чужих задач невозможны, демо-сид генерируется на владельца.
// ============================================================
import { describe, expect, it } from 'vitest';
import type { CustomThemeColors } from '../../src/types';
import { LocalStorageApi, type StorageLike } from '../../src/lib/localStorageApi';
import type { Settings, Task, TaskInput } from '../../src/types';

class MemoryStorage implements StorageLike {
  private map = new Map<string, string>();

  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }
}

/**
 * Базовый валидный ввод задачи БЕЗ столбца: столбец подставляется
 * от доски владельца (v1.42.0 — у каждой доски свой набор,
 * литерального 'todo' больше не существует).
 */
const baseTaskInput: Omit<TaskInput, 'columnId'> = {
  title: 'Подготовить демо',
  description: 'Показать канбан',
  deadline: new Date(Date.now() + 86_400_000).toISOString(),
  priority: 'high',
  tags: ['демо'],
};

/**
 * Валидный ввод задачи: столбец — первый столбец дефолтной доски
 * владельца (boards.list сеет доску и её столбцы при пустоте).
 */
async function taskInputFor(api: LocalStorageApi, ownerId: string): Promise<TaskInput> {
  const { boards } = await api.boards.list(ownerId);
  const columns = await api.columns.list(boards[0].id);
  return { ...baseTaskInput, columnId: columns[0].id };
}

/**
 * Дефолтная доска владельца и её столбцы: first (To Do), mid
 * (In Progress), done (Done) — реальные id доски (v1.42.0).
 */
async function boardColumnsFor(api: LocalStorageApi, ownerId: string) {
  const { boards } = await api.boards.list(ownerId);
  const board = boards[0];
  const columns = await api.columns.list(board.id);
  return { board, columns, first: columns[0], mid: columns[1], done: columns[2] };
}

describe('LocalStorageApi — задачи', () => {
  it('создаёт задачу и возвращает её из списка', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    const input = await taskInputFor(api, 'local');
    const created = await api.tasks.create(input, 'local');

    expect(created.id).toBeTruthy();
    expect(created.title).toBe('Подготовить демо');
    expect(created.createdAt).toBe(created.updatedAt);
    expect(created.columnId).toBe(input.columnId);
    expect(created.ownerId).toBe('local');

    const all = await api.tasks.list('local');
    expect(all).toHaveLength(1);
    expect(all[0].id).toBe(created.id);
  });

  it('обновляет только переданные поля', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    const input = await taskInputFor(api, 'local');
    const created = await api.tasks.create(input, 'local');
    const { done } = await boardColumnsFor(api, 'local');

    const updated = await api.tasks.update(
      created.id,
      { columnId: done.id, priority: 'low' },
      'local',
    );
    expect(updated.columnId).toBe(done.id);
    expect(updated.priority).toBe('low');
    expect(updated.title).toBe('Подготовить демо'); // не затронуто патчем
    expect(updated.tags).toEqual(['демо']);
  });

  it('update чужой задачи (другой владелец) — «не найдена» (SEC-004)', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    const created = await api.tasks.create(await taskInputFor(api, 'local'), 'local');

    await expect(api.tasks.update(created.id, { title: 'взлом' }, 'чужой')).rejects.toThrow(
      'Задача не найдена',
    );
    // задача не пострадала
    expect((await api.tasks.list('local'))[0].title).toBe('Подготовить демо');
  });

  it('удаляет задачу и сообщает об отсутствии', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    const created = await api.tasks.create(await taskInputFor(api, 'local'), 'local');

    expect(await api.tasks.remove(created.id, 'local')).toBe(true);
    expect(await api.tasks.list('local')).toHaveLength(0);
    expect(await api.tasks.remove(created.id, 'local')).toBe(false);
  });

  it('обновление несуществующей задачи — ошибка', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    await expect(api.tasks.update('нет-такого-id', { title: 'x' }, 'local')).rejects.toThrow(
      'Задача не найдена',
    );
  });

  it.each([
    ['пустое название', { title: '   ' }],
    ['неверный приоритет', { priority: 'urgent' as never }],
    ['сломанная дата', { deadline: 'завтра' }],
    ['пустой столбец', { columnId: '' }],
  ])('отклоняет некорректный вход: %s', async (_, patch) => {
    const api = new LocalStorageApi(new MemoryStorage());
    const input = { ...(await taskInputFor(api, 'local')), ...patch };
    await expect(api.tasks.create(input, 'local')).rejects.toThrow();
  });

  it.each([
    ['пустой владелец', ''],
    ['нестроковый владелец', undefined as never],
    ['слишком длинный владелец', 'x'.repeat(65)],
  ])('отклоняет некорректного владельца: %s', async (_, ownerId) => {
    const api = new LocalStorageApi(new MemoryStorage());
    await expect(api.tasks.create(await taskInputFor(api, 'local'), ownerId)).rejects.toThrow();
  });

  it('создание задачи с несуществующим столбцом — ошибка', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    const input = await taskInputFor(api, 'local');
    await expect(
      api.tasks.create({ ...input, columnId: 'нет-такого-столбца' }, 'local'),
    ).rejects.toThrow('Столбец не найден');
  });

  it('задача не может встать в столбец ЧУЖОЙ доски (v1.42.0)', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    const local = await boardColumnsFor(api, 'local');
    const foreign = await api.boards.createBoard('local', { name: 'Вторая доска' });
    const foreignColumns = await api.columns.list(foreign.id);
    // столбец другой доски при явной boardId своей — ошибка
    await expect(
      api.tasks.create(
        { ...baseTaskInput, columnId: foreignColumns[0].id, boardId: local.board.id },
        'local',
      ),
    ).rejects.toThrow('Столбец не найден');
    // и наоборот: своя boardId по умолчанию + чужой столбец
    await expect(
      api.tasks.create({ ...baseTaskInput, columnId: foreignColumns[0].id }, 'local'),
    ).rejects.toThrow('Столбец не найден');
  });

  it('переживает «перезапуск»: данные читаются из того же хранилища', async () => {
    const storage = new MemoryStorage();
    const first = new LocalStorageApi(storage);
    const created = await first.tasks.create(await taskInputFor(first, 'local'), 'local');

    const second = new LocalStorageApi(storage); // новое «приложение»
    const all = await second.tasks.list('local');
    expect(all.map((t) => t.id)).toEqual([created.id]);
  });

  it('мигрирует старые задачи без columnId: columnId берётся из status', async () => {
    const storage = new MemoryStorage();
    // Пишем «легаси»-записи напрямую, минуя адаптер
    const legacy = [
      { id: 'legacy-1', title: 'Старая', status: 'in_progress' },
      { id: 'legacy-2', title: 'Ещё старее', status: 'done' },
      { id: 'legacy-3', title: 'Без статуса' },
    ];
    storage.setItem('tm:tasks', JSON.stringify(legacy));

    const api = new LocalStorageApi(storage);
    const tasks = await api.tasks.list('local');
    expect(tasks.map((t) => t.columnId)).toEqual(['in_progress', 'done', 'todo']);
    // записи до авторизации достаются владельцу 'local'
    expect(tasks.every((t) => t.ownerId === 'local')).toBe(true);
  });
});

describe('LocalStorageApi — изоляция задач по владельцу', () => {
  it('list одного владельца не видит задачи другого', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    const inputA = await taskInputFor(api, 'owner-a');
    const inputB = await taskInputFor(api, 'owner-b');
    await api.tasks.create(inputA, 'owner-a');
    await api.tasks.create({ ...inputB, title: 'Задача Б' }, 'owner-b');

    const listA = await api.tasks.list('owner-a');
    expect(listA).toHaveLength(1);
    expect(listA[0].title).toBe('Подготовить демо');
    expect(listA[0].ownerId).toBe('owner-a');

    expect(await api.tasks.list('owner-b')).toHaveLength(1);
    expect(await api.tasks.list('owner-c')).toHaveLength(0);
  });

  it('listArchived изолирован по владельцу', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    const taskA = await api.tasks.create(await taskInputFor(api, 'owner-a'), 'owner-a');
    const taskB = await api.tasks.create(
      { ...(await taskInputFor(api, 'owner-b')), title: 'Задача Б' },
      'owner-b',
    );
    await api.tasks.archive(taskA.id, 'owner-a');
    await api.tasks.archive(taskB.id, 'owner-b');

    expect((await api.tasks.listArchived('owner-a')).map((t) => t.id)).toEqual([taskA.id]);
    expect((await api.tasks.listArchived('owner-b')).map((t) => t.id)).toEqual([taskB.id]);
    expect(await api.tasks.listArchived('owner-c')).toHaveLength(0);
  });

  it('удаление чужой задачи возвращает false и не трогает её', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    const created = await api.tasks.create(await taskInputFor(api, 'owner-a'), 'owner-a');

    expect(await api.tasks.remove(created.id, 'owner-b')).toBe(false);
    expect(await api.tasks.list('owner-a')).toHaveLength(1);
    // свой владелец удаляет успешно
    expect(await api.tasks.remove(created.id, 'owner-a')).toBe(true);
  });

  it('архивация/восстановление чужой задачи — «Задача не найдена»', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    const created = await api.tasks.create(await taskInputFor(api, 'owner-a'), 'owner-a');

    await expect(api.tasks.archive(created.id, 'owner-b')).rejects.toThrow('Задача не найдена');
    // задача не тронута
    expect((await api.tasks.list('owner-a')).map((t) => t.id)).toEqual([created.id]);

    await api.tasks.archive(created.id, 'owner-a');
    await expect(api.tasks.restore(created.id, 'owner-b')).rejects.toThrow('Задача не найдена');
    expect((await api.tasks.listArchived('owner-a')).map((t) => t.id)).toEqual([created.id]);
  });

  it('archiveDone архивирует только выполненные задачи владельца', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    const doneA = (await boardColumnsFor(api, 'owner-a')).done;
    const doneB = (await boardColumnsFor(api, 'owner-b')).done;
    const openA = await taskInputFor(api, 'owner-a');
    await api.tasks.create({ ...baseTaskInput, columnId: doneA.id, tags: [] }, 'owner-a');
    await api.tasks.create({ ...baseTaskInput, columnId: doneB.id, tags: [] }, 'owner-b');
    await api.tasks.create(openA, 'owner-a'); // невыполненная

    const count = await api.tasks.archiveDone(undefined, 'owner-a');

    expect(count).toBe(1);
    expect((await api.tasks.list('owner-a')).map((t) => t.title)).toEqual(['Подготовить демо']);
    // выполненная задача владельца b не тронута
    expect(await api.tasks.list('owner-b')).toHaveLength(1);
    expect(await api.tasks.listArchived('owner-a')).toHaveLength(1);
  });

  it('session.setOwner запоминает владельца (симметрия с main)', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    expect(api.currentOwnerId).toBe('local');

    await api.session.setOwner('owner-42');
    expect(api.currentOwnerId).toBe('owner-42');

    await expect(api.session.setOwner('')).rejects.toThrow();
  });
});

describe('LocalStorageApi — столбцы (v1.42.0: в разрезе досок)', () => {
  it('дефолтная доска получает три дефолтных столбца', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    const { columns } = await boardColumnsFor(api, 'local');

    expect(columns).toHaveLength(3);
    expect(columns.map((c) => c.title)).toEqual(['To Do', 'In Progress', 'Done']);
    expect(columns.filter((c) => c.isDone)).toHaveLength(1);
    expect(columns[2].isDone).toBe(true);
    // повторное чтение той же доски — без пересеивания
    expect(await api.columns.list((await boardColumnsFor(api, 'local')).board.id)).toHaveLength(3);
  });

  it('create добавляет столбец с isDone=false и позицией max+1', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    const { board } = await boardColumnsFor(api, 'local');
    const created = await api.columns.create(board.id, { title: 'Ревью', color: 'rose' });

    expect(created.id).toBeTruthy();
    expect(created.title).toBe('Ревью');
    expect(created.color).toBe('rose');
    expect(created.isDone).toBe(false);
    expect(created.position).toBe(3);

    const columns = await api.columns.list(board.id);
    expect(columns.map((c) => c.title)).toEqual(['To Do', 'In Progress', 'Done', 'Ревью']);
  });

  it('create на несуществующую доску — ошибка', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    await expect(
      api.columns.create('нет-доски', { title: 'Ревью', color: 'teal' }),
    ).rejects.toThrow('Доска не найдена');
  });

  it('create нормализует невалидный цвет в slate', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    const { board } = await boardColumnsFor(api, 'local');
    const created = await api.columns.create(board.id, {
      title: 'Ревью',
      color: 'indigo' as never,
    });
    expect(created.color).toBe('slate');
  });

  it('create отклоняет дубликат названия на ДОСКЕ (без учёта регистра)', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    const { board } = await boardColumnsFor(api, 'local');
    await expect(api.columns.create(board.id, { title: 'to do', color: 'teal' })).rejects.toThrow(
      'Столбец «to do» уже существует',
    );
  });

  it('одинаковые названия на РАЗНЫХ досках допустимы (v1.42.0)', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    const first = await boardColumnsFor(api, 'local');
    // на первой доске — свой «Ревью»
    await api.columns.create(first.board.id, { title: 'Ревью', color: 'teal' });
    const second = await api.boards.createBoard('local', { name: 'Вторая доска' });

    // тот же «Ревью» на второй доске — НЕ дубликат: наборы изолированы
    const created = await api.columns.create(second.id, { title: 'Ревью', color: 'rose' });
    expect(created.title).toBe('Ревью');
    // у каждой доски по четыре столбца, свои экземпляры
    expect(await api.columns.list(first.board.id)).toHaveLength(4);
    expect(await api.columns.list(second.id)).toHaveLength(4);
    const firstReview = (await api.columns.list(first.board.id)).find((c) => c.title === 'Ревью');
    expect(firstReview?.id).not.toBe(created.id);
  });

  it('create отклоняет пустое и слишком длинное название', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    const { board } = await boardColumnsFor(api, 'local');
    await expect(api.columns.create(board.id, { title: '   ', color: 'teal' })).rejects.toThrow(
      'Укажите название столбца',
    );
    await expect(
      api.columns.create(board.id, { title: 'а'.repeat(41), color: 'teal' }),
    ).rejects.toThrow('не больше');
  });

  it('rename меняет название и не даёт дубликат с другими столбцами', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    const { first, mid, done } = await boardColumnsFor(api, 'local');
    const renamed = await api.columns.rename(first.id, 'Бэклог');
    expect(renamed.title).toBe('Бэклог');

    // своё имя оставить можно (сравнение без учёта самого столбца)
    expect((await api.columns.rename(first.id, 'бэклог')).title).toBe('бэклог');
    // а имя соседа — нельзя
    await expect(api.columns.rename(first.id, done.title)).rejects.toThrow('уже существует');
    expect(mid.title).toBe('In Progress');
  });

  it('rename несуществующего столбца — ошибка', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    await expect(api.columns.rename('нет-такого', 'X')).rejects.toThrow('Столбец не найден');
  });

  it('reorder переписывает position (0..n-1) и возвращает столбцы по новому порядку', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    const { board, first, mid, done } = await boardColumnsFor(api, 'local');

    const reordered = await api.columns.reorder(board.id, [done.id, first.id, mid.id]);

    expect(reordered.map((c) => c.id)).toEqual([done.id, first.id, mid.id]);
    expect(reordered.map((c) => c.position)).toEqual([0, 1, 2]);
    // порядок сохранён в хранилище — переживает «перезапуск»
    expect((await api.columns.list(board.id)).map((c) => c.id)).toEqual([
      done.id,
      first.id,
      mid.id,
    ]);
    // поля столбцов не потеряны
    expect(reordered.find((c) => c.id === done.id)?.isDone).toBe(true);
  });

  it('reorder: пропуск/лишний/подмена/дубль id — ошибка, порядок не меняется', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    const { board, first, mid, done } = await boardColumnsFor(api, 'local');

    await expect(api.columns.reorder(board.id, [first.id, done.id])).rejects.toThrow(
      'Список столбцов для сортировки неполон',
    );
    await expect(
      api.columns.reorder(board.id, [first.id, mid.id, done.id, 'ghost']),
    ).rejects.toThrow('Список столбцов для сортировки неполон');
    await expect(api.columns.reorder(board.id, [first.id, mid.id, 'ghost'])).rejects.toThrow(
      'Столбец не найден',
    );
    await expect(api.columns.reorder(board.id, [first.id, first.id, done.id])).rejects.toThrow(
      'Дубликат столбца в списке сортировки',
    );

    // ни одна неудачная попытка не переписала позиции
    expect((await api.columns.list(board.id)).map((c) => c.id)).toEqual([
      first.id,
      mid.id,
      done.id,
    ]);
  });

  it('reorder с id столбца ДРУГОЙ доски — ошибка (v1.42.0)', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    const { board, first, mid, done } = await boardColumnsFor(api, 'local');
    const second = await api.boards.createBoard('local', { name: 'Вторая доска' });
    const secondFirst = (await api.columns.list(second.id))[0];

    await expect(api.columns.reorder(board.id, [first.id, mid.id, secondFirst.id])).rejects.toThrow(
      'Столбец не найден',
    );
    expect(done).toBeTruthy();
  });

  it('remove запрещает удалять столбец Done', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    const { done } = await boardColumnsFor(api, 'local');
    await expect(api.columns.remove(done.id)).rejects.toThrow('Столбец Done удалить нельзя');
  });

  it('remove запрещает удалять последний столбец', async () => {
    const storage = new MemoryStorage();
    // доска из одного кастомного столбца (Done уже удалён напрямую)
    const board = {
      id: 'b-solo',
      ownerId: 'local',
      folderId: null,
      name: 'Соло',
      position: 0,
      createdAt: new Date().toISOString(),
    };
    storage.setItem('tm:boards', JSON.stringify([board]));
    storage.setItem(
      'tm:columns-by-board',
      JSON.stringify({
        'b-solo': [
          {
            id: 'solo',
            title: 'Solo',
            position: 0,
            color: 'teal',
            isDone: false,
            createdAt: new Date().toISOString(),
          },
        ],
      }),
    );

    const api = new LocalStorageApi(storage);
    await expect(api.columns.remove('solo')).rejects.toThrow('Нельзя удалить последний столбец');
  });

  it('remove пустого столбца работает', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    const { board, columns } = await boardColumnsFor(api, 'local');
    const created = await api.columns.create(board.id, { title: 'Ревью', color: 'teal' });
    await api.columns.remove(created.id);
    expect((await api.columns.list(board.id)).map((c) => c.id)).toEqual(columns.map((c) => c.id));
  });

  it('remove столбца с задачами без moveToColumnId — ошибка', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    const { first } = await boardColumnsFor(api, 'local');
    await api.tasks.create({ ...baseTaskInput, columnId: first.id }, 'local');

    await expect(api.columns.remove(first.id)).rejects.toThrow('В столбце есть задачи');
  });

  it('remove переносит задачи в указанный столбец', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    const { board, first, mid, done } = await boardColumnsFor(api, 'local');
    const task = await api.tasks.create({ ...baseTaskInput, columnId: first.id }, 'local');

    await api.columns.remove(first.id, mid.id);

    expect((await api.columns.list(board.id)).map((c) => c.id)).toEqual([mid.id, done.id]);
    const tasks = await api.tasks.list('local');
    expect(tasks.map((t) => t.columnId)).toEqual([mid.id]);
    expect(tasks[0].id).toBe(task.id);
    expect(tasks[0].title).toBe('Подготовить демо'); // данные задачи не потеряны
  });

  it('remove отклоняет несуществующий, совпадающий и ЧУЖОЙ доске moveToColumnId', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    const { first } = await boardColumnsFor(api, 'local');
    await api.tasks.create({ ...baseTaskInput, columnId: first.id }, 'local');
    const second = await api.boards.createBoard('local', { name: 'Вторая доска' });
    const secondFirst = (await api.columns.list(second.id))[0];

    await expect(api.columns.remove(first.id, 'нет-такого')).rejects.toThrow(
      'Столбец для переноса не найден',
    );
    await expect(api.columns.remove(first.id, first.id)).rejects.toThrow(
      'Нельзя переносить задачи в удаляемый столбец',
    );
    // v1.42.0: столбец другой доски — не цель для переноса
    await expect(api.columns.remove(first.id, secondFirst.id)).rejects.toThrow(
      'Столбец для переноса не найден',
    );
  });

  it('мигрирует старые задачи при удалении столбца, куда они «смотрели»', async () => {
    const storage = new MemoryStorage();
    storage.setItem(
      'tm:tasks',
      JSON.stringify([{ id: 'l1', title: 'Легаси', status: 'in_progress' }]),
    );

    const api = new LocalStorageApi(storage);
    // boards.list подложил дефолтную доску, бэкфилл перемапил
    // 'in_progress' в столбец этой доски — теперь удаляем его
    const { board, mid, done } = await boardColumnsFor(api, 'local');
    const tasks = await api.tasks.list('local');
    expect(tasks[0].columnId).toBe(mid.id);
    await api.columns.remove(mid.id, done.id);
    expect((await api.tasks.list('local')).map((t) => t.columnId)).toEqual([done.id]);
    expect(board).toBeTruthy();
  });

  it('миграция: прежний общий набор клонируется каждой доске, задачи перемапливаются', async () => {
    const storage = new MemoryStorage();
    // «старое» хранилище: общие столбцы + две доски + задача у второй
    storage.setItem(
      'tm:columns',
      JSON.stringify([
        {
          id: 'todo',
          title: 'To Do',
          position: 0,
          color: 'slate',
          isDone: false,
          createdAt: '2026-01-01T00:00:00.000Z',
        },
        {
          id: 'done',
          title: 'Done',
          position: 1,
          color: 'emerald',
          isDone: true,
          createdAt: '2026-01-01T00:00:00.000Z',
        },
        {
          id: 'extra',
          title: 'Ревью',
          position: 2,
          color: 'teal',
          isDone: false,
          createdAt: '2026-01-01T00:00:00.000Z',
        },
      ]),
    );
    storage.setItem(
      'tm:boards',
      JSON.stringify([
        {
          id: 'b1',
          ownerId: 'local',
          folderId: null,
          name: 'Первая',
          position: 0,
          createdAt: '2026-01-01T00:00:00.000Z',
        },
        {
          id: 'b2',
          ownerId: 'local',
          folderId: null,
          name: 'Вторая',
          position: 1,
          createdAt: '2026-01-01T00:00:00.000Z',
        },
      ]),
    );
    storage.setItem(
      'tm:tasks',
      JSON.stringify([
        { id: 't1', title: 'На второй доске', columnId: 'extra', ownerId: 'local', boardId: 'b2' },
      ]),
    );

    const api = new LocalStorageApi(storage);
    const first = await api.columns.list('b1');
    const second = await api.columns.list('b2');
    // каждая доска получила СВОЮ копию набора (три столбца)
    expect(first.map((c) => c.title)).toEqual(['To Do', 'Done', 'Ревью']);
    expect(second.map((c) => c.title)).toEqual(['To Do', 'Done', 'Ревью']);
    // id копий свежие и не пересекаются между досками
    expect(new Set([...first, ...second].map((c) => c.id)).size).toBe(6);
    expect(first.some((c) => c.id === 'todo')).toBe(false);
    // семантика isDone перенесена
    expect(second.find((c) => c.title === 'Done')?.isDone).toBe(true);
    // задача второй доски перемаплена в копию «Ревью» этой доски
    const review = second.find((c) => c.title === 'Ревью');
    expect((await api.tasks.list('local')).find((t) => t.id === 't1')?.columnId).toBe(review?.id);
    // прежний общий ключ удалён
    expect(storage.getItem('tm:columns')).toBeNull();
  });
});

describe('LocalStorageApi — архив', () => {
  it('полный сценарий: archive → list не видит, listArchived видит → restore → обратно', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    const input = await taskInputFor(api, 'local');
    const created = await api.tasks.create(input, 'local');

    const archived = await api.tasks.archive(created.id, 'local');
    expect(archived.archived).toBe(true);
    expect(archived.archivedAt).toBeTruthy();
    expect(archived.columnId).toBe(input.columnId); // столбец не меняется

    // доска не видит задачу, архив — видит
    expect(await api.tasks.list('local')).toHaveLength(0);
    const archivedList = await api.tasks.listArchived('local');
    expect(archivedList.map((t) => t.id)).toEqual([created.id]);
    expect(archivedList[0].archived).toBe(true);

    // возврат на доску
    const restored = await api.tasks.restore(created.id, 'local');
    expect(restored.archived).toBe(false);
    expect(restored.archivedAt).toBeNull();
    expect(await api.tasks.list('local')).toHaveLength(1);
    expect(await api.tasks.listArchived('local')).toHaveLength(0);
  });

  it('архив переживает «перезапуск» приложения', async () => {
    const storage = new MemoryStorage();
    const first = new LocalStorageApi(storage);
    const created = await first.tasks.create(await taskInputFor(first, 'local'), 'local');
    await first.tasks.archive(created.id, 'local');

    const second = new LocalStorageApi(storage);
    expect(await second.tasks.list('local')).toHaveLength(0);
    expect((await second.tasks.listArchived('local')).map((t) => t.id)).toEqual([created.id]);
  });

  it('старые записи без полей архива читаются как «на доске»', async () => {
    const storage = new MemoryStorage();
    storage.setItem(
      'tm:tasks',
      JSON.stringify([{ id: 'old-1', title: 'Старая', columnId: 'todo' }]),
    );

    const api = new LocalStorageApi(storage);
    const tasks = await api.tasks.list('local');
    expect(tasks).toHaveLength(1);
    expect(tasks[0].archived).toBe(false);
    expect(tasks[0].archivedAt).toBeNull();
    expect(await api.tasks.listArchived('local')).toHaveLength(0);
  });

  it('archive/restore несуществующей задачи — ошибка', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    await expect(api.tasks.archive('нет-такого-id', 'local')).rejects.toThrow('Задача не найдена');
    await expect(api.tasks.restore('нет-такого-id', 'local')).rejects.toThrow('Задача не найдена');
  });

  it('archiveDone без тега архивирует только выполненные (isDone-столбец)', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    const { done } = await boardColumnsFor(api, 'local');
    const doneFirst = await api.tasks.create(
      { ...baseTaskInput, columnId: done.id, tags: [] },
      'local',
    );
    const doneSecond = await api.tasks.create(
      { ...baseTaskInput, columnId: done.id, tags: [] },
      'local',
    );
    const open = await api.tasks.create(await taskInputFor(api, 'local'), 'local');

    const count = await api.tasks.archiveDone(undefined, 'local');

    expect(count).toBe(2);
    expect((await api.tasks.listArchived('local')).map((t) => t.id).sort()).toEqual(
      [doneFirst.id, doneSecond.id].sort(),
    );
    expect((await api.tasks.list('local')).map((t) => t.id)).toEqual([open.id]);
  });

  it('archiveDone с тегом: только задачи тега, сравнение без учёта регистра', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    const { done } = await boardColumnsFor(api, 'local');
    await api.tasks.create(
      { ...baseTaskInput, title: 'Работа', columnId: done.id, tags: ['Работа'] },
      'local',
    );
    await api.tasks.create(
      { ...baseTaskInput, title: 'Дом', columnId: done.id, tags: ['дом'] },
      'local',
    );
    await api.tasks.create(
      { ...(await taskInputFor(api, 'local')), title: 'Открытая', tags: ['Работа'] },
      'local',
    );

    const count = await api.tasks.archiveDone('РАБОТА', 'local');

    expect(count).toBe(1);
    expect((await api.tasks.listArchived('local')).map((t) => t.title)).toEqual(['Работа']);
    // невыполненная с тем же тегом не тронута
    expect((await api.tasks.list('local')).map((t) => t.title).sort()).toEqual(['Дом', 'Открытая']);
  });

  it('archiveDone без выполненных возвращает 0', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    await api.tasks.create(await taskInputFor(api, 'local'), 'local'); // невыполненная

    expect(await api.tasks.archiveDone(undefined, 'local')).toBe(0);
    expect(await api.tasks.list('local')).toHaveLength(1);
  });

  it('archiveDoneInColumn архивирует выполненные только указанного столбца', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    const { done } = await boardColumnsFor(api, 'local');
    const doneTask = await api.tasks.create(
      { ...baseTaskInput, columnId: done.id, tags: [] },
      'local',
    );
    const open = await api.tasks.create(await taskInputFor(api, 'local'), 'local'); // в To Do

    const count = await api.tasks.archiveDoneInColumn(done.id, undefined, 'local');

    expect(count).toBe(1);
    expect((await api.tasks.listArchived('local')).map((t) => t.id)).toEqual([doneTask.id]);
    // задачи других столбцов не тронуты
    expect((await api.tasks.list('local')).map((t) => t.id)).toEqual([open.id]);
  });

  it('archiveDoneInColumn с тегом фильтрует по столбцу И тегу одновременно', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    const { done } = await boardColumnsFor(api, 'local');
    await api.tasks.create(
      { ...baseTaskInput, title: 'Релиз', columnId: done.id, tags: ['релиз'] },
      'local',
    );
    await api.tasks.create(
      { ...baseTaskInput, title: 'Быт', columnId: done.id, tags: ['дом'] },
      'local',
    );
    // тот же тег, но в другом столбце — не должен попасть в скоуп
    await api.tasks.create(
      { ...(await taskInputFor(api, 'local')), title: 'План релиза', tags: ['релиз'] },
      'local',
    );

    const count = await api.tasks.archiveDoneInColumn(done.id, 'РЕЛИЗ', 'local');

    expect(count).toBe(1);
    expect((await api.tasks.listArchived('local')).map((t) => t.title)).toEqual(['Релиз']);
    expect((await api.tasks.list('local')).map((t) => t.title).sort()).toEqual([
      'Быт',
      'План релиза',
    ]);
  });

  it('archiveDoneInColumn с пустым столбцом и пустым тегом возвращает 0', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    const { done } = await boardColumnsFor(api, 'local');
    await api.tasks.create(await taskInputFor(api, 'local'), 'local'); // невыполненная в To Do

    expect(await api.tasks.archiveDoneInColumn(done.id, undefined, 'local')).toBe(0);
    expect(await api.tasks.archiveDoneInColumn(done.id, '   ', 'local')).toBe(0);
    expect(await api.tasks.list('local')).toHaveLength(1);
  });

  it('archiveDoneInColumn не трогает уже архивированные задачи столбца', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    const { done } = await boardColumnsFor(api, 'local');
    const doneTask = await api.tasks.create(
      { ...baseTaskInput, columnId: done.id, tags: [] },
      'local',
    );
    await api.tasks.archive(doneTask.id, 'local');

    expect(await api.tasks.archiveDoneInColumn(done.id, undefined, 'local')).toBe(0);
    expect(await api.tasks.listArchived('local')).toHaveLength(1);
  });

  it('archiveDoneInColumn несуществующего столбца — ошибка', async () => {
    const api = new LocalStorageApi(new MemoryStorage());

    await expect(api.tasks.archiveDoneInColumn('ghost', undefined, 'local')).rejects.toThrow(
      'Столбец не найден',
    );
  });

  it('удаление архивной задачи вычищает её из архива', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    const created = await api.tasks.create(await taskInputFor(api, 'local'), 'local');
    await api.tasks.archive(created.id, 'local');

    expect(await api.tasks.remove(created.id, 'local')).toBe(true);
    expect(await api.tasks.listArchived('local')).toHaveLength(0);
    expect(await api.tasks.list('local')).toHaveLength(0);
    expect(await api.tasks.remove(created.id, 'local')).toBe(false);
  });

  it('listArchived сортирует по моменту архивации: новые выше', async () => {
    const storage = new MemoryStorage();
    // пишем архив напрямую: разные archivedAt
    const archivedRecord = (id: string, title: string, archivedAt: string) => ({
      id,
      title,
      description: '',
      deadline: null,
      priority: 'medium',
      tags: [],
      columnId: 'done',
      ownerId: 'local',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      archived: true,
      archivedAt,
    });
    storage.setItem('tm:columns', JSON.stringify([]));
    storage.setItem(
      'tm:tasks',
      JSON.stringify([
        archivedRecord('a-old', 'Старая', '2026-01-01T00:00:00.000Z'),
        archivedRecord('b-new', 'Новая', '2026-02-01T00:00:00.000Z'),
      ]),
    );

    const api = new LocalStorageApi(storage);
    const ids = (await api.tasks.listArchived('local')).map((t) => t.id);
    expect(ids).toEqual(['b-new', 'a-old']);
  });
});

describe('LocalStorageApi — настройки', () => {
  it('возвращает дефолты при пустом хранилище', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    const settings = await api.settings.getAll();
    expect(settings.theme).toBe('system');
    expect(settings.colorProfile).toBe('default');
    expect(settings.language).toBe('ru');
    expect(settings.notificationsEnabled).toBe(true);
    expect(settings.deadlineThresholdHours).toBe(24);
    expect(settings.onboarded).toBe(false);
  });

  it('сохраняет и возвращает настройки', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    const saved = await api.settings.set({ theme: 'dark', onboarded: true });

    expect(saved.theme).toBe('dark');
    expect(saved.onboarded).toBe(true);
    expect(await api.settings.getAll()).toEqual(saved);
  });

  it('сохраняет и читает язык интерфейса', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    const saved = await api.settings.set({ language: 'en' });
    expect(saved.language).toBe('en');
    expect((await api.settings.getAll()).language).toBe('en');

    // обратное переключение на русский
    expect((await api.settings.set({ language: 'ru' })).language).toBe('ru');
  });

  it('отклоняет некорректный язык интерфейса', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    await expect(api.settings.set({ language: 'de' as never })).rejects.toThrow(
      'Некорректный язык интерфейса',
    );
    // неверное значение не записалось — остаётся дефолт
    expect((await api.settings.getAll()).language).toBe('ru');
  });

  it('санитизирует невалидный язык в сохранённых настройках (зеркало репозитория)', async () => {
    const storage = new MemoryStorage();
    storage.setItem(
      'tm:settings',
      JSON.stringify({ theme: 'dark', language: 'de', deadlineThresholdHours: 6 }),
    );

    const api = new LocalStorageApi(storage);
    const settings = await api.settings.getAll();
    // theme/threshold читаются как записаны, язык — заменён дефолтом
    expect(settings.theme).toBe('dark');
    expect(settings.deadlineThresholdHours).toBe(6);
    expect(settings.language).toBe('ru');
  });

  it('сохраняет и читает цветовой профиль (в т.ч. пустое хранилище → default)', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    expect((await api.settings.getAll()).colorProfile).toBe('default');

    const saved = await api.settings.set({ colorProfile: 'ocean' });
    expect(saved.colorProfile).toBe('ocean');
    expect((await api.settings.getAll()).colorProfile).toBe('ocean');

    // обратное переключение на «Стандарт»
    expect((await api.settings.set({ colorProfile: 'default' })).colorProfile).toBe('default');
  });

  it('отклоняет некорректный цветовой профиль', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    await expect(api.settings.set({ colorProfile: 'неон' as never })).rejects.toThrow(
      'Некорректный цветовой профиль',
    );
    // неверное значение не записалось — остаётся дефолт
    expect((await api.settings.getAll()).colorProfile).toBe('default');
  });

  it('санитизирует невалидный профиль в сохранённых настройках (зеркало репозитория)', async () => {
    const storage = new MemoryStorage();
    storage.setItem('tm:settings', JSON.stringify({ colorProfile: 'неон', theme: 'dark' }));

    const api = new LocalStorageApi(storage);
    const settings = await api.settings.getAll();
    // theme читается как записана, профиль — заменён дефолтом
    expect(settings.colorProfile).toBe('default');
    expect(settings.theme).toBe('dark');
  });

  it.each([
    ['неверная тема', { theme: 'неон' as never }],
    ['неверный порог', { deadlineThresholdHours: 5 as never }],
  ])('отклоняет некорректный патч: %s', async (_, patch) => {
    const api = new LocalStorageApi(new MemoryStorage());
    await expect(api.settings.set(patch)).rejects.toThrow();
  });
});

describe('LocalStorageApi — сброс данных (deleteAll)', () => {
  it('удаляет все задачи владельца, включая архив, и возвращает число', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    const inputA = await taskInputFor(api, 'owner-a');
    const doneA = (await boardColumnsFor(api, 'owner-a')).done;
    const first = await api.tasks.create(inputA, 'owner-a');
    const second = await api.tasks.create({ ...inputA, title: 'Вторая' }, 'owner-a');
    const done = await api.tasks.create({ ...inputA, columnId: doneA.id }, 'owner-a');
    await api.tasks.archive(done.id, 'owner-a');
    expect(await api.tasks.listArchived('owner-a')).toHaveLength(1);

    const removed = await api.tasks.deleteAll('owner-a');

    expect(removed).toBe(3);
    expect(await api.tasks.list('owner-a')).toHaveLength(0);
    expect(await api.tasks.listArchived('owner-a')).toHaveLength(0);
    // задачи больше не существуют (повторное удаление — 0)
    expect(await api.tasks.deleteAll('owner-a')).toBe(0);
    expect(await api.tasks.remove(first.id, 'owner-a')).toBe(false);
    expect(await api.tasks.remove(second.id, 'owner-a')).toBe(false);
  });

  it('удаляет только задачи своего владельца', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    const inputA = await taskInputFor(api, 'owner-a');
    const inputB = await taskInputFor(api, 'owner-b');
    const doneB = (await boardColumnsFor(api, 'owner-b')).done;
    await api.tasks.create(inputA, 'owner-a');
    const foreign = await api.tasks.create({ ...inputB, title: 'Чужая' }, 'owner-b');
    const foreignDone = await api.tasks.create({ ...inputB, columnId: doneB.id }, 'owner-b');
    await api.tasks.archive(foreignDone.id, 'owner-b');

    const removed = await api.tasks.deleteAll('owner-a');

    expect(removed).toBe(1);
    // задачи владельца b не тронуты — и доска, и архив
    expect((await api.tasks.list('owner-b')).map((t) => t.id)).toEqual([foreign.id]);
    expect(await api.tasks.listArchived('owner-b')).toHaveLength(1);
  });

  it('возвращает 0 без задач владельца (это не ошибка)', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    await api.tasks.create(await taskInputFor(api, 'owner-a'), 'owner-a');

    expect(await api.tasks.deleteAll('owner-empty')).toBe(0);
    expect(await api.tasks.list('owner-a')).toHaveLength(1);
  });

  it.each([
    ['пустой владелец', ''],
    ['нестроковый владелец', undefined as never],
  ])('отклоняет некорректного владельца: %s', async (_, ownerId) => {
    const api = new LocalStorageApi(new MemoryStorage());
    await expect(api.tasks.deleteAll(ownerId)).rejects.toThrow();
  });
});

describe('LocalStorageApi — демо-данные', () => {
  it('ensureSeed наполняет хранилище демо-задачами владельца однократно', async () => {
    const storage = new MemoryStorage();
    const api = new LocalStorageApi(storage);
    api.ensureSeed('local');
    api.ensureSeed('local'); // повторный вызов ничего не должен добавить

    // boards.list подкладывает дефолтную доску и перемапляет
    // дефолтные id демо-задач в столбцы этой доски (v1.42.0)
    const { columns, done } = await boardColumnsFor(api, 'local');
    const all = await api.tasks.list('local');
    expect(all.length).toBe(4);
    expect(all.every((t) => t.ownerId === 'local')).toBe(true);
    const columnIds = new Set(columns.map((c) => c.id));
    expect(all.every((t) => columnIds.has(t.columnId))).toBe(true);
    expect(all.some((t) => t.columnId === done.id)).toBe(true);
  });

  it('сид-задачи раскладываются по дефолтным столбцам ДОСКИ', async () => {
    const storage = new MemoryStorage();
    const api = new LocalStorageApi(storage);
    api.ensureSeed('local');

    const { board, columns } = await boardColumnsFor(api, 'local');
    const tasks: Task[] = await api.tasks.list('local');
    const columnIds = new Set(columns.map((c) => c.id));
    expect(tasks.every((t) => columnIds.has(t.columnId))).toBe(true);
    // у другой доски — свой набор, демо-задачи в него не попадают
    const second = await api.boards.createBoard('local', { name: 'Вторая' });
    const secondIds = new Set((await api.columns.list(second.id)).map((c) => c.id));
    expect(tasks.some((t) => secondIds.has(t.columnId))).toBe(false);
    expect(board).toBeTruthy();
  });

  it('сид генерируется для нового владельца и не виден другим', async () => {
    const storage = new MemoryStorage();
    const api = new LocalStorageApi(storage);
    api.ensureSeed('owner-a');

    // демо-задачи принадлежат только владельцу owner-a
    expect(await api.tasks.list('owner-a')).toHaveLength(4);
    expect(await api.tasks.list('local')).toHaveLength(0);
    expect(await api.tasks.list('owner-b')).toHaveLength(0);

    // повторный вызов для того же владельца ничего не добавляет
    api.ensureSeed('owner-a');
    expect(await api.tasks.list('owner-a')).toHaveLength(4);

    // другой владелец получает свой собственный сид
    api.ensureSeed('owner-b');
    expect(await api.tasks.list('owner-b')).toHaveLength(4);
    expect(await api.tasks.list('owner-a')).toHaveLength(4);
  });

  it('старый флаг tm:seeded валиден только для владельца local', async () => {
    const storage = new MemoryStorage();
    storage.setItem('tm:seeded', 'true');
    const api = new LocalStorageApi(storage);

    // для 'local' сид не пересеивается (считается выполненным)
    api.ensureSeed('local');
    expect(await api.tasks.list('local')).toHaveLength(0);

    // а новый владелец всё равно получает демо-задачи
    api.ensureSeed('owner-new');
    expect(await api.tasks.list('owner-new')).toHaveLength(4);
  });

  it('ensureSeed не затирает чужие задачи и не пересеивает при своих', async () => {
    const storage = new MemoryStorage();
    const api = new LocalStorageApi(storage);
    await api.tasks.create(await taskInputFor(api, 'owner-existing'), 'owner-existing');
    api.ensureSeed('owner-existing');

    // у владельца уже есть задача — демо-данные не добавляются
    expect(await api.tasks.list('owner-existing')).toHaveLength(1);
    // но другому владельцу сид создаётся
    api.ensureSeed('owner-fresh');
    expect(await api.tasks.list('owner-fresh')).toHaveLength(4);
    expect(await api.tasks.list('owner-existing')).toHaveLength(1);
  });
});

describe('LocalStorageApi — цвет столбца (columns.setColor)', () => {
  it('меняет цвет существующего столбца и возвращает обновлённый', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    const { board, first } = await boardColumnsFor(api, 'local');
    // дефолтный To Do — slate
    expect((await api.columns.list(board.id)).find((c) => c.id === first.id)?.color).toBe('slate');

    const updated = await api.columns.setColor(first.id, 'teal');
    expect(updated.id).toBe(first.id);
    expect(updated.color).toBe('teal');
    // остальные поля не тронуты
    expect(updated.title).toBe('To Do');
    expect(updated.position).toBe(0);
    // изменение записано в хранилище
    expect((await api.columns.list(board.id)).find((c) => c.id === first.id)?.color).toBe('teal');
  });

  it('цвет персистит между «перезапусками»', async () => {
    const storage = new MemoryStorage();
    const api = new LocalStorageApi(storage);
    const { board, mid, done } = await boardColumnsFor(api, 'local');
    await api.columns.setColor(mid.id, 'rose');
    await api.columns.setColor(done.id, 'slate');

    const reopened = new LocalStorageApi(storage);
    const columns = await reopened.columns.list(board.id);
    expect(columns.find((c) => c.id === mid.id)?.color).toBe('rose');
    expect(columns.find((c) => c.id === done.id)?.color).toBe('slate');
  });

  it('невалидный цвет — ошибка, цвет столбца не меняется', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    const { board, first } = await boardColumnsFor(api, 'local');
    await expect(api.columns.setColor(first.id, 'indigo' as never)).rejects.toThrow(
      'Некорректный цвет столбца',
    );
    expect((await api.columns.list(board.id)).find((c) => c.id === first.id)?.color).toBe('slate');
  });

  it('кастомный hex применяется и персистит между «перезапусками»', async () => {
    const storage = new MemoryStorage();
    const api = new LocalStorageApi(storage);
    const { board, first } = await boardColumnsFor(api, 'local');
    const updated = await api.columns.setColor(first.id, '#34a853');
    expect(updated.color).toBe('#34a853');
    expect((await api.columns.list(board.id)).find((c) => c.id === first.id)?.color).toBe(
      '#34a853',
    );

    const reopened = new LocalStorageApi(storage);
    expect((await reopened.columns.list(board.id)).find((c) => c.id === first.id)?.color).toBe(
      '#34a853',
    );
  });

  it('кастомный hex нормализуется при записи (короткая форма и регистр)', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    const { first } = await boardColumnsFor(api, 'local');
    expect((await api.columns.setColor(first.id, '#AbC')).color).toBe('#aabbcc');
    // запись без решётки — тоже валидный вход (нормализуется)
    expect((await api.columns.setColor(first.id, '34A853' as never)).color).toBe('#34a853');
  });

  it('некорректный кастомный hex — ошибка, как и невалидный именованный', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    const { board, first } = await boardColumnsFor(api, 'local');
    await expect(api.columns.setColor(first.id, '#GGG' as never)).rejects.toThrow(
      'Некорректный цвет столбца',
    );
    expect((await api.columns.list(board.id)).find((c) => c.id === first.id)?.color).toBe('slate');
  });

  it('несуществующий столбец — ошибка', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    await expect(api.columns.setColor('ghost', 'teal')).rejects.toThrow('Столбец не найден');
  });
});

describe('LocalStorageApi — цвета тегов (tags)', () => {
  it('colors пуст для нового владельца', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    expect(await api.tags.colors('local')).toEqual({});
  });

  it('setColor сохраняет и читает обратно, переживает «перезапуск»', async () => {
    const storage = new MemoryStorage();
    const api = new LocalStorageApi(storage);
    await api.tags.setColor('local', 'работа', 'amber');
    await api.tags.setColor('local', 'дом', 'purple');

    expect(await api.tags.colors('local')).toEqual({ работа: 'amber', дом: 'purple' });

    // тот же storage — новый экземпляр адаптера («перезапуск»)
    const reopened = new LocalStorageApi(storage);
    expect(await reopened.tags.colors('local')).toEqual({ работа: 'amber', дом: 'purple' });
  });

  it('повторная запись того же тега перезаписывает цвет', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    await api.tags.setColor('local', 'тег', 'rose');
    await api.tags.setColor('local', 'тег', 'teal');
    expect(await api.tags.colors('local')).toEqual({ тег: 'teal' });
  });

  it('тег обрезается от пробелов', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    await api.tags.setColor('local', '  работа  ', 'amber');
    expect(await api.tags.colors('local')).toEqual({ работа: 'amber' });
  });

  it('невалидный цвет — ошибка, запись не появляется', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    await expect(api.tags.setColor('local', 'тег', 'blue' as never)).rejects.toThrow(
      'Некорректный цвет тега',
    );
    expect(await api.tags.colors('local')).toEqual({});
  });

  it('кастомный hex сохраняется и читается, переживает «перезапуск»', async () => {
    const storage = new MemoryStorage();
    const api = new LocalStorageApi(storage);
    await api.tags.setColor('local', 'работа', '#34a853');
    expect(await api.tags.colors('local')).toEqual({ работа: '#34a853' });

    const reopened = new LocalStorageApi(storage);
    expect(await reopened.tags.colors('local')).toEqual({ работа: '#34a853' });
  });

  it('кастомный hex нормализуется при записи (короткая форма, регистр, без решётки)', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    await api.tags.setColor('local', 'тег', '#AbC');
    // запись без решётки — тоже валидный вход (нормализуется)
    await api.tags.setColor('local', 'тег2', '34A853' as never);
    expect(await api.tags.colors('local')).toEqual({ тег: '#aabbcc', тег2: '#34a853' });
  });

  it('некорректный кастомный hex отклоняется как невалидный именованный', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    await expect(api.tags.setColor('local', 'тег', '#GGG' as never)).rejects.toThrow(
      'Некорректный цвет тега',
    );
    await expect(api.tags.setColor('local', 'тег', 'rgb(1, 2, 3)' as never)).rejects.toThrow(
      'Некорректный цвет тега',
    );
    expect(await api.tags.colors('local')).toEqual({});
  });

  it('пустой/длинный тег и некорректный владелец — ошибка', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    await expect(api.tags.setColor('local', '   ', 'rose')).rejects.toThrow('Некорректный тег');
    await expect(api.tags.setColor('local', 'x'.repeat(25), 'rose')).rejects.toThrow('не больше');
    await expect(api.tags.setColor('', 'тег', 'rose')).rejects.toThrow('Некорректный владелец');
    await expect(api.tags.colors('')).rejects.toThrow('Некорректный владелец');
  });

  it('изоляция владельцев: один тег — разные цвета', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    await api.tags.setColor('owner-a', 'общий', 'rose');
    await api.tags.setColor('owner-b', 'общий', 'teal');
    // перезапись у одного не трогает другого
    await api.tags.setColor('owner-a', 'личный', 'pink');

    expect(await api.tags.colors('owner-a')).toEqual({ общий: 'rose', личный: 'pink' });
    expect(await api.tags.colors('owner-b')).toEqual({ общий: 'teal' });
  });

  it('colors возвращает копию: мутация результата не портит хранилище', async () => {
    const storage = new MemoryStorage();
    const api = new LocalStorageApi(storage);
    await api.tags.setColor('local', 'тег', 'amber');

    const colors = await api.tags.colors('local');
    colors['тег'] = 'pink';
    expect(await api.tags.colors('local')).toEqual({ тег: 'amber' });
  });

  it('повреждённое хранилище цветов тихо санитизируется', async () => {
    const storage = new MemoryStorage();
    // руками «сломанные» записи: невалидный цвет и мусорная структура
    storage.setItem(
      'tm:tag-colors',
      JSON.stringify({ local: { тег: 'indigo', ок: 'rose' }, мусор: 'не-объект' }),
    );
    const api = new LocalStorageApi(storage);
    expect(await api.tags.colors('local')).toEqual({ ок: 'rose' });
  });

  it('санитизация чтения: невалидный hex пропускается, валидный нормализуется', async () => {
    const storage = new MemoryStorage();
    // руками записанные кастомные цвета: один битый, один в верхнем регистре
    storage.setItem(
      'tm:tag-colors',
      JSON.stringify({ local: { битый: '#GGG', ок: '#ABCDEF', тоже: '34a853' } }),
    );
    const api = new LocalStorageApi(storage);
    expect(await api.tags.colors('local')).toEqual({ ок: '#abcdef', тоже: '#34a853' });
  });
});

describe('LocalStorageApi — пользовательские темы', () => {
  const COLORS: CustomThemeColors = {
    appBg: '#f1f5f9',
    columns: '#f8fafc',
    cards: '#ffffff',
    font: '#0f172a',
    modals: '#ffffff',
    lists: '#ffffff',
  };

  it('пустое хранилище — пустой список тем', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    expect(await api.customThemes.list()).toEqual([]);
  });

  it('save создаёт тему с id и возвращает список новыми сверху', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    const first = await api.customThemes.save({ name: 'Первая', colors: COLORS });
    await api.customThemes.save({ name: 'Вторая', colors: COLORS });

    expect(first.id).toBeTruthy();
    expect(first.name).toBe('Первая');
    const list = await api.customThemes.list();
    expect(list.map((theme) => theme.name)).toEqual(['Вторая', 'Первая']);
    // цвета нормализованы (канонический hex)
    expect(list[1].colors).toEqual(COLORS);
  });

  it('save с id обновляет существующую тему (createdAt сохраняется)', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    const created = await api.customThemes.save({ name: 'Тема', colors: COLORS });

    const updated = await api.customThemes.save({
      id: created.id,
      name: 'Обновлённая',
      colors: { ...COLORS, appBg: '#f2f1ef' },
    });
    expect(updated.id).toBe(created.id);
    expect(updated.name).toBe('Обновлённая');
    expect(updated.createdAt).toBe(created.createdAt);
    expect((await api.customThemes.list()).map((theme) => theme.name)).toEqual(['Обновлённая']);
  });

  it('save с несуществующим id — ошибка', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    await expect(
      api.customThemes.save({ id: 'нет-такой', name: 'Тема', colors: COLORS }),
    ).rejects.toThrow('Тема не найдена');
  });

  it('save нормализует hex и обрезает имя (зеркало main-процесса)', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    const saved = await api.customThemes.save({
      name: '  Тема  ',
      colors: { ...COLORS, font: '#0F172A' },
    });
    expect(saved.name).toBe('Тема');
    expect(saved.colors.font).toBe('#0f172a');
  });

  it('save отклоняет мусорные цвета и имя', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    await expect(api.customThemes.save({ name: '', colors: COLORS })).rejects.toThrow();
    await expect(
      api.customThemes.save({ name: 'T', colors: { ...COLORS, cards: 'белый' as never } }),
    ).rejects.toThrow();
    expect(await api.customThemes.list()).toEqual([]);
  });

  it('remove удаляет тему и возвращает оставшийся список', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    const a = await api.customThemes.save({ name: 'A', colors: COLORS });
    const b = await api.customThemes.save({ name: 'B', colors: COLORS });

    const list = await api.customThemes.remove(a.id);
    expect(list.map((theme) => theme.id)).toEqual([b.id]);
    expect((await api.customThemes.list()).map((theme) => theme.id)).toEqual([b.id]);
  });

  it('remove отклоняет мусорный id', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    await expect(api.customThemes.remove('')).rejects.toThrow('Некорректный id темы');
    await expect(api.customThemes.remove('x'.repeat(65))).rejects.toThrow();
  });

  it('удаление активной темы сбрасывает activeCustomThemeId в null', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    const theme = await api.customThemes.save({ name: 'Активная', colors: COLORS });

    await api.settings.set({ activeCustomThemeId: theme.id });
    expect((await api.settings.getAll()).activeCustomThemeId).toBe(theme.id);

    await api.customThemes.remove(theme.id);
    expect((await api.settings.getAll()).activeCustomThemeId).toBeNull();
  });

  it('settings.set принимает активную тему только из существующих', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    await expect(api.settings.set({ activeCustomThemeId: 'призрак' })).rejects.toThrow(
      'Тема не найдена',
    );
    expect((await api.settings.getAll()).activeCustomThemeId).toBeNull();

    const theme = await api.customThemes.save({ name: 'Тема', colors: COLORS });
    const saved = await api.settings.set({ activeCustomThemeId: theme.id });
    expect(saved.activeCustomThemeId).toBe(theme.id);

    // сброс в null
    expect((await api.settings.set({ activeCustomThemeId: null })).activeCustomThemeId).toBeNull();
  });

  it('санитизация: id несуществующей темы в настройках читается как null', async () => {
    const storage = new MemoryStorage();
    storage.setItem(
      'tm:settings',
      JSON.stringify({ theme: 'dark', activeCustomThemeId: 'призрак' }),
    );
    const api = new LocalStorageApi(storage);
    expect((await api.settings.getAll()).activeCustomThemeId).toBeNull();
    expect((await api.settings.getAll()).theme).toBe('dark');
  });

  it('повреждённое хранилище тем тихо санитизируется', async () => {
    const storage = new MemoryStorage();
    storage.setItem(
      'tm:custom-themes',
      JSON.stringify([
        { id: 'ок', name: 'Ок', colors: COLORS, createdAt: '2026-01-01T00:00:00.000Z' },
        { id: 'битый', name: 'Битый', colors: { ...COLORS, font: '#GGG' } },
        'не-объект',
        { id: '', name: 'Пустой id', colors: COLORS },
      ]),
    );
    const api = new LocalStorageApi(storage);
    const list = await api.customThemes.list();
    expect(list.map((theme) => theme.id)).toEqual(['ок']);
  });
});
describe('LocalStorageApi — корзина (v1.37.0)', () => {
  it('задача мягко удаляется в корзину и восстанавливается', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    const created = await api.tasks.create(await taskInputFor(api, 'local'), 'local');

    // дефолт настроек — 30 дней: удаление мягкое
    expect(await api.tasks.remove(created.id, 'local')).toBe(true);
    expect(await api.tasks.list('local')).toHaveLength(0);
    expect(await api.tasks.listArchived('local')).toHaveLength(0);
    const entries = await api.trash.list('local');
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      kind: 'task',
      id: created.id,
      name: 'Подготовить демо',
    });

    // повторный remove уже удалённой — таймер не сбрасывается
    expect(await api.tasks.remove(created.id, 'local')).toBe(false);

    await api.trash.restore('task', created.id, 'local');
    expect((await api.tasks.list('local')).map((t) => t.id)).toEqual([created.id]);
    expect(await api.trash.list('local')).toHaveLength(0);
  });

  it('«безвозвратно»: задача удаляется сразу, корзина пуста', async () => {
    const storage = new MemoryStorage();
    const api = new LocalStorageApi(storage);
    await api.settings.set({ trashRetention: 'off' });
    const created = await api.tasks.create(await taskInputFor(api, 'local'), 'local');

    expect(await api.tasks.remove(created.id, 'local')).toBe(true);
    expect(await api.trash.list('local')).toHaveLength(0);
    // задача действительно ушла из хранилища (не «скрыта»)
    const stored = JSON.parse(storage.getItem('tm:tasks') ?? '[]') as unknown[];
    expect(stored).toHaveLength(0);
  });

  it('смена срока на «безвозвратно» вычищает корзину сразу', async () => {
    const storage = new MemoryStorage();
    const api = new LocalStorageApi(storage);
    const created = await api.tasks.create(await taskInputFor(api, 'local'), 'local');
    await api.tasks.remove(created.id, 'local');
    expect(await api.trash.list('local')).toHaveLength(1);

    await api.settings.set({ trashRetention: 'off' });
    expect(await api.trash.list('local')).toHaveLength(0);
    // задача действительно удалена из хранилища (не «скрыта»)
    const stored = JSON.parse(storage.getItem('tm:tasks') ?? '[]') as Array<{
      id: string;
    }>;
    expect(stored.map((t) => t.id)).toEqual([]);
  });

  it('истёкшие элементы вычищаются при чтении списка корзины', async () => {
    const storage = new MemoryStorage();
    const api = new LocalStorageApi(storage);
    const input = await taskInputFor(api, 'local');
    const stale = await api.tasks.create(input, 'local');
    const fresh = await api.tasks.create({ ...input, title: 'Свежая' }, 'local');
    await api.tasks.remove(stale.id, 'local');
    await api.tasks.remove(fresh.id, 'local');

    // «сдвигаем часы»: первая задача удалена 31 день назад (окно 30)
    const stored = JSON.parse(storage.getItem('tm:tasks') ?? '[]') as Array<{
      id: string;
      deletedAt?: string | null;
    }>;
    for (const task of stored) {
      if (task.id === stale.id) {
        task.deletedAt = new Date(Date.now() - 31 * 24 * 3_600_000).toISOString();
      }
    }
    storage.setItem('tm:tasks', JSON.stringify(stored));

    const entries = await api.trash.list('local');
    expect(entries.map((e) => e.id)).toEqual([fresh.id]);
    // истёкшая задача ушла из хранилища навсегда
    const after = JSON.parse(storage.getItem('tm:tasks') ?? '[]') as Array<{ id: string }>;
    expect(after.map((t) => t.id)).toEqual([fresh.id]);
  });

  it('доска мягко удаляется с задачами; конфликт имени — суффикс', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    const { board, columns } = await boardColumnsFor(api, 'local');
    const boardId = board.id;
    const task = await api.tasks.create(
      { ...baseTaskInput, columnId: columns[0].id, boardId },
      'local',
    );

    await api.boards.removeBoard(boardId, 'local');
    expect(await api.tasks.list('local')).toHaveLength(0);
    expect((await api.trash.list('local')).map((e) => e.kind).sort()).toEqual(['board', 'task']);

    // заново посеянная дефолтная доска носит то же имя — конфликт
    // при восстановлении решается суффиксом « (2)»
    const { boards: liveBoards } = await api.boards.list('local');
    const originalName = liveBoards[0].name;
    expect(liveBoards).toHaveLength(1);

    await api.trash.restore('board', boardId, 'local');
    const names = (await api.boards.list('local')).boards.map((b) => b.name);
    expect(names).toContain(`${originalName} (2)`);
    expect(names.filter((name) => name === originalName)).toHaveLength(1);
    // задачи доски вернулись вместе с ней
    expect((await api.tasks.list('local')).map((t) => t.id)).toEqual([task.id]);
  });

  it('папка мягко удаляется с поддеревом; «безвозвратно» — подъём содержимого', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    const folder = await api.boards.createFolder('local', { name: 'Работа' });
    const child = await api.boards.createFolder('local', {
      name: 'Проекты',
      parentId: folder.id,
    });
    const board = await api.boards.createBoard('local', { name: 'Релиз', folderId: child.id });
    // у новой доски СВОИ столбцы (v1.42.0) — задача берёт первый из них
    const boardFirst = (await api.columns.list(board.id))[0];
    await api.tasks.create(
      { ...baseTaskInput, columnId: boardFirst.id, boardId: board.id },
      'local',
    );

    await api.boards.removeFolder(folder.id);
    const trashed = await api.trash.list('local');
    expect(trashed.map((e) => `${e.kind}:${e.name}`).sort()).toEqual([
      'board:Релиз',
      'folder:Проекты',
      'folder:Работа',
      'task:Подготовить демо',
    ]);
    expect(new Set(trashed.map((e) => e.deletedAt)).size).toBe(1);

    // восстановление возвращает поддерево, задачи — на доску
    await api.trash.restore('folder', folder.id, 'local');
    const tree = await api.boards.list('local');
    expect(tree.folders.map((f) => f.id).sort()).toEqual([child.id, folder.id].sort());
    expect(tree.boards.map((b) => b.name)).toContain('Релиз');
    expect(await api.tasks.list('local')).toHaveLength(1);

    // «безвозвратно»: содержимое папки поднимается на уровень выше
    await api.settings.set({ trashRetention: 'off' });
    const root = await api.boards.createFolder('local', { name: 'Корень' });
    const inner = await api.boards.createFolder('local', { name: 'Вложенная', parentId: root.id });
    await api.boards.createBoard('local', { name: 'Спринт', folderId: inner.id });
    await api.boards.removeFolder(root.id);
    expect(await api.trash.list('local')).toHaveLength(0);
    const after = await api.boards.list('local');
    expect(after.folders.map((f) => f.name)).toContain('Вложенная'); // поднялась в корень
    expect(after.boards.map((b) => b.name)).toContain('Спринт');
    expect(after.folders.find((f) => f.name === 'Вложенная')?.parentId).toBeNull();
  });

  it('purge и empty: безвозвратная чистка отдельных элементов и всей корзины', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    const input = await taskInputFor(api, 'local');
    const first = await api.tasks.create(input, 'local');
    const second = await api.tasks.create({ ...input, title: 'Вторая' }, 'local');
    await api.tasks.remove(first.id, 'local');
    await api.tasks.remove(second.id, 'local');

    await api.trash.purge('task', first.id, 'local');
    expect((await api.trash.list('local')).map((e) => e.id)).toEqual([second.id]);
    await expect(api.trash.restore('task', first.id, 'local')).rejects.toThrow(
      'Элемент корзины не найден',
    );

    expect(await api.trash.empty('local')).toBe(1);
    expect(await api.trash.list('local')).toHaveLength(0);
  });

  it('корзина изолирована по владельцу', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    const mine = await api.tasks.create(await taskInputFor(api, 'local'), 'local');
    await api.tasks.remove(mine.id, 'local');

    expect(await api.trash.list('other')).toHaveLength(0);
    await expect(api.trash.restore('task', mine.id, 'other')).rejects.toThrow(
      'Элемент корзины не найден',
    );
    expect(await api.trash.list('local')).toHaveLength(1);
  });

  it('срок хранения пишется и валидируется (зеркало репозитория)', async () => {
    const api = new LocalStorageApi(new MemoryStorage());
    expect((await api.settings.getAll()).trashRetention).toBe('30d');
    expect((await api.settings.set({ trashRetention: '6m' })).trashRetention).toBe('6m');
    await expect(
      api.settings.set({ trashRetention: 'мусор' as unknown as Settings['trashRetention'] }),
    ).rejects.toThrow('Некорректный срок хранения корзины');
    expect((await api.settings.getAll()).trashRetention).toBe('6m');
  });
});
// ============================================================
// [END: Unit-тесты localStorage-адаптера]
// ============================================================
