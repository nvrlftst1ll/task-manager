/* fig-serialize.js — сцена scene.json → canvas-new.fig (Kiwi + zstd).
 * Схему берёт из текущего ../../task manager.fig (roundtrip-инвариант). */
"use strict";
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const openfig = require("openfig-core");

const scene = JSON.parse(fs.readFileSync(path.join(__dirname, "scene.json"), "utf8"));
const SOURCE_FIG = path.resolve(__dirname, "..", "..", "task manager.fig");

const positionAlphabet = (() => {
  const FIRST = 0x21, LAST = 0x7d, BASE = LAST - FIRST + 1, MORE = "~";
  return (index) => {
    let out = "", n = index;
    while (n >= BASE) { out += MORE; n -= BASE; }
    return out + String.fromCharCode(FIRST + n);
  };
})();

const POSTSCRIPT = { Regular: "Inter-Regular", Medium: "Inter-Medium", "Semi Bold": "Inter-SemiBold", Bold: "Inter-Bold" };
const DEFAULT_LH = (1984 + 494) / 2048;

function makeColor(c, a) {
  return { r: c.r, g: c.g, b: c.b, a: a === undefined ? (c.a !== undefined ? c.a : 1) : a };
}

function mapPaints(paints) {
  if (!paints || !paints.length) return undefined;
  return paints.map((p) => {
    if (p.type === "SOLID") {
      return {
        type: "SOLID",
        color: makeColor(p.color),
        opacity: p.opacity !== undefined ? p.opacity : 1,
        visible: true,
        blendMode: "NORMAL",
        authoredColor: { space: "DEFAULT", c0: p.color.r, c1: p.color.g, c2: p.color.b, c3: 1 },
      };
    }
    const t = p.gradientTransform || [[1, 0, 0], [0, 1, 0]];
    return {
      type: p.type,
      stops: (p.gradientStops || []).map((s) => ({ color: makeColor(s.color), position: s.position })),
      transform: { m00: t[0][0], m01: t[0][1], m02: t[0][2], m10: t[1][0], m11: t[1][1], m12: t[1][2] },
      opacity: 1,
      visible: true,
      blendMode: "NORMAL",
    };
  });
}

function mapEffects(effects) {
  if (!effects || !effects.length) return undefined;
  return effects.map((e) => ({
    type: e.type,
    color: makeColor(e.color),
    offset: { x: e.offset.x, y: e.offset.y },
    radius: e.radius,
    spread: e.spread !== undefined ? e.spread : 0,
    visible: e.visible !== undefined ? e.visible : true,
    blendMode: "NORMAL",
  }));
}

function makeTransform(node) {
  const deg = node.rotation || 0;
  if (!deg) return { m00: 1, m01: 0, m02: node.x, m10: 0, m11: 1, m12: node.y };
  const rad = (deg * Math.PI) / 180;
  const cos = Math.cos(rad), sin = Math.sin(rad);
  const cx = node.x + node.w / 2, cy = node.y + node.h / 2;
  return {
    m00: cos, m01: -sin,
    m02: cx * (1 - cos) + sin * cy,
    m10: sin, m11: cos,
    m12: cy * (1 - cos) - sin * cx,
  };
}

const round2 = (v) => Math.round(v * 100) / 100;

const nodeChanges = [];
let localID = 0;

nodeChanges.push({
  guid: { sessionID: 0, localID: 0 },
  phase: "CREATED",
  type: "DOCUMENT",
  name: "Document",
  visible: true,
  opacity: 1,
  transform: { m00: 1, m01: 0, m02: 0, m10: 0, m11: 1, m12: 0 },
  strokeWeight: 0,
  strokeAlign: "CENTER",
  strokeJoin: "BEVEL",
  documentColorProfile: "SRGB",
});

const PAGE_GUID = { sessionID: 0, localID: 1 };
const CANVAS_COMMON = {
  phase: "CREATED",
  type: "CANVAS",
  visible: true,
  opacity: 1,
  transform: { m00: 1, m01: 0, m02: 0, m10: 0, m11: 1, m12: 0 },
  backgroundOpacity: 1,
  strokeWeight: 0,
  strokeAlign: "CENTER",
  strokeJoin: "BEVEL",
  backgroundColor: { r: 0.11764705926179886, g: 0.11764705926179886, b: 0.11764705926179886, a: 1 },
  backgroundEnabled: true,
};
nodeChanges.push(Object.assign({ guid: PAGE_GUID, parentIndex: { guid: { sessionID: 0, localID: 0 }, position: "!" }, name: scene.pageName || "Task Manager — UI Kit" }, CANVAS_COMMON));
nodeChanges.push(Object.assign({ guid: { sessionID: 0, localID: 2 }, parentIndex: { guid: { sessionID: 0, localID: 0 }, position: "~" }, name: "Internal Only Canvas" }, CANVAS_COMMON));

function emitNode(node, parentGuid, position) {
  const guid = { sessionID: 1, localID: ++localID };
  const ch = {
    guid,
    phase: "CREATED",
    parentIndex: { guid: parentGuid, position },
    type: node.type,
    name: node.name !== undefined ? node.name : "",
    visible: true,
    opacity: node.opacity !== undefined ? node.opacity : 1,
    size: { x: round2(node.w), y: round2(node.h) },
    transform: makeTransform(node),
    strokeWeight: node.strokes && node.strokes.length ? (node.strokeWeight || 1) : 0,
    strokeAlign: "INSIDE",
    strokeJoin: "MITER",
  };
  const fills = mapPaints(node.fills);
  if (fills) ch.fillPaints = fills;
  const strokes = mapPaints(node.strokes);
  if (strokes) ch.strokePaints = strokes;
  if (node.dashPattern && node.dashPattern.length) ch.dashPattern = node.dashPattern.map(Number);
  const effects = mapEffects(node.effects);
  if (effects) ch.effects = effects;
  if (node.cornerRadius) {
    ch.cornerRadius = node.cornerRadius;
    ch.rectangleTopLeftCornerRadius = node.cornerRadius;
    ch.rectangleTopRightCornerRadius = node.cornerRadius;
    ch.rectangleBottomLeftCornerRadius = node.cornerRadius;
    ch.rectangleBottomRightCornerRadius = node.cornerRadius;
  }

  if (node.type === "FRAME") {
    ch.frameMaskDisabled = node.clipsContent === false ? true : false;
    if (node.layoutMode) {
      ch.stackMode = node.layoutMode;
      ch.stackSpacing = node.itemSpacing || 0;
      ch.stackHorizontalPadding = node.paddingLeft || 0;
      ch.stackVerticalPadding = node.paddingTop || 0;
      ch.stackPaddingRight = node.paddingRight || 0;
      ch.stackPaddingBottom = node.paddingBottom || 0;
      ch.stackPrimarySizing = node.primaryAxisSizingMode === "FIXED" ? "FIXED" : "RESIZE_TO_FIT_WITH_IMPLICIT_SIZE";
      ch.stackCounterSizing = node.counterAxisSizingMode === "FIXED" ? "FIXED" : "RESIZE_TO_FIT_WITH_IMPLICIT_SIZE";
      ch.stackPrimaryAlignItems = node.primaryAxisAlignItems || "MIN";
      ch.stackCounterAlignItems = node.counterAxisAlignItems || "MIN";
      ch.stackLayoutVersion = 1;
      if (node.layoutWrap === "WRAP") ch.stackWrap = "WRAP";
    }
  } else if (node.type === "TEXT") {
    const fixed = node.textAutoResize === "HEIGHT" || node.layoutAlign === "STRETCH" || node.layoutGrow === 1;
    ch.fontSize = node.fontSize;
    ch.textAlignVertical = "TOP";
    if (node.textAlignHorizontal && node.textAlignHorizontal !== "LEFT") {
      ch.textAlignHorizontal = node.textAlignHorizontal;
    }
    const lh = node.lineHeight && node.lineHeight.unit === "PIXELS"
      ? node.lineHeight.value
      : DEFAULT_LH * node.fontSize;
    ch.lineHeight = { value: lh, units: "PIXELS" };
    ch.letterSpacing = node.letterSpacing
      ? { value: node.letterSpacing.value, units: "PIXELS" }
      : { value: 0, units: "PERCENT" };
    ch.fontName = {
      family: "Inter",
      style: node.fontStyle || "Regular",
      postscript: POSTSCRIPT[node.fontStyle] || "Inter-Regular",
    };
    ch.textData = {
      characters: node.characters,
      lines: node.characters.split("\n").map(() => ({
        lineType: "PLAIN",
        styleId: 0,
        indentationLevel: 0,
        sourceDirectionality: "AUTO",
        listStartOffset: 0,
        isFirstLineOfList: false,
      })),
    };
    ch.fontVariantCommonLigatures = true;
    ch.fontVariantContextualLigatures = true;
    ch.fontVersion = "";
    ch.textUserLayoutVersion = 5;
    ch.textExplicitLayoutVersion = 1;
    ch.textBidiVersion = 1;
    ch.emojiImageSet = "APPLE";
    ch.textDecorationSkipInk = true;
    ch.autoRename = false;
    ch.textTracking = 0;
    ch.textAutoResize = fixed ? "HEIGHT" : "WIDTH_AND_HEIGHT";
    if (node.textCase) ch.textCase = node.textCase;
  } else if (node.type === "ELLIPSE") {
    ch.arcData = { startingAngle: 0, endingAngle: 6.2831854820251465, innerRadius: 0 };
  }

  if (node.layoutAlign === "STRETCH") ch.stackChildAlignSelf = "STRETCH";
  if (node.layoutGrow === 1) ch.stackChildPrimaryGrow = 1;
  if (node.absPos) ch.stackPositioning = "ABSOLUTE";

  nodeChanges.push(ch);
  node.children.forEach((c, i) => emitNode(c, guid, positionAlphabet(i)));
}

scene.frames.forEach((f, i) => emitNode(f.tree, PAGE_GUID, positionAlphabet(i)));
console.log("nodeChanges:", nodeChanges.length, "(контент:", localID + ")");

const oldDoc = openfig.parseFig(new Uint8Array(fs.readFileSync(SOURCE_FIG)));
const doc = {
  header: { prelude: "fig-kiwi", version: oldDoc.header.version || 101 },
  schema: oldDoc.schema,
  compiledSchema: oldDoc.compiledSchema,
  message: {
    type: "NODE_CHANGES",
    sessionID: 0,
    ackID: 0,
    nodeChangeOrder: "GUID",
    nodeChanges,
    blobs: [],
  },
  nodes: nodeChanges,
  rawChunks: [],
};

const parts = openfig.encodeFigParts(doc);
const messageCompressed = new Uint8Array(zlib.zstdCompressSync(Buffer.from(parts.messageRaw), { level: 3 }));
const canvasFig = openfig.assembleCanvasFig({
  prelude: parts.prelude,
  version: parts.version,
  schemaCompressed: parts.schemaCompressed,
  messageCompressed,
  passThrough: parts.passThrough,
});
fs.writeFileSync(path.join(__dirname, "canvas-new.fig"), canvasFig);
console.log("canvas-new.fig:", canvasFig.length, "bytes");

const check = openfig.parseFigBinary(canvasFig);
console.log("reparse OK: nodes:", check.nodes.length);
const top = check.childrenMap.get("0:1") || [];
if (top.length !== scene.frames.length) {
  console.error("FRAME COUNT MISMATCH");
  process.exit(1);
}
