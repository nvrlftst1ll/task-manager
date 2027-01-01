// ============================================================
// [START: Копирование текста в буфер обмена (v1.36.0)]
// Общий хелпер для кнопок копирования (код-блоки Markdown и
// прочие места): основной путь — Async Clipboard API, при
// отказе (нет прав/нет user-activation — headless/странные
// окружения) — скрытая textarea + execCommand('copy')
// (паттерн копирования диагностики в настройках и описания в
// форме/деталях). try/catch обязателен: оба пути — внешние
// вызовы браузера, падают без предупреждения.
// ============================================================

/**
 * Кладёт текст в системный буфер обмена.
 * @param text текст (пустая строка не копируется — возвращается false)
 * @returns true, если текст попал в буфер; false — оба пути не сработали
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (text === '') return false;
  // Основной путь — Async Clipboard API; при отказе — фолбэк ниже
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // падаем в execCommand-фолбэк
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand('copy');
    document.body.removeChild(textarea);
    return copied;
  } catch (error) {
    console.error('[clipboard] не удалось скопировать текст:', error);
    return false;
  }
}
// ============================================================
// [END: Копирование текста в буфер обмена]
// ============================================================
