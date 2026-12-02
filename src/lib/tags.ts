// ============================================================
// [START: Чистая логика цветов тегов]
// Модуль изоморфен (без DOM и Node API): используется рендером,
// стором тегов и обоими бэкендами. Детерминированный дефолт даёт
// одному и тому же тегу один и тот же цвет в любой сессии, окне
// и у любого владельца — до явного override (tags.setColor).
// ============================================================
import { TAG_COLORS, type TagColor, type TagColorValue } from '../types';

export { TAG_COLORS };
export type { TagColor, TagColorValue };

/**
 * Детерминированный дефолтный цвет тега.
 *
 * АЛГОРИТМ: 32-битная полиномиальная свёртка кодов символов
 * `h = h * 31 + charCodeAt(i)` (классический string hash из
 * Java/ES-спецификаций), затем индекс = |h| по модулю длины
 * палитры TAG_COLORS. |h| из-за знакового 32-битного переполнения
 * (Math.abs для INT_MIN корректен — JS-числа шире int32).
 * Свойства: без состояния, O(len(tag)), равномерное покрытие
 * палитры разными тегами (8/8 для типичных наборов).
 * @param tag строка тега (пустая строка допустима)
 * @returns цвет из TAG_COLORS — всегда один и тот же для этого тега
 */
export function pickDefaultTagColor(tag: string): TagColor {
  let hash = 0;
  for (let i = 0; i < tag.length; i += 1) {
    hash = (hash * 31 + tag.charCodeAt(i)) | 0;
  }
  return TAG_COLORS[Math.abs(hash) % TAG_COLORS.length];
}

/**
 * Итоговый цвет тега для рендера чипа: явный override владельца
 * (карта из tagsStore/API — именованный пресет или кастомный hex),
 * иначе детерминированный дефолт.
 *
 * Чтение только через own-property: прямой доступ `overrides[tag]`
 * для тегов с именами членов Object.prototype («toString»,
 * «constructor», «valueOf», «__proto__») вытаскивает унаследованные
 * функцию/объект вместо «нет override» — функция уезжала в рендер
 * чипа как «цвет» (найдено фаззингом, ERR-017).
 * @param tag строка тега
 * @param overrides сохранённые владельцем цвета (Record тег → значение)
 * @returns цвет чипа тега (пресет или `#rrggbb`)
 */
export function resolveTagColor(
  tag: string,
  overrides: Record<string, TagColorValue>,
): TagColorValue {
  return Object.prototype.hasOwnProperty.call(overrides, tag)
    ? overrides[tag]
    : pickDefaultTagColor(tag);
}
// ============================================================
// [END: Чистая логика цветов тегов]
// ============================================================
