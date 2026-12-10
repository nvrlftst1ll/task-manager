// ============================================================
// [START: Локальная авторизация по почте (профили в localStorage)]
// Приложение работает без сервера: профили и активная сессия
// хранятся в Web Storage (ключи tm:users / tm:session), пароль
// никогда не сохраняется — только соль и SHA-256(salt + пароль).
// Хэш — собственная детерминированная реализация на Uint32Array:
// одинаково работает в renderer-процессе и node-тестах.
// Хранилище внедряется снаружи (StorageLike) для тестируемости;
// по умолчанию — window.localStorage при доступности.
// ============================================================
import type { StorageLike } from './localStorageApi';
import { getCurrentLanguage, t } from './i18n';

/** Палитра аватара профиля (совпадает с цветами столбцов доски). */
export type AvatarColor = 'emerald' | 'amber' | 'rose' | 'teal' | 'slate';

/** Профиль локального пользователя. */
export interface UserProfile {
  id: string;
  /** Почта (нормализована к lowercase при создании). */
  email: string;
  /** Отображаемое имя; по умолчанию — локальная часть почты. */
  name: string;
  /** SHA-256(salt + пароль) в hex. Сам пароль не хранится. */
  passwordHash: string;
  /** Соль хэширования, 16 байт в hex (32 символа). */
  salt: string;
  /** Момент создания профиля в ISO 8601. */
  createdAt: string;
  /** Цвет аватара (монохрамма), выбирается в редакторе профиля (v1.25.0). */
  avatarColor: AvatarColor;
  /**
   * Кастомная аватарка — data:-URL картинки (v1.25.0, редактор
   * профиля): null — монохрамма с avatarColor. Хранится в самом
   * профиле (localStorage), поэтому ограничена по длине.
   */
  avatarImage: string | null;
}

/** Ключ списка профилей. */
const USERS_KEY = 'tm:users';
/** Ключ активной сессии (id профиля). */
const SESSION_KEY = 'tm:session';
/** Префикс флага онбординга профиля: tm:onboarded:<profileId>. */
const ONBOARDED_KEY_PREFIX = 'tm:onboarded:';
/** Палитра аватаров — те же цвета, что и у столбцов доски. */
const AVATAR_COLORS: readonly AvatarColor[] = ['emerald', 'amber', 'rose', 'teal', 'slate'];
/** Ре-экспорт палитры для редактора профиля (свайотчи цвета). */
export const AVATAR_PALETTE: readonly AvatarColor[] = AVATAR_COLORS;
/** Pragmatic-проверка почты: без пробелов, один @, домен с зоной. */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
/** Минимальная длина пароля. */
const MIN_PASSWORD_LENGTH = 6;
/** Максимальная длина отображаемого имени. */
const MAX_NAME_LENGTH = 40;
/**
 * Максимальная длина data:-URL аватарки (v1.25.0): 256×256 JPEG
 * ~30–60 КБ → base64 ~40–80 КБ символов; запас до 400 КБ отсекает
 * «руками» подставленные гигантские картинки в tm:users.
 */
const MAX_AVATAR_IMAGE_LENGTH = 400_000;

// ------------------------------------------------------------
// Хранилище профилей (внедряемое для тестов)
// ------------------------------------------------------------

let authStorage: StorageLike | null = null;

/** Внутренняя Map-заглушка для окружений без Web Storage. */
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
 * Подставляет хранилище профилей (используется unit-тестами и
 * не-браузерными окружениями). Вызов без window сбрасывает
 * подставленное хранилище, чтобы следующий доступ выбрал дефолт.
 * @param storage хранилище с интерфейсом Web Storage
 */
export function setAuthStorage(storage: StorageLike): void {
  authStorage = storage;
}

/**
 * Возвращает активное хранилище профилей: подставленное тестами,
 * window.localStorage (renderer/браузер) либо внутренняя память.
 */
function getAuthStorage(): StorageLike {
  if (authStorage) return authStorage;
  if (typeof window !== 'undefined' && window.localStorage) {
    authStorage = window.localStorage;
    return authStorage;
  }
  authStorage = new MemoryStorage();
  return authStorage;
}

/**
 * Генерирует id с фолбэком для окружений без crypto.randomUUID
 * (паттерн makeId из localStorageApi).
 */
function makeId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

/**
 * Генерирует соль: 16 байт в hex (32 символа). Источник случайности —
 * crypto.randomUUID; фолбэк — Math.random (как makeId).
 */
function makeSaltHex(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID().replace(/-/g, '');
  }
  let salt = '';
  while (salt.length < 32) {
    salt += Math.random().toString(16).slice(2);
  }
  return salt.slice(0, 32);
}

// ------------------------------------------------------------
// SHA-256 (чистая реализация, Uint32Array-арифметика)
// ------------------------------------------------------------

/** Раунды-константы SHA-256 (первые 32 бита дробных частей кубов корней). */
const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

/**
 * Кодирует строку в байты UTF-8 без TextEncoder: суррогатные пары
 * схлопываются в кодпоинты, каждый — 1..4 байта big-endian.
 * @param input произвольная строка
 * @returns массив байтов UTF-8
 */
function utf8Bytes(input: string): number[] {
  const bytes: number[] = [];
  for (let i = 0; i < input.length; i++) {
    let code = input.charCodeAt(i);
    // суррогатная пара: старшее + младшее слово → кодпоинт выше BMP
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < input.length) {
      const next = input.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
        i++;
      }
    }
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code < 0x10000) {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    } else {
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f),
      );
    }
  }
  return bytes;
}

/**
 * Побитовый циклический сдвиг вправо (32-битный).
 * @param value слово
 * @param bits число позиций (1..31)
 */
function rotr(value: number, bits: number): number {
  return ((value >>> bits) | (value << (32 - bits))) >>> 0;
}

/**
 * Считает SHA-256 и возвращает hex-строку (64 символа).
 * Реализация без Web Crypto: детерминирована и работает и в
 * renderer-процессе, и в node-окружении unit-тестов.
 * @param input произвольная строка (UTF-8)
 * @returns хэш в hex нижним регистром
 */
export function sha256Hex(input: string): string {
  const bytes = utf8Bytes(input);
  const bitLength = bytes.length * 8;

  // Паддинг: 0x80, нули до 56 (mod 64), затем длина 8 байт big-endian
  const padded: number[] = [...bytes, 0x80];
  while (padded.length % 64 !== 56) padded.push(0);
  const high = Math.floor(bitLength / 0x100000000);
  const low = bitLength >>> 0;
  padded.push(
    (high >>> 24) & 0xff,
    (high >>> 16) & 0xff,
    (high >>> 8) & 0xff,
    high & 0xff,
    (low >>> 24) & 0xff,
    (low >>> 16) & 0xff,
    (low >>> 8) & 0xff,
    low & 0xff,
  );

  const h = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const w = new Uint32Array(64);

  for (let offset = 0; offset < padded.length; offset += 64) {
    for (let i = 0; i < 16; i++) {
      const base = offset + i * 4;
      w[i] =
        ((padded[base] << 24) |
          (padded[base + 1] << 16) |
          (padded[base + 2] << 8) |
          padded[base + 3]) >>>
        0;
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h[0];
    let b = h[1];
    let c = h[2];
    let d = h[3];
    let e = h[4];
    let f = h[5];
    let g = h[6];
    let hh = h[7];

    for (let i = 0; i < 64; i++) {
      const bigS1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (hh + bigS1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const bigS0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (bigS0 + maj) >>> 0;
      hh = g;
      g = f;
      f = e;
      e = (d + t1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) >>> 0;
    }

    h[0] = (h[0] + a) >>> 0;
    h[1] = (h[1] + b) >>> 0;
    h[2] = (h[2] + c) >>> 0;
    h[3] = (h[3] + d) >>> 0;
    h[4] = (h[4] + e) >>> 0;
    h[5] = (h[5] + f) >>> 0;
    h[6] = (h[6] + g) >>> 0;
    h[7] = (h[7] + hh) >>> 0;
  }

  let hex = '';
  for (let i = 0; i < 8; i++) {
    hex += h[i].toString(16).padStart(8, '0');
  }
  return hex;
}

// ------------------------------------------------------------
// Валидация (общая для auth-модуля и экрана входа)
// ------------------------------------------------------------

/**
 * Проверяет почту по pragmatic-регэкспу. Сообщение — на текущем
 * языке интерфейса (auth — renderer-слой, переводится словарём i18n).
 * @param email сырое значение (без нормализации)
 * @returns сообщение об ошибке либо null
 */
export function validateEmail(email: string): string | null {
  if (typeof email !== 'string' || !EMAIL_RE.test(email.trim())) {
    return t(getCurrentLanguage(), 'auth.errorEmail');
  }
  return null;
}

/**
 * Проверяет пароль: минимум 6 символов.
 * @param password сырое значение
 * @returns сообщение об ошибке либо null
 */
export function validatePassword(password: string): string | null {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    return t(getCurrentLanguage(), 'auth.errorPassword', { min: MIN_PASSWORD_LENGTH });
  }
  return null;
}

/**
 * Проверяет отображаемое имя: опционально, до 40 символов.
 * @param name сырое значение
 * @returns сообщение об ошибке либо null
 */
export function validateName(name: string): string | null {
  if (typeof name !== 'string' || name.trim().length > MAX_NAME_LENGTH) {
    return t(getCurrentLanguage(), 'auth.errorName', { max: MAX_NAME_LENGTH });
  }
  return null;
}

// ------------------------------------------------------------
// Чтение/запись профилей и сессии
// ------------------------------------------------------------

/**
 * Проверяет, что запись похожа на профиль (все поля-строки на месте).
 * @param entry распарсенное значение из хранилища
 */
function isProfileLike(entry: unknown): entry is UserProfile {
  if (typeof entry !== 'object' || entry === null) return false;
  const candidate = entry as Record<string, unknown>;
  return (
    typeof candidate.id === 'string' &&
    typeof candidate.email === 'string' &&
    typeof candidate.name === 'string' &&
    typeof candidate.passwordHash === 'string' &&
    typeof candidate.salt === 'string' &&
    typeof candidate.createdAt === 'string'
  );
}

/**
 * Читает список профилей; повреждённый JSON молча даёт пустой список.
 * @returns профили из tm:users
 */
function readUsers(): UserProfile[] {
  try {
    const raw = getAuthStorage().getItem(USERS_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isProfileLike).map((entry) => ({
      ...entry,
      avatarColor: getAvatarColor(entry.id),
      avatarImage: typeof entry.avatarImage === 'string' ? entry.avatarImage : null,
    }));
  } catch (error) {
    console.error('[auth] не удалось прочитать профили:', error);
    return [];
  }
}

/**
 * Записывает список профилей в tm:users.
 * @param users полный список профилей
 */
function writeUsers(users: UserProfile[]): void {
  getAuthStorage().setItem(USERS_KEY, JSON.stringify(users));
}

/**
 * Записывает id активного профиля в tm:session.
 * @param profileId id профиля
 */
function writeSession(profileId: string): void {
  getAuthStorage().setItem(SESSION_KEY, profileId);
}

/**
 * Детерминированно выбирает цвет аватара из id профиля: сумма кодов
 * символов по модулю размера палитры.
 * @param id идентификатор профиля
 * @returns один из цветов палитры аватаров
 */
export function getAvatarColor(id: string): AvatarColor {
  let sum = 0;
  for (let i = 0; i < id.length; i++) {
    sum += id.charCodeAt(i);
  }
  return AVATAR_COLORS[sum % AVATAR_COLORS.length];
}

// ------------------------------------------------------------
// Публичный API авторизации
// ------------------------------------------------------------

/**
 * Создаёт профиль и сразу открывает сессию (регистрация = вход).
 * @param email почта (нормализуется к lowercase)
 * @param пароль пароль (минимум 6 символов)
 * @param name отображаемое имя (опционально, до 40 символов;
 *             по умолчанию — локальная часть почты)
 * @returns созданный профиль
 * @throws Error с сообщением на текущем языке интерфейса при
 *               некорректных данных или дубликате почты
 */
export function signUp(email: string, password: string, name?: string): UserProfile {
  const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const emailError = validateEmail(normalizedEmail);
  if (emailError) throw new Error(emailError);

  const passwordError = validatePassword(password);
  if (passwordError) throw new Error(passwordError);

  const trimmedName = typeof name === 'string' ? name.trim() : '';
  const nameError = validateName(trimmedName);
  if (nameError) throw new Error(nameError);

  const users = readUsers();
  if (users.some((user) => user.email === normalizedEmail)) {
    throw new Error(t(getCurrentLanguage(), 'auth.errorEmailTaken'));
  }

  const id = makeId();
  const profile: UserProfile = {
    id,
    email: normalizedEmail,
    // локальная часть почты до @, обрезанная до 40 символов
    name: trimmedName || normalizedEmail.split('@')[0].slice(0, MAX_NAME_LENGTH),
    salt: makeSaltHex(),
    passwordHash: '',
    createdAt: new Date().toISOString(),
    avatarColor: getAvatarColor(id),
    avatarImage: null,
  };
  profile.passwordHash = sha256Hex(profile.salt + password);

  writeUsers([...users, profile]);
  writeSession(profile.id);
  return profile;
}

/**
 * Сравнивает две hex-строки за постоянное время (security-check SEC-006).
 * Обычное !== короткозамыкается на первом различающемся символе —
 * теоретически измеримый тайминг-канал при переборе пароля.
 * Здесь XOR-аккумуляция по ВСЕМ символам сравнивается один раз.
 * @param a первая строка (хэш из профиля)
 * @param b вторая строка (хэш введённого пароля)
 * @returns true при полном совпадении
 */
function constantTimeEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Входит в профиль по почте и паролю.
 * @param email почта (регистр не важен)
 * @param password пароль
 * @returns профиль активной сессии
 * @throws Error «Неверная почта или пароль» при любых несоответствиях
 */
export function signIn(email: string, password: string): UserProfile {
  const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const users = readUsers();
  const profile = users.find((user) => user.email === normalizedEmail);
  if (
    !profile ||
    !constantTimeEquals(profile.passwordHash, sha256Hex(profile.salt + password))
  ) {
    throw new Error(t(getCurrentLanguage(), 'auth.errorInvalidCredentials'));
  }
  writeSession(profile.id);
  return profile;
}

/**
 * Меняет пароль АКТИВНОГО профиля после подтверждения старого.
 * Старый пароль сверяется тем же constant-time-сравнением, что и
 * при входе; при смене генерируется НОВАЯ соль (ротация соли —
 * хэш нового пароля не связан со старым). Сессия остаётся
 * открытой, остальные поля профиля не трогаются.
 * @param oldPassword текущий пароль профиля
 * @param newPassword новый пароль (минимум 6 символов)
 * @returns обновлённый профиль (новые salt/passwordHash)
 * @throws Error с сообщением на текущем языке интерфейса при
 *               неверном старом пароле, слабом новом или
 *               отсутствии активной сессии
 */
export function changePassword(oldPassword: string, newPassword: string): UserProfile {
  const sessionId = getAuthStorage().getItem(SESSION_KEY);
  if (sessionId === null) {
    throw new Error(t(getCurrentLanguage(), 'auth.errorNoSession'));
  }

  const users = readUsers();
  const index = users.findIndex((user) => user.id === sessionId);
  if (index === -1) {
    // сессия указывает на удалённый профиль — чиним хвост и выходим
    getAuthStorage().removeItem(SESSION_KEY);
    throw new Error(t(getCurrentLanguage(), 'auth.errorNoSession'));
  }

  const profile = users[index];
  if (
    !constantTimeEquals(profile.passwordHash, sha256Hex(profile.salt + oldPassword))
  ) {
    throw new Error(t(getCurrentLanguage(), 'auth.errorWrongOldPassword'));
  }

  const passwordError = validatePassword(newPassword);
  if (passwordError) throw new Error(passwordError);

  // Ротация соли: новый пароль хэшируется с новой солью
  const salt = makeSaltHex();
  const updated: UserProfile = {
    ...profile,
    salt,
    passwordHash: sha256Hex(salt + newPassword),
  };
  const next = [...users];
  next[index] = updated;
  writeUsers(next);
  return { ...updated, avatarColor: getAvatarColor(updated.id), avatarImage: updated.avatarImage ?? null };
}

/**
 * Проверяет data:-URL аватарки: только картинки, в пределах лимита длины.
 * @param image сырое значение (data:...)
 * @returns сообщение об ошибке либо null
 */
function validateAvatarImage(image: string): string | null {
  if (!image.startsWith('data:image/')) {
    return t(getCurrentLanguage(), 'profile.avatarInvalid');
  }
  if (image.length > MAX_AVATAR_IMAGE_LENGTH) {
    return t(getCurrentLanguage(), 'profile.avatarTooLarge');
  }
  return null;
}

/** Патч редактирования профиля: каждое поле опционально. */
export interface ProfilePatch {
  /** Новое отображаемое имя (1..40 символов). */
  name?: string;
  /** Новый цвет монохраммы аватара. */
  avatarColor?: AvatarColor;
  /** Новая аватарка (data:-URL) либо null — вернуть монохрамму. */
  avatarImage?: string | null;
}

/**
 * Редактирует АКТИВНЫЙ профиль (v1.25.0): никнейм, цвет и картинка
 * аватара. Почта и пароль не меняются (пароль — отдельная операция
 * changePassword). Обновлённый профиль пишется в tm:users и
 * возвращается вызывающему стору.
 * @param patch изменяемые поля профиля
 * @returns обновлённый профиль
 * @throws Error с сообщением на текущем языке интерфейса при
 *               некорректных данных или отсутствии активной сессии
 */
export function updateProfile(patch: ProfilePatch): UserProfile {
  const sessionId = getAuthStorage().getItem(SESSION_KEY);
  if (sessionId === null) {
    throw new Error(t(getCurrentLanguage(), 'auth.errorNoSession'));
  }

  const users = readUsers();
  const index = users.findIndex((user) => user.id === sessionId);
  if (index === -1) {
    getAuthStorage().removeItem(SESSION_KEY);
    throw new Error(t(getCurrentLanguage(), 'auth.errorNoSession'));
  }

  const current = users[index];
  const updated: UserProfile = { ...current };

  if (patch.name !== undefined) {
    const trimmed = patch.name.trim();
    const nameError = validateName(trimmed);
    if (nameError) throw new Error(nameError);
    if (trimmed.length === 0) {
      throw new Error(t(getCurrentLanguage(), 'auth.errorNameEmpty'));
    }
    updated.name = trimmed;
  }

  if (patch.avatarColor !== undefined) {
    if (!(AVATAR_COLORS as readonly string[]).includes(patch.avatarColor)) {
      throw new Error(t(getCurrentLanguage(), 'profile.avatarInvalid'));
    }
    updated.avatarColor = patch.avatarColor;
  }

  if (patch.avatarImage !== undefined) {
    if (patch.avatarImage !== null) {
      const imageError = validateAvatarImage(patch.avatarImage);
      if (imageError) throw new Error(imageError);
    }
    updated.avatarImage = patch.avatarImage;
  }

  const next = [...users];
  next[index] = updated;
  writeUsers(next);
  return updated;
}

/** Закрывает активную сессию (профиль остаётся в tm:users). */
export function signOut(): void {
  getAuthStorage().removeItem(SESSION_KEY);
}

/**
 * Возвращает профиль активной сессии: id из tm:session ищется в
 * tm:users. Битая ссылка (профиля нет) чистится и даёт null.
 * @returns активный профиль либо null, если сессии нет
 */
export function getSession(): UserProfile | null {
  try {
    const sessionId = getAuthStorage().getItem(SESSION_KEY);
    if (sessionId === null) return null;
    const profile = readUsers().find((user) => user.id === sessionId) ?? null;
    if (profile === null) {
      // сессия указывает на несуществующий профиль — чистим хвост
      getAuthStorage().removeItem(SESSION_KEY);
    }
    return profile;
  } catch (error) {
    console.error('[auth] не удалось прочитать сессию:', error);
    return null;
  }
}

// ------------------------------------------------------------
// Флаг онбординга профиля (tm:onboarded:<profileId>)
// ------------------------------------------------------------

/**
 * Проверяет, пройден ли онбординг для профиля.
 * @param profileId id профиля
 * @returns true, если флаг установлен
 */
export function isProfileOnboarded(profileId: string): boolean {
  return getAuthStorage().getItem(ONBOARDED_KEY_PREFIX + profileId) === 'true';
}

/**
 * Помечает онбординг профиля пройденным.
 * @param profileId id профиля
 */
export function markProfileOnboarded(profileId: string): void {
  getAuthStorage().setItem(ONBOARDED_KEY_PREFIX + profileId, 'true');
}
// ============================================================
// [END: Локальная авторизация по почте]
// ============================================================
