// ============================================================
// [START: Форматирование дат для UI]
// Все функции принимают язык интерфейса: локаль 'ru-RU' даёт
// «12 ноя, 14:30», 'en-US' — «Nov 12, 2:30 PM». Источник языка —
// settingsStore.settings.language (в компонентах — из useTranslation).
// ============================================================
import type { Language } from '../types';

/**
 * Локаль Intl для языка интерфейса.
 * @param language язык интерфейса
 * @returns 'ru-RU' либо 'en-US'
 */
function localeOf(language: Language): string {
  return language === 'en' ? 'en-US' : 'ru-RU';
}

// ============================================================
// [START: Кэш Intl-форматтеров (perfomance-review F1)]
// Конструктор Intl.DateTimeFormat стоит ~0.04–0.06 мс (замер: bun 1.3
// и Node 24), а вызывается на каждую карточку с дедлайном при каждом
// ре-рендере доски — на 300 карточек уходило 13–16 мс (62% времени
// ре-рендера). Кэш по ключу «локаль + опции» снижает вызов до
// ~0.0007 мс (45×). Кэш ограничен двумя локaлями × фиксированный
// набор опций (≤6 записей) — роста не требуется.
// ============================================================

/** Кэш созданных форматтеров: ключ — локаль + сериализованные опции. */
const formatterCache = new Map<string, Intl.DateTimeFormat>();

/**
 * Возвращает (и кэширует) Intl.DateTimeFormat для пары локаль+опции.
 * @param locale локаль ('ru-RU' / 'en-US')
 * @param options опции форматирования
 * @returns переиспользуемый экземпляр Intl.DateTimeFormat
 */
function dateTimeFormat(locale: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `${locale}|${JSON.stringify(options)}`;
  let formatter = formatterCache.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, options);
    formatterCache.set(key, formatter);
  }
  return formatter;
}
// ============================================================
// [END: Кэш Intl-форматтеров]
// ============================================================

/**
 * Короткий формат дедлайна для карточки: «12 мар, 14:00» / «Mar 12, 2:00 PM».
 * @param iso дата в ISO 8601
 * @param language язык интерфейса
 */
export function formatDeadlineShort(iso: string, language: Language): string {
  return dateTimeFormat(localeOf(language), {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));
}

/**
 * Полный формат для экрана деталей: «12 марта 2026 г., 14:00» /
 * «March 12, 2026, 2:00 PM».
 * @param iso дата в ISO 8601
 * @param language язык интерфейса
 */
export function formatDeadlineFull(iso: string, language: Language): string {
  return dateTimeFormat(localeOf(language), {
    dateStyle: 'long',
    timeStyle: 'short',
  }).format(new Date(iso));
}

/**
 * Дата без времени для карточек профиля: «12 марта 2026 г.» /
 * «March 12, 2026».
 * @param iso дата в ISO 8601
 * @param language язык интерфейса
 */
export function formatDateLong(iso: string, language: Language): string {
  return dateTimeFormat(localeOf(language), { dateStyle: 'long' }).format(new Date(iso));
}

/**
 * Преобразует ISO-дату в значение <input type="datetime-local">
 * («ГГГГ-ММ-ДДTЧЧ:ММ») в локальной таймзоне. Формат ввода не зависит
 * от языка интерфейса.
 * @param iso дата в ISO 8601 или null
 * @returns строка для input либо '' при отсутствии даты
 */
export function isoToLocalInput(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}
// ============================================================
// [END: Форматирование дат для UI]
// ============================================================
