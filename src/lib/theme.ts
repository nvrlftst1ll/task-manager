// ============================================================
// [START: Чистая логика разрешения темы и цветового профиля]
// Функции без побочных эффектов: используются хуком useTheme
// (renderer) и unit-тестами. Здесь нет ни DOM, ни хранилищ —
// только вычисление итогового data-theme/data-profile и набора
// CSS-переменных пользовательской темы, поэтому ядро поведения
// профилей и кастомных тем проверяется без запуска React.
// ============================================================
import { hexToRgb, isDarkColor, mixHex } from './color';
import {
  CUSTOM_THEME_COLOR_KEYS,
  type ColumnBackgroundEffects,
  type CustomTheme,
  type CustomThemeColors,
  type ColorProfile,
  type SurfaceEffects,
  type SurfaceGradient,
  PROFILE_BASE_THEME,
  type ThemeMode,
} from '../types';

/**
 * Вычисляет итоговый режим data-theme на <html>: активная
 * пользовательская тема (customTheme ≠ null) закрепляет базовый
 * режим по яркости своего фона (тёмный фон → тёмная база и
 * наоборот); цветовой профиль ≠ 'default' закрепляет собственный
 * базовый режим (graphite/glacier/sandstone — светлый, forest/ocean
 * — тёмный) независимо от настройки theme и системной темы; профиль
 * 'default' — прежнее поведение: явная тема light/dark, а system
 * следует prefers-color-scheme ОС.
 * @param theme настройка темы из Settings
 * @param colorProfile выбранный цветовой профиль
 * @param prefersDark текущее значение matchMedia('(prefers-color-scheme: dark)')
 * @param customTheme активная пользовательская тема (null — не выбрана)
 * @returns 'light' | 'dark' — значение атрибута data-theme
 */
export function resolveThemeMode(
  theme: ThemeMode,
  colorProfile: ColorProfile,
  prefersDark: boolean,
  customTheme: CustomTheme | null = null,
): 'light' | 'dark' {
  // Пользовательская тема сильнее профиля: режим считает её фон
  if (customTheme !== null) return customThemeBaseMode(customTheme.colors);
  // Профиль закрепляет базовый режим — тема/ОС не влияют
  if (colorProfile !== 'default') return PROFILE_BASE_THEME[colorProfile];
  if (theme === 'system') return prefersDark ? 'dark' : 'light';
  return theme;
}

/**
 * Вычисляет значение атрибута data-profile на <html>: 'custom' для
 * активной пользовательской темы (палитра применяется инлайн-
 * переменными, атрибут маркирует состояние для отладки/тестов),
 * имя профиля для готовой палитры либо null для 'default'
 * (атрибут удаляется — палитру целиком задаёт базовая тема).
 * @param colorProfile выбранный цветовой профиль
 * @param customTheme активная пользовательская тема (null — не выбрана)
 * @returns 'custom', имя профиля или null для 'default'
 */
export function resolveProfileAttr(
  colorProfile: ColorProfile,
  customTheme: CustomTheme | null = null,
): string | null {
  if (customTheme !== null) return 'custom';
  return colorProfile === 'default' ? null : colorProfile;
}

/**
 * Базовый режим пользовательской темы: тёмный фон — тёмная база
 * (color-scheme: dark, тени и производные акценты как у тёмной
 * темы), светлый — светлая. Порог 0.5 относительной яркости WCAG.
 * @param colors цвета пользовательской темы
 * @returns 'light' | 'dark'
 */
export function customThemeBaseMode(colors: CustomThemeColors): 'light' | 'dark' {
  return isDarkColor(colors.appBg) ? 'dark' : 'light';
}

/** Имена CSS-переменных, применяемых пользовательской темой (без «--»). */
export const CUSTOM_THEME_VARS: readonly string[] = [
  'bg',
  'bg-deep',
  'panel',
  'panel-alt',
  'column-bg',
  'modal-bg',
  'list-bg',
  'border',
  'border-strong',
  'text',
  'text-muted',
  'accent',
  'accent-strong',
  'accent-soft',
  'accent-contrast',
  'titlebar-bg',
  'overlay',
  // v1.19.0: эффекты и градиенты (всегда эмитятся — «выключено»
  // кодируется значением-нейтралем, чтобы смена темы снимала
  // настройки предыдущей без следов на <html>)
  'column-surface',
  'column-blur',
  'bg-gradient',
  // v1.28.0: фон приложения — прозрачность и размытие, как у
  // столбцов/сайдбара; эмитятся всегда (нейтраль при выключенных)
  'bg-surface',
  'bg-blur',
  // v1.24.0: сайдбар — цвет поверхности + эффекты (прозрачность,
  // размытие) и градиент, как у столбцов; эмитятся всегда
  'sidebar-bg',
  'sidebar-surface',
  'sidebar-blur',
  // v1.22.0: слоты тонкой настройки. Эмитятся всегда с «авто»-
  // значениями (слот не настроен → производная от базовых шести) —
  // смена темы гарантированно снимает настройки предыдущей
  'btn-bg',
  'task-detail-bg',
  'card-form-bg',
  'settings-bg',
  'outline-window',
  'outline-column',
  'outline-card',
  'outline-btn',
  'toast-bg',
  'toast-fg',
];

/**
 * Дополнительные настройки пользовательской темы (v1.19.0):
 * эффекты фона столбцов и градиенты поверхностей. Все поля
 * опциональны/nullable — отсутствующее значит «выключено».
 * v1.24.0: + эффекты и градиент сайдбара.
 */
export interface CustomThemeExtras {
  columnEffects?: ColumnBackgroundEffects | null;
  appBgGradient?: SurfaceGradient | null;
  appBgEffects?: SurfaceEffects | null;
  columnGradient?: SurfaceGradient | null;
  sidebarEffects?: SurfaceEffects | null;
  sidebarGradient?: SurfaceGradient | null;
}

/**
 * Вычисляет CSS-переменные пользовательской темы: шесть настроенных
 * поверхностей плюс производные (границы, вторичный текст, акцент,
 * оверлей (режимно: светлую базу затемняют чернила шрифта, тёмную —
 * чёрная вуаль), шапка) — смешением с цветом шрифта/фона, чтобы палитра
 * оставалась согласованной при любом выборе. Акцент монохромный —
 * цвет шрифта (как у профиля «Графит»): в базовой палитре проекта
 * нет обязательного акцента, а произвольный цвет подтекста мог бы
 * конфликтовать с выбранными поверхностями. Направление
 * accent-strong/titlebar зависит от базового режима (тёмная база —
 * светлее, светлая — темнее).
 *
 * v1.19.0: третий параметр — эффекты столбцов (прозрачность,
 * размытие) и градиенты фона приложения/столбцов. Переменные
 * эмитятся всегда: нейтральные значения (сплошной цвет / none)
 * при выключенных настройках, чтобы смена темы гарантированно
 * снимала эффекты предыдущей.
 *
 * v1.22.0: опциональные слоты тонкой настройки (кнопки, окна
 * деталей/формы/настроек, обводки, тост, title bar). Слот без
 * значения («Авто») эмитится производной от базовых шести —
 * до v1.22.0 эти значения были зашиты в CSS и не менялись.
 * @param colors шесть базовых цветов + опциональные слоты темы
 * @param baseMode базовый режим (по умолчанию считается из фона)
 * @param extras эффекты столбцов и градиенты (по умолчанию выключены)
 * @returns Record «имя переменной без --» → готовое CSS-значение
 */
export function customThemeCssVars(
  colors: CustomThemeColors,
  baseMode: 'light' | 'dark' = customThemeBaseMode(colors),
  extras: CustomThemeExtras = {},
): Record<string, string> {
  const dark = baseMode === 'dark';
  const { appBg, columns, cards, font, modals, lists } = colors;
  const effects = extras.columnEffects ?? null;
  const opacity = effects === null ? 1 : effects.opacity / 100;
  // Эффекты фона приложения (v1.28.0): прозрачность красит
  // --bg-surface/--bg-gradient, размытие — --bg-blur
  const appBgEffects = extras.appBgEffects ?? null;
  const appBgOpacity = appBgEffects === null ? 1 : appBgEffects.opacity / 100;
  // Эффекты сайдбара (v1.24.0): те же правила, что у столбцов
  const sidebarEffects = extras.sidebarEffects ?? null;
  const sidebarOpacity = sidebarEffects === null ? 1 : sidebarEffects.opacity / 100;
  // Производные границы (как в CSS базовых тем): --border/--border-strong
  const borderMix = mixHex(appBg, font, 0.16);
  const borderStrongMix = mixHex(appBg, font, 0.32);
  // v1.22.0: слоты «Авто» — производные от базовых поверхностей
  const btnBg = colors.buttons ?? cards;
  const taskDetailBg = colors.taskDetail ?? modals;
  const cardFormBg = colors.cardForm ?? modals;
  const settingsBg = colors.settingsWindow ?? modals;
  const toastBg = colors.toast ?? modals;
  return {
    // Настроенные поверхности
    bg: appBg,
    'bg-deep': mixHex(appBg, dark ? '#ffffff' : '#000000', 0.06),
    panel: cards,
    'panel-alt': mixHex(columns, cards, 0.35),
    'column-bg': columns,
    'modal-bg': modals,
    'list-bg': lists,
    // Поверхность столбца (v1.19.0): сплошной цвет с прозрачностью
    // либо градиент (прозрачность применяется и к градиенту — оба
    // стопа получают альфу); без эффектов — сам цвет столбца
    'column-surface': buildSurfaceValue(columns, opacity, extras.columnGradient ?? null),
    // Размытие фона под столбцом: готовое значение фильтра либо none
    'column-blur': effects !== null && effects.blur > 0 ? `blur(${effects.blur}px)` : 'none',
    // v1.24.0 — поверхность сайдбара: сплошной цвет слота sidebar
    // («Авто» = карточки/--panel) с прозрачностью либо градиентом;
    // размытие — как у столбцов (glassmorphism)
    'sidebar-bg': colors.sidebar ?? cards,
    'sidebar-surface': buildSurfaceValue(
      colors.sidebar ?? cards,
      sidebarOpacity,
      extras.sidebarGradient ?? null,
    ),
    'sidebar-blur':
      sidebarEffects !== null && sidebarEffects.blur > 0
        ? `blur(${sidebarEffects.blur}px)`
        : 'none',
    // Градиент фона приложения: линейный либо none. Стопы получают
    // альфу эффектов фона (v1.28.0) — прозрачность применяется и к
    // градиенту, как у столбцов/сайдбара
    'bg-gradient': buildSurfaceGradient(appBg, appBgOpacity, extras.appBgGradient ?? null),
    // Поверхность фона приложения (v1.28.0): сплошной цвет с
    // прозрачностью; без эффектов — сам цвет (нейтраль)
    'bg-surface': appBgOpacity < 1 ? withAlpha(appBg, appBgOpacity) : appBg,
    // Размытие за фоном приложения (v1.29.0): значение дублируется
    // в main-процесс (IPC 'window:set-bg-blur' из useTheme) — там
    // включается НАСТОЯЩЕЕ гауссово размытие рабочего стола за
    // прозрачным окном (DWM ACCENT_ENABLE_BLURBEHIND, Windows 10):
    // backdrop-filter на .app-shell размывает только пиксели самого
    // окна и за прозрачным фоном ничего не даёт. Переменная
    // сохраняется как слой поверх (и как фолбэк на платформах
    // без нативного размытия): готовый фильтр либо none
    'bg-blur':
      appBgEffects !== null && appBgEffects.blur > 0 ? `blur(${appBgEffects.blur}px)` : 'none',
    // Производные: границы и вторичный текст — смеси с цветом шрифта
    border: borderMix,
    'border-strong': borderStrongMix,
    text: font,
    'text-muted': mixHex(appBg, font, 0.66),
    // Монохромный акцент: цвет шрифта (dark — светлее, light — темнее)
    accent: font,
    'accent-strong': dark ? mixHex(font, '#ffffff', 0.24) : mixHex(font, '#000000', 0.16),
    'accent-soft': mixHex(appBg, font, 0.12),
    // Контрастный текст на акцентных заливках (FAB, primary-кнопки,
    // тост успеха, бейдж архива): по яркости акцента (= цвет шрифта) —
    // тёмный акцент → белый текст, светлый → сильно затемнённый цвет
    // шрифта с оттенком палитры (в VLM-ревью v1.13.0 фиксированный
    // #fff на светлом акценте делал надпись FAB невидимой)
    'accent-contrast': isDarkColor(font) ? '#ffffff' : mixHex(font, '#000000', 0.8),
    'titlebar-bg': colors.titleBar ?? mixHex(appBg, font, dark ? 0.1 : 0.04),
    // Оверлей-вуаль модалок: должен ЗАТЕМНЯТЬ фон за окном, а не
    // светлить. В светлой базе цвет шрифта — тёмные чернила, вуаль
    // с ними работает (как в :root). Но в тёмных темах шрифт белый,
    // и прежняя формула withAlpha(шрифт) красила подложку БЕЛЫМ
    // 45% — «засвеченный блюр»: фон за модалкой светлел до серого
    // (находка пользователя, v1.41.0: «блюр не должен быть таким
    // светлым, а должен просто размывать не засвечивая»). В тёмной
    // базе вуаль всегда чёрная — затемняет и не трогает цветовой
    // тон фона
    overlay: withAlpha(dark ? '#000000' : font, 0.45),
    // v1.22.0 — слоты тонкой настройки («Авто» = производная)
    'btn-bg': btnBg,
    'task-detail-bg': taskDetailBg,
    'card-form-bg': cardFormBg,
    'settings-bg': settingsBg,
    'outline-window': colors.windowOutline ?? borderMix,
    'outline-column': colors.columnOutline ?? borderMix,
    'outline-card': colors.cardOutline ?? borderMix,
    'outline-btn': colors.buttonOutline ?? borderStrongMix,
    'toast-bg': toastBg,
    'toast-fg': isDarkColor(toastBg) ? '#ffffff' : font,
  };
}

/**
 * Собирает итоговое значение фона поверхности (столбец/сайдбар):
 * градиент с альфой, полупрозрачный сплошной цвет либо исходный hex.
 * @param base цвет поверхности (первый стоп градиента)
 * @param opacity альфа 0–1 (применяется и к градиенту)
 * @param gradient настройки градиента либо null
 */
function buildSurfaceValue(
  base: string,
  opacity: number,
  gradient: SurfaceGradient | null,
): string {
  if (gradient !== null) {
    return `linear-gradient(${gradient.angle}deg, ${withAlpha(base, opacity)}, ${withAlpha(gradient.to, opacity)})`;
  }
  if (opacity < 1) {
    return withAlpha(base, opacity);
  }
  return base;
}

/** Линейный градиент поверхности либо 'none'; альфа применяется к обоим стопам. */
function buildSurfaceGradient(
  base: string,
  opacity: number,
  gradient: SurfaceGradient | null,
): string {
  if (gradient === null) return 'none';
  return `linear-gradient(${gradient.angle}deg, ${withAlpha(base, opacity)}, ${withAlpha(gradient.to, opacity)})`;
}

/** Формирует rgba(r, g, b, a) из hex (невалидный — нейтральный тёмный). */
function withAlpha(hex: string, alpha: number): string {
  const rgb = hexToRgb(hex) ?? { r: 15, g: 23, b: 42 };
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha})`;
}

/** Ключи цветов темы (переэкспорт для UI и тестов). */
export { CUSTOM_THEME_COLOR_KEYS };
// ============================================================
// [END: Чистая логика разрешения темы и цветового профиля]
// ============================================================
