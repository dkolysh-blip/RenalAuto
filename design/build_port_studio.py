"""Сборка HiDPI-подложек архитектурного терминала и транспорта для сцены порта.

Генерирует в renalauto/static/port/:
- yard-studio-dusk.webp  (2400x1320 — вечерний студийный режим по умолчанию)
- yard-studio-day.webp   (2400x1320 — дневной архитектурный режим)
- ship-studio.webp       (перетонированный паром на точной альфа-маске ship.webp)
- truck-studio.webp      (перетонированный автовоз на точной альфа-маске truck.webp)

Координаты 1:1 соответствуют wideLayout() (W=1200, H=660) в renalauto/static/port.js.
"""

from __future__ import annotations

import os
from pathlib import Path
import random

from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter, ImageFont, ImageOps


ROOT = Path(__file__).resolve().parent.parent
PORT_DIR = ROOT / "renalauto" / "static" / "port"
DEFAULT_TEX_DIR = Path(
    os.environ.get(
        "PORT_TEX_DIR",
        r"C:\Users\User\.gemini\antigravity\brain\dd629bbc-f92a-475f-9934-fc82a9cc895e\scratch\port_tex",
    )
)

LOGICAL_W, LOGICAL_H = 1200, 660
SCALE = 2
W, H = LOGICAL_W * SCALE, LOGICAL_H * SCALE


def S(val: float) -> int:
    return int(round(val * SCALE))


def tile_texture(path: Path, size: tuple[int, int], tile_px: int, fallback_rgb: tuple[int, int, int]) -> Image.Image:
    w, h = size
    if path.exists():
        src = Image.open(path).convert("RGB").resize((tile_px, tile_px), Image.Resampling.LANCZOS)
        # Зеркальная склейка 2x2 исключает любые заметные швы при тайлинге
        mirror = Image.new("RGB", (tile_px * 2, tile_px * 2))
        mirror.paste(src, (0, 0))
        mirror.paste(ImageOps.mirror(src), (tile_px, 0))
        mirror.paste(ImageOps.flip(src), (0, tile_px))
        mirror.paste(ImageOps.flip(ImageOps.mirror(src)), (tile_px, tile_px))
        out = Image.new("RGB", (w, h))
        mw, mh = mirror.size
        for y in range(0, h, mh):
            for x in range(0, w, mw):
                out.paste(mirror, (x, y))
        return out

    # Запасная процедурная микротекстура, если внешние текстуры недоступны
    rng = random.Random(42)
    base = Image.new("RGB", (w, h), fallback_rgb)
    px = base.load()
    for y in range(0, h, 2):
        for x in range(0, w, 2):
            d = rng.randint(-6, 6)
            r = max(0, min(255, fallback_rgb[0] + d))
            g = max(0, min(255, fallback_rgb[1] + d))
            b = max(0, min(255, fallback_rgb[2] + d))
            px[x, y] = (r, g, b)
            if x + 1 < w:
                px[x + 1, y] = (r, g, b)
            if y + 1 < h:
                px[x, y + 1] = (r, g, b)
            if x + 1 < w and y + 1 < h:
                px[x + 1, y + 1] = (r, g, b)
    return base


def recolor_surface(img: Image.Image, target_mean: tuple[int, int, int], contrast: float = 1.0) -> Image.Image:
    """Сдвигает тональность бесшовной текстуры к целевому цвету, сохраняя зерно и фактуру."""
    gray = ImageOps.grayscale(img)
    if contrast != 1.0:
        gray = ImageEnhance.Contrast(gray).enhance(contrast)
    # Нормализуем вокруг середины 128 и переносим на target_mean
    g_data = gray.getdata()
    mean_g = sum(g_data) / max(1, len(g_data))
    tr, tg, tb = target_mean
    lut_r = [max(0, min(255, int(tr + (i - mean_g) * 0.72))) for i in range(256)]
    lut_g = [max(0, min(255, int(tg + (i - mean_g) * 0.72))) for i in range(256)]
    lut_b = [max(0, min(255, int(tb + (i - mean_g) * 0.72))) for i in range(256)]
    return Image.merge("RGB", (gray.point(lut_r), gray.point(lut_g), gray.point(lut_b)))


def load_font(size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    for candidate in (
        Path(r"C:\Windows\Fonts\segoeuib.ttf"),
        Path(r"C:\Windows\Fonts\segoeui.ttf"),
        Path(r"C:\Windows\Fonts\arialbd.ttf"),
        Path(r"C:\Windows\Fonts\arial.ttf"),
        Path("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"),
    ):
        if candidate.exists():
            try:
                return ImageFont.truetype(str(candidate), size)
            except OSError:
                continue
    return ImageFont.load_default(size=size)


def add_radial_glow(canvas: Image.Image, cx: float, cy: float, rx: float, ry: float, color: tuple[int, int, int, int]):
    ov = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(ov)
    d.ellipse([S(cx - rx), S(cy - ry), S(cx + rx), S(cy + ry)], fill=color)
    ov = ov.filter(ImageFilter.GaussianBlur(radius=S(min(rx, ry) * 0.42)))
    return Image.alpha_composite(canvas, ov)


def draw_dashed_h(draw: ImageDraw.ImageDraw, x0: float, x1: float, y: float, dash: float, gap: float, width: float, fill: tuple[int, int, int, int]):
    x = x0
    w_px = max(1, S(width))
    while x < x1:
        nx = min(x + dash, x1)
        draw.line([(S(x), S(y)), (S(nx), S(y))], fill=fill, width=w_px)
        x += dash + gap


def draw_dashed_v(draw: ImageDraw.ImageDraw, x: float, y0: float, y1: float, dash: float, gap: float, width: float, fill: tuple[int, int, int, int]):
    y = y0
    w_px = max(1, S(width))
    while y < y1:
        ny = min(y + dash, y1)
        draw.line([(S(x), S(y)), (S(x), S(ny))], fill=fill, width=w_px)
        y += dash + gap


def build_yard(mode: str, tex_asphalt: Image.Image, tex_concrete: Image.Image, tex_water: Image.Image, out_path: Path):
    is_dusk = mode == "dusk"

    # Базовые материалы под режим (dusk = вечерний студийный графит, day = тёплый светло-архитектурный бетон)
    if is_dusk:
        bg_concrete = recolor_surface(tex_concrete, (32, 35, 41), contrast=1.15)
        slab_concrete = recolor_surface(tex_concrete, (40, 44, 51), contrast=1.12)
        road_asphalt = recolor_surface(tex_asphalt, (23, 26, 31), contrast=1.2)
        bay_asphalt = recolor_surface(tex_asphalt, (28, 31, 38), contrast=1.12)
        water_surf = recolor_surface(tex_water, (14, 24, 35), contrast=1.25)
        canopy_rgb = (27, 30, 36)
        canopy_rib = (43, 47, 56)
        led_rgb = (232, 184, 120, 210)
        bay_line = (255, 255, 255, 48)
        bay_corner = (255, 255, 255, 115)
        road_edge = (255, 255, 255, 64)
        dash_white = (240, 242, 246, 95)
        dash_amber = (224, 174, 88, 120)
        num_color = (225, 229, 236, 92)
        bumper_color = (62, 67, 76, 255)
        pier_trim = (196, 62, 48, 220)  # сдержанный фирменный тёпло-красный акцент кромки причала
        bollard_col = (18, 20, 24, 255)
    else:
        bg_concrete = recolor_surface(tex_concrete, (196, 193, 186), contrast=0.9)
        slab_concrete = recolor_surface(tex_concrete, (212, 209, 202), contrast=0.88)
        road_asphalt = recolor_surface(tex_asphalt, (58, 63, 71), contrast=1.05)
        bay_asphalt = recolor_surface(tex_asphalt, (70, 75, 84), contrast=1.02)
        water_surf = recolor_surface(tex_water, (28, 46, 62), contrast=1.1)
        canopy_rgb = (44, 48, 56)
        canopy_rib = (66, 71, 82)
        led_rgb = (211, 34, 28, 180)
        bay_line = (255, 255, 255, 92)
        bay_corner = (255, 255, 255, 165)
        road_edge = (255, 255, 255, 125)
        dash_white = (255, 255, 255, 160)
        dash_amber = (226, 178, 86, 175)
        num_color = (255, 255, 255, 118)
        bumper_color = (166, 168, 172, 255)
        pier_trim = (206, 56, 46, 225)
        bollard_col = (34, 38, 44, 255)

    base = bg_concrete.convert("RGBA")

    # 1. Акватория (y = 478..660) + глубокое затенение у стенки причала
    base.paste(water_surf, (0, S(478)))
    # Верхняя трасса автовоза (y = 22..58, центр road = 40)
    base.paste(road_asphalt.crop((0, 0, W, S(36))), (0, S(22)))
    # Прибрежный проезд (y = 422..458, центр apron = 440)
    base.paste(road_asphalt.crop((0, S(422), W, S(458))), (0, S(422)))
    # Причальная плита (y = 458..478)
    base.paste(slab_concrete.crop((0, S(458), W, S(478))), (0, S(458)))

    ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    draw = ImageDraw.Draw(ov)

    # Тень причала и лёгкий градиент глубины воды
    for dy in range(S(28)):
        a = int(130 * (1.0 - dy / S(28)) ** 1.6) if is_dusk else int(95 * (1.0 - dy / S(28)) ** 1.5)
        draw.line([(0, S(478) + dy), (W, S(478) + dy)], fill=(4, 7, 12, a))

    # Архитектурная кромка причала и линии на дорогах
    draw.rectangle([0, S(474.5), W, S(478)], fill=pier_trim)
    draw.line([(0, S(23)), (W, S(23))], fill=road_edge, width=S(1.2))
    draw.line([(0, S(57)), (W, S(57))], fill=road_edge, width=S(1.2))
    draw_dashed_h(draw, 10, 1145, 40, 14, 12, 1.5, dash_white)

    draw.line([(0, S(423)), (W, S(423))], fill=road_edge, width=S(1.2))
    draw.line([(0, S(457)), (W, S(457))], fill=road_edge, width=S(1.2))
    draw_dashed_h(draw, 10, 1190, 440, 14, 12, 1.4, dash_white)

    # Выезд к Владивостоку (деликатные направляющие шевроны справа на трассе)
    for cx in (1152, 1168, 1184):
        pts = [(S(cx - 4), S(35)), (S(cx + 2), S(40)), (S(cx - 4), S(45))]
        draw.line(pts, fill=(235, 238, 242, 150), width=S(1.8), joint="curve")

    # Лёгкая маркировка аппарели парома на причале возле rampX = 380
    for i in range(7):
        rx = 356 + i * 7.5
        draw.rectangle([S(rx), S(461), S(rx + 4), S(472)], fill=(255, 255, 255, 58 if is_dusk else 110))

    # Причальные кнехты вдоль кромки причала
    for bx in range(40, 1180, 80):
        draw.ellipse([S(bx - 3.2), S(471), S(bx + 3.2), S(477)], fill=bollard_col, outline=(255, 255, 255, 35))

    font_num = load_font(S(9.5))

    # Две зоны стоянок (KR: x0=30, CN: x0=610) с точными координатами из port.js wideLayout()
    for z_idx, x0 in enumerate((30, 610)):
        zw = 570
        # Плита зоны
        base.paste(slab_concrete.crop((S(x0), S(66), S(x0 + zw), S(420))), (S(x0), S(66)))
        # Парковочное полотно (оба ряда + центральная аллея)
        base.paste(bay_asphalt.crop((S(x0 + 48), S(164), S(x0 + 564), S(388))), (S(x0 + 48), S(164)))
        # Вертикальный заезд в зону слева (cx = x0 + 24)
        base.paste(road_asphalt.crop((S(x0 + 8), S(58), S(x0 + 40), S(422))), (S(x0 + 8), S(58)))
        # Аллея между рядами (a = 276)
        base.paste(road_asphalt.crop((S(x0 + 40), S(256), S(x0 + zw), S(296))), (S(x0 + 40), S(256)))

        # Бордюр зоны
        draw.rounded_rectangle([S(x0), S(66), S(x0 + zw), S(420)], radius=S(6), outline=(255, 255, 255, 32 if is_dusk else 70), width=S(1.2))

        # Архитектурный павильон/навес терминала сверху (вместо деревьев и травы)
        draw.rounded_rectangle([S(x0 + 46), S(74), S(x0 + zw - 8), S(106)], radius=S(4), fill=canopy_rgb)
        for rx in range(x0 + 60, x0 + zw - 12, 18):
            draw.line([(S(rx), S(75)), (S(rx), S(105))], fill=canopy_rib, width=S(1.2))
        # Тонкая светящаяся архитектурная линия вдоль передней кромки навеса
        draw.line([(S(x0 + 48), S(106.5)), (S(x0 + zw - 10), S(106.5))], fill=led_rgb, width=S(2))

        # Пунктир въезда (cx = x0 + 24) и центральной аллеи (a = 276)
        draw_dashed_v(draw, x0 + 24, 62, 418, 10, 9, 1.3, dash_amber)
        draw_dashed_h(draw, x0 + 46, x0 + zw - 8, 276, 12, 10, 1.3, dash_amber)

        # Места парковки: rows = [214, 338], 8 колонок, шаг 64 (sx = x0 + 82 + i * 64)
        for row_idx, sy in enumerate((214, 338)):
            y_top, y_bot = (168, 254) if sy == 214 else (298, 384)
            far_y = y_top if sy == 214 else y_bot
            # Дальняя сплошная линия ряда
            draw.line([(S(x0 + 50), S(far_y)), (S(x0 + 50 + 8 * 64), S(far_y))], fill=bay_line, width=S(1.4))

            for c in range(9):
                lx = x0 + 50 + c * 64
                draw.line([(S(lx), S(y_top)), (S(lx), S(y_bot))], fill=bay_line, width=S(1.2))
                # Короткие яркие уголки-акценты со стороны аллеи
                if sy == 214:
                    draw.line([(S(lx), S(y_bot - 10)), (S(lx), S(y_bot))], fill=bay_corner, width=S(1.5))
                else:
                    draw.line([(S(lx), S(y_top)), (S(lx), S(y_top + 10))], fill=bay_corner, width=S(1.5))

            for i in range(8):
                sx = x0 + 82 + i * 64
                # Тонкий колёсоотбойник внутри места
                by = 176 if sy == 214 else 376
                draw.rounded_rectangle([S(sx - 15), S(by - 2), S(sx + 15), S(by + 2)], radius=S(1.5), fill=bumper_color)
                # Номер места со стороны аллеи
                num_str = f"{row_idx * 8 + i + 1:02d}"
                ny = 247 if sy == 214 else 305
                draw.text((S(sx), S(ny)), num_str, fill=num_color, font=font_num, anchor="mm")

        # Деликатный фирменный акцент-маркер рядом с подписью зоны (в port.js текст в y=136, x=x0+88)
        accent_dot = (211, 34, 28, 235) if z_idx == 1 else (235, 238, 242, 220)
        draw.rounded_rectangle([S(x0 + 58), S(128), S(x0 + 72), S(136)], radius=S(2), fill=accent_dot)

    base = Image.alpha_composite(base, ov)

    # 2. Вечернее архитектурное освещение (мягкие световые пятна от мачт и отражения на воде)
    if is_dusk:
        for lx in (170, 440, 750, 1020):
            base = add_radial_glow(base, lx, 276, 155, 115, (255, 232, 198, 24))
        for lx in (240, 600, 960):
            base = add_radial_glow(base, lx, 448, 130, 58, (255, 226, 188, 22))
            base = add_radial_glow(base, lx, 525, 36, 48, (180, 215, 235, 16))
        # Тёплый луч вдоль выездного коридора справа
        base = add_radial_glow(base, 1135, 40, 90, 28, (255, 215, 165, 20))
    else:
        # Лёгкая студийная мягкая тень под навесами днём
        sh = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        sd = ImageDraw.Draw(sh)
        for x0 in (30, 610):
            sd.rectangle([S(x0 + 48), S(106), S(x0 + 562), S(116)], fill=(15, 18, 24, 34))
        sh = sh.filter(ImageFilter.GaussianBlur(radius=S(3)))
        base = Image.alpha_composite(base, sh)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    base.convert("RGB").save(out_path, "WEBP", quality=92, method=6)
    print(f"Saved {out_path} ({base.size[0]}x{base.size[1]})")


def restyle_ship(src_path: Path, out_path: Path):
    """Перетонирует паром на точной альфа-маске ship.webp, сохраняя посадку 24 машин на палубе."""
    im = Image.open(src_path).convert("RGBA")
    r, g, b, a = im.split()
    lum = ImageOps.grayscale(im.convert("RGB"))
    # Маппинг яркости корпуса: тёмный стальной-графитовый корпус, палуба цвета асфальта, рубка светло-серая
    # Чтобы не трогать красный дымоход (r - g > 45), делаем маску красных пикселей
    px_rgb = im.convert("RGB").load()
    px_lum = lum.load()
    out = Image.new("RGBA", im.size)
    px_out = out.load()
    px_a = a.load()
    w, h = im.size
    for y in range(h):
        for x in range(w):
            alpha = px_a[x, y]
            if alpha == 0:
                px_out[x, y] = (0, 0, 0, 0)
                continue
            cr, cg, cb = px_rgb[x, y]
            l = px_lum[x, y]
            if cr - cg > 40 and cr - cb > 40:
                # Фирменный красный акцент трубы
                px_out[x, y] = (205, 42, 36, alpha)
            elif l > 180:
                # Светлая рубка/надстройка — тёплый архитектурный металлик
                px_out[x, y] = (min(255, int(l * 0.96)), min(255, int(l * 0.95)), min(255, int(l * 0.93)), alpha)
            else:
                # Тёмно-графитовый корпус + палуба (убираем синеву старого корпуса)
                v = max(14, min(140, int(l * 0.78)))
                px_out[x, y] = (v, v + 3, v + 8, alpha)
    out.save(out_path, "WEBP", quality=93, method=6)
    print(f"Saved {out_path} ({w}x{h})")


def restyle_truck(src_path: Path, out_path: Path):
    """Перетонирует автовоз на точной альфа-маске truck.webp в премиальный графит + тёплое серебро кабины."""
    im = Image.open(src_path).convert("RGBA")
    r, g, b, a = im.split()
    lum = ImageOps.grayscale(im.convert("RGB"))
    px_rgb = im.convert("RGB").load()
    px_lum = lum.load()
    out = Image.new("RGBA", im.size)
    px_out = out.load()
    px_a = a.load()
    w, h = im.size
    for y in range(h):
        for x in range(w):
            alpha = px_a[x, y]
            if alpha == 0:
                px_out[x, y] = (0, 0, 0, 0)
                continue
            cr, cg, cb = px_rgb[x, y]
            l = px_lum[x, y]
            if cr > 155 and cg > 65 and cb < 65:
                # Тёплые янтарные габариты автовоза
                px_out[x, y] = (232, 160, 48, alpha)
            elif cr - cg > 45:
                px_out[x, y] = (208, 44, 38, alpha)
            elif l > 175:
                px_out[x, y] = (min(255, int(l * 0.97)), min(255, int(l * 0.96)), min(255, int(l * 0.94)), alpha)
            else:
                v = max(16, min(130, int(l * 0.85)))
                px_out[x, y] = (v, v + 2, v + 5, alpha)
    out.save(out_path, "WEBP", quality=93, method=6)
    print(f"Saved {out_path} ({w}x{h})")


def main():
    tex_asphalt = tile_texture(DEFAULT_TEX_DIR / "tex-asphalt-dark.jpg", (W, H), 512, (26, 29, 34))
    tex_concrete = tile_texture(DEFAULT_TEX_DIR / "tex-concrete-pier.jpg", (W, H), 512, (62, 66, 74))
    tex_water = tile_texture(DEFAULT_TEX_DIR / "tex-water-dark.jpg", (W, H), 512, (16, 28, 40))

    build_yard("dusk", tex_asphalt, tex_concrete, tex_water, PORT_DIR / "yard-studio-dusk.webp")
    build_yard("day", tex_asphalt, tex_concrete, tex_water, PORT_DIR / "yard-studio-day.webp")
    restyle_ship(PORT_DIR / "ship.webp", PORT_DIR / "ship-studio.webp")
    restyle_truck(PORT_DIR / "truck.webp", PORT_DIR / "truck-studio.webp")


if __name__ == "__main__":
    main()
