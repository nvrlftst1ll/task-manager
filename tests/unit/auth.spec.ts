// ============================================================
// [START: Unit-тесты локальной авторизации (src/lib/auth.ts)]
// Хранилище подставляется Map-заглушкой (StorageLike), пароли
// проверяются через собственную реализацию SHA-256 на эталонных
// тест-векторах NIST.
// ============================================================
import { beforeEach, describe, expect, it } from 'vitest';
import type { StorageLike } from '../../src/lib/localStorageApi';
import {
  getAvatarColor,
  getSession,
  isProfileOnboarded,
  markProfileOnboarded,
  setAuthStorage,
  sha256Hex,
  signIn,
  signOut,
  signUp,
  type UserProfile,
} from '../../src/lib/auth';

/** Map-заглушка хранилища (паттерн из localStorageApi-тестов). */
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

  /** Прямой доступ к «сырым» ключам (для проверки миграций). */
  raw(key: string): string | null {
    return this.map.get(key) ?? null;
  }

  /** Запись «сырого» значения (для порчи данных). */
  putRaw(key: string, value: string): void {
    this.map.set(key, value);
  }
}

const EMAIL = 'Anna@Example.com';
const PASSWORD = 'secret123';

let storage: MemoryStorage;

beforeEach(() => {
  storage = new MemoryStorage();
  setAuthStorage(storage);
});

describe('sha256Hex', () => {
  it('тест-вектор NIST «abc»', () => {
    expect(sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });

  it('тест-вектор NIST для пустой строки', () => {
    expect(sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  });

  it('детерминирован: одинаковый вход — одинаковый hex', () => {
    expect(sha256Hex('пароль')).toBe(sha256Hex('пароль'));
  });
});

describe('signUp', () => {
  it('создаёт валидный профиль и открывает сессию', () => {
    const profile = signUp(EMAIL, PASSWORD, 'Анна');

    expect(profile.id).toBeTruthy();
    expect(profile.email).toBe('anna@example.com'); // нормализация к lowercase
    expect(profile.name).toBe('Анна');
    expect(profile.createdAt).toBeTruthy();
    expect(profile.salt).toMatch(/^[0-9a-f]{32}$/); // 16 байт hex
    // Пароль не хранится — только SHA-256(salt + пароль)
    expect(profile.passwordHash).toBe(sha256Hex(profile.salt + PASSWORD));
    expect(profile.passwordHash).not.toBe(PASSWORD);

    // Сессия открыта сразу (регистрация = вход)
    expect(getSession()?.id).toBe(profile.id);
  });

  it('почта нормализуется к lowercase, дубль почты — ошибка', () => {
    signUp(EMAIL, PASSWORD);
    expect(() => signUp('anna@example.com', 'другой-пароль')).toThrow(
      'Профиль с такой почтой уже существует',
    );
    // дубль и в другом регистре — та же почта
    expect(() => signUp('ANNA@example.com', 'другой-пароль')).toThrow(
      'Профиль с такой почтой уже существует',
    );
  });

  it('короткий пароль — ошибка', () => {
    expect(() => signUp('a@example.com', '12345')).toThrow('Пароль: не меньше 6 символов');
  });

  it('некорректная почта — ошибка', () => {
    expect(() => signUp('не-почта', PASSWORD)).toThrow('Укажите корректную почту');
    expect(() => signUp('a@b', PASSWORD)).toThrow('Укажите корректную почту');
    expect(() => signUp('a b@example.com', PASSWORD)).toThrow('Укажите корректную почту');
  });

  it('слишком длинное имя — ошибка', () => {
    expect(() => signUp('a@example.com', PASSWORD, 'а'.repeat(41))).toThrow(
      'Имя: не больше 40 символов',
    );
  });

  it('имя по умолчанию — локальная часть почты, обрезанная до 40', () => {
    const profile = signUp('very-long-local-part-of-email@example.com', PASSWORD);
    expect(profile.name).toBe(
      'very-long-local-part-of-email@example.com'.split('@')[0].slice(0, 40),
    );
  });

  it('у двух профилей разные соли и хэши при одинаковом пароле', () => {
    const first = signUp('a@example.com', PASSWORD);
    const second = signUp('b@example.com', PASSWORD);
    expect(first.salt).not.toBe(second.salt);
    expect(first.passwordHash).not.toBe(second.passwordHash);
  });
});

describe('signIn', () => {
  it('верный пароль возвращает профиль и открывает сессию', () => {
    const created = signUp(EMAIL, PASSWORD, 'Анна');
    signOut();

    const signedIn = signIn('anna@example.com', PASSWORD);
    expect(signedIn.id).toBe(created.id);
    expect(getSession()?.id).toBe(created.id);
  });

  it('неверный пароль — ошибка без раскрытия деталей', () => {
    signUp(EMAIL, PASSWORD);
    expect(() => signIn('anna@example.com', 'wrong-password')).toThrow('Неверная почта или пароль');
  });

  it('неизвестная почта — та же ошибка, сессия не открывается', () => {
    signUp(EMAIL, PASSWORD);
    signOut();
    expect(() => signIn('ghost@example.com', PASSWORD)).toThrow('Неверная почта или пароль');
    expect(getSession()).toBeNull();
  });
});

describe('getSession / signOut', () => {
  it('signOut закрывает сессию, профиль остаётся в списке', () => {
    const profile = signUp(EMAIL, PASSWORD);
    signOut();

    expect(getSession()).toBeNull();
    expect(storage.raw('tm:session')).toBeNull();
    // повторный вход работает — профиль не удалён
    expect(signIn('anna@example.com', PASSWORD).id).toBe(profile.id);
  });

  it('сессия восстанавливается из хранилища (перезапуск)', () => {
    const profile = signUp(EMAIL, PASSWORD);
    // «Перезапуск»: тот же storage, новое обращение к модулю
    expect(getSession()).toEqual({ ...profile });
  });

  it('битая сессия (профиль удалён) чистится и даёт null', () => {
    signUp(EMAIL, PASSWORD);
    // Профиль удаляем «напрямую», сессию оставляем
    const users = JSON.parse(storage.raw('tm:users') ?? '[]') as UserProfile[];
    storage.putRaw('tm:users', JSON.stringify(users.slice(1)));

    expect(getSession()).toBeNull();
    expect(storage.raw('tm:session')).toBeNull(); // хвост почищен
  });

  it('повреждённый JSON профилей даёт пустой список и null-сессию', () => {
    storage.putRaw('tm:users', '{не json');
    storage.putRaw('tm:session', 'some-id');
    expect(getSession()).toBeNull();
  });
});

describe('getAvatarColor', () => {
  it('детерминирован: один и тот же id — один и тот же цвет', () => {
    expect(getAvatarColor('profile-42')).toBe(getAvatarColor('profile-42'));
    expect(getAvatarColor('another')).toBe(getAvatarColor('another'));
  });

  it('возвращает один из цветов палитры', () => {
    const palette = ['emerald', 'amber', 'rose', 'teal', 'slate'];
    for (let i = 0; i < 200; i++) {
      expect(palette).toContain(getAvatarColor(`id-${i}`));
    }
  });

  it('цвет профиля совпадает с вычисленным из его id', () => {
    const profile = signUp(EMAIL, PASSWORD);
    expect(profile.avatarColor).toBe(getAvatarColor(profile.id));
  });
});

describe('Флаг онбординга профиля', () => {
  it('по умолчанию не пройден, markProfileOnboarded устанавливает флаг', () => {
    const profile = signUp(EMAIL, PASSWORD);
    expect(isProfileOnboarded(profile.id)).toBe(false);

    markProfileOnboarded(profile.id);
    expect(isProfileOnboarded(profile.id)).toBe(true);
    // флаг изолирован по профилю
    expect(isProfileOnboarded('другой-профиль')).toBe(false);
    expect(storage.raw(`tm:onboarded:${profile.id}`)).toBe('true');
  });
});
// ============================================================
// [END: Unit-тесты локальной авторизации]
// ============================================================
