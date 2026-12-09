#!/usr/bin/env python3
"""assemble.py — миниатюра (полоса всех 13 экранов) + meta.json + итоговый task manager.fig."""
import json, os, sys, datetime
from PIL import Image, ImageDraw

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from render import draw_node  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
SCENE = json.load(open(os.path.join(HERE, "scene.json")))
OUT_DIR = os.path.join(HERE, "out")
os.makedirs(OUT_DIR, exist_ok=True)

# --- 1. миниатюра: все кадры в один холст ---
PAD = 24
total_w = 0
max_h = 0
for f in SCENE["frames"]:
    total_w = max(total_w, f["x"] + f["w"])
    max_h = max(max_h, f["h"])
CANVAS_W = int(total_w + PAD * 2)
CANVAS_H = int(max_h + PAD * 2)

# рендер в полном масштабе, потом уменьшение (качество линий)
full = Image.new("RGB", (CANVAS_W, CANVAS_H), (30, 30, 30))
d = ImageDraw.Draw(full)
for f in SCENE["frames"]:
    # tree.x — позиция кадра на странице; ox=PAD размещает его на PAD+pageX
    draw_node(d, f["tree"], PAD, PAD - f["tree"]["y"])

# целевая ширина миниатюры 1600px
target_w = 1600
target_h = max(24, round(CANVAS_H * target_w / CANVAS_W))
thumb = full.resize((target_w, target_h), Image.LANCZOS)
thumb.save(os.path.join(OUT_DIR, "thumbnail.png"), optimize=True)
print(f"thumbnail: {target_w}x{target_h}, {os.path.getsize(os.path.join(OUT_DIR, 'thumbnail.png'))} bytes")

# --- 2. meta.json (структура как в исходном файле) ---
meta = {
    "client_meta": {
        "background_color": {"r": 0.11764705926179886, "g": 0.11764705926179886, "b": 0.11764705926179886, "a": 1},
        "thumbnail_size": {"width": target_w, "height": target_h},
        "render_coordinates": {"x": -PAD, "y": -PAD, "width": CANVAS_W, "height": CANVAS_H},
    },
    "file_name": "task manager",
    "developer_related_links": [],
    "exported_at": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z"),
}
json.dump(meta, open(os.path.join(OUT_DIR, "meta.json"), "w"), ensure_ascii=False)
print("meta.json:", meta["exported_at"])
