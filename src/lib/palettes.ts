// ============================================================
// [START: Палитры-превью для настроек и редактора тем]
// Единый источник hex-значений для компонентов UI (ui-design:
// «один источник правды»): раньше карточки профилей в SettingsModal
// и подсказки редактора тем хранили копии палитр независимо —
// риск рассинхронизации с global.css при правках. Runtime-источник
// цветов — CSS-переменные тем в global.css; здесь — только
// статические превью для свотчей и подсказок пикера.
// ============================================================
import type {
  ColorProfile,
  CustomThemeBaseColorKey,
  CustomThemeColors,
  CustomThemeSlotKey,
  SurfaceEffects,
  SurfaceGradient,
} from '../types';

/**
 * Мини-превью палитр профилей для карточек настроек: те же 4 цвета,
 * что в [data-profile='...'] в global.css ('default' без записи —
 * его превью живое, из переменных базовой темы CSS-классом).
 */
export const PROFILE_SWATCHES: Record<Exclude<ColorProfile, 'default'>, readonly string[]> = {
  graphite: ['#f7f7f7', '#eeeeee', '#393e46', '#929aab'],
  forest: ['#181c14', '#3c3d37', '#697565', '#ecdfcc'],
  ocean: ['#27374d', '#526d82', '#9db2bf', '#dde6ed'],
  glacier: ['#f2f2f0', '#ffffff', '#0c66e4', '#6b6e76'],
  sandstone: ['#f2f1ef', '#fafaf9', '#1c1917', '#78716c'],
  // Розовое золото: четвёртый свотч — лососевый стоп градиента
  // сайдбара #ffd7c7 вместо вторичного текста: сигнатурный цвет
  // темы узнаваемее серо-коричневого muted на мини-превью
  rosegold: ['#ffeee4', '#ffd7c7', '#fafaf9', '#1c1917'],
};

/**
 * Стартовые цвета новой темы — светлая базовая палитра приложения
 * (bg/panel-alt/panel/text базовой светлой темы): разумная точка
 * отсчёта, от которой пользователь уводит цвета в любую сторону.
 */
export const NEW_THEME_COLORS: CustomThemeColors = {
  appBg: '#f1f5f9',
  columns: '#f8fafc',
  cards: '#ffffff',
  font: '#0f172a',
  modals: '#ffffff',
  lists: '#ffffff',
};

/**
 * Hex-подсказки для каждого слота: знакомые поверхности референсов
 * и готовых профилей (фон/столбцы/текст). Клик по подсказке в
 * ColorPicker применяет цвет и закрывает пикер.
 */
export const COLOR_SUGGESTIONS: Record<CustomThemeBaseColorKey, readonly string[]> = {
  appBg: ['#f1f5f9', '#f2f2f0', '#f7f7f7', '#f2f1ef', '#e2e8f0', '#0f172a', '#181c14', '#27374d'],
  columns: ['#f8fafc', '#f5f5f4', '#fafaf9', '#eeeeee', '#e2e8f0', '#1e293b', '#3c3d37', '#526d82'],
  cards: ['#ffffff', '#fdfdfd', '#f8fafc', '#f6f5f3', '#e2e8f0'],
  font: ['#0f172a', '#1d2125', '#1c1917', '#393e46', '#64748b', '#e2e8f0', '#ecdfcc', '#dde6ed'],
  modals: ['#ffffff', '#fdfdfd', '#f8fafc', '#f5f5f4', '#1e293b', '#3c3d37'],
  lists: ['#ffffff', '#fdfdfd', '#f5f5f4', '#fafaf9', '#1e293b', '#526d82'],
};

// ============================================================
// [START: Подсказки опциональных слотов тем (v1.22.0)]
// Пресеты кнопок в ColorPicker для слотов тонкой настройки:
// окна/кнопки/шапка — поверхностные цвета, обводки — пограничные,
// тост — панельные. Клик по подсказке применяет цвет слота.
// ============================================================

/** Hex-подсказки для опциональных слотов редактора тем. */
export const SLOT_SUGGESTIONS: Record<CustomThemeSlotKey, readonly string[]> = {
  taskDetail: ['#ffffff', '#fdfdfd', '#f8fafc', '#f5f5f4', '#1e293b', '#3c3d37'],
  cardForm: ['#ffffff', '#fdfdfd', '#f8fafc', '#f5f5f4', '#1e293b', '#3c3d37'],
  settingsWindow: ['#ffffff', '#fdfdfd', '#f8fafc', '#f5f5f4', '#1e293b', '#3c3d37'],
  windowOutline: ['#e2e8f0', '#e5e5e2', '#e6e4e1', '#d0cecb', '#334155', '#475569'],
  buttons: ['#ffffff', '#fdfdfd', '#f8fafc', '#f5f5f4', '#1e293b', '#3c3d37'],
  buttonOutline: ['#cbd5e1', '#d3d3d0', '#d0cecb', '#d8d8d8', '#475569', '#64748b'],
  columnOutline: ['#e2e8f0', '#e5e5e2', '#e6e4e1', '#d8d8d8', '#334155', '#475569'],
  cardOutline: ['#e2e8f0', '#e5e5e2', '#e6e4e1', '#d8d8d8', '#334155', '#475569'],
  toast: ['#ffffff', '#fdfdfd', '#f8fafc', '#1e293b', '#3c3d37', '#334155'],
  titleBar: ['#ffffff', '#fbfaf9', '#f7f7f7', '#e8e8e6', '#141d2e', '#2c2e27'],
  // v1.24.0: сайдбар по умолчанию совпадает с карточками (--panel)
  sidebar: ['#ffffff', '#fdfdfd', '#f8fafc', '#f7f7f7', '#f2f2f0', '#1e293b', '#3c3d37'],
};
// ============================================================
// [END: Подсказки опциональных слотов тем]
// ============================================================

// ============================================================
// [START: Палитры для клонирования встроенных тем (v1.20.0)]
// Стартовые цвета «клона» дефолтной темы в редакторе: шесть
// поверхностей CustomThemeColors, снятые с CSS-переменных тем в
// global.css. Кнопка «копия» на карточке профиля открывает редактор
// с этими значениями — пользователь доводит их до своей темы.
// Значения color-mix(...) посчитаны заранее (каналы округлены,
// как в Chromium): лес — столбцы mix(#3c3d37 55%, #181c14) →
// #2c2e27; океан — mix(#526d82 55%, #27374d) → #3f556a.
// ============================================================

/** Клон базовой светлой темы (переменные :root в global.css). */
export const BASE_LIGHT_CLONE_COLORS: CustomThemeColors = {
  appBg: '#f1f5f9',
  columns: '#f8fafc',
  cards: '#ffffff',
  font: '#0f172a',
  modals: '#ffffff',
  lists: '#ffffff',
};

/** Клон базовой тёмной темы (переменные [data-theme='dark'], v1.40.0). */
export const BASE_DARK_CLONE_COLORS: CustomThemeColors = {
  appBg: '#171717',
  columns: '#3b3b3b',
  cards: '#212121',
  font: '#ffffff',
  modals: '#191919',
  lists: '#2c2c2c',
};

/**
 * Клоны готовых профилей: поверхности сняты с [data-profile='...']
 * в global.css (модалки/списки = --panel профиля, столбцы =
 * --panel-alt; у леса/океана panel-alt — предвычисленный mix).
 */
export const PROFILE_CLONE_COLORS: Record<Exclude<ColorProfile, 'default'>, CustomThemeColors> = {
  graphite: {
    appBg: '#f7f7f7',
    columns: '#eeeeee',
    cards: '#fdfdfd',
    font: '#393e46',
    modals: '#fdfdfd',
    lists: '#fdfdfd',
  },
  forest: {
    appBg: '#181c14',
    columns: '#2c2e27',
    cards: '#3c3d37',
    font: '#ecdfcc',
    modals: '#3c3d37',
    lists: '#3c3d37',
  },
  ocean: {
    appBg: '#27374d',
    columns: '#3f556a',
    cards: '#526d82',
    font: '#dde6ed',
    modals: '#526d82',
    lists: '#526d82',
  },
  glacier: {
    appBg: '#f2f2f0',
    columns: '#f5f5f4',
    cards: '#ffffff',
    font: '#1d2125',
    modals: '#ffffff',
    lists: '#ffffff',
  },
  sandstone: {
    appBg: '#f2f1ef',
    columns: '#fafaf9',
    cards: '#ffffff',
    font: '#1c1917',
    modals: '#ffffff',
    lists: '#ffffff',
  },
  rosegold: {
    appBg: '#ffeee4',
    columns: '#fafaf9',
    cards: '#ffffff',
    font: '#1c1917',
    modals: '#ffffff',
    lists: '#ffffff',
  },
};

/**
 * Эффекты и градиенты, переносимые в клон профиля (v1.26.0): до
 * этого профиля клонировались только шесть поверхностей — «Розовое
 * золото» с его стеклянными столбцами и градиентным сайдбаром
 * потерял бы сигнатурный вид. Остальные профили записи не имеют:
 * эффекты выключены, спред undefined — безвредный no-op.
 */
export interface ProfileCloneExtras {
  columnEffects?: SurfaceEffects;
  appBgGradient?: SurfaceGradient;
  columnGradient?: SurfaceGradient;
  sidebarEffects?: SurfaceEffects;
  sidebarGradient?: SurfaceGradient;
}

/** Сигнатурные эффекты профилей для клона в редакторе тем. */
export const PROFILE_CLONE_EXTRAS: Partial<
  Record<Exclude<ColorProfile, 'default'>, ProfileCloneExtras>
> = {
  rosegold: {
    columnEffects: { opacity: 30, blur: 30 },
    sidebarEffects: { opacity: 100, blur: 30 },
    sidebarGradient: { to: '#ffd7c7', angle: 140 },
  },
};

/**
 * Эффекты клона профиля с типобезопасным доступом: 'default' без
 * фиксированной палитры — эффектов нет (пустой объект, спред —
 * безвредный no-op); у остальных — запись из PROFILE_CLONE_EXTRAS
 * либо «эффекты выключены», если профиля в справочнике нет.
 * @param profile клонируемый профиль (включая 'default')
 */
export function profileCloneExtras(profile: ColorProfile): ProfileCloneExtras {
  if (profile === 'default') return {};
  return PROFILE_CLONE_EXTRAS[profile] ?? {};
}

/**
 * Эффекты клона БАЗОВОЙ темы по режиму (v1.40.0): «настоящая»
 * тёмная несёт сигнатурный эффект — полупрозрачные (60%) столбцы
 * без размытия, как в исходной теме пользователя; светлой базе
 * эффекты не заданы ({} — спред no-op). Без этого клон тёмной
 * получал бы сплошные столбцы и терял характер встроенной темы.
 * @param effectiveBase фактический базовый режим (data-theme на <html>)
 */
export function baseThemeCloneExtras(effectiveBase: 'light' | 'dark'): ProfileCloneExtras {
  if (effectiveBase === 'dark') {
    return { columnEffects: { opacity: 60, blur: 0 } };
  }
  return {};
}

/**
 * Стартовые цвета клона темы: у профиля — его палитра, у «Стандарта»
 * — базовая палитра по фактическому режиму (light/dark) на момент
 * клонирования. Вызывающая сторона передаёт уже разрешённый режим
 * (у профиля 'default' он следует настройке theme/system и живёт
 * в data-theme на <html>).
 * @param profile клонируемый профиль (включая 'default')
 * @param effectiveBase фактический базовый режим (только для 'default')
 */
export function clonePaletteFor(
  profile: ColorProfile,
  effectiveBase: 'light' | 'dark',
): CustomThemeColors {
  if (profile === 'default') {
    return effectiveBase === 'dark' ? BASE_DARK_CLONE_COLORS : BASE_LIGHT_CLONE_COLORS;
  }
  return PROFILE_CLONE_COLORS[profile];
}
// ============================================================
// [END: Палитры для клонирования встроенных тем]
// ============================================================
// ============================================================
// [END: Палитры-превью для настроек и редактора тем]
// ============================================================
