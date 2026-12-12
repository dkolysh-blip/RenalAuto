"""Сборка HiDPI-подложек архитектурного терминала (40 мест = 2x10 на зону), КПП и Ro-Ro судна.

Генерирует в renalauto/static/port/:
- yard-studio-dusk.webp  (2400x1320 — вечерний студийный режим по умолчанию)
- yard-studio-day.webp   (2400x1320 — дневной архитектурный режим)
- ship-studio.webp       (1280x304 — детализированное Ro-Ro судно из текстуры на чистой альфе)
- truck-studio.webp      (768x192 — перетонированный автовоз)

Координаты 1:1 соответствуют wideLayout() (W=1200, H=660, COLS=10, pitch=51) в renalauto/static/port.js.
"""

from __future__ import annotations

from collections import deque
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

    rng = random.Random(42)
    base = Image.new("RGB", (w, h), fallback_rgb)
    px = base.load()
    for y in range(0, h, 2):
        for x in range(0, w, 2):
            d = rng.randint(-6, 6)
            c = tuple(max(0, min(255, v + d)) for v in fallback_rgb)
            px[x, y] = c
            if x + 1 < w:
                px[x + 1, y] = c
            if y + 1 < h:
                px[x, y + 1] = c
            if x + 1 < w and y + 1 < h:
                px[x + 1, y + 1] = c
    return base


def recolor_surface(img: Image.Image, target_mean: tuple[int, int, int], contrast: float = 1.0) -> Image.Image:
    gray = ImageOps.grayscale(img)
    if contrast != 1.0:
        gray = ImageEnhance.Contrast(gray).enhance(contrast)
    g_data = gray.get_flattened_data() if hasattr(gray, "get_flattened_data") else gray.getdata()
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

    if is_dusk:
        bg_concrete = recolor_surface(tex_concrete, (32, 35, 41), contrast=1.15)
        slab_concrete = recolor_surface(tex_concrete, (40, 44, 51), contrast=1.12)
        road_asphalt = recolor_surface(tex_asphalt, (23, 26, 31), contrast=1.2)
        bay_asphalt = recolor_surface(tex_asphalt, (28, 31, 38), contrast=1.12)
        water_surf = recolor_surface(tex_water, (14, 24, 35), contrast=1.25)
        canopy_rgb = (27, 30, 36)
        canopy_rib = (43, 47, 56)
        led_rgb = (232, 184, 120, 210)
        bay_line = (255, 255, 255, 46)
        bay_corner = (255, 255, 255, 118)
        road_edge = (255, 255, 255, 64)
        dash_white = (240, 242, 246, 95)
        dash_amber = (224, 174, 88, 120)
        num_color = (225, 229, 236, 86)
        bumper_color = (62, 67, 76, 255)
        pier_trim = (196, 62, 48, 220)
        bollard_col = (18, 20, 24, 255)
        kpp_roof = (36, 40, 48, 255)
        kpp_win = (245, 200, 125, 220)
    else:
        bg_concrete = recolor_surface(tex_concrete, (196, 193, 186), contrast=0.9)
        slab_concrete = recolor_surface(tex_concrete, (212, 209, 202), contrast=0.88)
        road_asphalt = recolor_surface(tex_asphalt, (58, 63, 71), contrast=1.05)
        bay_asphalt = recolor_surface(tex_asphalt, (70, 75, 84), contrast=1.02)
        water_surf = recolor_surface(tex_water, (28, 46, 62), contrast=1.1)
        canopy_rgb = (44, 48, 56)
        canopy_rib = (66, 71, 82)
        led_rgb = (211, 34, 28, 180)
        bay_line = (255, 255, 255, 90)
        bay_corner = (255, 255, 255, 168)
        road_edge = (255, 255, 255, 125)
        dash_white = (255, 255, 255, 160)
        dash_amber = (226, 178, 86, 175)
        num_color = (255, 255, 255, 110)
        bumper_color = (166, 168, 172, 255)
        pier_trim = (206, 56, 46, 225)
        bollard_col = (34, 38, 44, 255)
        kpp_roof = (56, 62, 72, 255)
        kpp_win = (195, 212, 226, 200)

    base = bg_concrete.convert("RGBA")

    # 1. Вода и магистрали
    base.paste(water_surf, (0, S(478)))
    base.paste(road_asphalt.crop((0, 0, W, S(36))), (0, S(22)))       # трасса сверху (y=22..58, road=40)
    base.paste(road_asphalt.crop((0, S(422), W, S(458))), (0, S(422)))  # прибрежная (apron=440)
    base.paste(slab_concrete.crop((0, S(458), W, S(478))), (0, S(458)))  # причальная плита

    ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    draw = ImageDraw.Draw(ov)

    # Тень причала на воде
    for dy in range(S(30)):
        a = int(140 * (1.0 - dy / S(30)) ** 1.55) if is_dusk else int(100 * (1.0 - dy / S(30)) ** 1.5)
        draw.line([(0, S(478) + dy), (W, S(478) + dy)], fill=(4, 7, 12, a))

    # Кромка причала и дорожная разметка
    draw.rectangle([0, S(474.5), W, S(478)], fill=pier_trim)
    draw.line([(0, S(23)), (W, S(23))], fill=road_edge, width=S(1.2))
    draw.line([(0, S(57)), (W, S(57))], fill=road_edge, width=S(1.2))
    draw_dashed_h(draw, 10, 1145, 40, 14, 12, 1.5, dash_white)

    draw.line([(0, S(423)), (W, S(423))], fill=road_edge, width=S(1.2))
    draw.line([(0, S(457)), (W, S(457))], fill=road_edge, width=S(1.2))
    draw_dashed_h(draw, 10, 1190, 440, 14, 12, 1.4, dash_white)

    # Шевроны направления выезда в РФ -> Владивосток
    for cx in (1152, 1168, 1184):
        pts = [(S(cx - 4), S(35)), (S(cx + 2), S(40)), (S(cx - 4), S(45))]
        draw.line(pts, fill=(235, 238, 242, 155), width=S(1.8), joint="curve")

    # Морская зона погрузки (Корея, rampX = 380): направляющие и аппарель причала
    for i in range(7):
        rx = 357 + i * 7.5
        draw.rectangle([S(rx), S(460), S(rx + 4.2), S(473)], fill=(255, 255, 255, 72 if is_dusk else 125))
    draw.line([(S(350), S(458)), (S(350), S(474))], fill=pier_trim, width=S(1.5))
    draw.line([(S(410), S(458)), (S(410), S(474))], fill=pier_trim, width=S(1.5))

    # Причальные кнехты
    for bx in range(40, 1180, 80):
        draw.ellipse([S(bx - 3.2), S(471), S(bx + 3.2), S(477)], fill=bollard_col, outline=(255, 255, 255, 38))

    # Таможенный КПП на сухопутном выезде со стороны Китая (x = 1094..1130)
    draw.line([(S(1096), S(24)), (S(1096), S(56))], fill=(255, 255, 255, 130), width=S(2.2))  # стоп-линия КПП
    # Архитектурный навес таможни через трассу + будка КПП на обочине
    draw.rounded_rectangle([S(1092), S(20), S(1124), S(59)], radius=S(3), fill=(32, 37, 46, 175) if is_dusk else (72, 78, 88, 170), outline=(255, 255, 255, 45), width=S(1))
    draw.line([(S(1092), S(21)), (S(1092), S(58))], fill=(211, 34, 28, 220), width=S(2))
    draw.rounded_rectangle([S(1094), S(60), S(1126), S(69)], radius=S(2), fill=kpp_roof, outline=(255, 255, 255, 45), width=S(1))
    draw.rectangle([S(1098), S(59.5), S(1118), S(62)], fill=kpp_win)
    # Консоль шлагбаума (красно-белый штрих на выезде)
    draw.rectangle([S(1101), S(43), S(1103), S(58)], fill=(208, 44, 38, 230))
    draw.rectangle([S(1101), S(47), S(1103), S(51)], fill=(245, 245, 245, 235))

    font_num = load_font(S(8.5))

    # 2. Две зоны стоянок: Корея (x0=30) и Китай (x0=610), по 2 ряда x 10 мест (шаг pitch=51, 40 мест всего)
    cols = 10
    pitch = 51
    for z_idx, x0 in enumerate((30, 610)):
        zw = 570
        base.paste(slab_concrete.crop((S(x0), S(66), S(x0 + zw), S(420))), (S(x0), S(66)))
        base.paste(bay_asphalt.crop((S(x0 + 49), S(164), S(x0 + 563), S(388))), (S(x0 + 49), S(164)))
        base.paste(road_asphalt.crop((S(x0 + 8), S(58), S(x0 + 40), S(422))), (S(x0 + 8), S(58)))
        base.paste(road_asphalt.crop((S(x0 + 40), S(256), S(x0 + zw), S(296))), (S(x0 + 40), S(256)))

        draw.rounded_rectangle([S(x0), S(66), S(x0 + zw), S(420)], radius=S(6), outline=(255, 255, 255, 32 if is_dusk else 70), width=S(1.2))

        # Навес терминала сверху
        draw.rounded_rectangle([S(x0 + 46), S(74), S(x0 + zw - 8), S(106)], radius=S(4), fill=canopy_rgb)
        for rx in range(x0 + 60, x0 + zw - 12, 18):
            draw.line([(S(rx), S(75)), (S(rx), S(105))], fill=canopy_rib, width=S(1.2))
        draw.line([(S(x0 + 48), S(106.5)), (S(x0 + zw - 10), S(106.5))], fill=led_rgb, width=S(2))

        # Пунктир проездов
        draw_dashed_v(draw, x0 + 24, 62, 418, 10, 9, 1.3, dash_amber)
        draw_dashed_h(draw, x0 + 46, x0 + zw - 8, 276, 12, 10, 1.3, dash_amber)

        # 2 ряда x 10 мест (01..20)
        for row_idx, sy in enumerate((214, 338)):
            y_top, y_bot = (168, 254) if sy == 214 else (298, 384)
            far_y = y_top if sy == 214 else y_bot
            x_start = x0 + 51
            x_end = x_start + cols * pitch
            draw.line([(S(x_start), S(far_y)), (S(x_end), S(far_y))], fill=bay_line, width=S(1.3))

            for c in range(cols + 1):
                lx = x_start + c * pitch
                draw.line([(S(lx), S(y_top)), (S(lx), S(y_bot))], fill=bay_line, width=S(1.1))
                if sy == 214:
                    draw.line([(S(lx), S(y_bot - 9)), (S(lx), S(y_bot))], fill=bay_corner, width=S(1.4))
                else:
                    draw.line([(S(lx), S(y_top)), (S(lx), S(y_top + 9))], fill=bay_corner, width=S(1.4))

            for i in range(cols):
                sx = x_start + pitch / 2.0 + i * pitch
                by = 175.5 if sy == 214 else 376.5
                draw.rounded_rectangle([S(sx - 12), S(by - 1.8), S(sx + 12), S(by + 1.8)], radius=S(1.4), fill=bumper_color)
                num_str = f"{row_idx * cols + i + 1:02d}"
                ny = 247 if sy == 214 else 305
                draw.text((S(sx), S(ny)), num_str, fill=num_color, font=font_num, anchor="mm")

        # Акцентный маркер у названия зоны (текст в port.js на y=136, x=x0+82)
        accent_dot = (211, 34, 28, 235) if z_idx == 1 else (235, 238, 242, 220)
        draw.rounded_rectangle([S(x0 + 58), S(128), S(x0 + 72), S(136)], radius=S(2), fill=accent_dot)

    base = Image.alpha_composite(base, ov)

    # 3. Архитектурный свет / тени
    if is_dusk:
        for lx in (175, 445, 755, 1025):
            base = add_radial_glow(base, lx, 276, 165, 120, (255, 228, 190, 28))
            base = add_radial_glow(base, lx, 276, 48, 36, (255, 240, 214, 24))
        for lx in (240, 600, 960):
            base = add_radial_glow(base, lx, 448, 135, 62, (255, 224, 182, 24))
            base = add_radial_glow(base, lx, 520, 44, 56, (175, 212, 238, 20))
        base = add_radial_glow(base, 1110, 44, 82, 36, (255, 208, 148, 30))
    else:
        sh = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        sd = ImageDraw.Draw(sh)
        for x0 in (30, 610):
            sd.rectangle([S(x0 + 48), S(106), S(x0 + 562), S(116)], fill=(15, 18, 24, 34))
        sh = sh.filter(ImageFilter.GaussianBlur(radius=S(3)))
        base = Image.alpha_composite(base, sh)

    # Деликатная длинная тень портового крана в левом краю морской зоны (Корея)
    crane_sh = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    cd = ImageDraw.Draw(crane_sh)
    cd.polygon([(S(18), S(455)), (S(34), S(455)), (S(72), S(545)), (S(56), S(545))], fill=(5, 8, 14, 52 if is_dusk else 38))
    crane_sh = crane_sh.filter(ImageFilter.GaussianBlur(radius=S(4)))
    base = Image.alpha_composite(base, crane_sh)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    base.convert("RGB").save(out_path, "WEBP", quality=92, method=6)
    print(f"Saved {out_path} ({base.size[0]}x{base.size[1]})")


def extract_ship_from_white(src_path: Path, out_path: Path):
    """Вырезает сгенерированное орто-судно Ro-Ro с белого фона и вписывает в HiDPI-кадр 1280x304 с тенью."""
    raw = Image.open(src_path).convert("RGBA")
    rw, rh = raw.size
    px = raw.load()

    # Flood-fill с углов по близкому к белому фону (чтобы сохранить белую надстройку внутри корпуса)
    bg = [[False] * rw for _ in range(rh)]
    q = deque()
    for sx, sy in ((0, 0), (rw - 1, 0), (0, rh - 1), (rw - 1, rh - 1)):
        bg[sy][sx] = True
        q.append((sx, sy))
    while q:
        x, y = q.popleft()
        for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if 0 <= nx < rw and 0 <= ny < rh and not bg[ny][nx]:
                r, g, b, _ = px[nx, ny]
                if r >= 232 and g >= 232 and b >= 232 and max(r, g, b) - min(r, g, b) < 18:
                    bg[ny][nx] = True
                    q.append((nx, ny))

    # Мягкий край альфа-канала на 1px границе
    alpha_img = Image.new("L", (rw, rh), 255)
    apx = alpha_img.load()
    for y in range(rh):
        for x in range(rw):
            if bg[y][x]:
                apx[x, y] = 0
            else:
                r, g, b, _ = px[x, y]
                lum = (r + g + b) / 3.0
                if lum > 220:
                    near_bg = any(bg[y + dy][x + dx] for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)) if 0 <= x + dx < rw and 0 <= y + dy < rh)
                    if near_bg:
                        apx[x, y] = max(0, min(255, int((248 - lum) * 7)))

    alpha_img = alpha_img.filter(ImageFilter.GaussianBlur(radius=0.7))
    raw.putalpha(alpha_img)
    bbox = raw.getbbox()
    ship_crop = raw.crop(bbox) if bbox else raw

    # Размещаем в 1280x304 (соответствует viewport 640x152 в port.js) с отступами под корму/нос и тень
    # В port.js: s.w = 620, x = s.x - 50*k, width = 640*k -> корпус от ~50 до ~610 (100..1220 в 2x)
    target_w, target_h = 1280, 304
    hull_w, hull_h = 1136, 206
    ship_resized = ship_crop.resize((hull_w, hull_h), Image.Resampling.LANCZOS)

    # Отбрасываем аккуратную водную тень вниз-вправо от корпуса (на расширенном холсте без обрезки размытия)
    pad = 24
    sh_pad = Image.new("RGBA", (hull_w + pad * 2, hull_h + pad * 2), (0, 0, 0, 0))
    sh_core = Image.new("RGBA", ship_resized.size, (3, 6, 11, 255))
    sh_core.putalpha(ship_resized.getchannel("A").point(lambda v: int(v * 0.48)))
    sh_pad.paste(sh_core, (pad, pad))
    sh_pad = sh_pad.filter(ImageFilter.GaussianBlur(radius=9))

    canvas = Image.new("RGBA", (target_w, target_h), (0, 0, 0, 0))
    px_x, px_y = 92, 46
    canvas.alpha_composite(sh_pad, (px_x - pad + 5, px_y - pad + 8))
    canvas.alpha_composite(ship_resized, (px_x, px_y))

    canvas.save(out_path, "WEBP", quality=93, method=6)
    print(f"Saved {out_path} ({target_w}x{target_h}) from crop {ship_crop.size}")


def restyle_truck(src_path: Path, out_path: Path):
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

    roro_tex = DEFAULT_TEX_DIR / "tex-roro-ship.jpg"
    if roro_tex.exists():
        extract_ship_from_white(roro_tex, PORT_DIR / "ship-studio.webp")
    restyle_truck(PORT_DIR / "truck.webp", PORT_DIR / "truck-studio.webp")


if __name__ == "__main__":
    main()
