// ============================================================
// [START: Чтение палитры текущей темы из БД (для main-процесса)]
// Источник цветов заставки и фона окон (v1.25.0): настройки читаются
// тем же чистым репозиторием, что и в IPC (createSettingsRepository),
// активная пользовательская тема — прямым SELECT из custom_themes
// (JSON-цвета разбираются и валидируются, как в rowToCustomTheme).
// Функция НИКОГДА не бросает исключение: любая ошибка (БД ещё не
// готова, повреждённый JSON) возвращает дефолтную тёмную палитру —
// заставка не должна блокировать старт приложения.
// ============================================================
import type Database from 'better-sqlite3';
import { nativeTheme } from 'electron';
import { CUSTOM_THEME_COLOR_KEYS, type CustomTheme, type CustomThemeColors } from '../../src/types';
import { normalizeHexColor } from '../../src/lib/color';
import { DEFAULT_APP_PALETTE, resolveAppPalette, type AppPalette } from '../../src/lib/appPalette';
import { createSettingsRepository } from './repositories';

/** Сырая строка таблицы custom_themes (цветы — JSON-строка). */
interface CustomThemeRow {
  id: string;
  name: string;
  colors: string;
  created_at: string;
}

/**
 * Читает активную пользовательскую тему напрямую из custom_themes.
 * Валидация минимальна (зеркалит rowToCustomTheme): шесть базовых
 * цветов обязаны быть нормализуемым hex, иначе тема считается
 * повреждённой и тихо игнорируется (null) — оформление откатывается
 * к цветовому профилю. Опциональные слоты/эффекты заставке не нужны.
 * @param getDb поставщик соединения с БД
 * @param id настройки activeCustomThemeId (null — тема не выбрана)
 * @returns тема либо null
 */
function readActiveCustomTheme(
  getDb: () => Database.Database,
  id: string | null,
): CustomTheme | null {
  if (id === null) return null;
  try {
    const row = getDb()
      .prepare('SELECT id, name, colors, created_at FROM custom_themes WHERE id = ?')
      .get(id) as CustomThemeRow | undefined;
    if (row === undefined) return null;
    const parsed: unknown = JSON.parse(row.colors);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
    const source = parsed as Record<string, unknown>;
    const colors = {} as CustomThemeColors;
    for (const key of CUSTOM_THEME_COLOR_KEYS) {
      const hex = normalizeHexColor(source[key]);
      if (hex === null) return null;
      colors[key] = hex;
    }
    return { id: row.id, name: row.name, colors, createdAt: row.created_at };
  } catch {
    // Повреждённая запись не должна ронять старт приложения
    return null;
  }
}

/**
 * Создаёт функцию чтения палитры текущего оформления. Вызывается в
 * момент создания окон (windows.ts): настройки и тема перечитываются
 * с каждым запуском, prefersDark берётся у nativeTheme (то же, чем
 * руководствуется resolveThemeMode в renderer для theme='system').
 * @param getDb поставщик соединения с БД
 * @returns функция, возвращающая палитру и НЕ бросающая исключений
 */
export function createThemePaletteReader(getDb: () => Database.Database): () => AppPalette {
  return () => {
    try {
      const settings = createSettingsRepository(getDb()).read();
      const customTheme = readActiveCustomTheme(getDb, settings.activeCustomThemeId);
      return resolveAppPalette({
        settings,
        customTheme,
        prefersDark: nativeTheme.shouldUseDarkColors,
      });
    } catch {
      // Ошибка чтения настроек/темы — дефолтная тёмная палитра
      return DEFAULT_APP_PALETTE;
    }
  };
}
// ============================================================
// [END: Чтение палитры текущей темы из БД (для main-процесса)]
// ============================================================
