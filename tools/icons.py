#!/usr/bin/env python3
"""Renders the PWA icon set (flat orange tile, white TW mark)."""
import os
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FONT = "/workspace/assets-fonts/SpaceGrotesk-700.ttf"

C1 = (255, 130, 72)
C2 = (224, 78, 24)
DARK = (10, 11, 13)


def gradient(size):
    img = Image.new("RGB", (size, size), C1)
    px = img.load()
    for y in range(size):
        for x in range(size):
            t = (x / size * 0.35 + y / size * 0.65)
            px[x, y] = (
                int(C1[0] + (C2[0] - C1[0]) * t),
                int(C1[1] + (C2[1] - C1[1]) * t),
                int(C1[2] + (C2[2] - C1[2]) * t),
            )
    return img


def icon(size, maskable=False, radius_ratio=0.22):
    base = gradient(size).convert("RGBA")
    # soft light from the top-left, feathered so no edge shows
    glow = Image.new("L", (size, size), 0)
    gd = ImageDraw.Draw(glow)
    for i in range(18):
        f = 1 - i / 18
        gd.ellipse([-size * 0.6 + i * size * 0.012, -size * 0.75 + i * size * 0.012,
                    size * 0.95 - i * size * 0.012, size * 0.75 - i * size * 0.012],
                   fill=int(46 * f * f))
    white = Image.new("RGBA", (size, size), (255, 255, 255, 0))
    white.putalpha(glow)
    base = Image.alpha_composite(base, white)

    d = ImageDraw.Draw(base)
    scale = 0.40 if maskable else 0.48
    font = ImageFont.truetype(FONT, int(size * scale))
    text = "TW"
    box = d.textbbox((0, 0), text, font=font)
    w, h = box[2] - box[0], box[3] - box[1]
    x = (size - w) / 2 - box[0]
    y = (size - h) / 2 - box[1] - size * 0.02
    d.text((x + size * 0.004, y + size * 0.008), text, font=font, fill=(0, 0, 0, 40))
    d.text((x, y), text, font=font, fill=(255, 255, 255, 255))


    if not maskable:
        # round the corners for the "any" purpose icons
        mask = Image.new("L", (size, size), 0)
        ImageDraw.Draw(mask).rounded_rectangle([0, 0, size - 1, size - 1], radius=int(size * radius_ratio), fill=255)
        out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
        out.paste(base, (0, 0), mask)
    else:
        out = base
    return out


jobs = [
    ("icon-192.png", 192, False),
    ("icon-512.png", 512, False),
    ("icon-maskable-512.png", 512, True),
    ("apple-touch-icon.png", 180, False),
    ("favicon-32.png", 32, False),
]
for name, size, maskable in jobs:
    im = icon(size, maskable, radius_ratio=0.0 if name == "apple-touch-icon.png" else 0.22)
    im.save(os.path.join(ROOT, name))
    print(name, im.size)

# og image
og = Image.new("RGB", (1200, 630), DARK)
ogd = ImageDraw.Draw(og)
mark = icon(320)
og.paste(mark, (110, 155), mark)
f1 = ImageFont.truetype(FONT, 96)
ogd.text((490, 210), "TW HUB", font=f1, fill=(244, 244, 241))
f2 = ImageFont.truetype("/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.otf", 34)
ogd.text((492, 330), "직접 만든 웹앱·게임 38개", font=f2, fill=(180, 180, 176))
f3 = ImageFont.truetype("/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.otf", 24)
ogd.text((492, 392), "Rust + WebAssembly 검색 · PWA", font=f3, fill=(255, 130, 80))
og.save(os.path.join(ROOT, "og.png"))
print("og.png")
