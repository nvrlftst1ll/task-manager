// ============================================================
// [START: Чистая логика корзины (v1.37.0)]
// Хелперы без DOM/стора (прецедент lib/fab.ts): сроки хранения,
// остаток дней до автоматической чистки и подбор имени при
// восстановлении (конфликт с живым элементом решается суффиксом).
// Покрываются unit-тестами и фаззингом.
// ============================================================
import type { Language, TrashRetention } from '../types';

/** Длительность одного дня, мс. */
export const DAY_MS = 24 * 60 * 60 * 1000;

/** Приблизительная длительность месяца (30 дней), мс. */
export const MONTH_MS = 30 * DAY_MS;

/**
 * Длительность окна хранения: 'off' → null (безвозвратное
 * удаление, срока нет), иначе — длительность в мс.
 * @param retention значение настройки
 */
export function trashRetentionMs(retention: TrashRetention): number | null {
  switch (retention) {
    case 'off':
      return null;
    case '7d':
      return 7 * DAY_MS;
    case '14d':
      return 14 * DAY_MS;
    case '30d':
      return 30 * DAY_MS;
    case '6m':
      return 6 * MONTH_MS;
    case '12m':
      return 12 * MONTH_MS;
  }
}

/**
 * Момент автоматической чистки элемента корзины: deletedAt + окно
 * хранения; при 'off' срока нет (null) — элементы не попадают в
 * корзину вовсе, но для уже лежащих чистка не назначается.
 * @param deletedAt момент удаления (ISO)
 * @param retention значение настройки
 */
export function trashExpiry(deletedAt: string, retention: TrashRetention): string | null {
  const windowMs = trashRetentionMs(retention);
  if (windowMs === null) return null;
  return new Date(Date.parse(deletedAt) + windowMs).toISOString();
}

/**
 * Полных дней до автоматической чистки (для подписи «осталось N»):
 * разница между моментом чистки и сейчас, округлённая ВВЕРХ до
 * целых дней — элемент, истекающий через час, честно показывает
 * «осталось 1». 'off' и истёкшие — null (истёкшие вычищаются
 * хранилищем до выдачи списка).
 * @param deletedAt момент удаления (ISO)
 * @param retention значение настройки
 * @param now текущий момент (инжектится для тестов)
 */
export function trashDaysLeft(
  deletedAt: string,
  retention: TrashRetention,
  now: number = Date.now(),
): number | null {
  const expiry = trashExpiry(deletedAt, retention);
  if (expiry === null) return null;
  const leftMs = Date.parse(expiry) - now;
  if (leftMs <= 0) return null;
  return Math.ceil(leftMs / DAY_MS);
}

/**
 * Уникальное имя при восстановлении из корзины: если живой
 * элемент (доска/папка) уже занимает имя — суффикс « (2)», « (3)»…
 * как у файлов-вложений (uniqueAttachmentName). Сравнение без
 * учёта регистра (зеркало валидации названий досок/папок).
 * @param name восстанавливаемое имя
 * @param taken имена живых элементов того же уровня
 * @returns имя как есть либо с первым свободным суффиксом
 */
export function uniqueRestoredName(name: string, taken: ReadonlyArray<string>): string {
  const used = new Set(taken.map((value) => value.toLowerCase()));
  if (!used.has(name.toLowerCase())) return name;
  for (let index = 2; ; index += 1) {
    const candidate = `${name} (${index})`;
    if (!used.has(candidate.toLowerCase())) return candidate;
  }
}
/**
 * Русская плюрализация слова «день»: 1 день, 2 дня, 5 дней.
 * @param n число дней
 */
function pluralDaysRu(n: number): string {
  const abs = Math.abs(n) % 100;
  const lastDigit = abs % 10;
  if (abs > 10 && abs < 20) return 'дней';
  if (lastDigit > 1 && lastDigit < 5) return 'дня';
  if (lastDigit === 1) return 'день';
  return 'дней';
}

/**
 * Плюрализация слова «день» по языку интерфейса (подпись «осталось
 * N …» в окне корзины): русские формы (1 день, 2 дня, 5 дней) либо
 * английская day/days — по образцу pluralizeTasks.
 * @param n число дней
 * @param language язык интерфейса (по умолчанию «русский»)
 */
export function pluralizeDays(n: number, language: Language = 'ru'): string {
  return language === 'en' ? (Math.abs(n) === 1 ? 'day' : 'days') : pluralDaysRu(n);
}
// ============================================================
// [END: Чистая логика корзины]
// ============================================================
