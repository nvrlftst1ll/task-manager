#!/usr/bin/env python3
"""render.py — растеризация scene.json (валидация раскладки + миниатюра .fig).
Использует Inter TTF, сконвертированные из woff2 приложения."""
import json, math, os, sys
from PIL import Image, ImageDraw, ImageFont

import os
HERE = os.path.dirname(os.path.abspath(__file__))
SCENE = os.path.join(HERE, "scene.json")
FONTS_DIR = os.path.join(HERE, "fonts-ttf")
METRICS = json.load(open(os.path.join(HERE, "inter-metrics.json")))
os.makedirs(FONTS_DIR, exist_ok=True)

# --- конвертация woff2 -> ttf (один раз) ---
def ensure_fonts():
    from fontTools.ttLib import TTFont
    from fontTools.varLib import instancer
    src = os.path.join(HERE, "..", "..", "src", "assets", "fonts", "inter-normal-latin.woff2")
    for w, name in [(400, "Inter-Regular"), (500, "Inter-Medium"), (600, "Inter-SemiBold"), (700, "Inter-Bold")]:
        out = os.path.join(FONTS_DIR, name + ".ttf")
        if os.path.exists(out):
            continue
        f = TTFont(src)
        inst = instancer.instantiateVariableFont(f, {"wght": w, "opsz": 14}, inplace=False, updateFontNames=False)
        # объединяем cyrillic
        f2 = TTFont(os.path.join(HERE, "..", "..", "src", "assets", "fonts", "inter-normal-cyrillic.woff2"))
        inst2 = instancer.instantiateVariableFont(f2, {"wght": w, "opsz": 14}, inplace=False, updateFontNames=False)
        cmap = inst.getBestCmap()
        for cp, gname in inst2.getBestCmap().items():
            if cp not in cmap:
                # добавляем глиф грубо: мердж таблиц — упростим: пропускаем, PIL fallback
                pass
        inst.save(out)
    return True

ensure_fonts()

_font_cache = {}
def get_font(style, size):
    weight = {"Regular": 400, "Medium": 500, "Semi Bold": 600, "Bold": 700}.get(style, 400)
    name = {400: "Inter-Regular", 500: "Inter-Medium", 600: "Inter-SemiBold", 700: "Inter-Bold"}[weight]
    key = (name, size)
    if key not in _font_cache:
        _font_cache[key] = ImageFont.truetype(os.path.join(FONTS_DIR, name + ".ttf"), size)
    return _font_cache[key]

def c2rgb(color, alpha=1.0):
    r = int(round(color.get("r", 0) * 255))
    g = int(round(color.get("g", 0) * 255))
    b = int(round(color.get("b", 0) * 255))
    a = int(round(color.get("a", 1) * alpha * 255))
    return (r, g, b, a)

def paint_color(paint):
    """Средний цвет заливки (для рендера): solid или градиент-середина."""
    if not paint:
        return None
    p = paint[0] if isinstance(paint, list) else paint
    if not p:
        return None
    if p.get("type") == "SOLID":
        return c2rgb(p["color"], p.get("opacity", 1))
    if "gradientStops" in p and p["gradientStops"]:
        stops = p["gradientStops"]
        mid = stops[len(stops) // 2]
        return c2rgb(mid["color"], mid.get("opacity", 1) if isinstance(mid, dict) else 1)
    if "color" in p:
        return c2rgb(p["color"], p.get("opacity", 1))
    return None

def rotated_poly(x, y, w, h, deg):
    cx, cy = x + w / 2, y + h / 2
    rad = math.radians(deg)
    cos, sin = math.cos(rad), math.sin(rad)
    pts = []
    for px, py in [(x, y), (x + w, y), (x + w, y + h), (x, y + h)]:
        dx, dy = px - cx, py - cy
        pts.append((cx + dx * cos - dy * sin, cy + dx * sin + dy * cos))
    return pts

def metric_advance(ch, weight):
    w = METRICS["weights"].get(str(weight))
    a = w and w["adv"].get(str(ord(ch)))
    return (a if a is not None else 1024) / METRICS["upm"]

def draw_node(d, node, ox, oy, alpha=1.0):
    x = ox + node["x"]
    y = oy + node["y"]
    w, h = node["w"], node["h"]
    op = node.get("opacity", 1) * alpha
    if op <= 0.01:
        return
    t = node["type"]
    fill = paint_color(node.get("fills"))
    stroke = paint_color(node.get("strokes"))
    sw = node.get("strokeWeight") or 0
    rot = node.get("rotation", 0)
    if t in ("FRAME", "ROUNDED_RECTANGLE"):
        radius = min(node.get("cornerRadius") or 0, w / 2, h / 2)
        if fill and fill[3] > 0:
            if rot:
                d.polygon(rotated_poly(x, y, w, h, rot), fill=fill)
            else:
                d.rounded_rectangle([x, y, x + w, y + h], radius=radius, fill=fill)
        if stroke and sw > 0 and stroke[3] > 0:
            if rot:
                pass
            else:
                d.rounded_rectangle([x, y, x + w, y + h], radius=radius, outline=stroke, width=int(sw))
    elif t == "ELLIPSE":
        if fill and fill[3] > 0:
            d.ellipse([x, y, x + w, y + h], fill=fill)
        if stroke and sw > 0 and stroke[3] > 0:
            d.ellipse([x, y, x + w, y + h], outline=stroke, width=int(sw))
    elif t == "TEXT":
        if node.get("lines"):
            style = node.get("fontStyle", "Regular")
            weight = {"Regular": 400, "Medium": 500, "Semi Bold": 600, "Bold": 700}.get(style, 400)
            size = node.get("fontSize", 13)
            font = get_font(style, max(6, int(round(size))))
            color = fill or (0, 0, 0, 255)
            lh = node.get("_lineHeightPx") or (size * 1.21)
            ascent = 1984 / 2048 * size
            ls = 0
            lsNode = node.get("letterSpacing")
            if lsNode and lsNode.get("unit") == "PIXELS":
                ls = lsNode.get("value", 0)
            for i, line in enumerate(node["lines"]):
                by = y + i * lh + ascent
                # позиционирование по метрикам .fig (PIL квантует продвижения)
                if node.get("textAlignHorizontal") == "CENTER":
                    tw = sum(metric_advance(c, weight) for c in line) * size + ls * max(0, len(line) - 1)
                    cx = x + (node["w"] - tw) / 2
                else:
                    cx = x
                for ch in line:
                    d.text((cx, by), ch, font=font, fill=color, anchor="ls")
                    cx += metric_advance(ch, weight) * size + ls
    for c in node.get("children", []):
        draw_node(d, c, x, y, op)

def render_frame(frame, scale=1.0, out=None):
    W, H = int(frame["w"] * scale), int(frame["h"] * scale)
    img = Image.new("RGBA", (max(W, 1), max(H, 1)), (30, 30, 30, 255))
    d = ImageDraw.Draw(img)
    # корень: рисуем с учётом его координат внутри страницы = 0
    draw_node(d, frame["tree"], -frame["tree"]["x"], -frame["tree"]["y"])
    if scale != 1.0:
        img = img.resize((W, H), Image.LANCZOS)
    if out:
        img.convert("RGB").save(out)
    return img

if __name__ == "__main__":
    which = sys.argv[1] if len(sys.argv) > 1 else "all"
    scene = json.load(open(SCENE))
    os.makedirs(os.path.join(HERE, "render"), exist_ok=True)
    for i, f in enumerate(scene["frames"]):
        if which != "all" and str(i) != which:
            continue
        out = os.path.join(HERE, "render", f"frame-{i:02d}.png")
        render_frame(f, 1.0, out)
        print("rendered", out, f["name"])
