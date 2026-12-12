"""Нарезка и перекраска 9 узнаваемых top-down моделей авто в 8 цветов кузова (192x384 RGBA WebP)."""

from __future__ import annotations

from collections import deque
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

BRAIN_DIR = Path(r"C:\Users\User\.gemini\antigravity\brain\dd629bbc-f92a-475f-9934-fc82a9cc895e")
OUT_DIR = Path(r"C:\Users\User\projects\renal-auto\site\renalauto\static\port\cars")
SHEET_PATH = Path(r"C:\Users\User\.gemini\antigravity\brain\dd629bbc-f92a-475f-9934-fc82a9cc895e\scratch\shots\car-sprites-sheet.png")

# (slug, filename_in_brain, target_box_size_inside_192x384)
# Размеры выровнены относительно sedan-white (142x308), suv-white (146x298), van-white (150x326)
MODELS = [
    ("kia-k5", "kia_k5_dl3_topdown_1797080436231.jpg", (142, 310)),
    ("hyundai-sonata", "hyundai_sonata_dn8_topdown_1797080437070.jpg", (142, 308)),
    ("genesis-g80", "genesis_g80_topdown_1797080438422.jpg", (146, 316)),
    ("bmw-5", "bmw_5_series_top_down_ortho_1797080451748.jpg", (144, 314)),
    ("kia-sportage", "kia_sportage_nq5_topdown_v2_1797080476643.jpg", (144, 294)),
    ("kia-sorento", "kia_sorento_mq4_topdown_1797080436508.jpg", (148, 306)),
    ("hyundai-palisade", "hyundai_palisade_topdown_1797080452606.jpg", (152, 316)),
    ("kia-carnival", "kia_carnival_ka4_topdown_1797080440157.jpg", (152, 328)),
    ("zeekr-001", "zeekr_001_top_down_1797080453377.jpg", (148, 312)),
]

PAINTS = {
    "white": (236, 239, 243),
    "pearl": (244, 239, 228),
    "silver": (192, 198, 206),
    "grey": (132, 140, 150),
    "graphite": (74, 80, 90),
    "black": (28, 32, 38),
    "blue": (40, 94, 174),
    "red": (194, 36, 32),
}


def cutout_car(src_path: Path, box_size: tuple[int, int]) -> Image.Image:
    im = Image.open(src_path).convert("RGBA")
    w, h = im.size
    if w > h:
        im = im.rotate(90, expand=True)
        w, h = im.size
    px = im.load()

    # Flood-fill с углов убирает чисто-белый фон и светлую дымку студии
    bg = [[False] * w for _ in range(h)]
    q = deque()
    for sx, sy in ((0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)):
        bg[sy][sx] = True
        q.append((sx, sy))
    while q:
        x, y = q.popleft()
        for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if 0 <= nx < w and 0 <= ny < h and not bg[ny][nx]:
                r, g, b, _ = px[nx, ny]
                lum = (r + g + b) / 3.0
                sat = max(r, g, b) - min(r, g, b)
                if lum >= 233 and sat <= 14:
                    bg[ny][nx] = True
                    q.append((nx, ny))

    alpha = Image.new("L", (w, h), 255)
    apx = alpha.load()
    for y in range(h):
        for x in range(w):
            if bg[y][x]:
                apx[x, y] = 0
            else:
                r, g, b, _ = px[x, y]
                lum = (r + g + b) / 3.0
                # Мягкое сглаживание по 1-2px контуру без белого ореола
                near = any(
                    bg[y + dy][x + dx]
                    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1), (2, 0), (-2, 0), (0, 2), (0, -2))
                    if 0 <= x + dx < w and 0 <= y + dy < h
                )
                if near and lum > 205:
                    apx[x, y] = max(0, min(255, int((236 - lum) * 7.5)))
                    px[x, y] = (min(r, 170), min(g, 174), min(b, 180), apx[x, y])

    alpha = alpha.filter(ImageFilter.GaussianBlur(radius=0.6))
    im.putalpha(alpha)

    solid_bbox = im.getchannel("A").point(lambda v: 255 if v > 150 else 0).getbbox()
    crop = im.crop(solid_bbox) if solid_bbox else im
    cw, ch = crop.size
    tw, th = box_size
    scale = min(tw / cw, th / ch)
    nw, nh = max(1, round(cw * scale)), max(1, round(ch * scale))
    car_resized = crop.resize((nw, nh), Image.Resampling.LANCZOS)

    canvas = Image.new("RGBA", (192, 384), (0, 0, 0, 0))
    # Аккуратная тень на асфальте строго под силуэтом кузова
    sh = Image.new("RGBA", (192, 384), (0, 0, 0, 0))
    ox = (192 - nw) // 2
    oy = (384 - nh) // 2
    sh_body = Image.new("RGBA", (nw, nh), (4, 6, 10, 255))
    sh_body.putalpha(car_resized.getchannel("A").point(lambda v: int(v * 0.52)))
    sh.paste(sh_body, (ox + 2, oy + 4))
    sh = sh.filter(ImageFilter.GaussianBlur(radius=5))

    canvas = Image.alpha_composite(canvas, sh)
    canvas.paste(car_resized, (ox, oy), car_resized)
    return canvas


def recolor_sprite(base: Image.Image, target: tuple[int, int, int], paint_name: str) -> Image.Image:
    im = base.copy()
    w, h = im.size
    px = im.load()
    tr, tg, tb = target
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a < 20:
                continue
            # Сохраняем красные фонари, жёлтые огни и тёмные стёкла/шины
            if r > g + 22 and r > b + 22:
                continue
            if r > b + 24 and g > b + 16:
                continue
            lum = (0.299 * r + 0.587 * g + 0.114 * b)
            sat = max(r, g, b) - min(r, g, b)
            if lum < 98 or sat > 38:
                continue
            # Маска перекрашиваемой краски (плавный переход от тёмного уплотнителя 98..128)
            k = min(1.0, (lum - 98.0) / 34.0)
            shade = min(1.18, lum / 212.0)
            spec = max(0.0, (lum - 216.0) / 39.0) ** 1.4
            if paint_name == "black":
                pr = int(tr * (0.72 + 0.65 * shade) + spec * 120)
                pg = int(tg * (0.72 + 0.65 * shade) + spec * 124)
                pb = int(tb * (0.72 + 0.65 * shade) + spec * 132)
            elif paint_name == "graphite":
                pr = int(tr * shade + spec * 110)
                pg = int(tg * shade + spec * 114)
                pb = int(tb * shade + spec * 120)
            elif paint_name in ("blue", "red"):
                pr = int(tr * (0.35 + 0.72 * shade) + spec * 105)
                pg = int(tg * (0.35 + 0.72 * shade) + spec * 105)
                pb = int(tb * (0.35 + 0.72 * shade) + spec * 112)
            else:
                pr = int(tr * (0.22 + 0.80 * shade) + spec * 32)
                pg = int(tg * (0.22 + 0.80 * shade) + spec * 32)
                pb = int(tb * (0.22 + 0.80 * shade) + spec * 34)
            nr = max(0, min(255, int(r * (1.0 - k) + pr * k)))
            ng = max(0, min(255, int(g * (1.0 - k) + pg * k)))
            nb = max(0, min(255, int(b * (1.0 - k) + pb * k)))
            px[x, y] = (nr, ng, nb, a)
    return im


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    SHEET_PATH.parent.mkdir(parents=True, exist_ok=True)
    cols = ["white", "black", "blue", "red"]
    cell_w, cell_h = 110, 210
    sheet = Image.new("RGB", (len(MODELS) * cell_w + 20, len(cols) * cell_h + 44), (24, 28, 36))
    draw = ImageDraw.Draw(sheet)

    count = 0
    for mi, (slug, fname, bsize) in enumerate(MODELS):
        src = BRAIN_DIR / fname
        if not src.is_file():
            raise FileNotFoundError(f"Missing render: {src}")
        base = cutout_car(src, bsize)
        draw.text((14 + mi * cell_w, 12), slug, fill=(240, 244, 248))
        for paint_name, rgb in PAINTS.items():
            out_img = recolor_sprite(base, rgb, paint_name)
            out_path = OUT_DIR / f"{slug}-{paint_name}.webp"
            out_img.save(out_path, "WEBP", quality=88, method=6)
            count += 1
            if paint_name in cols:
                ri = cols.index(paint_name)
                thumb = out_img.resize((cell_w - 14, cell_h - 14), Image.Resampling.LANCZOS)
                sheet.paste(thumb, (10 + mi * cell_w + 7, 36 + ri * cell_h + 7), thumb)

    sheet.save(SHEET_PATH, "PNG")
    print(f"Generated {count} car sprites -> {OUT_DIR}")
    print(f"Saved contact sheet -> {SHEET_PATH}")


if __name__ == "__main__":
    main()
