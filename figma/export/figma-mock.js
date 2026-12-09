/* ============================================================
 * figma-mock.js — мок Figma Plugin API + движок auto-layout.
 * Прогоняет figma/plugin/code.js вне Figma и вычисляет геометрию,
 * которую в реальном Figma считает движок раскладки.
 * ============================================================ */
"use strict";

const METRICS = require("./inter-metrics.json");
const UPM = METRICS.upm;
const DEFAULT_LH = (1984 + 494) / 2048; // 1.2109375 — Inter typo-метрики

const STYLE_TO_WEIGHT = { Regular: 400, Medium: 500, "Semi Bold": 600, Bold: 700 };
const missingChars = new Set();

function charAdvance(cp, weight) {
  const w = METRICS.weights[String(weight)];
  const a = w && w.adv[String(cp)];
  if (a === undefined) {
    missingChars.add(cp + ":" + weight);
    return 1024; // ~0.5em
  }
  return a;
}

/** Ширина строки (px) с межбуквенным интервалом lsPx. */
function measureWidth(chars, weight, fontSize, lsPx) {
  let w = 0;
  for (const ch of chars) w += (charAdvance(ch.codePointAt(0), weight) / UPM) * fontSize;
  if (chars.length > 1) w += lsPx * (chars.length - 1);
  return w;
}

/** Разбивка на строки по словам при доступной ширине (жадная). */
function wrapLines(chars, weight, fontSize, lsPx, maxW) {
  const out = [];
  for (const para of chars.split("\n")) {
    const words = para.split(" ");
    let line = "";
    for (const word of words) {
      const probe = line ? line + " " + word : word;
      if (!line || measureWidth(probe, weight, fontSize, lsPx) <= maxW) line = probe;
      else { out.push(line); line = word; }
    }
    out.push(line);
  }
  return out.length ? out : [""];
}

/* ------------------------------------------------------------
 * Узлы
 * ------------------------------------------------------------ */
let NEXT_ID = 1;

class BaseNode {
  constructor(type) {
    this.id = NEXT_ID++;
    this.type = type; // FRAME | TEXT | ROUNDED_RECTANGLE | ELLIPSE
    this._name = "";
    this.parent = null;
    this.children = [];
    this._x = 0; this._y = 0;
    this._w = null; this._h = null;
    this._rotation = 0;
    this._absPos = false;
    this.fills = null; this.strokes = null;
    this.strokeWeight = null; this.dashPattern = null;
    this.effects = null;
    this.opacity = 1; this.visible = true;
    this.cornerRadius = null;
    this.clipsContent = true;
    this.layoutMode = null;
    this.itemSpacing = 0;
    this.paddingTop = 0; this.paddingRight = 0; this.paddingBottom = 0; this.paddingLeft = 0;
    this.primaryAxisSizingMode = null;
    this.counterAxisSizingMode = null;
    this.primaryAxisAlignItems = "MIN";
    this.counterAxisAlignItems = "MIN";
    this.layoutWrap = null;
    this.layoutAlign = null;
    this.layoutGrow = null;
  }
  get name() { return this._name; }
  set name(v) { this._name = String(v); }
  get x() { return this._x; }
  set x(v) { this._x = v; if (this.parent && this.parent.layoutMode) this._absPos = true; }
  get y() { return this._y; }
  set y(v) { this._y = v; if (this.parent && this.parent.layoutMode) this._absPos = true; }
  get width() {
    // auto-layout с hug по контр-оси — как в Figma, чтение возвращает
    // вычисленную раскладку (иначе плагин видел бы устаревший размер)
    if (this.layoutMode && this.counterAxisSizingMode !== "FIXED") return layout(this, {}).w;
    if (this._w != null) return this._w;
    if (this.type === "TEXT") return layoutText(this, null).w;
    return 100;
  }
  set width(v) { this._w = v; }
  get height() {
    if (this.layoutMode && this.primaryAxisSizingMode !== "FIXED") return layout(this, {}).h;
    if (this._h != null) return this._h;
    if (this.type === "TEXT") return layoutText(this, null).h;
    return 100;
  }
  set height(v) { this._h = v; }
  get rotation() { return this._rotation; }
  set rotation(deg) { this._rotation = deg || 0; }
  appendChild(node) {
    if (node.parent) {
      const i = node.parent.children.indexOf(node);
      if (i >= 0) node.parent.children.splice(i, 1);
    }
    node.parent = this;
    this.children.push(node);
  }
  remove() {
    if (this.parent) {
      const i = this.parent.children.indexOf(node);
      if (i >= 0) this.parent.children.splice(i, 1);
      this.parent = null;
    }
  }
  resize(w, h) { this._w = w; this._h = h; }
  resizeWithoutConstraints(w, h) { this._w = w; this._h = h; }
}

class MockFrame extends BaseNode { constructor() { super("FRAME"); } }
class MockRect extends BaseNode { constructor() { super("ROUNDED_RECTANGLE"); } }
class MockEllipse extends BaseNode {
  constructor() { super("ELLIPSE"); this.arcData = { startingAngle: 0, endingAngle: 6.283185307179586, innerRadius: 0 }; }
}
class MockText extends BaseNode {
  constructor() {
    super("TEXT");
    this.characters = "";
    this.fontName = { family: "Inter", style: "Regular" };
    this.fontSize = 12;
    this.lineHeight = null;
    this.letterSpacing = null;
    this.textCase = null;
    this.textAlignHorizontal = "LEFT";
    this.textAutoResize = "WIDTH_AND_HEIGHT";
    this._lines = null; this._lineHeightPx = null; this._measuredW = null;
  }
}

class MockPage {
  constructor() {
    this.type = "CANVAS";
    this._name = "";
    this.parent = null;
    this.children = [];
    this.selection = [];
    this.id = NEXT_ID++;
  }
  get name() { return this._name; }
  set name(v) { this._name = String(v); }
  appendChild(node) { node.parent = this; this.children.push(node); }
}

/* ------------------------------------------------------------
 * Мок глобального figma
 * ------------------------------------------------------------ */
const notifyLog = [];
const figmaMock = {
  pages: [],
  currentPage: null,
  createPage() { const p = new MockPage(); this.pages.push(p); return p; },
  createFrame() { return new MockFrame(); },
  createText() { return new MockText(); },
  createRectangle() { return new MockRect(); },
  createEllipse() { return new MockEllipse(); },
  loadFontAsync() { return Promise.resolve(); },
  notify(msg) { notifyLog.push(String(msg)); },
  closePlugin() {},
  viewport: { scrollAndZoomIntoView() {} },
};

/* ------------------------------------------------------------
 * Движок раскладки
 * ------------------------------------------------------------ */

function textLhPx(t) {
  if (t.lineHeight && t.lineHeight.unit === "PIXELS") return t.lineHeight.value;
  if (t.lineHeight && t.lineHeight.unit === "RAW") return t.lineHeight.value * t.fontSize;
  return DEFAULT_LH * t.fontSize;
}
function textLsPx(t) {
  if (!t.letterSpacing) return 0;
  if (t.letterSpacing.unit === "PIXELS") return t.letterSpacing.value;
  return (t.letterSpacing.value / 100) * t.fontSize;
}
function textWeight(t) { return STYLE_TO_WEIGHT[t.fontName.style] || 400; }
function applyCase(t) {
  if (t.textCase === "UPPER") return t.characters.toUpperCase();
  if (t.textCase === "LOWER") return t.characters.toLowerCase();
  return t.characters;
}

/** Текст: ширина/строки. availW != null → перенос. */
function layoutText(t, availW) {
  const chars = applyCase(t);
  const weight = textWeight(t);
  const ls = textLsPx(t);
  const lh = textLhPx(t);
  // явно заданная ширина (resize от плагина) — фикс: перенос по ней
  const fixedW = t._w != null ? t._w : null;
  const maxW = availW != null ? availW : fixedW;
  const lines = maxW != null ? wrapLines(chars, weight, t.fontSize, ls, maxW) : chars.split("\n");
  let w = 0;
  for (const l of lines) w = Math.max(w, measureWidth(l, weight, t.fontSize, ls));
  t._lines = lines;
  t._lineHeightPx = lh;
  t._measuredW = w;
  return { w, h: lines.length * lh };
}

/** intrinsic-ширина узла (для hug-расчётов родителя). */
function intrinsicWidth(c) {
  if (c.type === "TEXT") return layoutText(c, null).w;
  if (c.layoutMode) return hugWidthOf(c);
  return c._w === null ? 100 : c._w;
}

/** hug-ширина auto-layout фрейма. */
function hugWidthOf(f) {
  const pad = { l: f.paddingLeft, r: f.paddingRight };
  const flow = f.children.filter((c) => !c._absPos);
  if (f.layoutMode === "VERTICAL") {
    let m = 0;
    for (const c of flow) m = Math.max(m, intrinsicWidth(c));
    return m + pad.l + pad.r;
  }
  // HORIZONTAL (wrap для hug не используем: wrap-фреймы всегда фиксированной ширины)
  let sum = 0;
  for (const c of flow) sum += intrinsicWidth(c);
  return sum + (flow.length > 1 ? (flow.length - 1) * f.itemSpacing : 0) + pad.l + pad.r;
}

/**
 * Полная раскладка узла. forced = {w?, h?} — размеры от родителя.
 * Заполняет _fw/_fh у узла и всех потомков, позиции детей.
 */
function layout(node, forced) {
  forced = forced || {};
  if (node.type === "TEXT") {
    const r = layoutText(node, forced.w != null ? forced.w : null);
    // фиксированная ширина (forced от родителя или явный resize) — бокс,
    // иначе hug по самому широкому слову/строке
    node._fw = forced.w != null ? forced.w : (node._w != null ? node._w : r.w);
    node._fh = node._h != null ? Math.max(node._h, r.h) : r.h;
    return { w: node._fw, h: node._fh };
  }
  if (!node.layoutMode) {
    // обычный контейнер: дети абсолютны, всегда раскладываем их
    let maxR = 0, maxB = 0;
    for (const c of node.children) {
      const r = layout(c, {});
      maxR = Math.max(maxR, c._x + r.w);
      maxB = Math.max(maxB, c._y + r.h);
    }
    let w = forced.w != null ? forced.w : (node._w != null ? node._w : maxR);
    let h = forced.h != null ? forced.h : (node._h != null ? node._h : maxB);
    node._fw = w; node._fh = h;
    return { w, h };
  }

  const pad = { t: node.paddingTop, r: node.paddingRight, b: node.paddingBottom, l: node.paddingLeft };
  const isV = node.layoutMode === "VERTICAL";
  const wrap = node.layoutWrap === "WRAP";
  const flow = node.children.filter((c) => !c._absPos);

  // 1) контр-ось (ширина): форс от родителя > FIXED > hug по детям
  let innerW = null;
  if (node.counterAxisSizingMode === "FIXED" && node._w != null) {
    innerW = node._w - pad.l - pad.r;
  }
  if (isV && innerW == null && forced.w != null) {
    innerW = forced.w - pad.l - pad.r;
  }
  // VERTICAL hug: ширина = max ширин детей
  if (isV && innerW == null) {
    let m = 0;
    for (const c of flow) m = Math.max(m, intrinsicWidth(c));
    innerW = m;
  }
  // 2) главная ось (высота V / ширина H): FIXED — из сохранённого
  let innerH = null;
  if (isV && node.primaryAxisSizingMode === "FIXED" && node._h != null) innerH = node._h - pad.t - pad.b;

  // 3) размеры детей
  const childSize = new Map();
  for (const c of flow) {
    const fc = {};
    if (isV && c.layoutAlign === "STRETCH" && innerW != null) fc.w = innerW;
    const r = layout(c, fc);
    childSize.set(c, r);
  }

  // 4) wrap: строки по доступной ширине
  let rows = null;
  if (wrap) {
    if (innerW == null) {
      // hug-ширина wrap-фрейма не имеет смысла без ограничения — берём сумму
      let sum = 0;
      for (const c of flow) sum += childSize.get(c).w + node.itemSpacing;
      innerW = Math.max(0, sum - node.itemSpacing);
    }
    rows = [];
    let row = [], rowW = 0;
    for (const c of flow) {
      const cw = childSize.get(c).w;
      if (row.length && rowW + node.itemSpacing + cw > innerW + 0.01) { rows.push(row); row = []; rowW = 0; }
      row.push(c);
      rowW += (row.length > 1 ? node.itemSpacing : 0) + cw;
    }
    if (row.length) rows.push(row);
  }

  // 5) главная ось: суммарный размер контента
  let mainContentSize;
  if (isV) {
    let sum = 0;
    for (const c of flow) sum += childSize.get(c).h;
    mainContentSize = sum + (flow.length > 1 ? (flow.length - 1) * node.itemSpacing : 0);
  } else if (wrap) {
    let sum = 0;
    for (const row of rows) {
      let rh = 0;
      for (const c of row) rh = Math.max(rh, childSize.get(c).h);
      sum += rh;
    }
    mainContentSize = sum + (rows.length > 1 ? (rows.length - 1) * node.itemSpacing : 0);
  } else {
    let sum = 0;
    for (const c of flow) sum += childSize.get(c).w;
    mainContentSize = sum + (flow.length > 1 ? (flow.length - 1) * node.itemSpacing : 0);
  }

  // 6) итоговые размеры фрейма (главная ось: VERTICAL — высота, HORIZONTAL — ширина)
  let w, h;
  if (isV) {
    w = node.counterAxisSizingMode === "FIXED" && node._w != null ? node._w : innerW + pad.l + pad.r;
    h = node.primaryAxisSizingMode === "FIXED" && node._h != null ? node._h : mainContentSize + pad.t + pad.b;
  } else if (wrap) {
    // wrap: HORIZONTAL-поток в строки; ширина — главная ось (фикс),
    // высота — контр-ось (сумма строк)
    w = node.primaryAxisSizingMode === "FIXED" && node._w != null ? node._w : innerW + pad.l + pad.r;
    h = node.counterAxisSizingMode === "FIXED" && node._h != null ? node._h : mainContentSize + pad.t + pad.b;
  } else {
    w = node.primaryAxisSizingMode === "FIXED" && node._w != null ? node._w : mainContentSize + pad.l + pad.r;
    let m = 0, anyStretch = false;
    for (const c of flow) {
      m = Math.max(m, childSize.get(c).h);
      if (c.layoutAlign === "STRETCH") anyStretch = true;
    }
    h = node.counterAxisSizingMode === "FIXED" && node._h != null ? node._h : m + pad.t + pad.b;
    // FIXED-высота + STRETCH-дети: назначить высоту детей и переложить их
    if (node._h != null && anyStretch) {
      const ih2 = node._h - pad.t - pad.b;
      for (const c of flow) {
        if (c.layoutAlign === "STRETCH") {
          const r2 = layout(c, { h: ih2 });
          childSize.set(c, r2);
        }
      }
    }
  }
  if (forced.w != null) w = forced.w;
  if (forced.h != null) h = forced.h;
  node._fw = w; node._fh = h;

  const iw = w - pad.l - pad.r;
  const ih = h - pad.t - pad.b;

  // 7) grow по главной оси: делится СВЕРХКОНТЕНТНОЕ пространство,
  // каждый grow-ребёнок = intrinsic + extra/n
  const growKids = flow.filter((c) => c.layoutGrow === 1);
  if (growKids.length && !wrap) {
    const axisSize = isV ? ih : iw;
    const extra = axisSize - mainContentSize;
    if (extra > 0) {
      const share = extra / growKids.length;
      for (const c of growKids) {
        const old = childSize.get(c);
        if (isV) {
          const r2 = layout(c, { h: old.h + share });
          childSize.set(c, r2);
        } else {
          const r2 = layout(c, { w: old.w + share });
          childSize.set(c, r2);
        }
      }
    }
  }

  // 8) позиции детей
  if (isV) {
    let total = 0;
    for (const c of flow) total += childSize.get(c).h;
    total += flow.length > 1 ? (flow.length - 1) * node.itemSpacing : 0;
    let y = pad.t;
    if (node.primaryAxisAlignItems === "CENTER") y = pad.t + Math.max(0, (ih - total) / 2);
    else if (node.primaryAxisAlignItems === "MAX") y = pad.t + Math.max(0, ih - total);
    else if (node.primaryAxisAlignItems === "SPACE_BETWEEN" && flow.length > 1) {
      const used = total - (flow.length - 1) * node.itemSpacing;
      const extra = Math.max(0, ih - used) / (flow.length - 1);
      let yy = pad.t;
      for (const c of flow) { c._y = yy; yy += childSize.get(c).h + node.itemSpacing + extra; }
      total = Infinity; // помечаем: уже расставлены
    }
    if (total !== Infinity) {
      for (const c of flow) {
        const s = childSize.get(c);
        c._y = y;
        y += s.h + node.itemSpacing;
      }
    }
    for (const c of flow) {
      const s = childSize.get(c);
      if (c.layoutAlign === "STRETCH") c._x = pad.l;
      else if (node.counterAxisAlignItems === "CENTER") c._x = pad.l + (iw - s.w) / 2;
      else if (node.counterAxisAlignItems === "MAX") c._x = pad.l + iw - s.w;
      else c._x = pad.l;
    }
  } else if (wrap) {
    let y = pad.t;
    for (const row of rows) {
      let x = pad.l, rh = 0;
      for (const c of row) rh = Math.max(rh, childSize.get(c).h);
      for (const c of row) {
        const s = childSize.get(c);
        let yy = y;
        if (node.counterAxisAlignItems === "CENTER") yy = y + (rh - s.h) / 2;
        else if (node.counterAxisAlignItems === "MAX") yy = y + rh - s.h;
        c._x = x; c._y = yy;
        x += s.w + node.itemSpacing;
      }
      y += rh + node.itemSpacing;
    }
  } else {
    let total = 0;
    for (const c of flow) total += childSize.get(c).w;
    total += flow.length > 1 ? (flow.length - 1) * node.itemSpacing : 0;
    let x = pad.l;
    if (node.primaryAxisAlignItems === "CENTER") x = pad.l + Math.max(0, (iw - total) / 2);
    else if (node.primaryAxisAlignItems === "MAX") x = pad.l + Math.max(0, iw - total);
    else if (node.primaryAxisAlignItems === "SPACE_BETWEEN" && flow.length > 1) {
      const used = total - (flow.length - 1) * node.itemSpacing;
      const extra = Math.max(0, iw - used) / (flow.length - 1);
      let xx = pad.l;
      for (const c of flow) { c._x = xx; xx += childSize.get(c).w + node.itemSpacing + extra; }
      total = Infinity;
    }
    if (total !== Infinity) {
      for (const c of flow) {
        const s = childSize.get(c);
        c._x = x;
        x += s.w + node.itemSpacing;
      }
    }
    for (const c of flow) {
      const s = childSize.get(c);
      if (c.layoutAlign === "STRETCH") c._y = pad.t;
      else if (node.counterAxisAlignItems === "CENTER") c._y = pad.t + (ih - s.h) / 2;
      else if (node.counterAxisAlignItems === "MAX") c._y = pad.t + ih - s.h;
      else c._y = pad.t;
    }
  }

  // абсолютные дети: только размеры (позиции уже заданы)
  for (const c of node.children) {
    if (c._absPos) layout(c, {});
  }
  return { w, h };
}

module.exports = { figmaMock, notifyLog, layout, measureWidth, missingChars, MockPage, layoutText };
