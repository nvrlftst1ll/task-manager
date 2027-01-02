// ============================================================
// [START: Integration-тесты репозиториев (настоящий SQLite)]
// Запускаются на in-memory базе better-sqlite3. Нужен бинарник,
// собранный под локальный Node: перед прогоном скрипт
// test:integration выполняет `npm rebuild better-sqlite3`.
// ============================================================
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import Database from 'better-sqlite3';
import {
  createAttachmentRepository,
  createBoardRepository,
  createColumnRepository,
  createCustomThemeRepository,
  createSettingsRepository,
  createTagRepository,
  createTaskRepository,
  createTrashRepository,
  prepareDatabase,
  purgeTrashForAllOwners,
  type BoardRepository,
  type ColumnRepository,
  type CustomThemeRepository,
  type TagRepository,
  type TaskRepository,
  type TrashRepository,
} from '../../electron/ipc/repositories';
import { DAY_MS } from '../../src/lib/trash';
import { MAX_ATTACHMENT_SIZE } from '../../src/types';
import type { CustomThemeColors, TaskInput } from '../../src/types';

let db: InstanceType<typeof Database>;
let repo: TaskRepository;
let columns: ColumnRepository;
let tags: TagRepository;
let customThemes: CustomThemeRepository;

beforeEach(() => {
  db = new Database(':memory:');
  prepareDatabase(db);
  repo = createTaskRepository(db);
  columns = createColumnRepository(db);
  tags = createTagRepository(db);
  customThemes = createCustomThemeRepository(db);
});

afterEach(() => {
  db.close();
});

const validInput: TaskInput = {
  title: 'Интеграционная задача',
  description: 'проверка CRUD',
  deadline: new Date(Date.now() + 3_600_000).toISOString(),
  priority: 'high',
  tags: ['тест', 'инфра'],
  columnId: 'todo',
};

describe('TaskRepository', () => {
  it('полный CRUD-цикл: create → list → update → remove', () => {
    const created = repo.create(validInput, 'local');
    expect(created.title).toBe('Интеграционная задача');
    expect(created.tags).toEqual(['тест', 'инфра']);
    expect(created.columnId).toBe('todo');

    const listed = repo.list('local');
    expect(listed).toHaveLength(1);

    const updated = repo.update(created.id, { columnId: 'done', priority: 'low' }, 'local');
    expect(updated.columnId).toBe('done');
    expect(updated.priority).toBe('low');
    expect(updated.title).toBe('Интеграционная задача');
    expect(updated.updatedAt >= created.updatedAt).toBe(true);

    expect(repo.remove(created.id, 'local')).toBe(true);
    expect(repo.list('local')).toHaveLength(0);
    expect(repo.remove(created.id, 'local')).toBe(false);
  });

  it('теги переживают JSON-сериализацию в SQLite; дубликаты нормализуются', () => {
    const created = repo.create({ ...validInput, tags: ['работа', 'дом', 'работа'] }, 'local');
    expect(repo.get(created.id)?.tags).toEqual(['работа', 'дом']);
  });

  it('update несуществующей задачи выбрасывает ошибку', () => {
    expect(() => repo.update('нет-такого-id', { title: 'x' }, 'local')).toThrow(
      'Задача не найдена',
    );
  });

  it('update чужой задачи (другой владелец) — «не найдена» (SEC-004)', () => {
    const created = repo.create(validInput, 'local');
    expect(() => repo.update(created.id, { title: 'взлом' }, 'чужой')).toThrow('Задача не найдена');
    // задача владельца не пострадала
    expect(repo.get(created.id)?.title).toBe('Интеграционная задача');
  });

  it('create/update с несуществующим столбцом — ошибка', () => {
    expect(() => repo.create({ ...validInput, columnId: 'нет-такого-столбца' }, 'local')).toThrow(
      'Столбец не найден',
    );
    const created = repo.create(validInput, 'local');
    expect(() => repo.update(created.id, { columnId: 'ghost' }, 'local')).toThrow(
      'Столбец не найден',
    );
  });

  it('create задачи с кастомным columnId', () => {
    const custom = columns.create({ title: 'Ревью', color: 'teal' });
    const created = repo.create({ ...validInput, columnId: custom.id }, 'local');

    expect(created.columnId).toBe(custom.id);
    expect(repo.get(created.id)?.columnId).toBe(custom.id);

    // и update между пользовательскими столбцами
    const second = columns.create({ title: 'Тестирование', color: 'rose' });
    const moved = repo.update(created.id, { columnId: second.id }, 'local');
    expect(moved.columnId).toBe(second.id);
  });

  it.each([
    ['пустое название', { ...validInput, title: '' }],
    ['неверный приоритет', { ...validInput, priority: 'mega' as never }],
    ['сломанный дедлайн', { ...validInput, deadline: 'не-дата' }],
    ['пустой столбец', { ...validInput, columnId: '' }],
  ])('server-side валидация отклоняет: %s', (_, input) => {
    expect(() => repo.create(input, 'local')).toThrow();
  });

  it('findWithDeadlines: только задачи НЕ в столбце с isDone', () => {
    const withDeadline = repo.create(validInput, 'local');
    repo.create({ ...validInput, title: 'Без дедлайна', deadline: null, tags: [] }, 'local');
    const done = repo.create(
      { ...validInput, title: 'Закрытая', columnId: 'done', tags: [] },
      'local',
    );
    const custom = columns.create({ title: 'Ревью', color: 'teal' });
    const inCustom = repo.create(
      {
        ...validInput,
        title: 'В кастомном столбце',
        columnId: custom.id,
        tags: [],
      },
      'local',
    );

    const upcoming = repo.findWithDeadlines('local');
    // задачи в кастомных (не isDone) столбцах тоже «не выполнены»
    expect(upcoming.map((t) => t.id).sort()).toEqual([withDeadline.id, inCustom.id].sort());
    expect(upcoming.some((t) => t.id === done.id)).toBe(false);
  });

  it('list сортирует: срочные сверху, без дедлайна — в конце', () => {
    const later = repo.create(
      {
        ...validInput,
        deadline: new Date(Date.now() + 7_200_000).toISOString(),
        tags: [],
      },
      'local',
    );
    const sooner = repo.create({ ...validInput, title: 'Скоро', tags: [] }, 'local');
    const none = repo.create(
      { ...validInput, title: 'Когда-нибудь', deadline: null, tags: [] },
      'local',
    );

    expect(repo.list('local').map((t) => t.id)).toEqual([sooner.id, later.id, none.id]);
  });
});

describe('TaskRepository — архив', () => {
  it('create отдаёт задачу не в архиве: archived=false, archivedAt=null', () => {
    const created = repo.create(validInput, 'local');
    expect(created.archived).toBe(false);
    expect(created.archivedAt).toBeNull();
  });

  it('archive убирает задачу из list и отдаёт её из listArchived', () => {
    const created = repo.create(validInput, 'local');
    const archived = repo.archive(created.id, 'local');

    expect(archived.id).toBe(created.id);
    expect(archived.archived).toBe(true);
    expect(archived.archivedAt).toBeTruthy();
    expect(archived.columnId).toBe(created.columnId); // столбец не меняется

    expect(repo.list('local')).toHaveLength(0);
    expect(repo.listArchived('local').map((t) => t.id)).toEqual([created.id]);
  });

  it('listArchived сортирует по моменту архивации: новые выше', () => {
    const first = repo.create({ ...validInput, title: 'Первая', tags: [] }, 'local');
    const second = repo.create({ ...validInput, title: 'Вторая', tags: [] }, 'local');
    repo.archive(first.id, 'local');
    // разделение моментов архивации (ISO-строки могли бы совпасть)
    db.prepare('UPDATE tasks SET archived_at = ? WHERE id = ?').run(
      '2026-01-01T00:00:00.000Z',
      first.id,
    );
    repo.archive(second.id, 'local');

    const ids = repo.listArchived('local').map((t) => t.id);
    expect(ids).toEqual([second.id, first.id]);
  });

  it('restore возвращает задачу на доску в прежний столбец и чистит archivedAt', () => {
    const created = repo.create({ ...validInput, columnId: 'done', tags: [] }, 'local');
    repo.archive(created.id, 'local');
    const restored = repo.restore(created.id, 'local');

    expect(restored.archived).toBe(false);
    expect(restored.archivedAt).toBeNull();
    expect(restored.columnId).toBe('done'); // вернулась туда, где была

    expect(repo.listArchived('local')).toHaveLength(0);
    expect(repo.list('local').map((t) => t.id)).toEqual([created.id]);
  });

  it('archive/restore несуществующей задачи — ошибка', () => {
    expect(() => repo.archive('нет-такого-id', 'local')).toThrow('Задача не найдена');
    expect(() => repo.restore('нет-такого-id', 'local')).toThrow('Задача не найдена');
  });

  it('archiveDone без тега архивирует только выполненные задачи', () => {
    const doneFirst = repo.create(
      { ...validInput, title: 'Готово 1', columnId: 'done', tags: [] },
      'local',
    );
    const doneSecond = repo.create(
      { ...validInput, title: 'Готово 2', columnId: 'done', tags: [] },
      'local',
    );
    const open = repo.create({ ...validInput, title: 'В работе', tags: [] }, 'local');

    const count = repo.archiveDone(undefined, 'local');

    expect(count).toBe(2);
    expect(
      repo
        .listArchived('local')
        .map((t) => t.id)
        .sort(),
    ).toEqual([doneFirst.id, doneSecond.id].sort());
    // невыполненные не тронуты
    expect(repo.list('local').map((t) => t.id)).toEqual([open.id]);
    expect(repo.get(open.id)?.archived).toBe(false);
  });

  it('archiveDone с тегом архивирует только задачи с этим тегом', () => {
    repo.create({ ...validInput, title: 'Релиз', columnId: 'done', tags: ['релиз'] }, 'local');
    repo.create({ ...validInput, title: 'Быт', columnId: 'done', tags: ['дом'] }, 'local');
    repo.create({ ...validInput, title: 'Без тегов', columnId: 'done', tags: [] }, 'local');

    const count = repo.archiveDone('релиз', 'local');

    expect(count).toBe(1);
    expect(repo.listArchived('local').map((t) => t.title)).toEqual(['Релиз']);
    // остальные выполненные остались на доске (sort по кодам UTF-16: «Без» < «Быт»)
    expect(
      repo
        .list('local')
        .map((t) => t.title)
        .sort(),
    ).toEqual(['Без тегов', 'Быт']);
  });

  it('archiveDone сравнивает тег без учёта регистра', () => {
    repo.create({ ...validInput, title: 'Работа', columnId: 'done', tags: ['Работа'] }, 'local');
    repo.create({ ...validInput, title: 'Дом', columnId: 'done', tags: ['дом'] }, 'local');

    // тег хранится как «Работа», запрос — «РАБОТА»
    expect(repo.archiveDone('РАБОТА', 'local')).toBe(1);
    expect(repo.listArchived('local').map((t) => t.title)).toEqual(['Работа']);
    expect(repo.list('local').map((t) => t.title)).toEqual(['Дом']);
  });

  it('archiveDone с пустым тегом ведёт себя как «все выполненные»', () => {
    repo.create({ ...validInput, columnId: 'done', tags: [] }, 'local');
    repo.create({ ...validInput, columnId: 'done', tags: [] }, 'local');

    expect(repo.archiveDone('   ', 'local')).toBe(2);
    expect(repo.list('local')).toHaveLength(0);
  });

  it('archiveDone возвращает 0 и ничего не меняет без выполненных', () => {
    repo.create(validInput, 'local'); // невыполненная

    expect(repo.archiveDone(undefined, 'local')).toBe(0);
    expect(repo.list('local')).toHaveLength(1);
    expect(repo.listArchived('local')).toHaveLength(0);
  });

  it('archiveDone не трогает уже архивированные выполненные задачи', () => {
    const done = repo.create({ ...validInput, columnId: 'done', tags: [] }, 'local');
    repo.archive(done.id, 'local');
    const archivedAt = repo.get(done.id)?.archivedAt;

    expect(repo.archiveDone(undefined, 'local')).toBe(0); // повторно не архивируется
    expect(repo.get(done.id)?.archivedAt).toBe(archivedAt);
    expect(repo.listArchived('local')).toHaveLength(1);
  });

  it('archiveDoneInColumn архивирует выполненные только указанного столбца', () => {
    const doneTask = repo.create(
      { ...validInput, title: 'Готово', columnId: 'done', tags: [] },
      'local',
    );
    const open = repo.create({ ...validInput, title: 'В работе', tags: [] }, 'local');

    const count = repo.archiveDoneInColumn('done', undefined, 'local');

    expect(count).toBe(1);
    expect(repo.listArchived('local').map((t) => t.id)).toEqual([doneTask.id]);
    // задачи других столбцов не тронуты
    expect(repo.list('local').map((t) => t.id)).toEqual([open.id]);
  });

  it('archiveDoneInColumn с тегом фильтрует по столбцу И тегу, регистр не важен', () => {
    repo.create({ ...validInput, title: 'Релиз', columnId: 'done', tags: ['релиз'] }, 'local');
    repo.create({ ...validInput, title: 'Быт', columnId: 'done', tags: ['дом'] }, 'local');
    // тот же тег, но в другом столбце — вне скопа операции столбца
    repo.create({ ...validInput, title: 'План релиза', tags: ['релиз'] }, 'local');

    const count = repo.archiveDoneInColumn('done', 'РЕЛИЗ', 'local');

    expect(count).toBe(1);
    expect(repo.listArchived('local').map((t) => t.title)).toEqual(['Релиз']);
    expect(
      repo
        .list('local')
        .map((t) => t.title)
        .sort(),
    ).toEqual(['Быт', 'План релиза']);
  });

  it('archiveDoneInColumn с пустым тегом и пустым столбцом возвращает 0', () => {
    repo.create(validInput, 'local'); // невыполненная в To Do

    expect(repo.archiveDoneInColumn('done', undefined, 'local')).toBe(0);
    expect(repo.archiveDoneInColumn('done', '   ', 'local')).toBe(0);
    expect(repo.list('local')).toHaveLength(1);
  });

  it('archiveDoneInColumn несуществующего столбца — ошибка', () => {
    expect(() => repo.archiveDoneInColumn('ghost', undefined, 'local')).toThrow(
      'Столбец не найден',
    );
  });

  it('remove удаляет архивную задачу навсегда', () => {
    const created = repo.create(validInput, 'local');
    repo.archive(created.id, 'local');

    expect(repo.remove(created.id, 'local')).toBe(true);
    expect(repo.listArchived('local')).toHaveLength(0);
    expect(repo.list('local')).toHaveLength(0);
    expect(repo.remove(created.id, 'local')).toBe(false);
  });

  it('findWithDeadlines исключает архивные задачи', () => {
    const open = repo.create(validInput, 'local'); // с дедлайном, не выполнена
    const doneWithDeadline = repo.create(
      {
        ...validInput,
        title: 'Архивная с дедлайном',
        columnId: 'done',
        tags: [],
      },
      'local',
    );
    repo.archive(doneWithDeadline.id, 'local');

    const upcoming = repo.findWithDeadlines('local');
    expect(upcoming.map((t) => t.id)).toEqual([open.id]);
  });
});

describe('TaskRepository — изоляция по владельцу', () => {
  it('create записывает owner_id из аргумента, а не из input', () => {
    const created = repo.create(validInput, 'owner-a');
    expect(created.ownerId).toBe('owner-a');

    const row = db.prepare('SELECT owner_id AS owner FROM tasks WHERE id = ?').get(created.id) as {
      owner: string;
    };
    expect(row.owner).toBe('owner-a');
  });

  it('list и listArchived изолированы по владельцу', () => {
    const taskA = repo.create(validInput, 'owner-a');
    const taskB = repo.create({ ...validInput, title: 'Задача Б' }, 'owner-b');
    repo.archive(taskB.id, 'owner-b');

    expect(repo.list('owner-a').map((t) => t.id)).toEqual([taskA.id]);
    expect(repo.list('owner-b')).toHaveLength(0);
    expect(repo.listArchived('owner-b').map((t) => t.id)).toEqual([taskB.id]);
    expect(repo.listArchived('owner-a')).toHaveLength(0);
    expect(repo.list('owner-c')).toHaveLength(0);
  });

  it('archive/restore/remove чужой задачи — «Задача не найдена»', () => {
    const created = repo.create(validInput, 'owner-a');

    expect(() => repo.archive(created.id, 'owner-b')).toThrow('Задача не найдена');
    expect(() => repo.restore(created.id, 'owner-b')).toThrow('Задача не найдена');
    expect(repo.remove(created.id, 'owner-b')).toBe(false);
    // задача владельца owner-a не тронута
    expect(repo.list('owner-a')).toHaveLength(1);

    repo.archive(created.id, 'owner-a');
    expect(() => repo.restore(created.id, 'owner-b')).toThrow('Задача не найдена');
    // свой владелец восстанавливает успешно
    expect(repo.restore(created.id, 'owner-a').archived).toBe(false);
  });

  it('remove удаляет только задачу владельца (WHERE id AND owner_id)', () => {
    const created = repo.create(validInput, 'owner-a');
    expect(repo.remove(created.id, 'owner-a')).toBe(true);
    expect(repo.list('owner-a')).toHaveLength(0);
    expect(repo.remove(created.id, 'owner-a')).toBe(false);
  });

  it('archiveDone архивирует выполненные только указанного владельца', () => {
    repo.create({ ...validInput, columnId: 'done', tags: [] }, 'owner-a');
    repo.create({ ...validInput, columnId: 'done', tags: [] }, 'owner-b');
    repo.create(validInput, 'owner-a'); // невыполненная

    const count = repo.archiveDone(undefined, 'owner-a');

    expect(count).toBe(1);
    expect(repo.listArchived('owner-a')).toHaveLength(1);
    expect(repo.listArchived('owner-b')).toHaveLength(0);
    expect(repo.list('owner-b')).toHaveLength(1);
  });

  it('findWithDeadlines фильтрует по владельцу', () => {
    const taskA = repo.create(validInput, 'owner-a');
    repo.create({ ...validInput, title: 'Чужой дедлайн' }, 'owner-b');

    const upcoming = repo.findWithDeadlines('owner-a');
    expect(upcoming.map((t) => t.id)).toEqual([taskA.id]);
    expect(repo.findWithDeadlines('owner-b').map((t) => t.title)).toEqual(['Чужой дедлайн']);
    expect(repo.findWithDeadlines('owner-c')).toHaveLength(0);
  });

  it('create с некорректным владельцем — ошибка', () => {
    expect(() => repo.create(validInput, '')).toThrow('Некорректный владелец задачи');
    expect(() => repo.create(validInput, 'x'.repeat(65))).toThrow('не больше 64 символов');
    expect(() => repo.list('')).toThrow('Некорректный владелец задачи');
  });

  it('deleteAll удаляет все задачи владельца (доска + архив) и возвращает число', () => {
    const open = repo.create(validInput, 'owner-a');
    const second = repo.create({ ...validInput, title: 'Ещё' }, 'owner-a');
    const done = repo.create({ ...validInput, columnId: 'done' }, 'owner-a');
    repo.archive(done.id, 'owner-a');
    expect(repo.listArchived('owner-a')).toHaveLength(1);

    const removed = repo.deleteAll('owner-a');

    expect(removed).toBe(3);
    expect(repo.list('owner-a')).toHaveLength(0);
    expect(repo.listArchived('owner-a')).toHaveLength(0);
    // задачи физически удалены из БД
    const count = db
      .prepare('SELECT COUNT(*) AS n FROM tasks WHERE id IN (?, ?, ?)')
      .get(open.id, second.id, done.id) as { n: number };
    expect(count.n).toBe(0);
    // повторный сброс — 0 (не ошибка)
    expect(repo.deleteAll('owner-a')).toBe(0);
  });

  it('deleteAll изолирован по владельцу: чужие задачи не тронуты', () => {
    repo.create(validInput, 'owner-a');
    const foreignOpen = repo.create({ ...validInput, title: 'Чужая' }, 'owner-b');
    const foreignDone = repo.create({ ...validInput, columnId: 'done' }, 'owner-b');
    repo.archive(foreignDone.id, 'owner-b');

    const removed = repo.deleteAll('owner-a');

    expect(removed).toBe(1);
    expect(repo.list('owner-b').map((t) => t.id)).toEqual([foreignOpen.id]);
    expect(repo.listArchived('owner-b').map((t) => t.id)).toEqual([foreignDone.id]);
    expect(repo.findWithDeadlines('owner-b')).toHaveLength(1);
  });

  it('deleteAll с некорректным владельцем — ошибка', () => {
    expect(() => repo.deleteAll('')).toThrow('Некорректный владелец задачи');
    expect(() => repo.deleteAll(undefined as never)).toThrow('Некорректный владелец задачи');
  });
});

describe('ColumnRepository', () => {
  it('list возвращает три засеянных дефолтных столбца в порядке position', () => {
    const list = columns.list();
    expect(list.map((c) => c.id)).toEqual(['todo', 'in_progress', 'done']);
    expect(list.map((c) => c.position)).toEqual([0, 1, 2]);
    expect(list.find((c) => c.id === 'done')?.isDone).toBe(true);
    expect(list.filter((c) => c.isDone)).toHaveLength(1);
  });

  it('create добавляет столбец: uuid, isDone=false, позиция max+1, цвет', () => {
    const created = columns.create({ title: 'Ревью', color: 'rose' });
    expect(created.id).not.toBe('todo'); // uuid, а не слаг
    expect(created.title).toBe('Ревью');
    expect(created.color).toBe('rose');
    expect(created.isDone).toBe(false);
    expect(created.position).toBe(3);
    expect(created.createdAt).toBeTruthy();

    const second = columns.create({ title: 'Тестирование', color: 'teal' });
    expect(second.position).toBe(4);
    expect(columns.list().map((c) => c.title)).toEqual([
      'To Do',
      'In Progress',
      'Done',
      'Ревью',
      'Тестирование',
    ]);
  });

  it('create обрезает пробелы и нормализует невалидный цвет в slate', () => {
    const created = columns.create({ title: '  Ревью  ', color: 'indigo' as never });
    expect(created.title).toBe('Ревью');
    expect(created.color).toBe('slate');
  });

  it('create с кастомным hex: нормализация при записи, чтение возвращает hex', () => {
    const created = columns.create({ title: 'Ревью', color: '#ABC' });
    expect(created.color).toBe('#aabbcc');
    // записанное в БД значение читается обратно как hex
    expect(columns.list().find((c) => c.id === created.id)?.color).toBe('#aabbcc');

    const second = columns.create({ title: 'Тестирование', color: '#34A853' });
    expect(second.color).toBe('#34a853');
    expect(columns.list().find((c) => c.id === second.id)?.color).toBe('#34a853');
  });

  it('create с битым hex молча нормализуется в slate (как прочий мусор)', () => {
    const created = columns.create({ title: 'Ревью', color: '#GGG' as never });
    expect(created.color).toBe('slate');
  });

  it('create отклоняет дубликат названия без учёта регистра', () => {
    expect(() => columns.create({ title: 'to do', color: 'teal' })).toThrow(
      'Столбец «to do» уже существует',
    );
    expect(() => columns.create({ title: 'IN PROGRESS', color: 'teal' })).toThrow(
      'Столбец «IN PROGRESS» уже существует',
    );
  });

  it('create отклоняет пустое/не-строковое/длинное название', () => {
    expect(() => columns.create({ title: '   ', color: 'teal' })).toThrow(
      'Укажите название столбца',
    );
    expect(() => columns.create({ title: 42 as never, color: 'teal' })).toThrow(
      'Укажите название столбца',
    );
    expect(() => columns.create({ title: 'а'.repeat(41), color: 'teal' })).toThrow('не больше');
    expect(() => columns.create(null as never)).toThrow('Некорректные данные столбца');
  });

  it('rename меняет название и следит за уникальностью', () => {
    const renamed = columns.rename('todo', 'Бэклог');
    expect(renamed.title).toBe('Бэклог');
    expect(renamed.id).toBe('todo');
    expect(columns.list().find((c) => c.id === 'todo')?.title).toBe('Бэклог');

    // своё (пусть и в другом регистре) имя оставить можно
    expect(columns.rename('todo', 'бэклог').title).toBe('бэклог');
    // чужое — нельзя
    expect(() => columns.rename('todo', 'Done')).toThrow('уже существует');
    expect(() => columns.rename('todo', '   ')).toThrow('Укажите название столбца');
  });

  it('rename несуществующего столбца — ошибка', () => {
    expect(() => columns.rename('ghost', 'X')).toThrow('Столбец не найден');
  });

  it('reorder транзакционно переписывает position всех столбцов', () => {
    const custom = columns.create({ title: 'Ревью', color: 'teal' }); // position 3

    const reordered = columns.reorder(['done', 'todo', 'in_progress', custom.id]);

    expect(reordered.map((c) => c.id)).toEqual(['done', 'todo', 'in_progress', custom.id]);
    expect(reordered.map((c) => c.position)).toEqual([0, 1, 2, 3]);
    // порядок реально в БД (list читает из SQLite по position)
    expect(columns.list().map((c) => c.id)).toEqual(['done', 'todo', 'in_progress', custom.id]);
    // поля столбцов не потеряны
    expect(columns.list().find((c) => c.id === 'done')?.isDone).toBe(true);

    // обратная перестановка тоже работает (позиции перезаписываются с 0)
    expect(columns.reorder([custom.id, 'in_progress', 'todo', 'done']).map((c) => c.id)).toEqual([
      custom.id,
      'in_progress',
      'todo',
      'done',
    ]);
  });

  it('reorder: пропуск/лишний/подмена/дубль id — ошибка, позиции не меняются', () => {
    expect(() => columns.reorder(['todo', 'done'])).toThrow(
      'Список столбцов для сортировки неполон',
    );
    expect(() => columns.reorder(['todo', 'in_progress', 'done', 'ghost'])).toThrow(
      'Список столбцов для сортировки неполон',
    );
    expect(() => columns.reorder(['todo', 'in_progress', 'ghost'])).toThrow('Столбец не найден');
    expect(() => columns.reorder(['todo', 'todo', 'done'])).toThrow(
      'Дубликат столбца в списке сортировки',
    );

    // ни одна неудачная попытка не переписала позиции в БД
    expect(columns.list().map((c) => c.id)).toEqual(['todo', 'in_progress', 'done']);
  });

  it('remove запрещает удалять столбец Done', () => {
    expect(() => columns.remove('done')).toThrow('Столбец Done удалить нельзя');
  });

  it('remove запрещает удалять последний столбец', () => {
    // Готовим доску из единственного столбца, удаляя Done напрямую
    // (repo это запрещает, но инвариант «последний столбец» должен
    // защищать сам remove даже при «битой» доске)
    db.prepare('DELETE FROM columns WHERE id = ?').run('done');
    db.prepare('DELETE FROM columns WHERE id = ?').run('in_progress');

    expect(columns.list()).toHaveLength(1);
    expect(() => columns.remove('todo')).toThrow('Нельзя удалить последний столбец');
  });

  it('remove пустого столбца удаляет его с доски', () => {
    const created = columns.create({ title: 'Ревью', color: 'teal' });
    columns.remove(created.id);
    expect(columns.list().map((c) => c.id)).toEqual(['todo', 'in_progress', 'done']);
  });

  it('remove столбца с задачами без moveToColumnId — ошибка', () => {
    repo.create(validInput, 'local'); // columnId: 'todo'
    expect(() => columns.remove('todo')).toThrow('В столбце есть задачи');
  });

  it('remove транзакционно переносит задачи в указанный столбец', () => {
    const first = repo.create(validInput, 'local');
    const second = repo.create({ ...validInput, title: 'Вторая', tags: [] }, 'local');

    columns.remove('todo', 'in_progress');

    expect(columns.list().map((c) => c.id)).toEqual(['in_progress', 'done']);
    expect(repo.get(first.id)?.columnId).toBe('in_progress');
    expect(repo.get(second.id)?.columnId).toBe('in_progress');
  });

  it('remove отклоняет несуществующий/совпадающий moveToColumnId', () => {
    repo.create(validInput, 'local');
    expect(() => columns.remove('todo', 'ghost')).toThrow('Столбец для переноса не найден');
    expect(() => columns.remove('todo', 'todo')).toThrow(
      'Нельзя переносить задачи в удаляемый столбец',
    );
    // столбец с задачами остался на месте
    expect(columns.list().map((c) => c.id)).toEqual(['todo', 'in_progress', 'done']);
  });

  it('remove несуществующего столбца — ошибка', () => {
    expect(() => columns.remove('ghost')).toThrow('Столбец не найден');
  });
});

describe('ColumnRepository — цвет столбца (setColor)', () => {
  it('меняет цвет и возвращает обновлённый столбец, остальные поля не тронуты', () => {
    const before = columns.list().find((c) => c.id === 'todo');
    expect(before?.color).toBe('slate');

    const updated = columns.setColor('todo', 'teal');
    expect(updated.id).toBe('todo');
    expect(updated.color).toBe('teal');
    expect(updated.title).toBe(before?.title);
    expect(updated.position).toBe(before?.position);
    expect(updated.isDone).toBe(before?.isDone);

    // изменение видно через list (записано в БД)
    expect(columns.list().find((c) => c.id === 'todo')?.color).toBe('teal');
  });

  it('цвет пользовательского столбца тоже меняется', () => {
    const created = columns.create({ title: 'Ревью', color: 'rose' });
    expect(columns.setColor(created.id, 'emerald').color).toBe('emerald');
  });

  it('кастомный hex меняется и возвращается, запись нормализуется', () => {
    const updated = columns.setColor('todo', '#ABC');
    expect(updated.color).toBe('#aabbcc');
    expect(updated.title).toBe('To Do');
    expect(columns.list().find((c) => c.id === 'todo')?.color).toBe('#aabbcc');

    // короткая форма/регистр без решётки — тоже валидный вход
    expect(columns.setColor('todo', '34A853').color).toBe('#34a853');
    expect(columns.list().find((c) => c.id === 'todo')?.color).toBe('#34a853');
  });

  it('кастомный hex столбца персистит (чтение после «перезапуска» репозитория)', () => {
    columns.setColor('in_progress', '#34a853');
    const reopened = createColumnRepository(db);
    expect(reopened.list().find((c) => c.id === 'in_progress')?.color).toBe('#34a853');
  });

  it('битый hex — ошибка, как невалидный именованный цвет', () => {
    expect(() => columns.setColor('todo', '#GGG')).toThrow('Некорректный цвет столбца');
    // rgb()-строка не входит в допустимые формы
    expect(() => columns.setColor('todo', 'rgb(1, 2, 3)')).toThrow('Некорректный цвет столбца');
    expect(columns.list().find((c) => c.id === 'todo')?.color).toBe('slate');
  });

  it('невалидный цвет — ошибка, цвет столбца не меняется', () => {
    expect(() => columns.setColor('todo', 'indigo')).toThrow('Некорректный цвет столбца');
    expect(columns.list().find((c) => c.id === 'todo')?.color).toBe('slate');
  });

  it('несуществующий столбец — ошибка', () => {
    expect(() => columns.setColor('ghost', 'teal')).toThrow('Столбец не найден');
  });
});

describe('TagRepository — цвета тегов (tag_colors)', () => {
  it('colors пуст до первого setColor', () => {
    expect(tags.colors('local')).toEqual({});
  });

  it('setColor пишет строку, colors читает; повтор — перезапись', () => {
    tags.setColor('local', 'работа', 'amber');
    expect(tags.colors('local')).toEqual({ работа: 'amber' });

    tags.setColor('local', 'работа', 'purple');
    tags.setColor('local', 'дом', 'pink');
    expect(tags.colors('local')).toEqual({ работа: 'purple', дом: 'pink' });
  });

  it('тег обрезается от пробелов', () => {
    tags.setColor('local', '  работа  ', 'teal');
    expect(tags.colors('local')).toEqual({ работа: 'teal' });
  });

  it('изоляция владельцев: один тег — разные цвета', () => {
    tags.setColor('owner-a', 'общий', 'rose');
    tags.setColor('owner-b', 'общий', 'teal');
    expect(tags.colors('owner-a')).toEqual({ общий: 'rose' });
    expect(tags.colors('owner-b')).toEqual({ общий: 'teal' });
  });

  it('невалидный цвет — ошибка, строка не пишется', () => {
    expect(() => tags.setColor('local', 'тег', 'blue')).toThrow('Некорректный цвет тега');
    expect(tags.colors('local')).toEqual({});
  });

  it('кастомный hex пишется и читается; повтор — перезапись', () => {
    tags.setColor('local', 'работа', '#34a853');
    expect(tags.colors('local')).toEqual({ работа: '#34a853' });

    tags.setColor('local', 'работа', '#ABCDEF');
    expect(tags.colors('local')).toEqual({ работа: '#abcdef' });
  });

  it('кастомный hex нормализуется при записи (короткая форма, регистр, без решётки)', () => {
    tags.setColor('local', 'тег', '#AbC');
    tags.setColor('local', 'тег2', '34A853');
    expect(tags.colors('local')).toEqual({ тег: '#aabbcc', тег2: '#34a853' });
  });

  it('битый hex и rgb()-строка — ошибка, строка не пишется', () => {
    expect(() => tags.setColor('local', 'тег', '#GGG')).toThrow('Некорректный цвет тега');
    expect(() => tags.setColor('local', 'тег', 'rgb(1, 2, 3)')).toThrow('Некорректный цвет тега');
    expect(tags.colors('local')).toEqual({});
  });

  it('пустой/длинный тег и некорректный владелец — ошибка', () => {
    expect(() => tags.setColor('local', '   ', 'rose')).toThrow('Некорректный тег');
    expect(() => tags.setColor('local', 'x'.repeat(25), 'rose')).toThrow('не больше');
    expect(() => tags.setColor('', 'тег', 'rose')).toThrow('Некорректный владелец');
    expect(() => tags.colors('')).toThrow('Некорректный владелец');
  });

  it('таблица tag_colors создаётся миграцией prepareDatabase (upsert работает)', () => {
    // отдельная база: таблица появляется без ручного CREATE
    const fresh = new Database(':memory:');
    prepareDatabase(fresh);
    const freshTags = createTagRepository(fresh);
    freshTags.setColor('local', 'тег', 'orange');
    expect(freshTags.colors('local')).toEqual({ тег: 'orange' });
    fresh.close();
  });

  it('повреждённый цвет в БД тихо пропускается при чтении', () => {
    tags.setColor('local', 'ок', 'rose');
    db.prepare(
      "INSERT INTO tag_colors (owner_id, tag, color) VALUES ('local', 'битый', 'indigo')",
    ).run();
    expect(tags.colors('local')).toEqual({ ок: 'rose' });
  });

  it('hex в БД читается нормализованным, битый hex пропускается', () => {
    db.prepare(
      "INSERT INTO tag_colors (owner_id, tag, color) VALUES ('local', 'верхний', '#ABCDEF')," +
        " ('local', 'битый', '#GGG')",
    ).run();
    expect(tags.colors('local')).toEqual({ верхний: '#abcdef' });
  });
});

describe('Миграция старой базы (статусы → столбцы)', () => {
  /** Создаёт базу «старой» схемы: без column_id и без таблицы columns. */
  function createLegacyDb(): InstanceType<typeof Database> {
    const legacy = new Database(':memory:');
    legacy.exec(`
      CREATE TABLE tasks (
        id          TEXT PRIMARY KEY,
        title       TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        deadline    TEXT,
        priority    TEXT NOT NULL DEFAULT 'medium',
        tags        TEXT NOT NULL DEFAULT '[]',
        status      TEXT NOT NULL DEFAULT 'todo',
        created_at  TEXT NOT NULL,
        updated_at  TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_tasks_status   ON tasks(status);
      CREATE INDEX IF NOT EXISTS idx_tasks_deadline ON tasks(deadline);
      CREATE TABLE IF NOT EXISTS settings (
        key   TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `);
    const insert = legacy.prepare(
      `INSERT INTO tasks (id, title, description, deadline, priority, tags, status, created_at, updated_at)
       VALUES (?, ?, '', ?, 'medium', '[]', ?, ?, ?)`,
    );
    const future = new Date(Date.now() + 86_400_000).toISOString();
    const now = new Date().toISOString();
    insert.run('old-todo', 'Старая в To Do', future, 'todo', now, now);
    insert.run('old-progress', 'Старая в In Progress', future, 'in_progress', now, now);
    insert.run('old-done', 'Старая закрытая', future, 'done', now, now);
    return legacy;
  }

  it('prepareDatabase: добавляет column_id, бэкфиллит задачи, сеет столбцы', () => {
    const legacy = createLegacyDb();
    prepareDatabase(legacy); // идемпотентная миграция

    // таблица columns засеяна тремя дефолтными столбцами
    const migratedColumns = createColumnRepository(legacy).list();
    expect(migratedColumns.map((c) => c.id)).toEqual(['todo', 'in_progress', 'done']);

    // у задач появился column_id, равный старому статусу
    const migratedRepo = createTaskRepository(legacy);
    const byId = new Map(migratedRepo.list('local').map((t) => [t.id, t]));
    expect(byId.get('old-todo')?.columnId).toBe('todo');
    expect(byId.get('old-progress')?.columnId).toBe('in_progress');
    expect(byId.get('old-done')?.columnId).toBe('done');

    legacy.close();
  });

  it('после миграции findWithDeadlines не включает задачи в Done', () => {
    const legacy = createLegacyDb();
    prepareDatabase(legacy);

    const migratedRepo = createTaskRepository(legacy);
    const upcoming = migratedRepo.findWithDeadlines('local');
    expect(upcoming.map((t) => t.id).sort()).toEqual(['old-progress', 'old-todo']);
    expect(upcoming.some((t) => t.id === 'old-done')).toBe(false);

    legacy.close();
  });

  it('prepareDatabase идемпотентен: повторный прогон ничего не ломает', () => {
    const legacy = createLegacyDb();
    prepareDatabase(legacy);
    prepareDatabase(legacy); // второй прогон — no-op

    const migratedColumns = createColumnRepository(legacy).list();
    expect(migratedColumns).toHaveLength(3);
    expect(createTaskRepository(legacy).list('local')).toHaveLength(3);

    legacy.close();
  });

  it('миграция свежей базы: таблица создаётся сразу с column_id и owner_id', () => {
    const fresh = new Database(':memory:');
    prepareDatabase(fresh);

    const info = fresh.prepare('PRAGMA table_info(tasks)').all() as { name: string }[];
    expect(info.map((c) => c.name)).toContain('column_id');
    expect(info.map((c) => c.name)).toContain('owner_id');
    expect(createColumnRepository(fresh).list()).toHaveLength(3);

    fresh.close();
  });

  it('миграция старой базы добавляет owner_id и бэкфиллит его значением local', () => {
    const legacy = createLegacyDb();
    // до миграции колонки владельца в таблице нет
    const before = legacy.prepare('PRAGMA table_info(tasks)').all() as { name: string }[];
    expect(before.map((c) => c.name)).not.toContain('owner_id');

    prepareDatabase(legacy);

    // колонка появилась, все старые задачи достаются владельцу 'local'
    const after = legacy.prepare('PRAGMA table_info(tasks)').all() as { name: string }[];
    expect(after.map((c) => c.name)).toContain('owner_id');
    const owners = legacy.prepare('SELECT DISTINCT owner_id AS owner FROM tasks').all() as {
      owner: string;
    }[];
    expect(owners).toEqual([{ owner: 'local' }]);

    legacy.close();
  });

  it('миграция добавляет колонки archived/archived_at со значениями по умолчанию', () => {
    const legacy = createLegacyDb();
    // до миграции колонок архива в таблице нет
    const before = legacy.prepare('PRAGMA table_info(tasks)').all() as { name: string }[];
    expect(before.map((c) => c.name)).not.toContain('archived');
    expect(before.map((c) => c.name)).not.toContain('archived_at');

    prepareDatabase(legacy); // идемпотентная миграция

    // колонки появились
    const after = legacy.prepare('PRAGMA table_info(tasks)').all() as { name: string }[];
    expect(after.map((c) => c.name)).toContain('archived');
    expect(after.map((c) => c.name)).toContain('archived_at');

    // значения дефолтные: все старые задачи «на доске», не в архиве
    const migratedRepo = createTaskRepository(legacy);
    for (const task of migratedRepo.list('local')) {
      expect(task.archived).toBe(false);
      expect(task.archivedAt).toBeNull();
    }
    expect(migratedRepo.listArchived('local')).toHaveLength(0);

    legacy.close();
  });

  it('после миграции старой базы архив работает поверх мигрированных задач', () => {
    const legacy = createLegacyDb();
    prepareDatabase(legacy);

    const migratedRepo = createTaskRepository(legacy);
    // старая задача из Done архивируется и возвращается
    const archived = migratedRepo.archive('old-done', 'local');
    expect(archived.archived).toBe(true);
    expect(migratedRepo.listArchived('local').map((t) => t.id)).toEqual(['old-done']);
    expect(
      migratedRepo
        .list('local')
        .map((t) => t.id)
        .sort(),
    ).toEqual(['old-progress', 'old-todo']);

    const restored = migratedRepo.restore('old-done', 'local');
    expect(restored.archived).toBe(false);
    expect(restored.columnId).toBe('done');

    legacy.close();
  });
});

describe('SettingsRepository', () => {
  it('write + read: значения переживают запись', () => {
    const settings = createSettingsRepository(db);
    settings.write({
      theme: 'dark',
      language: 'en',
      onboarded: true,
      deadlineThresholdHours: 6,
      fontFamily: 'jetbrains',
    });

    expect(settings.read()).toEqual({
      theme: 'dark',
      colorProfile: 'default', // не меняли — осталось дефолтным
      activeCustomThemeId: null, // свою тему не выбирали
      language: 'en',
      fontFamily: 'jetbrains',
      blurShape: 'compat', // v1.30.1: не меняли — осталось дефолтным
      notificationsEnabled: true, // не меняли — осталось дефолтным
      deadlineThresholdHours: 6,
      trashRetention: '30d', // v1.37.0: не меняли — дефолт корзины
      onboarded: true,
    });
  });

  it('read возвращает дефолты на пустой базе', () => {
    expect(createSettingsRepository(db).read()).toEqual({
      theme: 'system',
      colorProfile: 'default',
      activeCustomThemeId: null,
      language: 'ru',
      fontFamily: 'system',
      blurShape: 'compat',
      notificationsEnabled: true,
      deadlineThresholdHours: 24,
      trashRetention: '30d',
      onboarded: false,
    });
  });

  it('форма размытия фона пишется и читается (в т.ч. старая база без ключа)', () => {
    // старая БД до v1.30.1: ключа blurShape нет — дефолт 'compat'
    expect(createSettingsRepository(db).read().blurShape).toBe('compat');

    const settings = createSettingsRepository(db);
    expect(settings.write({ blurShape: 'rounded' }).blurShape).toBe('rounded');
    expect(settings.read().blurShape).toBe('rounded');
    expect(settings.write({ blurShape: 'compat' }).blurShape).toBe('compat');

    // невалидное значение отвергается записью с ошибкой
    expect(() => settings.write({ blurShape: 'triangle' })).toThrow();
    expect(settings.read().blurShape).toBe('compat');
  });

  it('шрифт интерфейса пишется и читается (в т.ч. старая база без ключа)', () => {
    // старая БД до настройки шрифта: ключа fontFamily нет — 'system'
    expect(createSettingsRepository(db).read().fontFamily).toBe('system');

    const settings = createSettingsRepository(db);
    expect(settings.write({ fontFamily: 'roboto' }).fontFamily).toBe('roboto');
    expect(settings.read().fontFamily).toBe('roboto');

    // невалидное семейство отвергается (whitelist реестра)
    expect(() => settings.write({ fontFamily: 'comic-sans' as never })).toThrow(
      'Некорректное семейство шрифта',
    );
  });

  it('цветовой профиль пишется и читается (в т.ч. старая база без ключа)', () => {
    // старая БД до профилей: ключа colorProfile нет — 'default'
    expect(createSettingsRepository(db).read().colorProfile).toBe('default');

    const settings = createSettingsRepository(db);
    expect(settings.write({ colorProfile: 'ocean' }).colorProfile).toBe('ocean');
    expect(settings.read().colorProfile).toBe('ocean');

    // профиль хранится строкой в key/value-таблице
    const stored = db.prepare("SELECT value FROM settings WHERE key = 'colorProfile'").get() as {
      value: string;
    };
    expect(stored.value).toBe('ocean');
  });

  it('read заменяет невалидный сохранённый профиль дефолтом', () => {
    const settings = createSettingsRepository(db);
    settings.write({ colorProfile: 'forest' });
    // порча значения напрямую в БД (мимо валидации write)
    db.exec("UPDATE settings SET value = 'neon' WHERE key = 'colorProfile'");

    expect(settings.read().colorProfile).toBe('default');
  });

  it('язык интерфейса пишется и читается (ru → en → ru)', () => {
    const settings = createSettingsRepository(db);
    expect(settings.write({ language: 'en' }).language).toBe('en');
    expect(settings.read().language).toBe('en');
    expect(settings.write({ language: 'ru' }).language).toBe('ru');

    // язык хранится строкой в key/value-таблице
    const stored = db.prepare("SELECT value FROM settings WHERE key = 'language'").get() as {
      value: string;
    };
    expect(stored.value).toBe('ru');
  });

  it('read заменяет невалидный сохранённый язык дефолтом', () => {
    const settings = createSettingsRepository(db);
    settings.write({ language: 'en' });
    // порча значения напрямую в БД (мимо валидации write)
    db.exec("UPDATE settings SET value = 'de' WHERE key = 'language'");

    expect(settings.read().language).toBe('ru');
  });

  it('write без языка не трогает сохранённое значение', () => {
    const settings = createSettingsRepository(db);
    settings.write({ language: 'en' });
    settings.write({ theme: 'light' });

    expect(settings.read().language).toBe('en');
    expect(settings.read().theme).toBe('light');
  });

  it.each([
    ['неверная тема', { theme: 'неон' as never }],
    ['неверный профиль', { colorProfile: 'неон' as never }],
    ['неверный язык', { language: 'de' as never }],
    ['неверный порог', { deadlineThresholdHours: 7 as never }],
    ['не-булев флаг', { onboarded: 'да' as never }],
  ])('валидация отклоняет патч: %s', (_, patch) => {
    const settings = createSettingsRepository(db);
    expect(() => settings.write(patch)).toThrow();
  });
});

describe('CustomThemeRepository', () => {
  const colors: CustomThemeColors = {
    appBg: '#f1f5f9',
    columns: '#f8fafc',
    cards: '#ffffff',
    font: '#0f172a',
    modals: '#ffffff',
    lists: '#ffffff',
  };

  it('save создаёт тему с id, list возвращает новыми сверху', () => {
    const first = customThemes.save({ name: 'Первая', colors });
    customThemes.save({ name: 'Вторая', colors });

    expect(first.id).toBeTruthy();
    expect(customThemes.list().map((theme) => theme.name)).toEqual(['Вторая', 'Первая']);
  });

  it('save нормализует hex-цвета и обрезает имя', () => {
    const saved = customThemes.save({
      name: '  Тема  ',
      colors: { ...colors, font: '#0F172A' },
    });
    expect(saved.name).toBe('Тема');
    expect(saved.colors.font).toBe('#0f172a');
    // в БД цвета лежат JSON-строкой канонического вида
    const row = db.prepare('SELECT colors FROM custom_themes WHERE id = ?').get(saved.id) as {
      colors: string;
    };
    expect(JSON.parse(row.colors).font).toBe('#0f172a');
  });

  it('save с id обновляет тему, createdAt сохраняется', () => {
    const created = customThemes.save({ name: 'Тема', colors });
    const updated = customThemes.save({
      id: created.id,
      name: 'Обновлённая',
      colors: { ...colors, appBg: '#f2f1ef' },
    });
    expect(updated.id).toBe(created.id);
    expect(updated.name).toBe('Обновлённая');
    expect(updated.createdAt).toBe(created.createdAt);
    expect(customThemes.list()).toHaveLength(1);
  });

  it('save с несуществующим id — ошибка', () => {
    expect(() => customThemes.save({ id: 'ghost', name: 'Тема', colors })).toThrow(
      'Тема не найдена',
    );
  });

  it('save отклоняет мусорный вход: не-объект, пустое имя, битый цвет', () => {
    expect(() => customThemes.save(null)).toThrow();
    expect(() => customThemes.save({ name: '   ', colors })).toThrow();
    expect(() => customThemes.save({ name: 'T', colors: { ...colors, appBg: 'blue' } })).toThrow();
    expect(customThemes.list()).toEqual([]);
  });

  // -------- v1.22.0: опциональные слоты тонкой настройки --------
  it('save сохраняет слоты, list возвращает их; null читается как «Авто»', () => {
    const saved = customThemes.save({
      name: 'Со слотами',
      colors: {
        ...colors,
        buttons: '#abcdef',
        toast: '#0f172a',
        windowOutline: 'e5e5e2',
      },
    });
    expect(saved.colors.buttons).toBe('#abcdef');
    expect(saved.colors.toast).toBe('#0f172a');
    expect(saved.colors.windowOutline).toBe('#e5e5e2');
    expect(saved.colors.taskDetail).toBeUndefined();

    // list читает слоты из JSON-блоба (мягкая нормализация)
    const [listed] = customThemes.list();
    expect(listed.colors.buttons).toBe('#abcdef');
    expect(listed.colors.toast).toBe('#0f172a');
    expect(listed.colors.windowOutline).toBe('#e5e5e2');

    // update со слотами: null-слоты НЕ пишутся — «Авто»
    const updated = customThemes.save({
      id: saved.id,
      name: 'Без слотов',
      colors: { ...colors, buttons: null, toast: undefined },
    });
    expect(updated.colors.buttons).toBeUndefined();
    expect(updated.colors.toast).toBeUndefined();
  });

  it('save отклоняет битый слот; повреждённый слот в БД читается как «Авто»', () => {
    expect(() =>
      customThemes.save({ name: 'T', colors: { ...colors, buttons: 'nope' } }),
    ).toThrow();

    // «Руками» записываем битый слот — list тихо пропускает его
    const ok = customThemes.save({
      name: 'Битый слот',
      colors: { ...colors, cardOutline: '#123456' },
    });
    db.prepare('UPDATE custom_themes SET colors = ? WHERE id = ?').run(
      JSON.stringify({ ...colors, cardOutline: 'broken' }),
      ok.id,
    );
    const [listed] = customThemes.list();
    expect(listed.colors.cardOutline).toBeUndefined();
  });

  // -------- v1.28.0: эффекты фона приложения --------
  it('save сохраняет эффекты фона, list возвращает их; null — выключены', () => {
    const saved = customThemes.save({
      name: 'Стеклянный фон',
      colors,
      appBgEffects: { opacity: 70, blur: 12 },
    });
    expect(saved.appBgEffects).toEqual({ opacity: 70, blur: 12 });

    // list читает эффекты из JSON-блоба
    const [listed] = customThemes.list();
    expect(listed.appBgEffects).toEqual({ opacity: 70, blur: 12 });

    // update без эффектов снимает настройку
    const updated = customThemes.save({
      id: saved.id,
      name: 'Без эффектов',
      colors,
      appBgEffects: null,
    });
    expect(updated.appBgEffects).toBeUndefined();
    // и в БД ключа нет
    const row = db.prepare('SELECT colors FROM custom_themes WHERE id = ?').get(updated.id) as {
      colors: string;
    };
    expect(JSON.parse(row.colors).appBgEffects).toBeUndefined();
  });

  it('save отклоняет битые эффекты фона; повреждённые в БД читаются как выключенные', () => {
    expect(() =>
      customThemes.save({ name: 'T', colors, appBgEffects: { opacity: 'x', blur: 0 } }),
    ).toThrow();

    // «руками» записываем битые эффекты — list тихо пропускает их
    const ok = customThemes.save({ name: 'Ок', colors });
    db.prepare('UPDATE custom_themes SET colors = ? WHERE id = ?').run(
      JSON.stringify({ ...colors, appBgEffects: { opacity: 'broken' } }),
      ok.id,
    );
    const [listed] = customThemes.list();
    expect(listed.appBgEffects).toBeUndefined();
  });

  it('remove удаляет тему и возвращает оставшийся список', () => {
    const a = customThemes.save({ name: 'A', colors });
    const b = customThemes.save({ name: 'B', colors });

    const list = customThemes.remove(a.id);
    expect(list.map((theme) => theme.id)).toEqual([b.id]);
    expect(customThemes.list().map((theme) => theme.id)).toEqual([b.id]);
  });

  it('remove сбрасывает активную тему в настройках (транзакционно)', () => {
    const theme = customThemes.save({ name: 'Активная', colors });
    const settings = createSettingsRepository(db);
    settings.write({ activeCustomThemeId: theme.id });
    expect(settings.read().activeCustomThemeId).toBe(theme.id);

    const list = customThemes.remove(theme.id);
    expect(list).toEqual([]);
    // настройка сброшена вместе с удалением — read не должен
    // увидеть id несуществующей темы
    expect(settings.read().activeCustomThemeId).toBeNull();
  });

  it('remove отклоняет мусорный id', () => {
    expect(() => customThemes.remove('')).toThrow('Некорректный id темы');
    expect(() => customThemes.remove('x'.repeat(65) as string)).toThrow();
  });

  it('settings.write принимает активную тему только из существующих', () => {
    const settings = createSettingsRepository(db);
    expect(() => settings.write({ activeCustomThemeId: 'ghost' })).toThrow('Тема не найдена');

    const theme = customThemes.save({ name: 'Тема', colors });
    expect(settings.write({ activeCustomThemeId: theme.id }).activeCustomThemeId).toBe(theme.id);
    // id хранится строкой в key/value-таблице
    const stored = db
      .prepare("SELECT value FROM settings WHERE key = 'activeCustomThemeId'")
      .get() as { value: string };
    expect(stored.value).toBe(theme.id);
  });

  it('settings.write(null) удаляет ключ активной темы', () => {
    const theme = customThemes.save({ name: 'Тема', colors });
    const settings = createSettingsRepository(db);
    settings.write({ activeCustomThemeId: theme.id });

    settings.write({ activeCustomThemeId: null });
    expect(settings.read().activeCustomThemeId).toBeNull();
    const stored = db
      .prepare("SELECT value FROM settings WHERE key = 'activeCustomThemeId'")
      .get() as { value: string } | undefined;
    expect(stored).toBeUndefined();
  });

  it('read возвращает null для id удалённой темы (порча напрямую в БД)', () => {
    const theme = customThemes.save({ name: 'Тема', colors });
    const settings = createSettingsRepository(db);
    settings.write({ activeCustomThemeId: theme.id });
    // тема удалена напрямую, минуя репозиторий (ключ остался)
    db.exec(`DELETE FROM custom_themes WHERE id = '${theme.id}'`);

    expect(settings.read().activeCustomThemeId).toBeNull();
  });

  it('повреждённая строка custom_themes тихо пропускается list()', () => {
    customThemes.save({ name: 'Ок', colors });
    // порча напрямую в БД: битый JSON и невалидный цвет
    db.exec(
      "INSERT INTO custom_themes (id, name, colors, created_at) VALUES ('b', 'Битый', '{мусор', '2026-01-01')",
    );
    db.exec(
      "INSERT INTO custom_themes (id, name, colors, created_at) VALUES ('c', 'Цвет', '{\"appBg\":\"не-hex\"}', '2026-01-01')",
    );

    expect(customThemes.list().map((theme) => theme.id)).toEqual([expect.any(String)]);
  });

  it('таблица создаётся миграцией prepareDatabase (идемпотентно)', () => {
    // prepareDatabase во beforeEach уже создал таблицу — повторный
    // запуск не должен падать (CREATE TABLE IF NOT EXISTS)
    expect(() => prepareDatabase(db)).not.toThrow();
    const names = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'custom_themes'")
      .all();
    expect(names).toHaveLength(1);
  });
});
describe('TrashRepository — корзина (v1.37.0)', () => {
  let boards: BoardRepository;
  let trash: TrashRepository;

  beforeEach(() => {
    boards = createBoardRepository(db);
    trash = createTrashRepository(db);
  });

  it('мягкое удаление задачи скрывает её из списков и показывает в корзине', () => {
    const created = repo.create(validInput, 'local');
    expect(repo.remove(created.id, 'local', '30d')).toBe(true);

    expect(repo.list('local')).toHaveLength(0);
    expect(repo.listArchived('local')).toHaveLength(0);
    const entries = trash.list('local');
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      kind: 'task',
      id: created.id,
      ownerId: 'local',
      name: 'Интеграционная задача',
    });
    expect(typeof entries[0].deletedAt === 'string').toBe(true);
  });

  it('повторное удаление не сбрасывает таймер; «безвозвратно» удаляет сразу', () => {
    const soft = repo.create(validInput, 'local');
    repo.remove(soft.id, 'local', '30d');
    const firstDeletedAt = trash.list('local')[0].deletedAt;

    // уже в корзине — повторный delete ничего не меняет
    expect(repo.remove(soft.id, 'local', '30d')).toBe(false);
    expect(trash.list('local')[0].deletedAt).toBe(firstDeletedAt);

    // 'off' — безвозвратно: строки и корзины чисты
    const hard = repo.create(validInput, 'local');
    expect(repo.remove(hard.id, 'local', 'off')).toBe(true);
    expect(trash.list('local')).toHaveLength(1); // только мягко удалённая
    const rows = db.prepare('SELECT COUNT(*) AS c FROM tasks').get() as { c: number };
    expect(rows.c).toBe(1); // hard-задачи в базе больше нет
  });

  it('доска мягко удаляется вместе с задачами; список досок её не видит', () => {
    const boardId = boards.list('local').boards[0].id; // дефолтная доска
    repo.create({ ...validInput, boardId }, 'local');
    boards.removeBoard(boardId, 'local', '30d');

    expect(repo.list('local')).toHaveLength(0);
    const entries = trash.list('local');
    expect(entries.map((e) => e.kind).sort()).toEqual(['board', 'task']);

    // живой список досок не содержит удалённую; ensureDefaultBoard
    // заново сеет дефолтную (getFirstBoard видит только живые)
    const after = boards.list('local');
    expect(after.boards.map((b) => b.id)).not.toContain(boardId);
    expect(after.boards).toHaveLength(1);
  });

  it('папка уезжает в корзину с поддеревом одним моментом удаления', () => {
    const folder = boards.createFolder('local', { name: 'Работа' });
    const child = boards.createFolder('local', { name: 'Проекты', parentId: folder.id });
    const board = boards.createBoard('local', { name: 'Релиз', folderId: child.id });
    repo.create({ ...validInput, boardId: board.id }, 'local');

    boards.removeFolder(folder.id, '30d');

    const entries = trash.list('local');
    expect(entries.map((e) => `${e.kind}:${e.name}`).sort()).toEqual([
      'board:Релиз',
      'folder:Проекты',
      'folder:Работа',
      'task:Интеграционная задача',
    ]);
    // общий отсчёт хранения: один момент удаления на всё поддерево
    expect(new Set(entries.map((e) => e.deletedAt)).size).toBe(1);
    // живое дерево чисто (осталась только заново посеянная дефолтная доска)
    expect(boards.list('local').folders).toHaveLength(0);
    expect(boards.list('local').boards).toHaveLength(1);
  });

  it('«безвозвратно» у папки: содержимое переезжает на уровень выше', () => {
    const folder = boards.createFolder('local', { name: 'Работа' });
    const board = boards.createBoard('local', { name: 'Релиз', folderId: folder.id });
    repo.create({ ...validInput, boardId: board.id }, 'local');

    boards.removeFolder(folder.id, 'off');

    expect(trash.list('local')).toHaveLength(0);
    const after = boards.list('local');
    expect(after.folders).toHaveLength(0);
    const moved = after.boards.find((b) => b.name === 'Релиз');
    expect(moved?.folderId).toBeNull(); // в корень сайдбара
    expect(repo.list('local')).toHaveLength(1); // задача жива
    const rows = db.prepare('SELECT COUNT(*) AS c FROM board_folders').get() as { c: number };
    expect(rows.c).toBe(0);
  });

  it('восстановление задачи возвращает её доску и цепочку папок-предков', () => {
    const folder = boards.createFolder('local', { name: 'Работа' });
    const board = boards.createBoard('local', { name: 'Релиз', folderId: folder.id });
    const task = repo.create({ ...validInput, boardId: board.id }, 'local');
    boards.removeFolder(folder.id, '30d');
    expect(trash.list('local')).toHaveLength(3);

    trash.restore('task', task.id, 'local');

    expect(repo.list('local').map((t) => t.id)).toContain(task.id);
    const tree = boards.list('local');
    expect(tree.boards.map((b) => b.id)).toContain(board.id);
    expect(tree.folders.map((f) => f.id)).toContain(folder.id);
    expect(trash.list('local')).toHaveLength(0);
  });

  it('восстановление доски при конфликте имени даёт суффикс « (2)»', () => {
    const first = boards.createBoard('local', { name: 'Релиз' });
    boards.removeBoard(first.id, 'local', '30d');
    boards.createBoard('local', { name: 'Релиз' }); // имя занято живой доской

    trash.restore('board', first.id, 'local');

    // createBoard не сеет дефолтную доску (её сеет list/create задачи) —
    // живые доски: новая «Релиз» + восстановленная с суффиксом
    const names = boards
      .list('local')
      .boards.map((b) => b.name)
      .sort();
    expect(names).toEqual(['Релиз', 'Релиз (2)']);
  });

  it('восстановление папки возвращает поддерево; корень при конфликте renamed', () => {
    const folder = boards.createFolder('local', { name: 'Работа' });
    const child = boards.createFolder('local', { name: 'Проекты', parentId: folder.id });
    const board = boards.createBoard('local', { name: 'Релиз', folderId: child.id });
    const task = repo.create({ ...validInput, boardId: board.id }, 'local');
    boards.removeFolder(folder.id, '30d');
    // корень уровня занят новой живой папкой с тем же именем
    boards.createFolder('local', { name: 'Работа' });

    trash.restore('folder', folder.id, 'local');

    const tree = boards.list('local');
    expect(tree.folders.map((f) => f.name).sort()).toEqual(['Проекты', 'Работа', 'Работа (2)']);
    expect(tree.boards.map((b) => b.name)).toContain('Релиз');
    expect(repo.list('local').map((t) => t.id)).toContain(task.id);
  });

  it('purge удаляет навсегда: задача — с вложениями, папка — с поддеревом', () => {
    const folder = boards.createFolder('local', { name: 'Работа' });
    const board = boards.createBoard('local', { name: 'Релиз', folderId: folder.id });
    repo.create({ ...validInput, boardId: board.id }, 'local');
    boards.removeFolder(folder.id, '30d');

    trash.purge('folder', folder.id, 'local');

    expect(trash.list('local')).toHaveLength(0);
    expect((db.prepare('SELECT COUNT(*) AS c FROM tasks').get() as { c: number }).c).toBe(0);
    // дефолтную доску тест не создавал (createBoard её не сеет) —
    // доска из поддерева была единственной
    expect((db.prepare('SELECT COUNT(*) AS c FROM boards').get() as { c: number }).c).toBe(0);
    expect((db.prepare('SELECT COUNT(*) AS c FROM board_folders').get() as { c: number }).c).toBe(
      0,
    );

    // задача вне поддерева: purge по ней
    const solo = repo.create(validInput, 'local');
    repo.remove(solo.id, 'local', '30d');
    trash.purge('task', solo.id, 'local');
    expect(trash.list('local')).toHaveLength(0);
    expect((db.prepare('SELECT COUNT(*) AS c FROM tasks').get() as { c: number }).c).toBe(0);
  });

  it('empty очищает корзину владельца и не трогает чужую', () => {
    const mine = repo.create(validInput, 'local');
    repo.remove(mine.id, 'local', '30d');
    const theirs = repo.create(validInput, 'other');
    repo.remove(theirs.id, 'other', '30d');

    expect(trash.empty('local')).toBe(1);
    expect(trash.list('local')).toHaveLength(0);
    expect(trash.list('other')).toHaveLength(1);
    const rows = db.prepare("SELECT COUNT(*) AS c FROM tasks WHERE owner_id = 'other'").get() as {
      c: number;
    };
    expect(rows.c).toBe(1);
  });

  it('purgeExpired вычищает истёкшие поддеревья, свежие остаются', () => {
    // истёкшая задача: удалена 31 день назад (окно 30 дней)
    const stale = repo.create({ ...validInput, title: 'Старая' }, 'local');
    repo.remove(stale.id, 'local', '30d');
    db.prepare('UPDATE tasks SET deleted_at = ? WHERE id = ?').run(
      new Date(Date.now() - 31 * DAY_MS).toISOString(),
      stale.id,
    );
    // свежая задача остаётся
    const fresh = repo.create(validInput, 'local');
    repo.remove(fresh.id, 'local', '30d');
    // истёкшая папка с поддеревом (доска и задача каскадом)
    const folder = boards.createFolder('local', { name: 'Работа' });
    const board = boards.createBoard('local', { name: 'Релиз', folderId: folder.id });
    repo.create({ ...validInput, boardId: board.id }, 'local');
    boards.removeFolder(folder.id, '30d');
    const longAgo = new Date(Date.now() - 40 * DAY_MS).toISOString();
    db.prepare('UPDATE board_folders SET deleted_at = ? WHERE id = ?').run(longAgo, folder.id);
    db.prepare('UPDATE boards SET deleted_at = ? WHERE id = ?').run(longAgo, board.id);
    db.prepare('UPDATE tasks SET deleted_at = ? WHERE board_id = ?').run(longAgo, board.id);

    const removed = trash.purgeExpired('local', '30d');
    expect(removed).toBe(2); // истёкшая папка (поддеревом) + истёкшая задача

    const entries = trash.list('local');
    expect(entries).toHaveLength(1);
    expect(entries[0].id).toBe(fresh.id);
    // поддерево истёкшей папки ушло каскадом
    const boardGone = db.prepare('SELECT COUNT(*) AS c FROM boards WHERE id = ?').get(board.id) as {
      c: number;
    };
    expect(boardGone.c).toBe(0);
  });

  it('purgeExpired при «безвозвратно» вычищает корзину целиком', () => {
    const task = repo.create(validInput, 'local');
    repo.remove(task.id, 'local', '30d');
    const folder = boards.createFolder('local', { name: 'Работа' });
    boards.removeFolder(folder.id, '30d');

    expect(trash.purgeExpired('local', 'off')).toBe(2);
    expect(trash.list('local')).toHaveLength(0);
  });

  it('purgeTrashForAllOwners чистит корзины всех владельцев', () => {
    const a = repo.create(validInput, 'local');
    repo.remove(a.id, 'local', '30d');
    const b = repo.create(validInput, 'other');
    repo.remove(b.id, 'other', '30d');

    expect(purgeTrashForAllOwners(db, 'off')).toBe(2);
    expect(trash.list('local')).toHaveLength(0);
    expect(trash.list('other')).toHaveLength(0);
  });

  it('чужая корзина невидима, восстановление/чистка чужого невозможны', () => {
    const mine = repo.create(validInput, 'local');
    repo.remove(mine.id, 'local', '30d');

    expect(trash.list('other')).toHaveLength(0);
    expect(() => trash.restore('task', mine.id, 'other')).toThrow('Элемент корзины не найден');
    expect(() => trash.purge('task', mine.id, 'other')).toThrow('Элемент корзины не найден');
    // элемент владельца не пострадал
    expect(trash.list('local')).toHaveLength(1);
  });

  it('миграция добавляет deleted_at к старой базе (без колонок корзины)', () => {
    const legacy = new Database(':memory:');
    legacy.exec(`
      CREATE TABLE tasks (
        id          TEXT PRIMARY KEY,
        title       TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        deadline    TEXT,
        priority    TEXT NOT NULL DEFAULT 'medium',
        tags        TEXT NOT NULL DEFAULT '[]',
        status      TEXT NOT NULL DEFAULT 'todo',
        created_at  TEXT NOT NULL,
        updated_at  TEXT NOT NULL
      );
    `);
    legacy
      .prepare(
        `INSERT INTO tasks (id, title, description, deadline, priority, tags, status, created_at, updated_at)
         VALUES ('t1', 'Старая', '', NULL, 'medium', '[]', 'todo', '2026-01-01', '2026-01-01')`,
      )
      .run();

    prepareDatabase(legacy); // идемпотентная миграция

    const taskColumns = legacy.prepare('PRAGMA table_info(tasks)').all() as { name: string }[];
    expect(taskColumns.some((c) => c.name === 'deleted_at')).toBe(true);
    const migratedTasks = createTaskRepository(legacy).list('local');
    expect(migratedTasks).toHaveLength(1);
    expect(migratedTasks[0].deletedAt).toBeNull();
    // миграция повторно не падает и создаёт таблицы досок/папок
    expect(() => prepareDatabase(legacy)).not.toThrow();
    legacy.close();
  });

  it('срок хранения настроек: дефолт 30 дней, запись валидируется', () => {
    const settings = createSettingsRepository(db);
    expect(settings.read().trashRetention).toBe('30d');
    expect(settings.write({ trashRetention: '7d' }).trashRetention).toBe('7d');
    expect(settings.read().trashRetention).toBe('7d');
    expect(() => settings.write({ trashRetention: 'мусор' })).toThrow();
    expect(settings.read().trashRetention).toBe('7d'); // не изменилось
  });
});
describe('AttachmentRepository.updateData — правки текста (v1.39.0)', () => {
  let attachments: ReturnType<typeof createAttachmentRepository>;

  beforeEach(() => {
    attachments = createAttachmentRepository(db);
  });

  it('перезапись данных обновляет size, сохраняет имя/MIME/дату', () => {
    const task = repo.create(validInput, 'local');
    const added = attachments.add(task.id, {
      name: 'заметки.txt',
      mime: 'text/plain',
      data: new TextEncoder().encode('первая версия'),
    });

    const updated = attachments.updateData(
      added.id,
      new TextEncoder().encode('вторая, заметно длиннее версия'),
    );

    expect(updated.id).toBe(added.id);
    expect(updated.name).toBe('заметки.txt');
    expect(updated.mime).toBe('text/plain');
    expect(updated.createdAt).toBe(added.createdAt);
    expect(updated.size).toBe(
      new TextEncoder().encode('вторая, заметно длиннее версия').byteLength,
    );
    expect(updated.size).not.toBe(added.size);
    // данные реально заменены: base64 из dataUrl = исходным байтам
    const url = attachments.dataUrl(added.id);
    const decoded = Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
    expect(new TextDecoder().decode(decoded)).toBe('вторая, заметно длиннее версия');
  });

  it('несуществующее вложение и мусорные данные — ошибки', () => {
    const task = repo.create(validInput, 'local');
    const added = attachments.add(task.id, {
      name: 'a.txt',
      mime: 'text/plain',
      data: new TextEncoder().encode('x'),
    });
    expect(() => attachments.updateData('нет-такого', new Uint8Array([1]))).toThrow(
      'Вложение не найдено',
    );
    expect(() => attachments.updateData(added.id, undefined as unknown as Uint8Array)).toThrow(
      'Некорректные данные файла',
    );
    // превышение лимита вложения — ошибка с человеческим текстом
    const huge = new Uint8Array(MAX_ATTACHMENT_SIZE + 1);
    expect(() => attachments.updateData(added.id, huge)).toThrow(/МБ/);
    // исходное вложение не пострадало
    expect(attachments.list(task.id)[0].size).toBe(1);
  });
});
// ============================================================
// [END: Integration-тесты репозиториев]
// ============================================================
