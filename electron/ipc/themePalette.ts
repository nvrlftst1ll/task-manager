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
import {
  CUSTOM_THEME_COLOR_KEYS,
  type CustomTheme,
  type CustomThemeColors,
  type SurfaceEffects,
} from '../../src/types';
import { normalizeHexColor } from '../../src/lib/color';
import { normalizeSurfaceEffects } from '../../src/lib/validation';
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
 * к цветовому профилю. Эффекты фона приложения (v1.29.0) нужны
 * главному окну для DWM-размытия — нормализуются мягко, как в
 * rowToCustomTheme; для палитры заставки они безразличны.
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
    const theme: CustomTheme = { id: row.id, name: row.name, colors, createdAt: row.created_at };
    // v1.29.0: размытие фона активной темы (гауссово DWM-размытие за
    // окном) — мягкая нормализация: темы до v1.28.0 и повреждённые
    // записи читаются без эффектов (null → blur не включается)
    const appBgEffects = normalizeSurfaceEffects(source.appBgEffects);
    if (appBgEffects !== null) theme.appBgEffects = appBgEffects;
    return theme;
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
/**
 * Создаёт читатель эффектов фона приложения активной темы (v1.29.0):
 * blur > 0 у активной пользовательской темы — главное окно создаётся
 * с уже включённым гауссовым DWM-размытием (до первого пейнта
 * renderer'а); сам IPC 'window:set-bg-blur' из useTheme доедет
 * следом и повторно подтвердит то же состояние. Никогда не бросает
 * исключений: нет темы/БД не готова/ошибка чтения → null.
 * @param getDb поставщик соединения с БД
 * @returns функция () => SurfaceEffects | null
 */
export function createAppBgEffectsReader(
  getDb: () => Database.Database,
): () => SurfaceEffects | null {
  return () => {
    try {
      const settings = createSettingsRepository(getDb()).read();
      const theme = readActiveCustomTheme(getDb, settings.activeCustomThemeId);
      return theme?.appBgEffects ?? null;
    } catch {
      return null;
    }
  };
}
// ============================================================
// [END: Чтение палитры текущей темы из БД (для main-процесса)]
// ============================================================
