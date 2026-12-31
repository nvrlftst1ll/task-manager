// ============================================================
// [START: Unit-тесты перелива описания в .txt-вложение (v1.31.0)]
// Лимит описания поднят до 10000; хелперы attachments.ts
// упаковывают излишек в text/plain-файл и подбирают имя без
// коллизий с уже занятыми.
// ============================================================
import { describe, expect, it } from 'vitest';
import { textToPendingAttachment, uniqueAttachmentName } from '../../src/lib/attachments';
import {
  MAX_DESCRIPTION_LENGTH,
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

describe('лимит описания задачи (v1.31.0)', () => {
  it('равен 10000 символам', () => {
    expect(MAX_DESCRIPTION_LENGTH).toBe(10000);
  });

  it('принимает описание ровно в 10000 символов', () => {
    expect(validateTaskForm({ ...validForm, description: 'а'.repeat(10000) })).toEqual({});
  });

  it('отвергает описание длиннее лимита (страховка формы)', () => {
    const errors = validateTaskForm({ ...validForm, description: 'а'.repeat(10001) });
    expect(errors.title).toContain('10000');
  });
});

describe('textToPendingAttachment (упаковка излишка в .txt)', () => {
  it('кодирует текст в UTF-8 байты с mime text/plain', () => {
    const file = textToPendingAttachment('Привет, мир!', 'Описание-продолжение.txt');
    expect(file.mime).toBe('text/plain');
    expect(file.dataUrl).toBeNull();
    expect(file.id).not.toBe('');
    expect(file.size).toBe(new TextEncoder().encode('Привет, мир!').byteLength);
    expect(Buffer.from(file.data).toString('utf8')).toBe('Привет, мир!');
  });

  it('многобайтовые символы считаются по байтам, не по кодам', () => {
    const file = textToPendingAttachment('ё'.repeat(100), 'x.txt');
    // 'ё' в UTF-8 — 2 байта: 100 символов = 200 байт
    expect(file.size).toBe(200);
  });

  it('сохраняет переданный id (обновление уже созданного файла)', () => {
    const file = textToPendingAttachment('хвост', 'file.txt', 'fixed-id');
    expect(file.id).toBe('fixed-id');
  });
});

describe('uniqueAttachmentName (имя без коллизий)', () => {
  it('возвращает базовое имя, если оно свободно', () => {
    expect(uniqueAttachmentName('Описание-продолжение.txt', [])).toBe('Описание-продолжение.txt');
  });

  it('добавляет суффикс при совпадении (регистр не важен)', () => {
    expect(uniqueAttachmentName('Прод.txt', ['прод.txt'])).toBe('Прод (2).txt');
  });

  it('наращивает суффикс до свободного варианта', () => {
    expect(uniqueAttachmentName('Прод.txt', ['Прод.txt', 'Прод (2).txt', 'Прод (3).txt'])).toBe(
      'Прод (4).txt',
    );
  });

  it('работает с именем без расширения', () => {
    expect(uniqueAttachmentName('лог', ['лог'])).toBe('лог (2)');
  });
});
// ============================================================
// [END: Unit-тесты перелива описания в .txt-вложение]
// ============================================================
