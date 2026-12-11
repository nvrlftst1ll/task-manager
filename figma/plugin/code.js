/* ============================================================
 * Task Manager — Design Generator (плагин для Figma)
 * ============================================================
 * Рисует дизайн менеджера задач из проекта task-manager (v1.22.0):
 * канбан-доску в базовых темах и трёх цветовых профилях
 * (графит/лес/океан) с сайдбаром приложения (v1.22.0: архив с
 * бейджем, профиль и настройки слева от доски), модальные окна
 * (в т.ч. Color Picker и пикер даты-времени), переработанные
 * настройки v1.20/v1.21 (80vw-модал с сайдбаром-вкладками — с
 * v1.22.0 вкладок шесть, живой предпросмотр компонентов, 6 профилей
 * с кнопкой «копия», сетка своих тем, язык + шрифт), редактор своей
 * темы (цвета/эффекты столбцов/градиенты; v1.22.0: + 10 слотов
 * тонкой настройки «Авто»/явные), онбординг, полноэкранный режим и
 * UI-кит. Тег-чипы v1.22.0 — без решётки, радиус 6px, подложка —
 * полупрозрачный тинт цвета точки; info-тосты следуют теме.
 * Столбцы доски — с цветной полоской сверху (v1.18.1,
 * .board-col::before). Палитры и размеры — 1:1 из
 * src/styles/global.css.
 *
 * КАК ЗАПУСТИТЬ (один раз, ~2 минуты):
 *   1. Откройте Figma Desktop (или figma.com в браузере).
 *   2. Создайте НОВЫЙ пустой файл: File → New design file —
 *      он и станет отдельным файлом с дизайном.
 *   3. Меню → Plugins → Development → New Plugin...
 *      → «Figma design plugin» → выбрать папку task-manager/figma/plugin
 *      (важно: именно папку с этим файлом и manifest.json).
 *   4. Правый клик по холсту → Plugins → Development →
 *      «Task Manager — Design Generator».
 *   5. Готово: появится страница «Task Manager — UI Kit» с 13 экранами.
 *
 * Плагин работает только с открытым файлом (API Figma не позволяет
 * создавать файлы извне). Ничего не отправляет в сеть.
 * ============================================================ */

/* eslint-disable */

// ------------------------------------------------------------
// Палитры — 1:1 из src/styles/global.css (light :root / dark)
// ------------------------------------------------------------
const LIGHT = {
  bg: '#f1f5f9', bgDeep: '#e2e8f0', panel: '#ffffff', panelAlt: '#f8fafc',
  border: '#e2e8f0', borderStrong: '#cbd5e1',
  text: '#0f172a', textMuted: '#64748b',
  accent: '#059669', accentStrong: '#047857', accentSoft: '#d1fae5',
  warn: '#d97706', warnSoft: '#fef3c7',
  danger: '#dc2626', dangerStrong: '#b91c1c', dangerSoft: '#fee2e2',
  titlebar: '#ffffff',
  onAccent: '#ffffff',            // текст primary-кнопки (light)
  chipLowBg: '#e2e8f0',
  shadow: { r: 15 / 255, g: 23 / 255, b: 42 / 255, a: 0.08 },
  shadowLg: { r: 15 / 255, g: 23 / 255, b: 42 / 255, a: 0.14 },
  overlay: { r: 15 / 255, g: 23 / 255, b: 42 / 255, a: 0.45 },
  tags: null,                     // подставляется ниже (TAGS_LIGHT)
  col: null,                      // подставляется ниже (COL_LIGHT)
};

const DARK = {
  bg: '#0f172a', bgDeep: '#0b1220', panel: '#1e293b', panelAlt: '#16202f',
  border: '#334155', borderStrong: '#475569',
  text: '#e2e8f0', textMuted: '#94a3b8',
  accent: '#10b981', accentStrong: '#34d399', accentSoft: '#064e3b',
  warn: '#f59e0b', warnSoft: '#451a03',
  danger: '#f87171', dangerStrong: '#ef4444', dangerSoft: '#450a0a',
  titlebar: '#141d2e',
  onAccent: '#052e21',            // текст primary-кнопки (dark)
  chipLowBg: '#334155',
  shadow: { r: 0, g: 0, b: 0, a: 0.4 },
  shadowLg: { r: 0, g: 0, b: 0, a: 0.55 },
  overlay: { r: 2 / 255, g: 6 / 255, b: 23 / 255, a: 0.65 },
  tags: null,                     // подставляется ниже (TAGS_DARK)
  col: null,                      // подставляется ниже (COL_DARK)
};

// ------------------------------------------------------------
// Цветовые профили (graphite/forest/ocean; ледник, песчаник и
// розовое золото для экранов настроек берутся из PROFILE_SWATCHES)
// — 1:1 из блоков [data-profile] в src/styles/global.css. Палитры-примитивы Color
// Hunt; производные через color-mix пересчитаны в конкретные hex
// (смешивание с фоном профиля). Семантика warn/danger/теней
// наследуется от базовой темы профиля (graphite → light,
// forest/ocean → dark) — как в приложении.
// ------------------------------------------------------------
const GRAPHITE = {
  // светлый монохром: #f7f7f7 / #eeeeee / #393e46 / #929aab
  bg: '#f7f7f7', bgDeep: '#ececec', panel: '#fdfdfd', panelAlt: '#eeeeee',
  border: '#dddfe3', borderStrong: '#bfc4cd',       // --g-muted 26%/55% поверх фона
  text: '#393e46', textMuted: '#929aab',
  accent: '#393e46', accentStrong: '#2e3239', accentSoft: '#e1e3e6',  // muted 22% поверх фона
  warn: '#d97706', warnSoft: '#fef3c7',             // унаследовано от light
  danger: '#dc2626', dangerStrong: '#b91c1c', dangerSoft: '#fee2e2',
  titlebar: '#fcfcfc',                              // белый 60% + фон
  onAccent: '#ffffff',                              // .btn--primary на светлом — белый текст
  chipLowBg: '#ececec',
  statusTodo: '#64748b',                            // --col-slate светлой темы
  shadow: { r: 15 / 255, g: 23 / 255, b: 42 / 255, a: 0.08 },
  shadowLg: { r: 15 / 255, g: 23 / 255, b: 42 / 255, a: 0.14 },
  overlay: { r: 57 / 255, g: 62 / 255, b: 70 / 255, a: 0.45 },
  tags: null, col: null,                           // подставляются ниже
};

const FOREST = {
  // тёмный оливковый: #181c14 / #3c3d37 / #697565 / #ecdfcc
  bg: '#181c14', bgDeep: '#131610', panel: '#3c3d37', panelAlt: '#2c2e27',
  border: '#36372e', borderStrong: '#495145',       // крем 14% / muted 60% поверх фона
  text: '#ecdfcc', textMuted: '#697565',
  accent: '#ecdfcc', accentStrong: '#efe5d5', accentSoft: '#3e3f35',  // крем 18% поверх фона
  warn: '#f59e0b', warnSoft: '#451a03',             // унаследовано от dark
  danger: '#f87171', dangerStrong: '#ef4444', dangerSoft: '#450a0a',
  titlebar: '#31332d',                              // панель 70% + фон
  onAccent: '#181c14',                              // [data-profile=forest] .btn--primary
  chipLowBg: '#131610',
  statusTodo: '#94a3b8',                            // --col-slate тёмной темы
  shadow: { r: 0, g: 0, b: 0, a: 0.4 },
  shadowLg: { r: 0, g: 0, b: 0, a: 0.55 },
  overlay: { r: 10 / 255, g: 12 / 255, b: 8 / 255, a: 0.55 },
  tags: null, col: null,                           // подставляются ниже
};

const OCEAN = {
  // тёмный сине-стальной: #27374d / #526d82 / #9db2bf / #dde6ed
  bg: '#27374d', bgDeep: '#202d3f', panel: '#526d82', panelAlt: '#3f556a',
  border: '#445367', borderStrong: '#6e8191',       // светлый 16% / muted 60% поверх фона
  text: '#dde6ed', textMuted: '#9db2bf',
  accent: '#dde6ed', accentStrong: '#e2eaf0', accentSoft: '#48576a',  // светлый 18% поверх фона
  warn: '#f59e0b', warnSoft: '#451a03',             // унаследовано от dark
  danger: '#f87171', dangerStrong: '#ef4444', dangerSoft: '#450a0a',
  titlebar: '#455d72',                              // панель 70% + фон
  onAccent: '#27374d',                              // [data-profile=ocean] .btn--primary
  chipLowBg: '#202d3f',
  statusTodo: '#94a3b8',                            // --col-slate тёмной темы
  shadow: { r: 0, g: 0, b: 0, a: 0.4 },
  shadowLg: { r: 0, g: 0, b: 0, a: 0.55 },
  overlay: { r: 15 / 255, g: 23 / 255, b: 42 / 255, a: 0.55 },
  tags: null, col: null,                           // подставляются ниже
};

// ------------------------------------------------------------
// Палитра тегов — 1:1 из --tag-* в global.css. Триплет каждого
// цвета: подложка bg / текст fg / точка dot. Профили наследуют
// палитру своей базовой темы (graphite → светлую, forest/ocean
// → тёмную), как в приложении.
// ------------------------------------------------------------
const TAGS_LIGHT = {
  emerald: { bg: '#d1fae5', fg: '#047857', dot: '#059669' },
  amber:   { bg: '#fef3c7', fg: '#b45309', dot: '#d97706' },
  rose:    { bg: '#ffe4e6', fg: '#be123c', dot: '#e11d48' },
  teal:    { bg: '#ccfbf1', fg: '#0f766e', dot: '#0d9488' },
  slate:   { bg: '#e2e8f0', fg: '#475569', dot: '#64748b' },
  orange:  { bg: '#ffedd5', fg: '#c2410c', dot: '#ea580c' },
  purple:  { bg: '#ede9fe', fg: '#6d28d9', dot: '#7c3aed' },
  pink:    { bg: '#fce7f3', fg: '#be185d', dot: '#db2777' },
};
const TAGS_DARK = {
  emerald: { bg: '#064e3b', fg: '#34d399', dot: '#10b981' },
  amber:   { bg: '#451a03', fg: '#fbbf24', dot: '#f59e0b' },
  rose:    { bg: '#4c0519', fg: '#fb7185', dot: '#f43f5e' },
  teal:    { bg: '#042f2e', fg: '#2dd4bf', dot: '#14b8a6' },
  slate:   { bg: '#1e293b', fg: '#cbd5e1', dot: '#94a3b8' },
  orange:  { bg: '#431407', fg: '#fb923c', dot: '#f97316' },
  purple:  { bg: '#2e1065', fg: '#c4b5fd', dot: '#a78bfa' },
  pink:    { bg: '#500724', fg: '#f9a8d4', dot: '#f472b6' },
};

// ------------------------------------------------------------
// Палитра столбцов — 1:1 из --col-* (emerald/amber динамические:
// var(--accent)/var(--warn), у профилей — их акценты; rose/teal/
// slate фиксированы базовой темой).
// ------------------------------------------------------------
const COL_LIGHT = {
  emerald: '#059669', amber: '#d97706', rose: '#e11d48', teal: '#0d9488', slate: '#64748b',
};
const COL_DARK = {
  emerald: '#10b981', amber: '#f59e0b', rose: '#f43f5e', teal: '#14b8a6', slate: '#94a3b8',
};
const COL_GRAPHITE = {
  emerald: '#393e46', amber: '#d97706', rose: '#e11d48', teal: '#0d9488', slate: '#64748b',
};
const COL_FOREST = {
  emerald: '#ecdfcc', amber: '#f59e0b', rose: '#f43f5e', teal: '#14b8a6', slate: '#94a3b8',
};
const COL_OCEAN = {
  emerald: '#dde6ed', amber: '#f59e0b', rose: '#f43f5e', teal: '#14b8a6', slate: '#94a3b8',
};

LIGHT.tags = TAGS_LIGHT; LIGHT.col = COL_LIGHT;
DARK.tags = TAGS_DARK; DARK.col = COL_DARK;
GRAPHITE.tags = TAGS_LIGHT; GRAPHITE.col = COL_GRAPHITE;
FOREST.tags = TAGS_DARK; FOREST.col = COL_FOREST;
OCEAN.tags = TAGS_DARK; OCEAN.col = COL_OCEAN;

// Свотчи карточек профилей в настройках (PROFILE_SWATCHES
// из src/lib/palettes.ts; «Стандарт» — живые цвета базовой темы)
// и подписи. v1.21.0: профилей шесть — добавлены «Ледник» и
// «Песчаник» (светлые, по референсам Jira и Linear); v1.26.0:
// профилей семь — добавлено «Розовое золото» (светлый тёплый
// профиль по теме, собранной пользователем в редакторе)
const PROFILE_SWATCHES = {
  graphite:  ['#f7f7f7', '#eeeeee', '#393e46', '#929aab'],
  forest:    ['#181c14', '#3c3d37', '#697565', '#ecdfcc'],
  ocean:     ['#27374d', '#526d82', '#9db2bf', '#dde6ed'],
  glacier:   ['#f2f2f0', '#ffffff', '#0c66e4', '#6b6e76'],
  sandstone: ['#f2f1ef', '#fafaf9', '#1c1917', '#78716c'],
  rosegold:  ['#ffeee4', '#ffd7c7', '#fafaf9', '#1c1917'],
};

// Демо-цвета тегов доски (детерминированный дефолт pickDefaultTagColor
// из src/lib/tags.ts приблизительно: хэш имени → индекс TAG_COLORS)
const TAG_DEMO = {
  'работа': 'amber', 'техдолг': 'slate', 'дизайн': 'purple', 'ui': 'rose', 'ci': 'teal',
};

// Демо-«свои» темы (CustomThemeColors из types): как если бы
// пользователь собрал пару тем в редакторе и держит их в сетке
// настроек. Поверхности: фон / столбцы / карточки / шрифт /
// модалки / списки — 1:1 по структуре CustomThemeColors
const CUSTOM_THEMES_DEMO = {
  night: {
    name: 'Ночная',
    appBg: '#1e1b2e', columns: '#2a2640', cards: '#322d4d',
    font: '#e8e4f8', modals: '#322d4d', lists: '#3a3560',
  },
  mint: {
    name: 'Мятная',
    appBg: '#e8f5ee', columns: '#d7ece0', cards: '#ffffff',
    font: '#1f3d33', modals: '#ffffff', lists: '#eef8f2',
  },
};

// Цвета статусов (board-col__dot--*): базовый — грифельный
const STATUS_TODO = '#64748b';

// Размеры макета
const SCREEN_W = 1440;
const SCREEN_H = 900;
const SCREEN_GAP = 140;
const PAGE_PAD = 24;         // внешние поля содержимого
const COL_GAP = 14;          // зазор между колонками
const COL_W = 454;           // ширина колонки
const COL_H = 700;           // высота колонки
const CARD_W = 430;          // ширина карточки внутри списка
const MODAL_W = 560;
const SIDEBAR_W = 232;       // сайдбар приложения (v1.22.0, .app-sidebar)
const SIDEBAR_GAP = 8;       // отступ рабочей области от сайдбара (v1.22.0)

// ------------------------------------------------------------
// Шрифты: Inter (есть в Figma), запасной вариант — Roboto
// ------------------------------------------------------------
let F = null;

async function loadFonts() {
  const candidates = [
    { family: 'Inter', styles: { 400: 'Regular', 500: 'Medium', 600: 'Semi Bold', 700: 'Bold' } },
    { family: 'Inter', styles: { 400: 'Regular', 500: 'Regular', 600: 'Bold', 700: 'Bold' } },
    { family: 'Roboto', styles: { 400: 'Regular', 500: 'Medium', 600: 'Bold', 700: 'Bold' } },
  ];
  for (const c of candidates) {
    try {
      const uniq = Array.from(new Set(Object.values(c.styles)));
      for (const style of uniq) {
        await figma.loadFontAsync({ family: c.family, style });
      }
      return c;
    } catch (e) {
      // пробуем следующий кандидат
    }
  }
  return null;
}

// ------------------------------------------------------------
// Утилиты цвета и «мягкие» сеттеры (устойчивы к ограничениям API)
// ------------------------------------------------------------
function hex(c) {
  let s = String(c).replace('#', '');
  if (s.length === 3) s = s.split('').map((x) => x + x).join('');
  const n = parseInt(s, 16);
  return { r: ((n >> 16) & 255) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255 };
}
function solid(color, alpha) {
  // alpha (0..1) — необязательная прозрачность заливки (Paint.opacity,
  // как rgba в CSS); без alpha — прежнее поведение. Hex-строки палитр
  // нормализуются в {r,g,b} — Figma API не принимает строки в Paint.color
  const c = typeof color === 'string' ? hex(color) : color;
  const paint = { type: 'SOLID', color: c };
  if (alpha !== undefined) paint.opacity = alpha;
  return [paint];
}

/**
 * Смешение двух hex-цветов (t — доля первого), как CSS color-mix.
 * Возвращает hex-строку — для txt()/solid(), как остальные цвета кита
 * (v1.22.0: текст тег-чипа = 70% оттенка точки + 30% цвета шрифта).
 */
function mixHex(a, b, t) {
  const A = hex(a);
  const B = hex(b);
  const channel = (x, y) => Math.round((x * t + y * (1 - t)) * 255);
  const to2 = (n) => n.toString(16).padStart(2, '0');
  return '#' + to2(channel(A.r, B.r)) + to2(channel(A.g, B.g)) + to2(channel(A.b, B.b));
}
function safe(fn) {
  try { fn(); } catch (e) { /* свойство может отсутствовать в старых клиентах */ }
}
function setSize(f, w, h) {
  safe(() => f.resize(w, h));
  safe(() => { if (Math.abs(f.width - w) > 0.5) f.width = w; });
  safe(() => { if (Math.abs(f.height - h) > 0.5) f.height = h; });
}
function setW(f, w) {
  safe(() => f.resize(w, f.height));
  safe(() => { if (Math.abs(f.width - w) > 0.5) f.width = w; });
}
function setH(f, h) {
  safe(() => f.resize(f.width, h));
  safe(() => { if (Math.abs(f.height - h) > 0.5) f.height = h; });
}
function setStroke(f, color, weight, dash, alpha) {
  safe(() => {
    f.strokes = solid(color, alpha);
    f.strokeWeight = weight;
    if (dash) f.dashPattern = dash;
  });
}
function setShadow(f, c) {
  safe(() => {
    // нормализация: hex-строка → {r,g,b}, альфа по умолчанию 1
    const col = typeof c === 'string' ? hex(c) : Object.assign({}, c);
    if (col.a === undefined) col.a = 1;
    f.effects = [{
      type: 'DROP_SHADOW', color: col, offset: { x: 0, y: 1 },
      radius: 4, spread: 0, visible: true, blendMode: 'NORMAL',
    }];
  });
}
function setShadowLg(f, c) {
  safe(() => {
    f.effects = [{
      type: 'DROP_SHADOW', color: c, offset: { x: 0, y: 10 },
      radius: 30, spread: 0, visible: true, blendMode: 'NORMAL',
    }];
  });
}

/**
 * Линейный градиент (как CSS linear-gradient).
 * angle — CSS-градусы (0 = вверх, по часовой); stops — [{position,
 * color:{r,g,b,a}}]. Матрица растягивает ось градиента на весь бокс
 * вдоль направления (приближение, достаточное для макета).
 */
function gradientFill(angle, stops) {
  const rad = (angle * Math.PI) / 180;
  const dx = Math.sin(rad);
  const dy = -Math.cos(rad);
  return [{
    type: 'GRADIENT_LINEAR',
    gradientStops: stops,
    gradientTransform: [
      [dx, -dy, 0.5 - dx / 2],
      [dy, dx, 0.5 - dy / 2],
    ],
  }];
}

/** Конический градиент (индикатор «Свой цвет» в пикере). */
function angularFill(stops) {
  return [{
    type: 'GRADIENT_ANGULAR',
    gradientStops: stops,
    gradientTransform: [[1, 0, 0], [0, 1, 0]],
  }];
}

// ------------------------------------------------------------
// Фабрики узлов
// ------------------------------------------------------------

/** Текст. weight: 400 | 500 | 600 | 700. */
function txt(chars, opts) {
  const o = opts || {};
  const t = figma.createText();
  safe(() => { t.fontName = { family: F.family, style: F.styles[o.weight || 400] }; });
  t.characters = chars;
  t.fontSize = o.size || 13;
  t.fills = solid(o.color === undefined ? LIGHT.text : o.color);
  if (o.ls) safe(() => { t.letterSpacing = { value: o.ls, unit: 'PIXELS' }; });
  if (o.lh) safe(() => { t.lineHeight = { value: o.lh, unit: 'PIXELS' }; });
  if (o.upper) safe(() => { t.textCase = 'UPPER'; });
  if (o.center) safe(() => { t.textAlignHorizontal = 'CENTER'; });
  t.name = o.name || ('Text: ' + chars.slice(0, 24));
  return t;
}

/** Прямоугольник. */
function rect(w, h, fill, opts) {
  const o = opts || {};
  const r = figma.createRectangle();
  r.name = o.name || 'rect';
  r.fills = fill === null ? [] : solid(fill);
  r.cornerRadius = o.radius || 0;
  if (o.rotation) safe(() => { r.rotation = o.rotation; });
  setSize(r, w, h);
  if (o.stroke) setStroke(r, o.stroke, o.strokeWeight || 1, o.dash);
  return r;
}

/** Эллипс. */
function ellipse(w, h, fill, opts) {
  const o = opts || {};
  const e = figma.createEllipse();
  e.name = o.name || 'ellipse';
  e.fills = fill === null ? [] : solid(fill);
  if (o.stroke) {
    setStroke(e, o.stroke, o.strokeWeight || 1);
  } else {
    e.strokes = [];
  }
  setSize(e, w, h);
  return e;
}

/**
 * Auto-layout контейнер.
 * o.layout: 'VERTICAL' | 'HORIZONTAL'; o.gap, o.pad: [t, r, b, l];
 * o.w / o.h — фиксирует ось (для auto-layout вторая ось «обнимает» контент);
 * o.hugX / o.hugY — обнимать обе оси; o.between — space-between по главной оси;
 * o.center2 — выравнивание по поперечной оси CENTER; o.wrap — перенос строк.
 */
function box(name, o) {
  const p = o || {};
  const f = figma.createFrame();
  f.name = name;
  f.fills = p.fill === null ? [] : (p.fill !== undefined ? solid(p.fill) : []);
  if (p.radius) f.cornerRadius = p.radius;
  if (p.stroke) setStroke(f, p.stroke, p.strokeWeight || 1, p.dash);
  if (p.clip !== undefined) f.clipsContent = !!p.clip;
  if (p.shadow) setShadow(f, p.shadow);
  if (p.shadowLg) setShadowLg(f, p.shadowLg);
  if (p.opacity !== undefined) safe(() => { f.opacity = p.opacity; });
  if (p.layout) {
    const isH = p.layout === 'HORIZONTAL';
    safe(() => { f.layoutMode = p.layout; });
    safe(() => { f.itemSpacing = p.gap || 0; });
    const pad = p.pad || [0, 0, 0, 0];
    safe(() => { f.paddingTop = pad[0]; f.paddingRight = pad[1]; f.paddingBottom = pad[2]; f.paddingLeft = pad[3]; });
    // Главная ось у VERTICAL — высота, у HORIZONTAL — ширина (и наоборот
    // для контр-оси): раньше для HORIZONTAL размеры осей были перепутаны,
    // из-за чего фрейм с одной заданной шириной обнимал её вместо фиксации
    const mainSize = isH ? p.w : p.h;
    const counterSize = isH ? p.h : p.w;
    const mainAuto = isH ? p.hugX !== false : p.hugY !== false;
    safe(() => { f.primaryAxisSizingMode = (mainSize === undefined && mainAuto) ? 'AUTO' : 'FIXED'; });
    safe(() => { f.counterAxisSizingMode = (counterSize === undefined) ? 'AUTO' : 'FIXED'; });
    if (p.between) safe(() => { f.primaryAxisAlignItems = 'SPACE_BETWEEN'; });
    else if (p.center) safe(() => { f.primaryAxisAlignItems = 'CENTER'; });
    else if (p.end) safe(() => { f.primaryAxisAlignItems = 'MAX'; });
    safe(() => { f.counterAxisAlignItems = p.center2 ? 'CENTER' : 'MIN'; });
    if (p.wrap) safe(() => { f.layoutWrap = 'WRAP'; });
  }
  if (p.w !== undefined && p.h !== undefined) setSize(f, p.w, p.h);
  else if (p.w !== undefined) setW(f, p.w);
  else if (p.h !== undefined) setH(f, p.h);
  else if (p.layout) {
    safe(() => { f.primaryAxisSizingMode = 'AUTO'; f.counterAxisSizingMode = 'AUTO'; });
  }
  return f;
}

/** Положить узел в обычный (не auto-layout) контейнер по координатам. */
function place(parent, node, x, y) {
  parent.appendChild(node);
  node.x = x;
  node.y = y;
  return node;
}

/** Вставить ребёнка в auto-layout родителя (+ растяжение). */
function put(parent, node, opts) {
  const o = opts || {};
  parent.appendChild(node);
  if (o.stretch) safe(() => { node.layoutAlign = 'STRETCH'; });
  if (o.grow) safe(() => { node.layoutGrow = 1; });
  return node;
}

// ------------------------------------------------------------
// Переиспользуемые контролы
// ------------------------------------------------------------

/** Кнопка. variant: primary | secondary | ghost | danger. */
function button(label, C, variant, opts) {
  const o = opts || {};
  const isPrimary = variant === 'primary';
  const isDanger = variant === 'danger';
  const ghost = variant === 'ghost';
  const pad = o.lg ? [11, 20, 11, 20] : [8, 14, 8, 14];
  const f = box('Button / ' + label, {
    layout: 'HORIZONTAL', gap: 7, pad, radius: 8, center: true, center2: true,
    fill: isPrimary ? C.accent : (isDanger ? C.danger : (ghost ? null : C.panel)),
    stroke: ghost ? C.borderStrong : (isPrimary ? C.accent : (isDanger ? C.danger : C.borderStrong)),
    dash: ghost ? [5, 4] : undefined,
  });
  const t = txt(label, { size: o.lg ? 14 : 13, weight: 600, color: isPrimary ? C.onAccent : (isDanger ? '#ffffff' : C.text) });
  put(f, t);
  return f;
}

/** Чип (приоритет, счётчик, тег). */
function chip(label, C, bg, fg, opts) {
  const o = opts || {};
  const f = box('Chip / ' + label, {
    layout: 'HORIZONTAL', pad: o.pad || [2, 8, 2, 8], radius: 999,
    fill: bg, stroke: o.stroke, gap: 4, center2: true,
  });
  put(f, txt(label, {
    size: o.size || 10.5, weight: 700, color: fg,
    upper: o.upper !== false, ls: 0.4,
  }));
  return f;
}

/**
 * Цветной чип тега (TagChip.tsx, v1.22.0): точка 7px + подложка —
 * полупрозрачный тинт цвета точки (16%), рамка — 30% того же
 * оттенка, текст — смесь точки (70%) и цвета шрифта темы; радиус
 * 6px (была пилюля 999px), текст без «#». key — имя цвета из палитры
 * C.tags; если палитры/ключа нет, откат на акцентные токены.
 */
function tagChip(tag, C, key, opts) {
  const o = opts || {};
  const pal = C.tags && C.tags[key || TAG_DEMO[tag]];
  if (!pal) {
    return chip(tag, C, C.accentSoft, C.accentStrong, {
      size: o.size || 11, pad: o.pad || [1, 8, 1, 8], upper: false,
    });
  }
  const f = box('TagChip / ' + tag, {
    layout: 'HORIZONTAL', gap: 5, pad: o.pad || [2, 9, 2, 9], radius: 6,
    fill: null, center2: true,
  });
  // v1.22.0 (.tag-chip): подложка — solid с alpha 16% от цвета точки,
  // рамка — 30% того же оттенка (color-mix в global.css)
  safe(() => { f.fills = solid(pal.dot, 0.16); });
  setStroke(f, pal.dot, 1, undefined, 0.3);
  put(f, ellipse(7, 7, pal.dot, { name: 'dot' }));
  put(f, txt(tag, { size: o.size || 11, weight: 600, color: mixHex(pal.dot, C.text, 0.7) }));
  return f;
}

/** Чип тега с крестиком удаления (редактор тегов в форме задачи). */
function tagRemovable(tag, C, key) {
  const f = tagChip(tag, C, key, { size: 12, pad: [3, 9, 3, 9] });
  const x = txt('×', { size: 12, weight: 700, color: C.textMuted, name: 'remove' });
  put(f, x);
  return f;
}

/** Плавающая кнопка создания задачи (Fab.tsx): градиентный круг 52×52. */
function fab(C) {
  const f = box('FAB / Новая задача', {
    w: 52, h: 52, radius: 999, shadowLg: C.shadowLg, clip: true,
  });
  safe(() => {
    f.fills = gradientFill(135, [
      { position: 0, color: hex(C.accent) },
      { position: 1, color: hex(C.accentStrong) },
    ]);
  });
  place(f, rect(18, 3, '#ffffff', { radius: 1.5, name: 'plus h' }), 17, 24.5);
  place(f, rect(3, 18, '#ffffff', { radius: 1.5, name: 'plus v' }), 24.5, 17);
  return f;
}

/** kbd-плашка горячей клавиши. */
function kbd(label, C) {
  const f = box('Kbd / ' + label, {
    layout: 'HORIZONTAL', pad: [2, 7, 2, 7], radius: 6,
    fill: C.panelAlt, stroke: C.borderStrong, center2: true,
  });
  put(f, txt(label, { size: 12, weight: 600, color: C.text }));
  return f;
}

/** Поле ввода (input) с плейсхолдером/значением. */
function inputBox(w, h, value, C, opts) {
  const o = opts || {};
  const f = box('Input' + (o.name ? ' / ' + o.name : ''), {
    w, h, fill: C.panel, radius: 8, stroke: o.error ? C.danger : C.borderStrong, clip: true,
  });
  place(f, txt(value, {
    size: 14, color: o.muted ? C.textMuted : C.text, name: 'value',
  }), 12, Math.max(2, Math.round((h - 18) / 2) - 1));
  return f;
}

/** Селект тулбара («Статус: все»). */
function selectBox(w, label, C) {
  const f = box('Select / ' + label, { w, h: 32, fill: C.panel, radius: 8, stroke: C.borderStrong, clip: true });
  place(f, txt(label, { size: 13, color: C.text }), 10, 8);
  // стрелка-шеврон
  const c1 = rect(7, 1.6, C.textMuted, { rotation: 45, name: 'chevron 1' });
  const c2 = rect(7, 1.6, C.textMuted, { rotation: -45, name: 'chevron 2' });
  place(f, c1, w - 20, 13);
  place(f, c2, w - 15, 13);
  return f;
}

/**
 * Триггер пикера даты-времени (DateTimePicker.tsx): поле «Дедлайн»
 * теперь селект-стиль — иконка календаря + значение + шеврон вниз
 * (замена нативному <input type="datetime-local">, чей системный
 * попап не перекрашивается под темы).
 */
function dtpTrigger(w, h, value, C, opts) {
  const o = opts || {};
  const f = box('DTP trigger' + (o.name ? ' / ' + o.name : ''), {
    w, h, fill: C.panel, radius: 8, stroke: o.open ? C.accent : C.borderStrong, clip: true,
  });
  place(f, calendarIcon(C, { size: 14 }), 12, Math.round((h - 15) / 2));
  place(f, txt(value, {
    size: 13, weight: 500, color: o.muted ? C.textMuted : C.text, name: 'value',
  }), 34, Math.max(2, Math.round((h - 17) / 2)));
  place(f, chevronDown(C, 12), w - 24, Math.round(h / 2) - 5);
  return f;
}

/**
 * Триггер селекта (Select.tsx): значение + шеврон вниз (без ведущей
 * иконки — например, выбор шрифта в настройках).
 */
function selectTrigger(label, w, h, C) {
  const f = box('Select trigger / ' + label, {
    w, h, fill: C.panel, radius: 8, stroke: C.borderStrong, clip: true,
  });
  place(f, txt(label, { size: 13, weight: 500, color: C.text, name: 'value' }), 12, Math.max(2, Math.round((h - 17) / 2)));
  place(f, chevronDown(C, 12), w - 24, Math.round(h / 2) - 5);
  return f;
}

/**
 * Открытая панель пикера даты-времени (DateTimePicker.tsx):
 * слева календарь (шапка месяца, дни недели, сетка 6×7 с выбранным
 * днём и «сегодня», футер «Очистить / Сегодня»), справа за
 * вертикальным разделителем — колонки часов и минут. Карточка как у
 * селектов: panel + border-strong + radius-lg + крупная тень.
 */
function dateTimePanel(C) {
  const W = 372;
  const H = 274; // высота под футер календаря «Очистить/Сегодня» (раньше 262 — футер вылезал за клип)
  const CAL_W = 222;
  const DAY_W = 30;
  const panel = box('DateTimePicker / панель', {
    w: W, h: H, fill: C.panel, radius: 12, stroke: C.borderStrong, shadowLg: C.shadowLg, clip: true,
  });

  // --- зона календаря (слева) ---
  const cal = box('calendar', { w: CAL_W, h: H - 24, fill: null, clip: true });
  place(panel, cal, 12, 12);

  // шапка месяца: ‹ Декабрь 2026 ›
  const nav = (name, dir) => {
    const b = box('nav / ' + name, { w: 24, h: 24, fill: null, radius: 6, clip: true });
    // «<» = «/» сверху + «\» снизу; «>» — зеркально
    place(b, rect(5, 1.5, C.textMuted, { rotation: dir === 'prev' ? -45 : 45, name: 'seg 1' }), dir === 'prev' ? 9 : 10, 6);
    place(b, rect(5, 1.5, C.textMuted, { rotation: dir === 'prev' ? 45 : -45, name: 'seg 2' }), dir === 'prev' ? 9 : 10, 12);
    return b;
  };
  place(cal, nav('prev', 'prev'), 0, 0);
  place(cal, nav('next', 'next'), CAL_W - 24, 0);
  place(cal, txt('Декабрь 2026', { size: 13, weight: 600, name: 'month' }), CAL_W / 2 - 44, 4);

  // дни недели (с понедельника)
  const weekdays = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
  weekdays.forEach((label, i) => {
    place(cal, txt(label, {
      size: 11, weight: 600, color: C.textMuted, center: true, name: 'weekday ' + label,
    }), i * (DAY_W + 2), 30);
    safe(() => { cal.children[cal.children.length - 1].resize(DAY_W, 14); });
  });

  // сетка дней: декабрь 2026 (1-е — вторник), выбрано 12-е,
  // «сегодня» — 8-е (акцентный текст + точка под числом). Дни
  // соседних месяцев (первый столбец сверху и хвосты снизу) — muted
  const weeks = [
    ['30', '1', '2', '3', '4', '5', '6'],
    ['7', '8', '9', '10', '11', '12', '13'],
    ['14', '15', '16', '17', '18', '19', '20'],
    ['21', '22', '23', '24', '25', '26', '27'],
    ['28', '29', '30', '31', '1', '2', '3'],
    ['4', '5', '6', '7', '8', '9', '10'],
  ];
  const isOutside = (w, d) => (w === 0 && d === 0) || (w === 4 && d >= 4) || w === 5;
  weeks.forEach((week, w) => {
    week.forEach((day, d) => {
      const selected = w === 1 && d === 5;      // 12 декабря
      const today = w === 1 && d === 1;          // 8 декабря
      const cell = box('day / ' + day, {
        w: DAY_W, h: 26, radius: 6,
        fill: selected ? C.accent : null, clip: true,
      });
      place(cell, txt(day, {
        size: 12.5, weight: selected ? 600 : (today ? 700 : 500),
        color: selected ? C.onAccent : (today ? C.accentStrong : (isOutside(w, d) ? C.textMuted : C.text)),
        name: 'day label',
      }), (DAY_W - day.length * 7.2) / 2, 5.5);
      if (today) place(cell, ellipse(3, 3, C.accentStrong, { name: 'today dot' }), DAY_W / 2 - 1.5, 21);
      place(cal, cell, d * (DAY_W + 2), 48 + w * 28);
    });
  });

  // футер календаря: «Очистить» / «Сегодня» над тонкой линией
  place(cal, rect(CAL_W, 1, C.border, { name: 'foot divider' }), 0, 224);
  place(cal, txt('Очистить', { size: 12, weight: 600, color: C.textMuted }), 2, 232);
  place(cal, txt('Сегодня', { size: 12, weight: 600, color: C.accentStrong }), CAL_W - 54, 232);

  // --- зона времени (справа, за вертикальным разделителем) ---
  const timeX = 12 + CAL_W + 14;
  place(panel, rect(1, H - 24, C.border, { name: 'time divider' }), timeX - 7, 12);
  const timeCol = (label, items, selIdx, x) => {
    place(panel, txt(label, {
      size: 11, weight: 600, color: C.textMuted, center: true, name: 'label / ' + label,
    }), x, 14);
    safe(() => { panel.children[panel.children.length - 1].resize(40, 14); });
    items.forEach((item, i) => {
      const selected = i === selIdx;
      const cell = box('time / ' + item, {
        w: 40, h: 26, radius: 6,
        fill: selected ? C.accent : null, clip: true,
      });
      place(cell, txt(item, {
        size: 12.5, weight: selected ? 600 : 500,
        color: selected ? C.onAccent : C.text,
        name: 'time label',
      }), (40 - item.length * 7.2) / 2, 5.5);
      place(panel, cell, x, 34 + i * 28);
    });
  };
  timeCol('Час', ['11', '12', '13', '14', '15', '16', '17'], 3, timeX);
  timeCol('Мин', ['57', '58', '59', '00', '01', '02', '03'], 3, timeX + 48);
  return panel;
}

/** Переключатель. */
function switchToggle(C, on) {
  const f = box('Switch / ' + (on ? 'on' : 'off'), {
    w: 40, h: 22, fill: on ? C.accent : C.borderStrong, radius: 999, clip: true,
  });
  place(f, ellipse(16, 16, '#ffffff', { name: 'thumb' }), on ? 21 : 3, 3);
  return f;
}

/** Иконка поиска (лупа из окружности и штриха). */
function searchIcon(C) {
  const g = box('icon / search', { w: 18, h: 18, fill: null });
  place(g, ellipse(11, 11, null, { stroke: C.textMuted, strokeWeight: 1.6, name: 'ring' }), 1, 1);
  place(g, rect(6, 1.6, C.textMuted, { rotation: 45, name: 'handle' }), 11, 11.5);
  return g;
}

/** Крестик закрытия. */
function closeIcon(C) {
  const g = box('icon / close', { w: 12, h: 12, fill: null });
  place(g, rect(11, 1.8, C.textMuted, { rotation: 45 }), 0.5, 5);
  place(g, rect(11, 1.8, C.textMuted, { rotation: -45 }), 0.5, 5);
  return g;
}

/** Галочка (для активной карточки темы). */
function checkIcon(color) {
  const g = box('icon / check', { w: 14, h: 12, fill: null });
  place(g, rect(8, 2, color, { rotation: 45 }), 0, 5.5);
  place(g, rect(5, 2, color, { rotation: -45 }), 5.5, 4);
  return g;
}

/** Иконка календаря (ведущая иконка триггера «Дедлайн»). */
function calendarIcon(C, opts) {
  const o = opts || {};
  const s = o.size || 14;
  const g = box('icon / calendar', { w: s + 1, h: s + 1, fill: null });
  // корпус с волосяной рамкой + линия под шапкой + две «ушка» сверху
  place(g, rect(s, s - 2, null, { stroke: C.textMuted, strokeWeight: 1.2, radius: 2.5, name: 'body' }), 0.5, 3);
  place(g, rect(s, 1.2, C.textMuted, { name: 'header line' }), 0.5, 6);
  place(g, rect(1.2, 4, C.textMuted, { name: 'post 1' }), 3, 0);
  place(g, rect(1.2, 4, C.textMuted, { name: 'post 2' }), s - 4.2, 0);
  return g;
}

/** Шеврон вниз (раскрывающийся триггер); size — полная ширина «V». */
function chevronDown(C, size) {
  const s = size || 12;
  const seg = Math.round(s * 0.58);
  const g = box('icon / chevron-down', { w: s, h: Math.round(s / 2) + 2, fill: null });
  place(g, rect(seg, 1.6, C.textMuted, { rotation: 45, name: 'half 1' }), 0, Math.round(s / 4));
  place(g, rect(seg, 1.6, C.textMuted, { rotation: -45, name: 'half 2' }), s - seg, Math.round(s / 4));
  return g;
}

/** Меню столбца «⋮» (board-col__menu-btn, 24×24). */
function dotsMenuIcon(C) {
  const g = box('icon / more-vertical', { w: 24, h: 24, fill: null });
  place(g, ellipse(3, 3, C.textMuted, { name: 'dot 1' }), 10.5, 6.5);
  place(g, ellipse(3, 3, C.textMuted, { name: 'dot 2' }), 10.5, 10.5);
  place(g, ellipse(3, 3, C.textMuted, { name: 'dot 3' }), 10.5, 14.5);
  return g;
}

/** Грип перетаскивания столбца (board-col__handle, 6 точек). */
function gripIcon(C) {
  const g = box('icon / grip', { w: 10, h: 14, fill: null });
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 2; c++) {
      place(g, ellipse(2, 2, C.textMuted, { name: 'dot ' + r + c }), c * 6, r * 5 + 1);
    }
  }
  return g;
}

/** Шеврон влево — сворачивание сайдбара (v1.22.0, IconChevronLeft). */
function chevronLeftIcon(C, s) {
  const d = s || 16;
  const g = box('icon / chevron-left', { w: d, h: d, fill: null, clip: true });
  // верхняя ветвь «⁄» и нижняя «\», сходятся у левого края
  place(g, rect(Math.round(d * 0.31), 1.6, C.textMuted, { rotation: -45, name: 'half 1' }), d * 0.3, d * 0.24);
  place(g, rect(Math.round(d * 0.31), 1.6, C.textMuted, { rotation: 45, name: 'half 2' }), d * 0.3, d * 0.5);
  return g;
}

/** Коробка архива — пункт «Архив» сайдбара (v1.22.0, IconArchive). */
function archiveIcon(C, s) {
  const d = s || 16;
  const g = box('icon / archive', { w: d, h: d, fill: null, clip: true });
  // крышка: плоский прямоугольник со скруглением
  place(g, rect(d * 0.83, d * 0.21, null, {
    stroke: C.textMuted, strokeWeight: 1.4, radius: d * 0.06, name: 'lid',
  }), d * 0.08, d * 0.12);
  // корпус: скруглённый прямоугольник ниже крышки
  place(g, rect(d * 0.67, d * 0.46, null, {
    stroke: C.textMuted, strokeWeight: 1.4, radius: d * 0.1, name: 'body',
  }), d * 0.17, d * 0.34);
  // ручка: короткий штрих по центру корпуса
  place(g, rect(d * 0.17, 1.5, C.textMuted, { radius: 0.75, name: 'handle' }), d * 0.42, d * 0.5);
  return g;
}

/** Шестерёнка — настройки в сайдбаре (v1.22.0, IconSettings). */
function gearIcon(C, s) {
  const d = s || 16;
  const g = box('icon / gear', { w: d, h: d, fill: null, clip: true });
  // зубцы по кругу (как лучи солнца) + кольцо + ступица
  for (let i = 0; i < 8; i++) {
    const rad = (i * 45 * Math.PI) / 180;
    place(g, rect(d * 0.24, 1.6, C.text, { rotation: i * 45, name: 'tooth ' + i }),
      d / 2 + Math.sin(rad) * d * 0.44 - 2, d / 2 - Math.cos(rad) * d * 0.44 - 0.8);
  }
  place(g, ellipse(d - 7, d - 7, null, { stroke: C.text, strokeWeight: 1.6, name: 'ring' }), 3.5, 3.5);
  place(g, ellipse(2.5, 2.5, C.text, { name: 'hub' }), d / 2 - 1.25, d / 2 - 1.25);
  return g;
}

/** Солнце (карточка «Светлая»). */
function sunIcon(C, s) {
  const d = s || 16;
  const g = box('icon / sun', { w: d, h: d, fill: null });
  const core = Math.round(d * 0.5);
  place(g, ellipse(core, core, null, { stroke: C.accent, strokeWeight: 1.6, name: 'core' }), (d - core) / 2, (d - core) / 2);
  // восемь лучей по кругу
  for (let i = 0; i < 8; i++) {
    const ray = rect(d * 0.28, 1.5, C.accent, { rotation: i * 45, name: 'ray ' + i });
    const rad = (i * 45 * Math.PI) / 180;
    place(g, ray, d / 2 + Math.sin(rad) * d * 0.42 - 1, d / 2 - Math.cos(rad) * d * 0.42 - 0.75);
  }
  return g;
}

/** Луна-полумесяц (карточка «Тёмная»); bg — цвет подложки карточки). */
function moonIcon(C, s, bg) {
  const d = s || 16;
  const g = box('icon / moon', { w: d, h: d, fill: null, clip: true });
  // полумесяц: окружность + «выкусывающий» круг цвета подложки
  place(g, ellipse(d - 3, d - 3, null, { stroke: C.accent, strokeWeight: 1.6, name: 'moon' }), 1, 1.5);
  place(g, ellipse(d - 4, d - 4, bg === undefined ? C.panelAlt : bg, { name: 'bite' }), d * 0.42, 0.5);
  return g;
}

/** Монитор (карточка «Системная» и заголовок предпросмотра). */
function monitorIcon(C, s) {
  const d = s || 16;
  const g = box('icon / monitor', { w: d, h: d, fill: null });
  place(g, rect(d - 4, d - 8, null, { stroke: C.accent, strokeWeight: 1.6, radius: 2, name: 'screen' }), 2, 1);
  place(g, rect(1.6, d - 8, null, { stroke: C.accent, strokeWeight: 1.6, name: 'stand' }), d / 2 - 0.8, d - 7);
  place(g, rect(6, 1.6, C.accent, { name: 'base' }), d / 2 - 3, d - 1.6);
  return g;
}

/** Палитра (вкладка «Внешний вид»): круг с точками красок. */
function paletteIcon(C, s) {
  const d = s || 15;
  const g = box('icon / palette', { w: d, h: d, fill: null });
  place(g, ellipse(d - 2, d - 2, null, { stroke: C.textMuted, strokeWeight: 1.5, name: 'ring' }), 1, 1);
  const r = d * 0.14;
  place(g, ellipse(r, r, C.textMuted, { name: 'd1' }), d * 0.26, d * 0.3);
  place(g, ellipse(r, r, C.textMuted, { name: 'd2' }), d * 0.56, d * 0.22);
  place(g, ellipse(r, r, C.textMuted, { name: 'd3' }), d * 0.24, d * 0.6);
  return g;
}

/** Колокольчик (вкладка «Уведомления»). */
function bellIcon(C, s) {
  const d = s || 15;
  const g = box('icon / bell', { w: d, h: d + 2, fill: null });
  place(g, rect(d - 6, d - 6, null, { stroke: C.textMuted, strokeWeight: 1.5, radius: 4, name: 'dome' }), 3, 2);
  place(g, rect(1.6, 4, C.textMuted, { rotation: 35, name: 'side l' }), 1, 4);
  place(g, rect(1.6, 4, C.textMuted, { rotation: -35, name: 'side r' }), d - 3.2, 4);
  place(g, rect(3, 1.6, C.textMuted, { name: 'top bar' }), d / 2 - 1.5, 1);
  place(g, ellipse(3, 3, C.textMuted, { name: 'clapper' }), d / 2 - 1.5, d);
  return g;
}

/** Замок (вкладка «Профиль»). */
function lockIcon(C, s) {
  const d = s || 15;
  const g = box('icon / lock', { w: d, h: d, fill: null });
  place(g, rect(d - 8, 6, null, { stroke: C.textMuted, strokeWeight: 1.5, name: 'shackle' }), 4, 1);
  place(g, rect(d - 2, d - 8, null, { stroke: C.textMuted, strokeWeight: 1.5, radius: 2.5, name: 'body' }), 1, 6);
  place(g, ellipse(2, 2, C.textMuted, { name: 'keyhole' }), d / 2 - 1, 9.5);
  return g;
}

/** База данных (вкладка «Резервное копирование»): цилиндр. */
function databaseIcon(C, s) {
  const d = s || 15;
  const g = box('icon / database', { w: d, h: d, fill: null });
  place(g, ellipse(d - 4, 5, null, { stroke: C.textMuted, strokeWeight: 1.4, name: 'top' }), 2, 0.5);
  place(g, rect(d - 4, d - 9, null, { stroke: C.textMuted, strokeWeight: 1.4, name: 'wall' }), 2, 3);
  place(g, ellipse(d - 4, 5, null, { stroke: C.textMuted, strokeWeight: 1.4, name: 'bottom' }), 2, d - 6);
  place(g, rect(d - 4, 1.4, null, { stroke: C.textMuted, strokeWeight: 1.4, name: 'mid line' }), 2, d * 0.52);
  return g;
}

/** Инфо (вкладка «О приложении»). */
function infoIcon(C, s) {
  const d = s || 15;
  const g = box('icon / info', { w: d, h: d, fill: null });
  place(g, ellipse(d - 2, d - 2, null, { stroke: C.textMuted, strokeWeight: 1.5, name: 'ring' }), 1, 1);
  place(g, ellipse(1.8, 1.8, C.textMuted, { name: 'dot' }), d / 2 - 0.9, 3.4);
  place(g, rect(1.8, 4.5, C.textMuted, { radius: 1, name: 'stem' }), d / 2 - 0.9, 6.5);
  return g;
}

/** Клавиатура (секция «Язык и шрифт»). */
function keyboardIcon(C, s) {
  const d = s || 15;
  const g = box('icon / keyboard', { w: d + 2, h: d, fill: null });
  place(g, rect(d, d - 4, null, { stroke: C.textMuted, strokeWeight: 1.4, radius: 2.5, name: 'body' }), 1, 2);
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 4; j++) {
      place(g, ellipse(1.5, 1.5, C.textMuted, { name: 'key ' + i + j }), 4 + j * 2.8, 5 + i * 2.6);
    }
  }
  return g;
}

/** Копирование (кнопка «копия» на карточке профиля, IconCopy). */
function copyIcon(C, s) {
  const d = s || 13;
  const g = box('icon / copy', { w: d + 2, h: d + 2, fill: null });
  place(g, rect(d - 1, d - 1, null, { stroke: C.textMuted, strokeWeight: 1.4, radius: 2, name: 'back' }), 3, 3);
  place(g, rect(d - 1, d - 1, null, { stroke: C.textMuted, strokeWeight: 1.4, radius: 2, name: 'front' }), 0.5, 0.5);
  return g;
}

/**
 * Стрелка-возврат — сброс слота на «Авто» (v1.22.0, IconRotateCcw):
 * дуга-кольцо + Г-образный «уголок» у начала дуги (упрощённо).
 */
function rotateCcwIcon(C, s) {
  const d = s || 14;
  const g = box('icon / rotate-ccw', { w: d, h: d, fill: null, clip: true });
  place(g, ellipse(d - 3, d - 3, null, { stroke: C.textMuted, strokeWeight: 1.5, name: 'arc' }), 1.5, 1.5);
  place(g, rect(1.5, d * 0.36, C.textMuted, { name: 'bracket v' }), 0.6, 0.6);
  place(g, rect(d * 0.36, 1.5, C.textMuted, { name: 'bracket h' }), 0.6, 0.6 + d * 0.36 - 1.5);
  return g;
}

/**
 * Слайдер (input.range): тонкий трек 4px + круглый бегунок акцента
 * с рамкой панели (v1.19.0, редактор тем и предпросмотр).
 * w — ширина, t — положение бегунка 0..1.
 */
function rangeSlider(C, w, t) {
  const g = box('range', { w, h: 14, fill: null });
  place(g, rect(w, 4, C.borderStrong, { radius: 999, name: 'track' }), 0, 5);
  const th = ellipse(14, 14, C.accent, { stroke: C.panel, strokeWeight: 2, name: 'thumb' });
  place(g, th, Math.max(0, Math.min(w - 14, t * (w - 14))), 0);
  return g;
}

// ------------------------------------------------------------
// Крупные блоки
// ------------------------------------------------------------

/** Кастомный title bar (frameless-окно). o.profileChip — {name, initials, color}. */
function titleBar(C, width, opts) {
  const o = opts || {};
  const f = box('TitleBar', {
    w: width, h: 40, fill: C.titlebar, clip: true, name: 'TitleBar',
  });
  // логотип: два квадратика (изумруд + янтарь), имитация градиента
  const logo = box('logo', { w: 12, h: 12, fill: null, name: 'logo' });
  place(logo, rect(7, 12, C.accent, { radius: 4, name: 'a' }), 0, 0);
  place(logo, rect(7, 12, C.warn, { radius: 4, name: 'b' }), 5, 0);
  place(f, logo, 14, 14);
  place(f, txt('Task Manager', { size: 13, weight: 600, ls: 0.2 }), 34, 12);
  place(f, chip('BROWSER', C, null, C.textMuted, { size: 11, pad: [1, 8, 1, 8], stroke: C.borderStrong }), 170, 11);

  // чип профиля (аватар + имя) перед кнопками окна — как в TitleBar.tsx
  if (o.profileChip) {
    const pc = o.profileChip;
    const chipW = 4 + 28 + 8 + pc.name.length * 7.2 + 12;
    const prof = box('profile chip', {
      layout: 'HORIZONTAL', gap: 8, pad: [3, 10, 3, 4], radius: 999,
      fill: null, center2: true, clip: true,
    });
    const avatar = box('avatar', { w: 28, h: 28, radius: 999, fill: pc.color, clip: true, name: 'avatar' });
    place(avatar, txt(pc.initials, { size: 11, weight: 700, color: '#ffffff', center: true }), 28 / 2 - pc.initials.length * 3.2, 8);
    put(prof, avatar);
    put(prof, txt(pc.name, { size: 13, weight: 600 }));
    place(f, prof, width - 124 - 12 - chipW, 5);
  }

  // кнопки управления окном: свернуть / развернуть / закрыть
  const btnMin = box('win / minimize', { w: 40, h: 30, fill: null, radius: 6 });
  place(btnMin, rect(10, 1.6, C.textMuted), 15, 14);
  const btnMax = box('win / maximize', { w: 40, h: 30, fill: null, radius: 6 });
  place(btnMax, rect(10, 10, null, { stroke: C.textMuted, strokeWeight: 1.4, name: 'square' }), 15, 10);
  const btnClose = box('win / close', { w: 40, h: 30, fill: null, radius: 6 });
  place(btnClose, closeIcon(C), 14, 9);
  place(f, btnClose, width - 44, 5);
  place(f, btnMax, width - 84, 5);
  place(f, btnMin, width - 124, 5);

  place(f, rect(width, 1, C.border, { name: 'border bottom' }), 0, 39);
  if (o.dim) safe(() => { f.opacity = 0.6; });
  return f;
}

/** Панель поиска и фильтров. */
function toolbar(C, width) {
  const f = box('Toolbar', { w: width, h: 84, fill: null });

  // строка 1: поиск + счётчик + кнопка создания
  const search = box('Search', { w: 420, h: 38, fill: C.panel, radius: 10, stroke: C.borderStrong, clip: true });
  place(search, searchIcon(C), 12, 10);
  place(search, txt('Поиск по названию, описанию, тегам…', { size: 14, color: C.textMuted }), 38, 10);
  place(f, search, 0, 0);
  place(f, txt('Всего: 4   ·   Просрочено: 1', { size: 13, color: C.textMuted }), 444, 11);
  place(f, button('+  Новая задача', C, 'primary'), width - 158, 3);

  // строка 2: фильтры
  let x = 0;
  const filters = [
    ['Статус: все', 118],
    ['Приоритет: все', 148],
    ['Тег: все', 96],
    ['Дата: все', 104],
  ];
  for (const [label, w] of filters) {
    place(f, selectBox(w, label, C), x, 52);
    x += w + 8;
  }
  place(f, button('Сбросить фильтры', C, 'ghost'), x + 4, 52);
  return f;
}

/**
 * Сайдбар приложения (v1.22.0, AppSidebar.tsx): слева от рабочей
 * области, под шапкой. Кнопка сворачивания (шеврон-влево, прижата
 * вправо), пункт «Архив» с бейджем числа задач (переехал из тулбара
 * поиска) и прижатый к низу блок профиля: аватар с инициалами
 * (тинт-пара тега teal), имя и квадратная кнопка настроек.
 */
function appSidebar(C, height) {
  const W = 232;                    // .app-sidebar
  const PAD_X = 6;                  // var(--space-3)
  const PAD_Y = 8;                  // var(--space-4)
  const innerW = W - PAD_X * 2;     // 220
  const f = box('AppSidebar', { w: W, h: height, fill: C.panel, clip: true });
  place(f, rect(1, height, C.border, { name: 'border right' }), W - 1, 0);

  // строка сворачивания (sidebar-toggle, 30px): иконка прижата вправо
  const toggle = box('sidebar-toggle', { w: innerW, h: 30, fill: null, clip: true });
  place(toggle, chevronLeftIcon(C, 16), innerW - 10 - 16, 7);
  place(f, toggle, PAD_X, PAD_Y);

  // пункт «Архив» (sidebar-item): коробка + подпись + бейдж-пилюля
  // счётчика архивных задач (accent + accent-contrast = onAccent)
  const item = box('sidebar-item / Архив', {
    layout: 'HORIZONTAL', gap: 8, pad: [8, 10, 8, 10], w: innerW, h: 32,
    radius: 8, fill: null, center2: true, clip: true,
  });
  put(item, archiveIcon(C, 16));
  put(item, txt('Архив', { size: 13, weight: 600, color: C.textMuted }), { grow: true });
  const badge = box('sidebar-item__badge', {
    layout: 'HORIZONTAL', w: 20, h: 18, radius: 999, fill: C.accent,
    center: true, center2: true, clip: true,
  });
  put(badge, txt('3', { size: 11, weight: 700, color: C.onAccent }));
  put(item, badge);
  place(f, item, PAD_X, PAD_Y + 34);

  // низ (flex-прижат к низу): разделитель + профиль + настройки
  const footY = height - PAD_Y - 34;
  place(f, rect(innerW, 1, C.border, { name: 'foot divider' }), PAD_X, footY - 7);
  const foot = box('sidebar-foot', { layout: 'HORIZONTAL', gap: 6, w: innerW, h: 34, fill: null, clip: true });
  place(f, foot, PAD_X, footY);
  const profile = box('sidebar-profile', {
    layout: 'HORIZONTAL', gap: 8, fill: null, center2: true, clip: true,
  });
  const avatar = box('avatar', { w: 28, h: 28, radius: 999, fill: C.tags.teal.bg, clip: true });
  place(avatar, txt('ТТ', { size: 11, weight: 700, color: C.tags.teal.fg, center: true }), 28 / 2 - 6.4, 8);
  put(profile, avatar);
  put(profile, txt('Тест Тестов', { size: 13, weight: 600, color: C.text }), { grow: true });
  put(foot, profile, { grow: true });
  const gear = box('sidebar-gear', { w: 34, h: 34, fill: C.panel, radius: 8, stroke: C.borderStrong, clip: true });
  place(gear, gearIcon(C, 16), 9, 9);
  put(foot, gear);
  return f;
}

/**
 * Карточка задачи (absolute-раскладка внутри). o.w — ширина карточки
 * (по умолчанию CARD_W; сайдбарные доски v1.22.0 передают уже́).
 */
function taskCard(C, task, opts) {
  const o = opts || {};
  const w = o.w || CARD_W;
  const hasDesc = !!task.desc;
  const h = task.compact ? 78 : (hasDesc ? 122 : 96);
  const stripeColor = task.prio === 'high' ? C.danger : (task.prio === 'medium' ? C.warn : STATUS_TODO);
  const f = box('TaskCard / ' + task.title, {
    w, h, fill: C.panel, radius: 10, stroke: C.border, shadow: C.shadow, clip: true,
  });
  place(f, rect(3, h, stripeColor, { name: 'priority stripe' }), 0, 0);

  // верхняя строка: чип приоритета + статусная метка
  const chipColors = task.prio === 'high'
    ? [C.dangerSoft, C.danger]
    : task.prio === 'medium' ? [C.warnSoft, C.warn] : [C.chipLowBg, C.textMuted];
  place(f, chip(task.prio === 'high' ? 'Высокий' : task.prio === 'medium' ? 'Средний' : 'Низкий', C, chipColors[0], chipColors[1]), 15, 12);
  if (task.overdue) {
    place(f, txt('Просрочено', { size: 11, weight: 700, color: C.danger, upper: true, ls: 0.4 }), w - 105, 14);
  } else if (task.done) {
    place(f, txt('Готово', { size: 11, weight: 700, color: C.accent, upper: true, ls: 0.4 }), w - 72, 14);
  }

  place(f, txt(task.title, { size: 14, weight: 700, lh: 18 }), 15, 34);
  if (hasDesc) {
    const d = txt(task.desc, { size: 12, color: C.textMuted, lh: 17, name: 'desc' });
    place(f, d, 15, 55);
    safe(() => { d.textAutoResize = 'HEIGHT'; setW(d, w - 30); });
  }

  // мета: дедлайн + теги (чипы тегов v1.22.0 — без «#»)
  const metaY = h - 26;
  let mx = 15;
  if (task.deadline) {
    const dl = txt(task.deadline, {
      size: 12, weight: 600, color: task.overdue ? C.danger : C.textMuted,
    });
    place(f, dl, mx, metaY);
    mx += task.deadline.length * 6.6 + 12;
  }
  for (const tag of (task.tags || [])) {
    const useColor = task.tagColors && C.tags && task.tagColors[tag];
    const chipNode = useColor
      ? tagChip(tag, C, task.tagColors[tag])
      : chip(tag, C, C.accentSoft, C.accentStrong, { size: 11, pad: [1, 8, 1, 8], upper: false });
    place(f, chipNode, mx, metaY - 2);
    mx += tag.length * 7 + (useColor ? 38 : 26);
  }
  return f;
}

/**
 * Колонка канбана. o.colors = { dot, strip } — цвет столбца из палитры
 * --col-*; o.w — ширина (v1.22.0: у сайдбарных досок колонки уже́).
 */
function column(C, status, count, tasks, opts) {
  const o = opts || {};
  const w = o.w || COL_W;
  const titles = { todo: 'To Do', progress: 'In Progress', done: 'Done' };
  const dotColor = o.colors
    ? o.colors.dot
    : (status === 'todo' ? (C.statusTodo || STATUS_TODO) : (status === 'progress' ? C.warn : C.accent));

  const col = box('Column / ' + titles[status], {
    layout: 'VERTICAL', w, h: COL_H,
    fill: C.panelAlt, radius: 12, stroke: C.border, clip: true,
  });

  // цветная полоска на верхнем краю столбца — v1.18.1: в приложении
  // это ::before-псевдоэлемент с клипом по собственному border-radius
  // (3px внутри скругления). В макете — тонкий скруглённый
  // прямоугольник ~5px с отступом 2px от краёв; цвет — палитра
  // столбца (--strip-color = цвету точки в заголовке)
  const stripColor = o.colors ? o.colors.strip : dotColor;
  const stripWrap = box('color strip / v1.18.1', { h: 7, fill: null, clip: true });
  put(col, stripWrap, { stretch: true });
  place(stripWrap, rect(w - 4, 5, stripColor, { radius: 3, name: 'strip' }), 2, 1);

  // шапка колонки (absolute внутри): грип + точка + заголовок +
  // счётчик + меню «⋮» (v1.18.x: единое меню столбца)
  const head = box('head', { h: 42, fill: null, clip: true });
  put(col, head, { stretch: true });
  place(head, gripIcon(C), 11, 14);
  place(head, ellipse(9, 9, dotColor, { name: 'dot' }), 31, 12);
  place(head, txt(titles[status], { size: 13, weight: 700, upper: true, ls: 0.3 }), 47, 14);
  place(head, chip(String(count), C, null, C.textMuted, { size: 12, pad: [1, 7, 1, 7], stroke: C.borderStrong }), w - 74, 12);
  place(head, dotsMenuIcon(C), w - 38, 9);
  place(head, rect(w, 1, C.border, { name: 'divider' }), 0, 41);

  // список карточек (вертикальный auto-layout)
  const list = box('list', { layout: 'VERTICAL', gap: 10, pad: [10, 10, 10, 10], fill: null });
  put(col, list, { stretch: true, grow: true });

  for (const task of tasks) {
    put(list, taskCard(C, task, { w: w - 20 }), { stretch: true });
  }
  if (!tasks.length) {
    // w фиксируем явно: иначе setH оставляет ширину 100 и растяжка
    // пустого бокса в списке считается от неё (текст вылезал за бокс)
    const empty = box('empty state', { w: w - 20, h: 64, fill: null, radius: 10, stroke: C.borderStrong, dash: [6, 4], clip: true });
    place(empty, txt('Перетащите задачу сюда', { size: 13, color: C.textMuted, center: true }), 0, 25);
    safe(() => { empty.children[0].resize(w - 20, 16); });
    put(list, empty, { stretch: true });
  }
  if (o.dim) safe(() => { col.opacity = 0.55; });
  return col;
}

/**
 * Сборка доски (title bar + [сайдбар] + тулбар + 3 колонки).
 * o.fab — плавающая кнопка; o.profileChip — чип профиля в шапке;
 * o.colColors — { todo, progress, done } → { dot, strip } из палитры столбцов;
 * o.sidebar (v1.22.0) — сайдбар приложения слева от рабочей области:
 * контент сдвигается на 232+8px, ширина колонок пересчитывается;
 * o.h — высота кадра (по умолчанию SCREEN_H; выше — для экранов,
 * чей модал перерос 900px, например редактор темы);
 * o.deadlineToast (v1.22.0) — info-тост о дедлайне в правом нижнем
 * углу: база следует теме (panel + text + border, не тёмный фикс).
 */
function boardScreen(C, name, opts) {
  const o = opts || {};
  const H = o.h || SCREEN_H;
  const f = box(name, { w: SCREEN_W, h: H, fill: C.bg, clip: true, name });
  place(f, titleBar(C, SCREEN_W, { dim: o.dim, profileChip: o.profileChip }), 0, 0);

  // v1.22.0: сайдбар под шапкой, слева от тулбара/доски
  // (.app-workspace внутри body); колонки сужаются под него
  let contentX = PAGE_PAD;
  let contentW = SCREEN_W - PAGE_PAD * 2;
  let colW = COL_W;
  if (o.sidebar) {
    place(f, appSidebar(C, H - 40), 0, 40);
    contentX = SIDEBAR_W + SIDEBAR_GAP;
    contentW = SCREEN_W - contentX - PAGE_PAD;
    colW = Math.floor((contentW - COL_GAP * 2) / 3);
  }

  const inner = box('board page', { w: contentW, h: H - 40, fill: null });
  place(f, inner, contentX, 40);
  place(inner, toolbar(C, contentW), 0, 0);

  const board = box('Board', { w: contentW, fill: null });
  place(inner, board, 0, 100);
  const tasks = o.tasks || TASKS;
  const colOpts = (key) => ({
    dim: o.dim, w: colW,
    colors: o.colColors ? { dot: o.colColors[key], strip: o.colColors[key] } : null,
  });
  place(board, column(C, 'todo', tasks.todo.length, tasks.todo, colOpts('todo')), 0, 0);
  place(board, column(C, 'progress', tasks.progress.length, tasks.progress, colOpts('progress')), colW + COL_GAP, 0);
  place(board, column(C, 'done', tasks.done.length, tasks.done, colOpts('done')), (colW + COL_GAP) * 2, 0);

  // плавающая кнопка создания задачи (правый нижний угол, 24px от края)
  if (o.fab) place(f, fab(C), SCREEN_W - 24 - 52, H - 24 - 52);

  // v1.22.0: info-тост о дедлайне (useDeadlineToast) — следует теме
  if (o.deadlineToast) {
    const msg = 'Скоро дедлайн: «Сверстать окно настроек»';
    const toast = box('toast / info / deadline', {
      layout: 'HORIZONTAL', pad: [10, 16, 10, 16], radius: 10,
      fill: C.panel, stroke: C.border, shadowLg: C.shadowLg, center2: true, clip: true,
    });
    put(toast, txt(msg, { size: 13, weight: 600, color: C.text }));
    place(f, toast, SCREEN_W - 18 - Math.round(msg.length * 7.2) - 32, H - 18 - 38);
  }
  return f;
}

/**
 * Экраны доски в цветовых профилях (graphite/forest/ocean): та же
 * композиция, что у базовых Board Light/Dark, плюс маркеры цвета
 * столбцов (полоска v1.18.1 + точка), тонированные чипы тегов и FAB.
 * v1.22.0: сайдбар приложения слева; чип профиля переехал из шапки
 * в сайдбар (TitleBar.tsx), поэтому в titleBar он больше не передаётся.
 */
function profileBoardScreen(C, label) {
  return boardScreen(C, 'Board / ' + label + ' — профиль', {
    colColors: { todo: C.col.slate, progress: C.col.amber, done: C.col.emerald },
    tasks: PROFILE_TASKS,
    fab: true,
    sidebar: true,
  });
}

// ------------------------------------------------------------
// Экран 6: модалка «Новая задача» (light)
// ------------------------------------------------------------
function createTaskModalScreen() {
  const C = LIGHT;
  // задний план: доска в светлой теме без карточек (затемнённая)
  const f = boardScreen(LIGHT, 'Modal / Новая задача (light)', {
    dim: true, tasks: { todo: [], progress: [], done: [] },
  });

  // затемнение
  place(f, rect(SCREEN_W, SCREEN_H, C.overlay, { name: 'overlay' }), 0, 0);

  // модальное окно
  const modal = box('Modal / Новая задача', {
    layout: 'VERTICAL', w: MODAL_W, fill: C.panel, radius: 16,
    stroke: C.border, shadowLg: C.shadowLg, clip: true,
  });
  place(f, modal, (SCREEN_W - MODAL_W) / 2, 96);

  // шапка
  const head = box('head', { h: 50, fill: null, clip: true });
  put(modal, head, { stretch: true });
  place(head, txt('Новая задача', { size: 16, weight: 700 }), 18, 16);
  const closeBtn = box('close', { w: 30, h: 30, fill: null, radius: 8 });
  place(closeBtn, closeIcon(C), 9, 9);
  place(head, closeBtn, MODAL_W - 44, 10);
  place(head, rect(MODAL_W, 1, C.border, { name: 'divider' }), 0, 49);

  // тело — форма
  const body = box('body / form', { layout: 'VERTICAL', gap: 14, pad: [16, 18, 16, 18], fill: null });
  put(modal, body, { stretch: true });

  // поле «Название» (с ошибкой валидации)
  const f1 = box('field / Название', { layout: 'VERTICAL', gap: 5, fill: null });
  put(body, f1, { stretch: true });
  put(f1, txt('Название', { size: 12, weight: 700, color: C.textMuted, upper: true, ls: 0.4 }), { stretch: true });
  put(f1, inputBox(MODAL_W - 36, 38, '', C, { name: 'title', muted: true, error: true }), { stretch: true });
  put(f1, txt('Укажите название задачи', { size: 12, weight: 600, color: C.danger }), { stretch: true });

  // поле «Описание»: редактор Markdown с вкладками «Редактор | Предпросмотр»
  const f2 = box('field / Описание', { layout: 'VERTICAL', gap: 5, fill: null });
  put(body, f2, { stretch: true });
  const descHead = box('field head / tabs', { layout: 'HORIZONTAL', between: true, center2: true, fill: null });
  put(f2, descHead, { stretch: true });
  put(descHead, txt('Описание', { size: 12, weight: 700, color: C.textMuted, upper: true, ls: 0.4 }));
  const mdTabs = box('segment-tabs / markdown', {
    layout: 'HORIZONTAL', gap: 2, pad: [2, 2, 2, 2], fill: C.panelAlt, radius: 8, clip: true,
  });
  put(descHead, mdTabs);
  const mdTab = (label, active) => {
    const it = box('tab / ' + label, {
      layout: 'HORIZONTAL', pad: [3, 10, 3, 10], radius: 6,
      fill: active ? C.panel : null, center2: true,
    });
    put(it, txt(label, { size: 12, weight: 600, color: active ? C.text : C.textMuted }));
    return it;
  };
  put(mdTabs, mdTab('Редактор', true));
  put(mdTabs, mdTab('Предпросмотр', false));
  put(f2, inputBox(MODAL_W - 36, 70, '**Сводка** по закрытым задачам, метрики скорости…', C, { name: 'desc', muted: true }), { stretch: true });
  put(f2, txt('Поддержка Markdown: **жирный**, *курсив*, `код`, списки', { size: 12, color: C.textMuted }), { stretch: true });

  // строка: приоритет + дедлайн
  const row = box('row', { layout: 'HORIZONTAL', gap: 12, fill: null });
  put(body, row, { stretch: true });

  const f3 = box('field / Приоритет', { layout: 'VERTICAL', gap: 5, fill: null });
  put(row, f3, { grow: true, stretch: true });
  put(f3, txt('Приоритет', { size: 12, weight: 700, color: C.textMuted, upper: true, ls: 0.4 }), { stretch: true });
  const seg = box('segmented / priority', {
    layout: 'HORIZONTAL', gap: 4, pad: [4, 4, 4, 4], fill: C.panelAlt, radius: 10, stroke: C.border,
  });
  put(f3, seg, { stretch: false });
  const segItem = (label, fg, active) => {
    const it = box('opt / ' + label, {
      layout: 'HORIZONTAL', pad: [6, 12, 6, 12], radius: 6,
      fill: active ? C.panel : null, shadow: active ? C.shadow : undefined, center2: true,
    });
    put(it, txt(label, { size: 13, weight: 600, color: active ? fg : C.textMuted }));
    return it;
  };
  put(seg, segItem('Низкий', '#475569', false));
  put(seg, segItem('Средний', C.warn, true));
  put(seg, segItem('Высокий', C.danger, false));

  const f4 = box('field / Дедлайн', { layout: 'VERTICAL', gap: 5, fill: null });
  put(row, f4, { grow: true, stretch: true });
  put(f4, txt('Дедлайн', { size: 12, weight: 700, color: C.textMuted, upper: true, ls: 0.4 }), { stretch: true });
  // v1.21.0: поле «Дедлайн» — кастомный пикер даты-времени:
  // триггер в стиле селекта (иконка календаря + значение + шеврон)
  put(f4, dtpTrigger(240, 38, '12 дек. 2026 г., 14:00', C, { name: 'deadline', open: true }), { stretch: true });

  // теги
  const f5 = box('field / Теги', { layout: 'VERTICAL', gap: 5, fill: null });
  put(body, f5, { stretch: true });
  put(f5, txt('Теги (до 10)', { size: 12, weight: 700, color: C.textMuted, upper: true, ls: 0.4 }), { stretch: true });
  const tags = box('tags editor', {
    layout: 'HORIZONTAL', gap: 6, pad: [8, 8, 8, 8], fill: C.panel, radius: 8,
    stroke: C.borderStrong, wrap: true,
  });
  put(f5, tags, { stretch: true });
  // чипы тегов с цветами (TagChip.tsx: точка + подложка + текст) и × удаления
  put(tags, tagRemovable('работа', C, 'amber'));
  put(tags, tagRemovable('дизайн', C, 'purple'));
  put(tags, txt('Добавить тег…', { size: 13, color: C.textMuted }));

  // футер (auto-layout: элементы выравниваются вправо)
  const foot = box('foot', {
    layout: 'HORIZONTAL', gap: 10, pad: [14, 18, 16, 18], fill: null, end: true,
  });
  put(modal, foot, { stretch: true });
  put(foot, button('Отмена', C, 'secondary'));
  put(foot, button('Создать задачу', C, 'primary'));

  // открытая панель пикера даты-времени — рядом с формой (уровень
  // поля «Дедлайн»): в приложении панель — портал поверх модалки,
  // в статичном макете показана целиком справа от формы
  place(f, dateTimePanel(C), (SCREEN_W - MODAL_W) / 2 + MODAL_W + 24, 330);
  return f;
}

// ------------------------------------------------------------
// Экран 7: модалка «Детали задачи» (dark)
// ------------------------------------------------------------
function detailModalScreen() {
  const C = DARK;
  // задний план: доска в тёмной теме без карточек (затемнённая)
  const f = boardScreen(C, 'Modal / Детали задачи (dark)', {
    dim: true, tasks: { todo: [], progress: [], done: [] },
  });
  place(f, rect(SCREEN_W, SCREEN_H, C.overlay, { name: 'overlay' }), 0, 0);

  const modal = box('Modal / Детали задачи', {
    layout: 'VERTICAL', w: MODAL_W, fill: C.panel, radius: 16,
    stroke: C.border, shadowLg: C.shadowLg, clip: true,
  });
  place(f, modal, (SCREEN_W - MODAL_W) / 2, 120);

  const head = box('head', { h: 50, fill: null, clip: true });
  put(modal, head, { stretch: true });
  place(head, txt('Детали задачи', { size: 16, weight: 700 }), 18, 16);
  const closeBtn = box('close', { w: 30, h: 30, fill: null, radius: 8 });
  place(closeBtn, closeIcon(C), 9, 9);
  place(head, closeBtn, MODAL_W - 44, 10);
  place(head, rect(MODAL_W, 1, C.border, { name: 'divider' }), 0, 49);

  const body = box('body', { layout: 'VERTICAL', gap: 14, pad: [16, 18, 16, 18], fill: null });
  put(modal, body, { stretch: true });
  put(body, txt('Собрать отчёт по спринту', { size: 18, weight: 700, lh: 22 }), { stretch: true });

  // строка «Статус» с чипами-кнопками (метка — flow-ребёнок auto-layout:
  // абсолютные координаты внутри auto-layout в Figma запрещены)
  const rowStatus = box('row / Статус', { layout: 'HORIZONTAL', gap: 10, center2: true, fill: null });
  put(body, rowStatus, { stretch: true });
  put(rowStatus, txt('СТАТУС', { size: 12, weight: 700, color: C.textMuted, ls: 0.4 }));
  const stBtn = (label, active) => {
    const b = box('st / ' + label, {
      layout: 'HORIZONTAL', pad: [5, 12, 5, 12], radius: 8, center2: true,
      fill: active ? C.accentSoft : C.panel, stroke: active ? C.accent : C.borderStrong,
    });
    put(b, txt(label, { size: 13, weight: 600, color: active ? C.accentStrong : C.textMuted }));
    return b;
  };
  put(rowStatus, stBtn('To Do', false));
  put(rowStatus, stBtn('In Progress', true));
  put(rowStatus, stBtn('Done', false));

  // строка «Приоритет»
  const rowPrio = box('row / Приоритет', { layout: 'HORIZONTAL', gap: 10, center2: true, fill: null });
  put(body, rowPrio, { stretch: true });
  put(rowPrio, txt('ПРИОРИТЕТ', { size: 12, weight: 700, color: C.textMuted, ls: 0.4 }));
  put(rowPrio, chip('Средний', C, C.warnSoft, C.warn));

  // строка «Дедлайн»
  const rowDl = box('row / Дедлайн', { layout: 'HORIZONTAL', gap: 10, center2: true, fill: null });
  put(body, rowDl, { stretch: true });
  put(rowDl, txt('ДЕДЛАЙН', { size: 12, weight: 700, color: C.textMuted, ls: 0.4 }));
  put(rowDl, txt('10 дек, 12:00', { size: 13, weight: 600, color: C.danger }));

  // строка «Теги» — цветные чипы с точкой (тонированные, как TagChip.tsx)
  const rowTags = box('row / Теги', { layout: 'HORIZONTAL', gap: 10, center2: true, fill: null });
  put(body, rowTags, { stretch: true });
  put(rowTags, txt('ТЕГИ', { size: 12, weight: 700, color: C.textMuted, ls: 0.4 }));
  put(rowTags, tagChip('дизайн', C, 'purple', { size: 11, pad: [2, 10, 2, 10] }));
  put(rowTags, tagChip('ui', C, 'rose', { size: 11, pad: [2, 10, 2, 10] }));

  // описание
  const desc = box('desc', { layout: 'VERTICAL', pad: [12, 14, 12, 14], fill: C.panelAlt, radius: 10, stroke: C.border });
  put(body, desc, { stretch: true });
  const descText = txt('Сводка по закрытым задачам, метрики скорости команды и план на следующий спринт. Приложить график velocity.', { size: 13, lh: 19, color: C.text });
  put(desc, descText, { stretch: true });
  safe(() => { descText.textAutoResize = 'HEIGHT'; });

  // футер
  const foot = box('foot', { layout: 'HORIZONTAL', gap: 10, pad: [14, 18, 16, 18], fill: null, end: true });
  put(modal, foot, { stretch: true });
  put(foot, button('Удалить', C, 'danger'));
  put(foot, button('Редактировать', C, 'secondary'));
  return f;
}

// ------------------------------------------------------------
// Экран 9: настройки v1.20–v1.22 (dark)
// Переработанный модал: 80vw × 80vh (в макете ~1150px; панель
// «Внешний вид» показана целиком — в приложении она скроллится).
// Слева — сайдбар-вкладки (Внешний вид / Уведомления / Горячие
// клавиши / Профиль / Резервное копирование / О приложении —
// с v1.22.0 вкладок шесть), справа — панель активной
// вкладки: живой предпросмотр компонентов (столбец доски с полоской
// v1.18.1 + карточка, кнопки/поле/тумблер/сегменты/слайдер/дропдаун/
// тост), три карты режима темы (солнце/луна/монитор), шесть карточек
// профилей с кнопкой «копия» (v1.21.0: + Ледник и Песчаник), сетка
// своих тем с мини-макетами и кнопкой «Создать тему», пара
// «язык + шрифт» (шрифты Roboto/Inter/JetBrains Mono/Monaspace Neon
// bundled в приложении с v1.21.0).
// ------------------------------------------------------------
function settingsScreen() {
  const C = DARK;
  // задний план: доска в тёмной теме без карточек (затемнённая)
  const f = boardScreen(C, 'Settings / Настройки (dark)', {
    dim: true, tasks: { todo: [], progress: [], done: [] },
  });
  place(f, rect(SCREEN_W, SCREEN_H, C.overlay, { name: 'overlay' }), 0, 0);

  const W = 1150;
  const modal = box('Modal / Настройки', {
    layout: 'VERTICAL', w: W, fill: C.panel, radius: 16,
    stroke: C.border, shadowLg: C.shadowLg, clip: true,
  });

  // шапка модала
  const head = box('head', { h: 50, fill: null, clip: true });
  put(modal, head, { stretch: true });
  place(head, txt('Настройки', { size: 16, weight: 700 }), 18, 16);
  const closeBtn = box('close', { w: 30, h: 30, fill: null, radius: 8 });
  place(closeBtn, closeIcon(C), 9, 9);
  place(head, closeBtn, W - 44, 10);
  place(head, rect(W, 1, C.border, { name: 'divider' }), 0, 49);

  // тело: сайдбар-вкладки + панель активной вкладки
  const layout = box('settings-layout', { layout: 'HORIZONTAL', fill: null });
  put(modal, layout, { stretch: true });

  // --- сайдбар-вкладки (settings-nav): иконка + подпись ---
  const NAV_W = 210;
  const nav = box('settings-nav', { w: NAV_W, fill: C.panelAlt, clip: true });
  put(layout, nav, { stretch: true });
  place(nav, rect(1, 780, C.border, { name: 'divider' }), NAV_W - 1, 0);
  const tabs = [
    ['Внешний вид', (c) => paletteIcon(c), true],
    ['Уведомления', (c) => bellIcon(c), false],
    ['Горячие клавиши', (c) => keyboardIcon(c), false],
    ['Профиль', (c) => lockIcon(c), false],
    ['Резервное копирование', (c) => databaseIcon(c), false],
    ['О приложении', (c) => infoIcon(c), false],
  ];
  let ty = 16;
  for (const [label, icon, active] of tabs) {
    const item = box('tab / ' + label, {
      w: NAV_W - 16, h: 36, radius: 8, center2: true, clip: true,
      fill: active ? C.accentSoft : null,
    });
    place(item, icon(C), 10, 10);
    place(item, txt(label, { size: 13, weight: 600, color: active ? C.accent : C.textMuted }), 32, 11);
    place(nav, item, 8, ty);
    ty += 40;
  }

  // --- панель активной вкладки «Внешний вид» (settings-pane) ---
  const pane = box('settings-pane / Внешний вид', {
    layout: 'VERTICAL', gap: 10, pad: [14, 20, 14, 20], fill: C.panel,
  });
  put(layout, pane, { grow: true, stretch: true });

  // фабрика секций (settings__section)
  const section = (title, icon, build) => {
    const s = box('section / ' + title, {
      layout: 'VERTICAL', gap: 8, pad: [12, 14, 12, 14],
      fill: C.panel, radius: 12, stroke: C.border, shadow: C.shadow, clip: true,
    });
    put(pane, s, { stretch: true });
    const t = box('section-title', { layout: 'HORIZONTAL', gap: 8, center2: true, fill: null });
    put(s, t, { stretch: true });
    put(t, icon);
    put(t, txt(title, { size: 14, weight: 600 }));
    build(s);
    return s;
  };
  // лейбл поля (field__label)
  const fieldLabel = (parent, label) => {
    put(parent, txt(label, {
      size: 11.5, weight: 700, color: C.textMuted, upper: true, ls: 0.4,
    }), { stretch: true });
  };

  // ============ секция 1: живой предпросмотр компонентов ============
  section('Предпросмотр компонентов', monitorIcon(C, 15), (s) => {
    // сцена на фоне приложения (--bg): слева столбец доски, справа —
    // элементы управления; всё перекрашивается вместе с темой
    const stage = box('pv__stage', {
      layout: 'HORIZONTAL', gap: 14, pad: [12, 12, 12, 12],
      fill: C.bg, radius: 10, stroke: C.border, clip: true,
    });
    put(s, stage, { stretch: true });

    // левая колонка: мини-столбец доски — полоска v1.18.1 + точка +
    // заголовок + счётчик + карточка задачи с чипом приоритета,
    // дедлайном (иконка календаря) и тегом
    const COLW = 236;
    const mini = box('pv__board / board-col', {
      w: COLW, h: 158, fill: C.panelAlt, radius: 12, stroke: C.border, clip: true,
    });
    put(stage, mini);
    place(mini, rect(COLW - 4, 3, C.col.amber, { radius: 1.5, name: 'strip / v1.18.1' }), 2, 2);
    place(mini, ellipse(9, 9, C.col.amber, { name: 'dot' }), 12, 12);
    place(mini, txt('В работе', { size: 12.5, weight: 600 }), 27, 12);
    place(mini, chip('1', C, null, C.textMuted, { size: 11, pad: [1, 7, 1, 7], stroke: C.borderStrong }), COLW - 34, 10);
    const miniCard = box('task-card', {
      layout: 'VERTICAL', gap: 5, pad: [10, 10, 10, 10], w: COLW - 20,
      fill: C.panel, radius: 8, stroke: C.border, shadow: C.shadow, clip: true,
    });
    place(mini, miniCard, 10, 36);
    put(miniCard, chip('Средний', C, C.warnSoft, C.warn, { size: 10 }));
    put(miniCard, txt('Сверстать окно настроек', { size: 13, weight: 700, lh: 16 }));
    put(miniCard, txt('Сайдбар, вкладки и сетка тем', { size: 11, color: C.textMuted, lh: 14 }));
    const meta = box('task-card__meta', { layout: 'HORIZONTAL', gap: 8, center2: true, fill: null });
    put(miniCard, meta, { stretch: true });
    put(meta, calendarIcon(C, { size: 11 }));
    put(meta, txt('12 июня', { size: 11, weight: 600, color: C.textMuted }));
    put(meta, tagChip('дизайн', C, 'amber', { size: 10, pad: [1, 8, 1, 8] }));

    // правая колонка: реальные контролы приложения
    const controls = box('pv__controls', { layout: 'VERTICAL', gap: 6, fill: null });
    put(stage, controls, { grow: true, stretch: true });
    put(controls, txt('Элементы управления', {
      size: 11, weight: 700, color: C.textMuted, upper: true, ls: 0.5,
    }), { stretch: true });
    const rowBtns = box('pv__row / buttons', { layout: 'HORIZONTAL', gap: 8, center2: true, fill: null });
    put(controls, rowBtns, { stretch: true });
    put(rowBtns, button('Отмена', C, 'secondary'));
    put(rowBtns, button('Сохранить', C, 'primary'));
    put(rowBtns, button('Удалить', C, 'danger'));
    put(controls, inputBox(280, 32, 'Сверстать окно настроек', C, { name: 'pv input', muted: true }));
    const rowSwitch = box('pv__row / switch + segmented', { layout: 'HORIZONTAL', gap: 16, center2: true, fill: null });
    put(controls, rowSwitch, { stretch: true });
    put(rowSwitch, switchToggle(C, true));
    const seg = box('segmented / theme', {
      layout: 'HORIZONTAL', gap: 3, pad: [3, 3, 3, 3], fill: C.panelAlt, radius: 8, stroke: C.border,
    });
    put(rowSwitch, seg);
    const segItem = (label, active) => {
      const it = box('segmented__btn / ' + label, {
        layout: 'HORIZONTAL', pad: [4, 10, 4, 10], radius: 6,
        fill: active ? C.panel : null, shadow: active ? C.shadow : undefined, center2: true,
      });
      put(it, txt(label, { size: 12, weight: 600, color: active ? C.text : C.textMuted }));
      return it;
    };
    put(seg, segItem('Светлая', true));
    put(seg, segItem('Тёмная', false));
    // слайдер «Размытие фона» (12 из 30)
    put(controls, rangeSlider(C, 280, 12 / 30));
    // открытый дропдаун (показывает --list-bg) + тост успеха
    const rowMenu = box('pv__row / menu + toast', { layout: 'HORIZONTAL', gap: 12, center2: true, fill: null });
    put(controls, rowMenu, { stretch: true });
    const menu = box('select-menu / pv__menu', {
      layout: 'VERTICAL', gap: 2, pad: [6, 6, 6, 6], w: 200,
      fill: C.panel, radius: 10, stroke: C.borderStrong, shadowLg: C.shadowLg, clip: true,
    });
    put(rowMenu, menu);
    const opt = (label, selected) => {
      const o = box('select-option / ' + label, {
        layout: 'HORIZONTAL', gap: 8, pad: [4, 8, 4, 8], radius: 6,
        fill: selected ? '#3c4758' : null, center2: true, clip: true,
      });
      // иконка часов (ведущая иконка пунктов «Напоминать заранее»)
      const clock = box('icon / clock', { w: 14, h: 14, fill: null });
      place(clock, ellipse(12, 12, null, {
        stroke: selected ? C.text : C.textMuted, strokeWeight: 1.4, name: 'ring',
      }), 1, 1);
      place(clock, rect(1.4, 4, selected ? C.text : C.textMuted, { name: 'hand v' }), 6.3, 3.2);
      place(clock, rect(3.5, 1.4, selected ? C.text : C.textMuted, { name: 'hand h' }), 7, 6.3);
      put(o, clock);
      put(o, txt(label, { size: 12.5, weight: 500, color: C.text }), { grow: true });
      if (selected) put(o, checkIcon(C.text));
      return o;
    };
    put(menu, opt('24 ч', true));
    put(menu, opt('6 ч', false));
    const toast = box('toast / success', {
      layout: 'HORIZONTAL', pad: [8, 14, 8, 14], radius: 10,
      fill: C.accentStrong, shadowLg: C.shadowLg, center2: true,
    });
    put(toast, txt('Задача сохранена', { size: 12, weight: 600, color: C.onAccent }));
    put(rowMenu, toast);
  });

  // ============ секция 2: темы оформления ============
  section('Темы оформления', sunIcon(C, 15), (s) => {
    // --- режим темы: три радио-карточки с иконками ---
    fieldLabel(s, 'Тема оформления');
    const modeRow = box('theme-cards / mode', { layout: 'HORIZONTAL', gap: 10, fill: null });
    put(s, modeRow, { stretch: true });
    const modeCard = (label, icon, active) => {
      const card = box('theme-card / ' + label, {
        layout: 'HORIZONTAL', gap: 8, pad: [11, 10, 11, 10], w: 283, h: 44,
        fill: C.panelAlt, radius: 12, center: true, center2: true,
        stroke: active ? C.accent : C.borderStrong, strokeWeight: 2, clip: true,
      });
      put(card, icon);
      put(card, txt(label, { size: 13, weight: 600 }));
      return card;
    };
    put(modeRow, modeCard('Светлая', sunIcon(C, 16), false));
    put(modeRow, modeCard('Тёмная', moonIcon(C, 16, C.panelAlt), true));
    put(modeRow, modeCard('Системная', monitorIcon(C, 16), false));

    // --- цветовой профиль: шесть карточек в три колонки (v1.21.0 —
    // + «Ледник» и «Песчаник»), у каждой — кнопка «копия» (IconCopy)
    fieldLabel(s, 'Цветовой профиль');
    const profileCard = (label, swatches, active) => {
      const card = box('profile-card / ' + label, {
        layout: 'HORIZONTAL', gap: 8, pad: [8, 10, 8, 10], w: 283, h: 44,
        fill: C.panelAlt, radius: 12, center2: true,
        stroke: active ? C.accent : C.borderStrong, strokeWeight: 2, clip: true,
      });
      const sw = box('profile-card__swatches', { layout: 'HORIZONTAL', gap: 5, fill: null });
      put(card, sw);
      for (const c of swatches) {
        // лёгкий нейтральный контур — кружок виден и на светлом фоне
        put(sw, ellipse(12, 12, c, { name: c, stroke: '#b3b8c0', strokeWeight: 1 }));
      }
      put(card, txt(label, { size: 13, weight: 600 }), { grow: true });
      // кнопка «копия»: клонирует палитру профиля в редактор тем
      const clone = box('icon-btn / clone', {
        w: 24, h: 24, fill: null, radius: 6, stroke: C.borderStrong, clip: true,
      });
      place(clone, copyIcon(C, 12), 5, 5);
      put(card, clone);
      return card;
    };
    const profileRow = (items) => {
      const r = box('profile-cards row', { layout: 'HORIZONTAL', gap: 10, fill: null });
      put(s, r, { stretch: true });
      for (const [label, swatches, active] of items) {
        put(r, profileCard(label, swatches, active));
      }
    };
    profileRow([
      ['Стандарт', [C.accent, C.warn, C.panel, C.textMuted], true],
      ['Графит', PROFILE_SWATCHES.graphite, false],
      ['Лес', PROFILE_SWATCHES.forest, false],
    ]);
    profileRow([
      ['Океан', PROFILE_SWATCHES.ocean, false],
      ['Ледник', PROFILE_SWATCHES.glacier, false],
      ['Песчаник', PROFILE_SWATCHES.sandstone, false],
    ]);
    profileRow([
      ['Розовое золото', PROFILE_SWATCHES.rosegold, false],
    ]);

    // --- свои темы: сетка квадратных карточек (мини-макет из шести
    // цветов темы) + пунктирная карточка «Создать тему» ---
    fieldLabel(s, 'Свои темы');
    const grid = box('ct-grid', { layout: 'HORIZONTAL', gap: 12, fill: null });
    put(s, grid, { stretch: true });
    const ctCard = (theme, active) => {
      const S = 112;
      const cl = theme;
      const card = box('ct-card / ' + cl.name, {
        w: S, h: S, radius: 12, clip: true,
        stroke: active ? C.accent : C.borderStrong, strokeWeight: 2,
      });
      // мини-макет: фон темы → столбец с заголовком и карточками →
      // «модальное окно» со строками списков (ct-card__art и слои)
      place(card, rect(S, S, cl.appBg, { name: 'ct-card__art / appBg' }), 0, 0);
      const colArt = box('ct-card__col', {
        layout: 'VERTICAL', gap: 5, pad: [8, 7, 7, 7], w: 60, h: 86,
        fill: cl.columns, radius: 6, clip: true,
      });
      place(card, colArt, 8, 10);
      put(colArt, rect(46, 6, cl.font, { radius: 2, name: 'ct-card__coltitle' }));
      const taskArt = (short) => {
        const t = box('ct-card__taskcard', {
          layout: 'VERTICAL', gap: 4, pad: [6, 6, 6, 6], fill: cl.cards, radius: 4, clip: true,
        });
        put(t, rect(short ? 20 : 40, 4, cl.font, { radius: 1.5, name: 'ct-card__line' }));
        if (!short) put(t, rect(22, 4, cl.font, { radius: 1.5, name: 'ct-card__line short' }));
        return t;
      };
      put(colArt, taskArt(false), { stretch: true });
      put(colArt, taskArt(true), { stretch: true });
      const modalArt = box('ct-card__modal', {
        layout: 'VERTICAL', gap: 6, pad: [8, 7, 7, 7], w: 34, h: 44,
        fill: cl.modals, radius: 5, clip: true,
      });
      place(card, modalArt, 76, 12);
      put(modalArt, rect(20, 5, cl.lists, { radius: 1.5, name: 'ct-card__row' }));
      put(modalArt, rect(20, 5, cl.lists, { radius: 1.5, name: 'ct-card__row' }));
      put(modalArt, rect(12, 5, cl.lists, { radius: 1.5, name: 'ct-card__row short' }));
      // имя на затемнении у нижнего края (+ галочка активной)
      const scrim = box('ct-card__scrim', { w: S, h: 24, fill: '#0f172a', clip: true });
      safe(() => { scrim.opacity = 0.78; });
      place(card, scrim, 0, S - 24);
      let nx = 8;
      if (active) {
        place(scrim, checkIcon('#ffffff'), nx, 6);
        nx += 20;
      }
      place(scrim, txt(cl.name, { size: 11, weight: 600, color: '#ffffff' }), nx, 5);
      return card;
    };
    put(grid, ctCard(CUSTOM_THEMES_DEMO.night, true));
    put(grid, ctCard(CUSTOM_THEMES_DEMO.mint, false));
    // пунктирная карточка создания темы
    const create = box('ct-card / create', {
      w: 112, h: 112, fill: null, radius: 12, clip: true,
      stroke: C.borderStrong, dash: [6, 4],
      layout: 'VERTICAL', gap: 8, center: true, center2: true,
    });
    const plus = box('icon / plus', { w: 16, h: 16, fill: null });
    place(plus, rect(16, 2.4, C.textMuted, { radius: 1.2, name: 'h' }), 0, 6.8);
    place(plus, rect(2.4, 16, C.textMuted, { radius: 1.2, name: 'v' }), 6.8, 0);
    put(create, plus);
    put(create, txt('Создать тему', { size: 12, weight: 600, color: C.textMuted }));
    put(grid, create);
  });

  // ============ секция 3: язык и шрифт ============
  section('Язык и шрифт', keyboardIcon(C, 15), (s) => {
    const cols = box('settings__two-col', { layout: 'HORIZONTAL', gap: 24, fill: null });
    put(s, cols, { stretch: true });
    // язык: сегмент Русский / English
    const langField = box('field / language', { layout: 'VERTICAL', gap: 6, fill: null });
    put(cols, langField, { grow: true, stretch: true });
    fieldLabel(langField, 'Язык интерфейса');
    const langSeg = box('segmented / language', {
      layout: 'HORIZONTAL', gap: 3, pad: [3, 3, 3, 3], fill: C.panelAlt, radius: 8, stroke: C.border,
    });
    put(langField, langSeg);
    const langItem = (label, active) => {
      const it = box('segmented__btn / ' + label, {
        layout: 'HORIZONTAL', pad: [5, 12, 5, 12], radius: 6,
        fill: active ? C.panel : null, shadow: active ? C.shadow : undefined, center2: true,
      });
      put(it, txt(label, { size: 12.5, weight: 600, color: active ? C.text : C.textMuted }));
      return it;
    };
    put(langSeg, langItem('Русский', true));
    put(langSeg, langItem('English', false));
    // шрифт: селект (в приложении — 7 семейств с превью; Roboto,
    // Inter, JetBrains Mono и Monaspace Neon bundled с v1.21.0)
    const fontField = box('field / font', { layout: 'VERTICAL', gap: 6, fill: null });
    put(cols, fontField, { grow: true, stretch: true });
    fieldLabel(fontField, 'Шрифт интерфейса');
    put(fontField, selectTrigger('Inter', 220, 34, C));
  });

  // модал по центру экрана (высота авто-лейаута; в приложении —
  // 80vw × 80vh, панель вкладки скроллится)
  place(f, modal, (SCREEN_W - W) / 2, 56);
  return f;
}

// ------------------------------------------------------------
// Экран 13: редактор своей темы (light, 480px)
// CustomThemeEditorModal.tsx: имя + шесть строк-цветов (клик
// разворачивает ColorPicker инлайн — показана раскрытая строка
// «Фон приложения» с пресетами-подсказками), «Эффекты столбцов»
// (v1.19.0: слайдеры прозрачности 0–100% и размытия 0–30px) и
// «Градиенты фона» (тумблер + второй цвет + угол 0–360°).
// v1.22.0: + три группы слотов тонкой настройки («Окна», «Кнопки
// и обводки», «Уведомления и шапка») — «Авто»/явные hex с кнопкой
// сброса; модал стал выше — кадр экрана удлиняется под него.
// Пока редактор открыт, драйфт применяется к приложению как живой
// предпросмотр; «Сохранить» пишет тему в библиотеку.
// ------------------------------------------------------------
function customThemeEditorScreen() {
  const C = LIGHT;
  // задний план: затемнённая доска без карточек (редактор открыт
  // поверх настроек; для разнообразия кита — светлый базовый экран)
  const f = boardScreen(C, 'Modal / Редактор темы (light)', {
    dim: true, tasks: { todo: [], progress: [], done: [] },
  });
  const ov = rect(SCREEN_W, SCREEN_H, C.overlay, { name: 'overlay' });
  place(f, ov, 0, 0);

  const W = 480;
  const modal = box('Modal / Редактор темы', {
    layout: 'VERTICAL', w: W, fill: C.panel, radius: 16,
    stroke: C.border, shadowLg: C.shadowLg, clip: true,
  });
  place(f, modal, (SCREEN_W - W) / 2, 60);

  // шапка
  const head = box('head', { h: 50, fill: null, clip: true });
  put(modal, head, { stretch: true });
  place(head, txt('Редактор темы', { size: 16, weight: 700 }), 18, 16);
  const closeBtn = box('close', { w: 30, h: 30, fill: null, radius: 8 });
  place(closeBtn, closeIcon(C), 9, 9);
  place(head, closeBtn, W - 44, 10);
  place(head, rect(W, 1, C.border, { name: 'divider' }), 0, 49);

  // тело — форма редактора (редактируется демо-тема «Ночная»)
  const body = box('body / form', { layout: 'VERTICAL', gap: 10, pad: [14, 18, 14, 18], fill: null });
  put(modal, body, { stretch: true });

  const fieldLabel = (parent, label) => {
    put(parent, txt(label, {
      size: 11.5, weight: 700, color: C.textMuted, upper: true, ls: 0.4,
    }), { stretch: true });
  };

  // --- имя темы ---
  const fName = box('field / Название', { layout: 'VERTICAL', gap: 5, fill: null });
  put(body, fName, { stretch: true });
  fieldLabel(fName, 'Название');
  put(fName, inputBox(W - 36, 32, 'Ночная', C, { name: 'name' }), { stretch: true });

  // --- шесть цветов темы (ct-row: свотч + подпись + hex) ---
  const fColors = box('field / Цвета', { layout: 'VERTICAL', gap: 4, fill: null });
  put(body, fColors, { stretch: true });
  fieldLabel(fColors, 'Цвета');
  const cl = CUSTOM_THEMES_DEMO.night;
  const colorRows = [
    ['Фон приложения', cl.appBg, true],
    ['Столбцы задач', cl.columns, false],
    ['Карточки', cl.cards, false],
    ['Шрифт', cl.font, false],
    ['Модальные окна', cl.modals, false],
    ['Списки', cl.lists, false],
  ];
  for (const [label, hexValue, open] of colorRows) {
    const row = box('ct-row / ' + label, {
      layout: 'HORIZONTAL', gap: 10, pad: [5, 10, 5, 10], h: 30, radius: 6,
      fill: open ? C.accentSoft : C.panelAlt,
      stroke: open ? C.accent : C.border, center2: true, clip: true,
    });
    put(fColors, row, { stretch: true });
    put(row, rect(18, 18, hexValue, {
      radius: 6, name: 'ct-row__dot', stroke: '#b3b3b3', strokeWeight: 1,
    }));
    put(row, txt(label, { size: 12.5, weight: 500 }), { grow: true });
    put(row, txt(hexValue, { size: 11, color: C.textMuted, name: 'ct-row__hex' }));

    // раскрытая строка: инлайн ColorPicker с пресетами-подсказками
    // (COLOR_SUGGESTIONS.appBg из lib/palettes.ts) + кнопка выбора
    if (open) {
      const picker = box('ct-row__picker', {
        layout: 'VERTICAL', gap: 8, pad: [10, 10, 10, 10], fill: C.panel,
        radius: 8, stroke: C.border, shadow: C.shadow, clip: true,
      });
      put(fColors, picker, { stretch: true });
      const presets = box('presets', { layout: 'HORIZONTAL', gap: 6, center2: true, fill: null });
      put(picker, presets, { stretch: true });
      // активный пресет не подсвечен: текущий #1e1b2e — не из подсказок
      for (const p of ['#f1f5f9', '#f2f2f0', '#f7f7f7', '#f2f1ef', '#e2e8f0', '#0f172a', '#181c14', '#27374d']) {
        put(presets, ellipse(16, 16, p, {
          name: 'preset / ' + p, stroke: C.borderStrong, strokeWeight: 1,
        }));
      }
      const apply = button('Выбрать', C, 'primary');
      put(picker, apply);
      safe(() => { apply.counterAxisAlignItems = 'CENTER'; });
    }
  }

  // --- v1.22.0: слоты тонкой настройки (SLOT_GROUPS) ---
  // «Авто»-строка: пунктирный свотч + подпись «Авто» (значение
  // наследуется из базовых цветов); строка с явным hex — обычный
  // свотч; у одной из них — круглая кнопка сброса на «Авто»
  // (IconRotateCcw, как в приложении)
  const slotRow = (parent, label, hexValue, auto, reset) => {
    const row = box('ct-row / ' + label, {
      layout: 'HORIZONTAL', gap: 10, pad: [5, 10, 5, 10], h: 30, radius: 6,
      fill: C.panelAlt, stroke: C.border, center2: true, clip: true,
    });
    put(parent, row, { stretch: true });
    put(row, auto
      ? rect(18, 18, null, { radius: 6, stroke: C.borderStrong, dash: [3, 2], name: 'ct-row__dot / auto' })
      : rect(18, 18, hexValue, { radius: 6, name: 'ct-row__dot', stroke: '#b3b3b3', strokeWeight: 1 }));
    put(row, txt(label, { size: 12.5, weight: 500 }), { grow: true });
    put(row, txt(auto ? 'Авто' : hexValue, {
      size: 11, color: C.textMuted, name: 'ct-row__hex' + (auto ? ' / auto' : ''),
    }));
    if (reset) {
      const btn = box('ct-row__reset', { w: 22, h: 22, radius: 999, fill: C.panel, stroke: C.borderStrong, clip: true });
      place(btn, rotateCcwIcon(C, 14), 4, 4);
      put(row, btn);
    }
    return row;
  };
  const slotGroup = (title, rows) => {
    const g = box('field / ' + title, { layout: 'VERTICAL', gap: 4, fill: null });
    put(body, g, { stretch: true });
    fieldLabel(g, title);
    for (const [label, hexValue, auto, reset] of rows) slotRow(g, label, hexValue, auto, reset);
  };
  slotGroup('Окна', [
    ['Окно деталей задачи', '#322d4d', false, true],
    ['Окно создания карточки', null, true, false],
    ['Окно настроек', null, true, false],
    ['Обводка окон', null, true, false],
  ]);
  slotGroup('Кнопки и обводки', [
    ['Кнопки', null, true, false],
    ['Обводка кнопок', '#524b7d', false, false],
    ['Обводка столбцов', null, true, false],
    ['Обводка карточек', null, true, false],
  ]);
  slotGroup('Уведомления и шапка', [
    ['Тост уведомлений', null, true, false],
    ['Title bar', '#241f3d', false, false],
  ]);

  // --- эффекты столбцов (v1.19.0): прозрачность + размытие ---
  const fEffects = box('field / Эффекты столбцов', { layout: 'VERTICAL', gap: 6, fill: null });
  put(body, fEffects, { stretch: true });
  fieldLabel(fEffects, 'Эффекты столбцов');
  const slider = (parent, label, value, t) => {
    const wrap = box('ct-slider / ' + label, { layout: 'VERTICAL', gap: 4, fill: null });
    put(parent, wrap, { stretch: true });
    const headRow = box('ct-slider__head', {
      layout: 'HORIZONTAL', between: true, center2: true, fill: null,
    });
    put(wrap, headRow, { stretch: true });
    put(headRow, txt(label, { size: 12.5, color: C.textMuted }));
    put(headRow, txt(value, { size: 12.5, weight: 700, name: 'ct-slider__value' }));
    put(wrap, rangeSlider(C, W - 36, t), { stretch: true });
  };
  slider(fEffects, 'Прозрачность фона', '50%', 0.5);
  slider(fEffects, 'Размытие фона', '12px', 12 / 30);

  // --- градиенты фона (v1.19.0): тумблер + второй цвет + угол ---
  const fGradients = box('field / Градиенты фона', { layout: 'VERTICAL', gap: 5, fill: null });
  put(body, fGradients, { stretch: true });
  fieldLabel(fGradients, 'Градиенты фона');
  // включённый градиент: голова с тумблером + второй цвет + угол
  const gradApp = box('ct-gradient / app', {
    layout: 'VERTICAL', gap: 6, pad: [8, 10, 8, 10],
    fill: C.panelAlt, radius: 6, stroke: C.border, clip: true,
  });
  put(fGradients, gradApp, { stretch: true });
  const gradAppHead = box('ct-gradient__head', {
    layout: 'HORIZONTAL', between: true, center2: true, fill: null,
  });
  put(gradApp, gradAppHead, { stretch: true });
  put(gradAppHead, txt('Фон приложения', { size: 12.5 }));
  put(gradAppHead, switchToggle(C, true));
  const gradTo = box('ct-row / Второй цвет', {
    layout: 'HORIZONTAL', gap: 10, pad: [5, 10, 5, 10], h: 30, radius: 6,
    fill: C.panel, stroke: C.border, center2: true, clip: true,
  });
  put(gradApp, gradTo, { stretch: true });
  put(gradTo, rect(18, 18, '#0f0a24', {
    radius: 6, name: 'ct-row__dot', stroke: '#b3b3b3', strokeWeight: 1,
  }));
  put(gradTo, txt('Второй цвет', { size: 12.5, weight: 500 }), { grow: true });
  put(gradTo, txt('#0f0a24', { size: 11, color: C.textMuted, name: 'ct-row__hex' }));
  const angleHead = box('ct-slider__head / angle', {
    layout: 'HORIZONTAL', between: true, center2: true, fill: null,
  });
  put(gradApp, angleHead, { stretch: true });
  put(angleHead, txt('Угол', { size: 12.5, color: C.textMuted }));
  put(angleHead, txt('135°', { size: 12.5, weight: 700 }));
  put(gradApp, rangeSlider(C, W - 56, 135 / 360), { stretch: true });
  // выключенный градиент: только строка-голова с тумблером
  const gradCol = box('ct-gradient / column', {
    layout: 'VERTICAL', pad: [8, 10, 8, 10],
    fill: C.panelAlt, radius: 6, stroke: C.border, clip: true,
  });
  put(fGradients, gradCol, { stretch: true });
  const gradColHead = box('ct-gradient__head', {
    layout: 'HORIZONTAL', between: true, center2: true, fill: null,
  });
  put(gradCol, gradColHead, { stretch: true });
  put(gradColHead, txt('Фон столбцов', { size: 12.5 }));
  put(gradColHead, switchToggle(C, false));

  // футер: Отмена / Сохранить
  const foot = box('foot', { layout: 'HORIZONTAL', gap: 10, pad: [12, 18, 14, 18], fill: null, end: true });
  put(modal, foot, { stretch: true });
  put(foot, button('Отмена', C, 'secondary'));
  put(foot, button('Сохранить', C, 'primary'));

  // v1.22.0: модал вырос (три группы слотов) — кадр экрана
  // удлиняется под фактическую высоту авто-лейаута, чтобы футер
  // и низ не обрезались (кадр выше 900px — как UI-кит 1220px;
  // ширина остаётся 1440, без наложений)
  const frameH = Math.max(SCREEN_H, 60 + Math.ceil(modal.height) + 24);
  if (frameH > SCREEN_H) {
    safe(() => f.resize(SCREEN_W, frameH));
    setH(ov, frameH);
  }
  return f;
}

// ------------------------------------------------------------
// Экран 8: Color Picker — выбор цвета тега (dark)
// По образцу src/components/ColorPicker.tsx: пресеты-свотчи (8
// цветов тегов), SV-область с градиентами, ползунок оттенка,
// предпросмотр «было → стало» (v1.22.0, cp__preview), поля HEX
// и R/G/B, кнопка применения.
// ------------------------------------------------------------
function colorPickerScreen() {
  const C = DARK;
  // задний план: затемнённая доска без карточек
  const f = boardScreen(C, 'Modal / Color Picker (dark)', {
    dim: true, tasks: { todo: [], progress: [], done: [] },
  });
  place(f, rect(SCREEN_W, SCREEN_H, C.overlay, { name: 'overlay' }), 0, 0);

  const W = 340;
  const modal = box('Modal / Цвет тега', {
    layout: 'VERTICAL', w: W, fill: C.panel, radius: 16,
    stroke: C.border, shadowLg: C.shadowLg, clip: true,
  });
  place(f, modal, (SCREEN_W - W) / 2, 96);

  // шапка
  const head = box('head', { h: 50, fill: null, clip: true });
  put(modal, head, { stretch: true });
  place(head, txt('Цвет тега', { size: 16, weight: 700 }), 18, 16);
  const closeBtn = box('close', { w: 30, h: 30, fill: null, radius: 8 });
  place(closeBtn, closeIcon(C), 9, 9);
  place(head, closeBtn, W - 44, 10);
  place(head, rect(W, 1, C.border, { name: 'divider' }), 0, 49);

  // тело — панель пикера (.cp)
  const body = box('body / picker', { layout: 'VERTICAL', gap: 12, pad: [16, 16, 16, 16], fill: null });
  put(modal, body, { stretch: true });
  const IN_W = W - 32;                    // внутренняя ширина 308

  // текущее значение: тег-чип с редактируемым цветом (emerald)
  const ctx = box('context row', { layout: 'HORIZONTAL', gap: 10, center2: true, fill: null });
  put(body, ctx, { stretch: true });
  put(ctx, txt('ТЕГ', { size: 12, weight: 700, color: C.textMuted, ls: 0.4 }));
  put(ctx, tagChip('дизайн', C, 'emerald', { size: 12, pad: [2, 10, 2, 10] }));

  // ряд пресетов: 8 свотчей цветов тегов + «Свой цвет» (конический)
  const presets = box('presets', { layout: 'HORIZONTAL', gap: 8, center2: true, fill: null });
  put(body, presets, { stretch: true });
  for (const key of Object.keys(TAGS_DARK)) {
    const active = key === 'emerald';
    put(presets, ellipse(18, 18, TAGS_DARK[key].dot, {
      name: 'preset / ' + key,
      stroke: active ? '#ffffff' : C.borderStrong,
      strokeWeight: active ? 2 : 1,
    }));
  }
  const custom = box('preset / custom', { w: 18, h: 18, radius: 999, clip: true, stroke: C.borderStrong, strokeWeight: 1 });
  safe(() => {
    custom.fills = angularFill([
      { position: 0, color: hex('#e11d48') },
      { position: 0.25, color: hex('#d97706') },
      { position: 0.5, color: hex('#059669') },
      { position: 0.75, color: hex('#0d9488') },
      { position: 1, color: hex('#e11d48') },
    ]);
  });
  put(presets, custom);

  // SV-область: базовый оттенок + белизна слева + чернота снизу
  // (h≈161 — изумруд #059669; s=0.97, v=0.59)
  const SV_H = 140;
  const sv = box('sv area', { w: IN_W, h: SV_H, fill: null, radius: 6, stroke: C.borderStrong, clip: true });
  put(body, sv, { stretch: true });
  const svBase = rect(IN_W, SV_H, '#00ffae', { name: 'hue base (hsl 161 100% 50%)' });
  const svWhite = rect(IN_W, SV_H, null, { name: 'white overlay' });
  const svBlack = rect(IN_W, SV_H, null, { name: 'black overlay' });
  safe(() => {
    svWhite.fills = gradientFill(90, [
      { position: 0, color: { r: 1, g: 1, b: 1, a: 1 } },   // слева — белый
      { position: 1, color: { r: 1, g: 1, b: 1, a: 0 } },
    ]);
    svBlack.fills = gradientFill(0, [
      { position: 0, color: { r: 0, g: 0, b: 0, a: 1 } },   // снизу — чёрный
      { position: 1, color: { r: 0, g: 0, b: 0, a: 0 } },
    ]);
  });
  place(sv, svBase, 0, 0);
  place(sv, svWhite, 0, 0);
  place(sv, svBlack, 0, 0);
  // курсор (s=96.7%, v=58.8% → лево-верх от нижнего края)
  place(sv, ellipse(12, 12, '#ffffff', {
    name: 'sv cursor', stroke: '#334155', strokeWeight: 1,
  }), 0.967 * IN_W - 6, (1 - 0.588) * SV_H - 6);

  // ползунок оттенка: радужная дорожка + курсор (h=161 из 360)
  const hueWrap = box('hue slider', { w: IN_W, h: 18, fill: null, clip: true });
  put(body, hueWrap, { stretch: true });
  const track = rect(IN_W, 12, null, { name: 'track', radius: 999 });
  safe(() => {
    track.fills = gradientFill(90, [
      { position: 0.0, color: hex('#ff0000') },
      { position: 1 / 6, color: hex('#ffff00') },
      { position: 2 / 6, color: hex('#00ff00') },
      { position: 3 / 6, color: hex('#00ffff') },
      { position: 4 / 6, color: hex('#0000ff') },
      { position: 5 / 6, color: hex('#ff00ff') },
      { position: 1.0, color: hex('#ff0000') },
    ]);
  });
  place(hueWrap, track, 0, 3);
  place(hueWrap, rect(10, 18, '#ffffff', {
    name: 'hue cursor', radius: 999, stroke: C.borderStrong, strokeWeight: 2,
  }), (161 / 360) * IN_W - 5, 0);

  // v1.22.0: предпросмотр «было → стало» (cp__preview): исходный
  // цвет слева, выбранный тёмный справа, между ними — блок со
  // стрелкой (panel/muted); рамка border-strong, радиус 6px
  const preview = box('cp__preview', {
    layout: 'HORIZONTAL', w: IN_W, h: 22, radius: 6, fill: null,
    stroke: C.borderStrong, clip: true,
  });
  put(body, preview, { stretch: true });
  put(preview, box('old / #ffffff', { w: (IN_W - 20) / 2, h: 22, fill: '#ffffff' }), { grow: true });
  const pArrow = box('arrow', {
    layout: 'HORIZONTAL', w: 20, h: 22, fill: C.panel, center: true, center2: true,
  });
  put(pArrow, txt('→', { size: 11, color: C.textMuted }));
  put(preview, pArrow);
  put(preview, box('new / #0d9488', { w: (IN_W - 20) / 2, h: 22, fill: '#0d9488' }), { grow: true });

  // поля: HEX + R/G/B (значения изумрудного #059669)
  const hexField = box('field / HEX', {
    w: IN_W, h: 30, fill: C.panel, radius: 8, stroke: C.borderStrong, clip: true,
  });
  put(body, hexField, { stretch: true });
  place(hexField, txt('#', { size: 13, weight: 700, color: C.textMuted, name: 'prefix' }), 10, 7);
  place(hexField, txt('059669', { size: 13, weight: 600, name: 'value' }), 22, 7);

  const rgbRow = box('rgb fields', { layout: 'HORIZONTAL', gap: 6, fill: null });
  put(body, rgbRow, { stretch: true });
  const rgbField = (label, value) => {
    const fld = box('field / ' + label, {
      w: (IN_W - 12) / 3, h: 30, fill: C.panel, radius: 8, stroke: C.borderStrong, clip: true,
    });
    place(fld, txt(label, { size: 11, weight: 700, color: C.textMuted, name: 'label' }), 8, 8);
    place(fld, txt(String(value), { size: 13, weight: 600, name: 'value' }), 26, 7);
    return fld;
  };
  put(rgbRow, rgbField('R', 5));
  put(rgbRow, rgbField('G', 150));
  put(rgbRow, rgbField('B', 105));

  // кнопка применения (во всю ширину, как .cp__apply)
  const apply = button('Выбрать', C, 'primary');
  put(body, apply, { stretch: true });
  safe(() => { apply.counterAxisAlignItems = 'CENTER'; });
  return f;
}

// ------------------------------------------------------------
// Экран 10: доска в полноэкранном режиме (dark)
// F11: title bar скрыт, доска занимает весь экран; единственный
// след — кнопка выхода в правом верхнем углу + тост-подсказка.
// ------------------------------------------------------------
function boardFullscreenScreen() {
  const C = DARK;
  const f = box('Board / Fullscreen — F11 (dark)', { w: SCREEN_W, h: SCREEN_H, fill: C.bg, clip: true });

  // доска без шапки: тулбар + колонки с цветными маркерами
  const inner = box('board page', { w: SCREEN_W - PAGE_PAD * 2, h: SCREEN_H, fill: null });
  place(f, inner, PAGE_PAD, 20);
  place(inner, toolbar(C, SCREEN_W - PAGE_PAD * 2), 0, 0);

  const board = box('Board', { w: SCREEN_W - PAGE_PAD * 2, fill: null });
  place(inner, board, 0, 108);
  const colColors = { todo: C.col.slate, progress: C.col.amber, done: C.col.emerald };
  place(board, column(C, 'todo', PROFILE_TASKS.todo.length, PROFILE_TASKS.todo, { colors: { dot: colColors.todo, strip: colColors.todo } }), 0, 0);
  place(board, column(C, 'progress', PROFILE_TASKS.progress.length, PROFILE_TASKS.progress, { colors: { dot: colColors.progress, strip: colColors.progress } }), COL_W + COL_GAP, 0);
  place(board, column(C, 'done', PROFILE_TASKS.done.length, PROFILE_TASKS.done, { colors: { dot: colColors.done, strip: colColors.done } }), (COL_W + COL_GAP) * 2, 0);

  // FAB (создание задачи не зависит от режима окна)
  place(f, fab(C), SCREEN_W - 24 - 52, SCREEN_H - 24 - 52);

  // кнопка выхода из полноэкранного режима (fullscreen-exit)
  const exit = box('fullscreen exit', { w: 34, h: 34, fill: C.panel, radius: 999, stroke: C.borderStrong, shadow: C.shadow, clip: true });
  const icon = box('icon / exit fullscreen', { w: 16, h: 16, fill: null });
  place(icon, rect(10, 10, null, { stroke: C.textMuted, strokeWeight: 1.6, name: 'square' }), 3, 3);
  place(icon, rect(7, 1.8, C.textMuted, { rotation: 45, name: 'arrow' }), 8, 10);
  place(exit, icon, 9, 9);
  place(f, exit, SCREEN_W - 12 - 34, 10);

  // тост-подсказка при входе (toast.fullscreenEnter)
  const hint = 'Полноэкранный режим — F11 для выхода';
  const toast = box('toast / fullscreen hint', {
    layout: 'HORIZONTAL', pad: [10, 16, 10, 16], radius: 10,
    fill: '#334155', shadowLg: C.shadowLg, center2: true,
  });
  put(toast, txt(hint, { size: 13, weight: 600, color: '#ffffff' }));
  place(f, toast, (SCREEN_W - hint.length * 7.2) / 2, SCREEN_H - 70);
  return f;
}

// ------------------------------------------------------------
// Экран 11: онбординг (light)
// ------------------------------------------------------------
function onboardingScreen() {
  const C = LIGHT;
  const f = box('Onboarding / Первый запуск (light)', { w: SCREEN_W, h: SCREEN_H, fill: C.bg, clip: true });
  place(f, titleBar(C, SCREEN_W, { dim: true }), 0, 0);
  place(f, rect(SCREEN_W, SCREEN_H, C.overlay, { name: 'overlay' }), 0, 0);

  const W = 520;
  const modal = box('Modal / Онбординг', {
    layout: 'VERTICAL', gap: 18, pad: [22, 22, 22, 22], w: W, fill: C.panel,
    radius: 16, stroke: C.border, shadowLg: C.shadowLg, clip: true,
  });
  place(f, modal, (SCREEN_W - W) / 2, 120);

  put(modal, txt('Добро пожаловать в Task Manager', { size: 18, weight: 700 }), { stretch: true });
  put(modal, txt('Канбан-доска с drag-and-drop, дедлайнами, тегами и системными уведомлениями. Все данные остаются на вашем компьютере.', { size: 14, color: C.textMuted, lh: 20 }), { stretch: true });

  // выбор темы: 3 карточки
  put(modal, txt('Тема', { size: 12, weight: 700, color: C.textMuted, upper: true, ls: 0.4 }), { stretch: true });
  const cards = box('theme cards', { layout: 'HORIZONTAL', gap: 10, fill: null });
  put(modal, cards, { stretch: true });

  const themeCard = (label, active, preview) => {
    const card = box('theme / ' + label, {
      layout: 'VERTICAL', gap: 8, pad: [12, 10, 12, 10], w: 148,
      fill: C.panelAlt, radius: 12, clip: true,
      stroke: active ? C.accent : C.borderStrong,
      strokeWeight: 2,
    });
    if (active) setShadow(card, hex(C.accentSoft)); // hex(): Figma ждёт {r,g,b}, не строку
    put(card, preview, { stretch: true });
    const labelRow = box('label', { layout: 'HORIZONTAL', gap: 6, center2: true, fill: null });
    put(card, labelRow, { stretch: true });
    put(labelRow, txt(label, { size: 13, weight: 600 }));
    if (active) put(labelRow, checkIcon(C.accent));
    return card;
  };
  const previewLight = box('preview', { h: 48, fill: '#ffffff', radius: 8, stroke: C.border, clip: true });
  place(previewLight, rect(8, 6, C.accent, { radius: 2, name: 'bar' }), 8, 8);
  place(previewLight, rect(30, 4, C.bgDeep, { radius: 2, name: 'bar' }), 8, 20);
  place(previewLight, rect(48, 4, C.bgDeep, { radius: 2, name: 'bar' }), 8, 30);
  const previewDark = box('preview', { h: 48, fill: '#0f172a', radius: 8, clip: true });
  place(previewDark, rect(8, 6, '#10b981', { radius: 2, name: 'bar' }), 8, 8);
  place(previewDark, rect(30, 4, '#334155', { radius: 2, name: 'bar' }), 8, 20);
  place(previewDark, rect(48, 4, '#334155', { radius: 2, name: 'bar' }), 8, 30);
  const previewSys = box('preview', { h: 48, fill: null, radius: 8, clip: true });
  place(previewSys, rect(64, 48, '#ffffff', { name: 'half light' }), 0, 0);
  place(previewSys, rect(64, 48, '#0f172a', { name: 'half dark' }), 64, 0);

  put(cards, themeCard('Светлая', false, previewLight));
  put(cards, themeCard('Тёмная', false, previewDark));
  put(cards, themeCard('Системная', true, previewSys));

  // горячие клавиши
  put(modal, txt('Горячие клавиши', { size: 12, weight: 700, color: C.textMuted, upper: true, ls: 0.4 }), { stretch: true });
  const hkList = box('hotkeys', { layout: 'VERTICAL', gap: 7, fill: null });
  put(modal, hkList, { stretch: true });
  const hk = (keys, label) => {
    const r = box('hk', { layout: 'HORIZONTAL', gap: 10, center2: true, fill: null });
    put(hkList, r, { stretch: true });
    put(r, kbd(keys, C));
    put(r, txt(label, { size: 13, color: C.textMuted }));
  };
  hk('Ctrl + N', 'создать задачу');
  hk('Ctrl + F', 'поиск по доске');
  hk('Ctrl + ,', 'настройки');

  // кнопка старта на всю ширину
  const start = button('Начать работу', C, 'primary', { lg: true });
  put(modal, start, { stretch: true });
  safe(() => { start.counterAxisAlignItems = 'CENTER'; start.primaryAxisAlignItems = 'CENTER'; });
  return f;
}

// ------------------------------------------------------------
// Экран 12: UI-кит (light)
// ------------------------------------------------------------
function uiKitScreen() {
  const C = LIGHT;
  const W = 1180;
  const H = 1220;
  const f = box('UI Kit / Компоненты (light)', { w: W, h: H, fill: C.bg, clip: true });

  let y = 28;
  place(f, txt('UI-кит Task Manager', { size: 20, weight: 700 }), 32, y);
  y += 44;

  const groupTitle = (label) => {
    place(f, txt(label, { size: 12, weight: 700, color: C.textMuted, upper: true, ls: 0.5 }), 32, y);
    y += 28;
  };

  // Кнопки
  groupTitle('Кнопки');
  const rowBtns = box('buttons', { layout: 'HORIZONTAL', gap: 12, center2: true, fill: null });
  place(f, rowBtns, 32, y);
  put(rowBtns, button('Основная', C, 'primary'));
  put(rowBtns, button('Вторичная', C, 'secondary'));
  put(rowBtns, button('Пунктирная', C, 'ghost'));
  put(rowBtns, button('Опасная', C, 'danger'));
  put(rowBtns, button('Крупная основная', C, 'primary', { lg: true }));
  y += 64;

  // Чипы приоритетов + теги
  groupTitle('Чипы и теги');
  const rowChips = box('chips', { layout: 'HORIZONTAL', gap: 10, center2: true, fill: null });
  place(f, rowChips, 32, y);
  put(rowChips, chip('Низкий', C, C.chipLowBg, C.textMuted));
  put(rowChips, chip('Средний', C, C.warnSoft, C.warn));
  put(rowChips, chip('Высокий', C, C.dangerSoft, C.danger));
  put(rowChips, tagChip('работа', C, 'amber', { size: 11, pad: [3, 10, 3, 10] }));
  put(rowChips, chip('3', C, null, C.textMuted, { size: 12, pad: [1, 7, 1, 7], stroke: C.borderStrong }));
  y += 52;

  // Переключатели и kbd
  groupTitle('Переключатели и горячие клавиши');
  const rowSwitch = box('switch + kbd', { layout: 'HORIZONTAL', gap: 24, center2: true, fill: null });
  place(f, rowSwitch, 32, y);
  put(rowSwitch, switchToggle(C, true));
  put(rowSwitch, switchToggle(C, false));
  put(rowSwitch, kbd('Ctrl + N', C));
  put(rowSwitch, kbd('Ctrl + F', C));
  put(rowSwitch, kbd('Ctrl + ,', C));
  put(rowSwitch, kbd('Esc', C));
  y += 60;

  // Тосты
  groupTitle('Тосты');
  const rowToasts = box('toasts', { layout: 'HORIZONTAL', gap: 12, center2: true, fill: null });
  place(f, rowToasts, 32, y);
  const toast = (label, bg, fg) => {
    const t = box('toast / ' + label, {
      layout: 'HORIZONTAL', pad: [10, 16, 10, 16], radius: 10, fill: bg, shadowLg: C.shadowLg, center2: true,
    });
    put(t, txt(label, { size: 13, weight: 600, color: fg }));
    return t;
  };
  put(rowToasts, toast('Задача создана', C.accentStrong, '#ffffff'));
  put(rowToasts, toast('Не удалось сохранить', C.danger, '#ffffff'));
  put(rowToasts, toast('Экспорт готов', '#334155', '#ffffff'));
  y += 64;

  // Карточка задачи с цветными полосами приоритета
  groupTitle('Карточка задачи (полоса приоритета)');
  const rowCards = box('cards', { layout: 'HORIZONTAL', gap: 14, fill: null });
  place(f, rowCards, 32, y);
  // компактные карточки у́же (CARD_W по умолчанию — 430×3 не влезали в кадр 1180)
  put(rowCards, taskCard(C, { title: 'Низкий приоритет', prio: 'low', compact: true, deadline: '15 дек, 18:00', tags: [] }, { w: 350 }));
  put(rowCards, taskCard(C, { title: 'Средний приоритет', prio: 'medium', compact: true, deadline: '12 дек, 14:00', tags: [] }, { w: 350 }));
  put(rowCards, taskCard(C, { title: 'Высокий приоритет', prio: 'high', compact: true, deadline: '10 дек, 12:00', overdue: true, tags: [] }, { w: 350 }));
  y += 104;

  // Шапка колонки + статусы
  groupTitle('Статусы колонок');
  const rowStatus = box('status', { layout: 'HORIZONTAL', gap: 24, center2: true, fill: null });
  place(f, rowStatus, 32, y);
  const statusSample = (label, color) => {
    const r = box('st / ' + label, { layout: 'HORIZONTAL', gap: 8, center2: true, fill: null });
    put(rowStatus, r);
    put(r, ellipse(9, 9, color, { name: 'dot' }));
    put(r, txt(label, { size: 13, weight: 700, upper: true, ls: 0.3 }));
    return r;
  };
  statusSample('To Do', STATUS_TODO);
  statusSample('In Progress', C.warn);
  statusSample('Done', C.accent);
  y += 52;

  // Палитры цветовых профилей v1.21.0: по 4 свотча с hex-подписями
  // (профилей шесть: три классических + светлые «Ледник» и «Песчаник»)
  groupTitle('Цветовые профили (палитры)');
  const profileRow = (key, label) => {
    const r = box('profile palette / ' + label, { layout: 'HORIZONTAL', gap: 14, center2: true, fill: null });
    place(f, r, 32, y);
    put(r, txt(label, { size: 13, weight: 600, color: C.text }));
    for (const c of PROFILE_SWATCHES[key]) {
      // h обязательна: без неё setW оставляет высоту 100, и 46-пиксельные
      // ряды палитр наезжают друг на друга
      const g = box('swatch / ' + c, { w: 64, h: 46, fill: null, clip: true });
      put(r, g);
      // тонкая рамка: светлые свотчи (#f7f7f7, #ffffff) не сливаются с фоном
      place(g, rect(26, 26, c, { radius: 6, name: c, stroke: C.border, strokeWeight: 1 }), 0, 0);
      place(g, txt(c, { size: 10, color: C.textMuted }), 0, 30);
    }
    y += 46;
  };
  profileRow('graphite', 'Графит (светлый)');
  profileRow('forest', 'Лес (тёмный)');
  profileRow('ocean', 'Океан (тёмный)');
  profileRow('glacier', 'Ледник (светлый)');
  profileRow('sandstone', 'Песчаник (светлый)');
  profileRow('rosegold', 'Розовое золото (светлый)');
  y += 6;

  // Палитра тегов: 8 цветов (точка + подложка + текст)
  groupTitle('Палитра тегов (8 цветов)');
  const rowTags = box('tag palette', { layout: 'HORIZONTAL', gap: 10, center2: true, fill: null });
  place(f, rowTags, 32, y);
  for (const key of Object.keys(TAGS_LIGHT)) {
    put(rowTags, tagChip(key, C, key, { size: 11 }));
  }
  y += 46;

  // Палитра столбцов: 5 цветов (полоска + точка + имя)
  groupTitle('Палитра столбцов (5 цветов)');
  const rowCols = box('column palette', { layout: 'HORIZONTAL', gap: 24, center2: true, fill: null });
  place(f, rowCols, 32, y);
  for (const key of Object.keys(COL_LIGHT)) {
    const r = box('col / ' + key, { layout: 'HORIZONTAL', gap: 8, center2: true, fill: null });
    put(rowCols, r);
    put(r, rect(22, 4, COL_LIGHT[key], { radius: 2, name: 'strip' }));
    put(r, ellipse(9, 9, COL_LIGHT[key], { name: 'dot' }));
    put(r, txt(key, { size: 13, weight: 600, color: C.text }));
  }
  y += 46;

  // Поля ввода
  groupTitle('Поля ввода');
  place(f, inputBox(360, 38, 'Обычное поле', C, { name: 'default' }), 32, y);
  place(f, inputBox(360, 38, '', C, { name: 'error', muted: true, error: true }), 408, y);
  place(f, selectBox(160, 'Статус: все', C), 784, y);
  place(f, txt('Поле с ошибкой: «Укажите название задачи»', { size: 12, weight: 600, color: C.danger }), 408, y + 46);

  return f;
}

// ------------------------------------------------------------
// Демо-данные (как в браузерном seed-режиме приложения)
// ------------------------------------------------------------
const TASKS = {
  todo: [
    {
      title: 'Собрать отчёт по спринту',
      desc: 'Сводка по закрытым задачам, метрики скорости, план на следующий спринт.',
      prio: 'medium', deadline: '12 дек, 14:00', tags: ['работа'],
      tagColors: { 'работа': 'amber' },
    },
    {
      title: 'Обновить зависимости',
      desc: 'Поднять версии React и Electron, прогнать тесты.',
      prio: 'low', deadline: '15 дек, 18:00', tags: ['техдолг'],
      tagColors: { 'техдолг': 'slate' },
    },
  ],
  progress: [
    {
      title: 'Дизайн окна настроек',
      desc: 'Секции тем, уведомлений и горячих клавиш.',
      prio: 'high', deadline: '10 дек, 12:00', overdue: true, tags: ['дизайн', 'ui'],
      tagColors: { 'дизайн': 'purple', 'ui': 'rose' },
    },
  ],
  done: [
    {
      title: 'Настроить CI с упаковкой',
      desc: null,
      prio: 'medium', deadline: null, done: true, tags: ['ci'],
      tagColors: { 'ci': 'teal' },
    },
  ],
};

// Демо-данные досок профилей и полноэкранного режима: те же задачи,
// что в TASKS (v1.22.0: цвета тегов теперь и у базовых досок — так
// чипы карточек везде рисуются через tagChip, как в приложении)
const PROFILE_TASKS = {
  todo: [
    {
      title: 'Собрать отчёт по спринту',
      desc: 'Сводка по закрытым задачам, метрики скорости, план на следующий спринт.',
      prio: 'medium', deadline: '12 дек, 14:00', tags: ['работа'],
      tagColors: { 'работа': 'amber' },
    },
    {
      title: 'Обновить зависимости',
      desc: 'Поднять версии React и Electron, прогнать тесты.',
      prio: 'low', deadline: '15 дек, 18:00', tags: ['техдолг'],
      tagColors: { 'техдолг': 'slate' },
    },
  ],
  progress: [
    {
      title: 'Дизайн окна настроек',
      desc: 'Секции тем, уведомлений и горячих клавиш.',
      prio: 'high', deadline: '10 дек, 12:00', overdue: true, tags: ['дизайн', 'ui'],
      tagColors: { 'дизайн': 'purple', 'ui': 'rose' },
    },
  ],
  done: [
    {
      title: 'Настроить CI с упаковкой',
      desc: null,
      prio: 'medium', deadline: null, done: true, tags: ['ci'],
      tagColors: { 'ci': 'teal' },
    },
  ],
};

// ------------------------------------------------------------
// Точка входа
// ------------------------------------------------------------
(async function main() {
  F = await loadFonts();
  if (!F) {
    figma.notify('Не удалось загрузить шрифты Inter/Roboto — проверьте доступ к Google Fonts в Figma');
    figma.closePlugin();
    return;
  }

  // новая страница под кит
  let page;
  safe(() => {
    page = figma.createPage();
    page.name = 'Task Manager — UI Kit';
    figma.currentPage = page;
  });
  if (!page) page = figma.currentPage;

  const frames = [];
  const builders = [
    ['Board / Light — канбан', () => boardScreen(LIGHT, 'Board / Light — канбан', { sidebar: true, deadlineToast: true })],
    ['Board / Dark — канбан', () => boardScreen(DARK, 'Board / Dark — канбан', { sidebar: true })],
    ['Board / Graphite — профиль', () => profileBoardScreen(GRAPHITE, 'Graphite')],
    ['Board / Forest — профиль', () => profileBoardScreen(FOREST, 'Forest')],
    ['Board / Ocean — профиль', () => profileBoardScreen(OCEAN, 'Ocean')],
    ['Modal / Новая задача (light)', createTaskModalScreen],
    ['Modal / Детали задачи (dark)', detailModalScreen],
    ['Modal / Color Picker (dark)', colorPickerScreen],
    ['Settings / Настройки (dark)', settingsScreen],
    ['Modal / Редактор темы (light)', customThemeEditorScreen],
    ['Board / Fullscreen — F11 (dark)', boardFullscreenScreen],
    ['Onboarding / Первый запуск (light)', onboardingScreen],
    ['UI Kit / Компоненты (light)', uiKitScreen],
  ];

  let x = 0;
  const errors = [];
  for (const [label, build] of builders) {
    try {
      const frame = build();
      place(page, frame, x, 0);
      frames.push(frame);
      x += frame.width + SCREEN_GAP;
    } catch (e) {
      errors.push(label + ': ' + (e && e.message ? e.message : String(e)));
    }
  }

  if (frames.length) {
    safe(() => { figma.viewport.scrollAndZoomIntoView(frames); });
    safe(() => { page.selection = frames.slice(0, 1); });
  }
  if (errors.length) {
    figma.notify('Готово: ' + frames.length + '/13 экранов. Ошибки: ' + errors.join('; ').slice(0, 180), { timeout: 8000 });
  } else {
    figma.notify('Готово: 13 экранов Task Manager v1.22.0 (темы + профили + сайдбар + настройки + редактор тем + пикеры) на странице «Task Manager — UI Kit»', { timeout: 5000 });
  }
  figma.closePlugin();
})().catch(function (e) {
  figma.notify('Плагин упал: ' + (e && e.message ? e.message : String(e)));
  figma.closePlugin();
});
