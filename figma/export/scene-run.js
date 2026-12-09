/* scene-run.js — прогон плагина ../plugin/code.js через мок Figma API,
 * расчёт auto-layout и экспорт сцены в scene.json. Запуск из figma/export/. */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const { figmaMock, notifyLog, layout, missingChars } = require("./figma-mock.js");
const PLUGIN = path.resolve(__dirname, "..", "plugin", "code.js");

let doneResolve;
const done = new Promise((r) => { doneResolve = r; });
figmaMock.closePlugin = () => doneResolve();

const code = fs.readFileSync(PLUGIN, "utf8");
const sandbox = {
  figma: figmaMock,
  console,
  setTimeout, clearTimeout, Promise, Math, JSON, Object, Array, String, Number,
};
vm.createContext(sandbox);

(async () => {
  try {
    vm.runInContext(code, sandbox, { filename: "code.js" });
  } catch (e) {
    console.error("PLUGIN EVAL ERROR:", e.message);
    console.error(e.stack.split("\n").slice(0, 6).join("\n"));
    process.exit(1);
  }
  await Promise.race([done, new Promise((r) => setTimeout(r, 15000))]);

  console.log("notify:", notifyLog.join(" | ").slice(0, 300));
  const page = figmaMock.pages[0];
  if (!page) { console.error("no page created"); process.exit(1); }
  console.log("page:", page.name, "| top-level frames:", page.children.length);

  for (const f of page.children) layout(f, {});

  const stats = { nodes: 0, frames: 0, texts: 0, rects: 0, ellipses: 0, badSizes: 0 };
  function absPos(node, ax, ay) {
    const x = ax + (node._x || 0);
    const y = ay + (node._y || 0);
    node._ax = x; node._ay = y;
    stats.nodes++;
    if (node.type === "FRAME") stats.frames++;
    if (node.type === "TEXT") stats.texts++;
    if (node.type === "ROUNDED_RECTANGLE") stats.rects++;
    if (node.type === "ELLIPSE") stats.ellipses++;
    if (!isFinite(node._fw) || !isFinite(node._fh) || node._fw < 0 || node._fh < 0) {
      stats.badSizes++;
      if (stats.badSizes < 8) console.error("bad size:", node.type, JSON.stringify(node.name));
    }
    for (const c of node.children) absPos(c, x, y);
  }
  for (const f of page.children) absPos(f, f._x, f._y);

  function ser(node) {
    const o = {
      type: node.type,
      name: node.name,
      x: node._x, y: node._y,
      w: node._fw, h: node._fh,
      rotation: node._rotation || 0,
      opacity: node.opacity,
      visible: node.visible,
      fills: node.fills,
      strokes: node.strokes,
      strokeWeight: node.strokeWeight,
      dashPattern: node.dashPattern,
      effects: node.effects,
      cornerRadius: node.cornerRadius,
      clipsContent: node.clipsContent,
      layoutMode: node.layoutMode,
      itemSpacing: node.itemSpacing,
      paddingTop: node.paddingTop, paddingRight: node.paddingRight,
      paddingBottom: node.paddingBottom, paddingLeft: node.paddingLeft,
      primaryAxisSizingMode: node.primaryAxisSizingMode,
      counterAxisSizingMode: node.counterAxisSizingMode,
      primaryAxisAlignItems: node.primaryAxisAlignItems,
      counterAxisAlignItems: node.counterAxisAlignItems,
      layoutWrap: node.layoutWrap,
      layoutAlign: node.layoutAlign,
      layoutGrow: node.layoutGrow,
      absPos: node._absPos || undefined,
    };
    if (node.type === "TEXT") {
      o.characters = node.characters;
      o.fontStyle = node.fontName.style;
      o.fontSize = node.fontSize;
      o.lineHeight = node.lineHeight;
      o.letterSpacing = node.letterSpacing;
      o.textCase = node.textCase;
      o.textAlignHorizontal = node.textAlignHorizontal;
      o.textAutoResize = node.textAutoResize === "HEIGHT" ? "HEIGHT" : "WIDTH_AND_HEIGHT";
      o.lines = node._lines;
      o._lineHeightPx = node._lineHeightPx;
    }
    if (node.type === "ELLIPSE") o.arcData = node.arcData;
    o.children = node.children.map(ser);
    return o;
  }
  const scene = {
    pageName: page.name,
    frames: page.children.map((f) => ({
      name: f.name, x: f._x, y: f._y, w: f._fw, h: f._fh,
      tree: ser(f),
    })),
  };
  fs.writeFileSync(path.join(__dirname, "scene.json"), JSON.stringify(scene));
  console.log("stats:", JSON.stringify(stats));
  console.log("missing chars:", [...missingChars].slice(0, 20).join(", ") || "none");
  for (const f of scene.frames) {
    console.log(`  [${f.w.toFixed(0)}x${f.h.toFixed(0)}] ${f.name} @${f.x.toFixed(0)},${f.y.toFixed(0)}`);
  }
  if (stats.badSizes > 0) process.exit(1);
})().catch((e) => { console.error("RUN ERROR:", e); process.exit(1); });
