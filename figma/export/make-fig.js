/* make-fig.js — сборка итогового ../../task manager.fig
 * (ZIP store: canvas.fig + thumbnail.png + meta.json + images/). */
"use strict";
const fs = require("fs");
const path = require("path");
const { zipSync } = require("fflate");
const openfig = require("openfig-core");

const HERE = __dirname;
const canvasFig = new Uint8Array(fs.readFileSync(path.join(HERE, "canvas-new.fig")));
const thumbnail = new Uint8Array(fs.readFileSync(path.join(HERE, "out", "thumbnail.png")));
const metaRaw = fs.readFileSync(path.join(HERE, "out", "meta.json"));
const TARGET = path.resolve(HERE, "..", "..", "task manager.fig");

const opts = {
  "canvas.fig": [canvasFig, { level: 0 }],
  "thumbnail.png": [thumbnail, { level: 0 }],
  "meta.json": [new Uint8Array(metaRaw), { level: 0 }],
  "images/": [new Uint8Array(0), { level: 0 }],
};
const figZip = zipSync(opts);
fs.writeFileSync(TARGET, figZip);
console.log("written:", TARGET, "->", figZip.length, "bytes");

const doc = openfig.parseFig(figZip);
console.log("verify: nodes:", doc.nodes.length,
  "| pages:", doc.nodes.filter(n => n.type === "CANVAS").map(n => n.name).join(", "),
  "| top frames:", (doc.childrenMap.get("0:1") || []).length);
