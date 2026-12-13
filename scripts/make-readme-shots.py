#!/usr/bin/env python3
"""Пост-обработка сырых скриншотов приложения для readme-users.md:
скругление углов, мягкая тень и градиентный фон-подложка.
Выход: task-manager/docs/screenshots/*.png"""
from PIL import Image, ImageDraw, ImageFilter
import os

RAW = "/home/z/my-project/task-manager/test-results/readme"
OUT = "/home/z/my-project/task-manager/docs/screenshots"
os.makedirs(OUT, exist_ok=True)

RADIUS = 28          # скругление скриншота
MARGIN = 60          # поля подложки вокруг скриншота
SHADOW_BLUR = 26
SHADOW_OFFSET = 16


def rounded_mask(size, radius):
    mask = Image.new("L", size, 0)
    d = ImageDraw.Draw(mask)
    d.rounded_rectangle([0, 0, size[0] - 1, size[1] - 1], radius=radius, fill=255)
    return mask


def vertical_gradient(size, top, bottom):
    (w, h) = size
    base = Image.new("RGB", (1, h))
    px = base.load()
    for y in range(h):
        t = y / max(h - 1, 1)
        px[0, y] = tuple(int(top[i] + (bottom[i] - top[i]) * t) for i in range(3))
    return base.resize((w, h))


def radial_glow(size, color, strength=70):
    glow = Image.new("L", size, 0)
    d = ImageDraw.Draw(glow)
    (w, h) = size
    d.ellipse([int(-w * 0.15), int(-h * 0.35), int(w * 0.75), int(h * 0.55)], fill=strength)
    glow = glow.filter(ImageFilter.GaussianBlur(120))
    overlay = Image.new("RGBA", size, color + (0,))
    overlay.putalpha(glow.point(lambda v: v))
    return overlay


def process(name, out, top, bottom, glow):
    shot = Image.open(os.path.join(RAW, name)).convert("RGB")
    (w, h) = shot.size
    canvas = vertical_gradient((w + 2 * MARGIN, h + 2 * MARGIN), top, bottom)
    # мягкое пятно света сверху-слева
    glow_rgba = radial_glow(canvas.size, glow)
    canvas = Image.alpha_composite(canvas.convert("RGBA"), glow_rgba)

    # тень
    shadow = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow)
    sd.rounded_rectangle(
        [MARGIN, MARGIN + SHADOW_OFFSET, MARGIN + w, MARGIN + h + SHADOW_OFFSET],
        radius=RADIUS,
        fill=(20, 15, 12, 110),
    )
    shadow = shadow.filter(ImageFilter.GaussianBlur(SHADOW_BLUR))
    canvas = Image.alpha_composite(canvas, shadow)

    # скриншот со скруглёнными углами
    mask = rounded_mask((w, h), RADIUS)
    canvas.paste(shot, (MARGIN, MARGIN), mask)

    canvas.convert("RGB").save(os.path.join(OUT, out), optimize=True)
    print(out, canvas.size)


# Персиковые градиенты — фирменная «Розовое золото»-гамма
process("raw-hero.png", "hero-pink-gold.png", (255, 238, 228), (255, 215, 199), (255, 244, 236))
process("raw-task-window.png", "task-window.png", (253, 219, 196), (247, 202, 176), (255, 240, 230))
process("raw-theme-editor.png", "theme-editor.png", (255, 232, 214), (252, 205, 186), (255, 245, 240))
process("raw-settings-themes.png", "settings-themes.png", (255, 233, 220), (250, 210, 190), (255, 246, 240))
# Тёмная «Океан»-гамма для тёмной доски
process("raw-board-dark.png", "board-dark.png", (16, 27, 46), (32, 58, 95), (110, 160, 230))
