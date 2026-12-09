"""Синхронизация с публичным Telegram-каналом @RenalautoChina (https://t.me/s/RenalautoChina).

Менеджеры публикуют в канале проверенные автомобили из Кореи и Китая с уже посчитанной
ценой во Владивостоке. Парсер забирает публичную веб-ленту канала (без прав администратора
и без дополнительных токенов), извлекает фотографии, характеристики и точную цену менеджера
и сохраняет их как объявления площадки `tg` на сайте.
"""

from __future__ import annotations

import html
import re
from datetime import datetime
from typing import Any

from .. import i18n
from ..models import Listing
from .base import Source, SourceError

CHANNEL_WEB_URL = "https://t.me/s/{channel}"

_TITLE_PATTERNS = (
    re.compile(r"(?:Вашему вниманию представлен|Для вас представлен)\s+([^\n🔹◾️🟣\u20e3\ufe0f🔥✨⚡️]+)", re.I),
)
_FLAG_CLEAN_RE = re.compile(r"[\U0001F1E6-\U0001F1FF🔹◾️🟣▫️🎄🆕⚡️✨🔥✔️]+")
_YEAR_RE = re.compile(r"Год выпуска\s*:\s*(20\d{2})(?:[-./](\d{1,2}))?", re.I)
_MILEAGE_RE = re.compile(r"Пробег\s*:\s*([\d\s.,]+)\s*км", re.I)
_HP_RE = re.compile(r"Мощность(?:\s+двигателя)?\s*:\s*(\d{2,4})\s*л\.?\s*с", re.I)
_ENGINE_RE = re.compile(r"Двигатель\s*:\s*([^\n🔹◾️🟣\u20e3\ufe0f🔑🪙💰]+)", re.I)
_DRIVE_RE = re.compile(r"Привод\s*:\s*([^\n🔹◾️🟣\u20e3\ufe0f]+)", re.I)
_COLOR_RE = re.compile(r"Цвет\s*:\s*([^\n🔹◾️🟣\u20e3\ufe0f]+)", re.I)
_PRICE_RE = re.compile(r"Цена\s*:\s*([\d\s.,'`]+)\s*₽", re.I)

_KNOWN_MAKES = (
    "Mercedes-Benz", "Land Rover", "Volkswagen", "Chevrolet", "Renault Korea",
    "Hyundai", "Genesis", "Kia", "BMW", "Audi", "Porsche", "Mini", "Smart",
    "Toyota", "Lexus", "Honda", "Mazda", "Nissan", "Infiniti", "Subaru", "Mitsubishi", "Suzuki",
    "Geely", "Changan", "Chery", "Haval", "Tank", "Exeed", "Jetour", "Omoda", "Jaecoo",
    "BYD", "Zeekr", "LiXiang", "Voyah", "Avatr", "Xiaomi", "XPeng", "NIO", "Leapmotor",
    "ORA", "Jetta", "Buick", "Cadillac", "Lincoln", "Ford", "Hongqi", "GAC", "Dongfeng", "BAIC", "Wuling", "Baojun",
)


def _split_make_model(raw_title: str) -> tuple[str | None, str | None, str]:
    clean = _FLAG_CLEAN_RE.sub(" ", raw_title)
    clean = re.sub(r"\s+[1-9]\s*$", "", clean)
    clean = re.sub(r"\s+", " ", clean).strip(" .,-–—")
    for mk in _KNOWN_MAKES:
        if clean.lower().startswith(mk.lower() + " ") or clean.lower() == mk.lower():
            rest = clean[len(mk):].strip()
            model = rest.split()[0] if rest else mk
            two = " ".join(rest.split()[:2])
            if two.lower() in {"good cat", "santa fe", "grand starex", "model 3", "model y", "all new", "the new"} or "series" in two.lower():
                model = " ".join(rest.split()[:3]) if two.lower() in {"all new", "the new"} else two
            return mk, model, clean
    parts = clean.split()
    if not parts:
        return None, None, clean
    return parts[0], (parts[1] if len(parts) > 1 else parts[0]), clean


def parse_channel_html(html_text: str, channel: str = "RenalautoChina") -> list[Listing]:
    """Разбирает HTML публичной страницы `https://t.me/s/<channel>` в список Listing."""
    chunks = html_text.split('data-post="')[1:]
    items: list[Listing] = []
    for ch in chunks:
        post_ref = ch.split('"', 1)[0]  # например, RenalautoChina/42960
        if "/" not in post_ref:
            continue
        _, post_id = post_ref.split("/", 1)
        t_m = re.search(r'<div class="tgme_widget_message_text[^"]*"[^>]*>(.*?)</div>', ch, re.S)
        if not t_m:
            continue
        raw_html = re.sub(r"<br\s*/?>", "\n", t_m.group(1), flags=re.I)
        text = html.unescape(re.sub(r"<[^>]+>", " ", raw_html))
        text = re.sub(r"[ \t]+", " ", text)
        text = re.sub(r"\n\s*\n+", "\n", text).strip()

        title_raw = None
        for pat in _TITLE_PATTERNS:
            m = pat.search(text)
            if m:
                title_raw = m.group(1).strip()
                break
        if not title_raw:
            continue

        price_m = _PRICE_RE.search(text)
        price_digits = re.sub(r"\D", "", price_m.group(1)) if price_m else ""
        price_rub = int(price_digits) if len(price_digits) >= 6 else None
        if not price_rub:
            continue

        make, model, clean_title = _split_make_model(title_raw)
        is_kr = ("ЮЖНОЙ КОРЕИ" in text.upper() or "ИЗ КОРЕИ" in text.upper() or "🇰🇷" in text
                 or (make or "").lower() in {"hyundai", "kia", "genesis", "renault korea"}) and "🇨🇳" not in text
        country = "KR" if is_kr else "CN"

        year_m = _YEAR_RE.search(text)
        year = int(year_m.group(1)) if year_m else None
        year_month = f"{year_m.group(1)}-{int(year_m.group(2)):02d}" if (year_m and year_m.group(2)) else None

        mil_m = _MILEAGE_RE.search(text)
        mil_digits = re.sub(r"\D", "", mil_m.group(1)) if mil_m else ""
        mileage_km = int(mil_digits) if mil_digits else None

        hp_m = _HP_RE.search(text)
        power_hp = int(hp_m.group(1)) if hp_m else None

        eng_m = _ENGINE_RE.search(text)
        eng_raw = re.sub(r"\s+[1-9]\s*$", "", eng_m.group(1).strip(" .,-")) if eng_m else ""
        is_diesel = bool(re.search(r"дизель|diesel|\b\d{3}d\b|\b2\.0d\b|\b2\.2d\b|\btdi\b", f"{eng_raw} {clean_title}", re.I))
        fuel = "Электро" if "электро" in eng_raw.lower() or "электро" in text.lower() else (
            "Дизель" if is_diesel else (
                "Гибрид" if "гибрид" in eng_raw.lower() or "hybrid" in clean_title.lower() else "Бензин"
            )
        )
        disp_m = re.search(r"(\d)[.,](\d)", eng_raw) or re.search(r"\b([1-4])[.,](\d)\b", clean_title)
        displacement_cc = int(round((int(disp_m.group(1)) + int(disp_m.group(2)) / 10) * 1000)) if disp_m and fuel != "Электро" else None

        drive_m = _DRIVE_RE.search(text)
        drive = re.sub(r"\s+[1-9]\s*$", "", drive_m.group(1).strip(" .,-")) if drive_m else None

        color_m = _COLOR_RE.search(text)
        color = re.sub(r"\s+[1-9]\s*$", "", color_m.group(1).strip(" .,-")) if color_m else None

        photos = re.findall(r"tgme_widget_message_photo_wrap[^>]*background-image:url\('([^']+)'\)", ch)
        vthumbs = re.findall(r"tgme_widget_message_video_thumb[^>]*background-image:url\('([^']+)'\)", ch)
        videos = re.findall(r'<video[^>]*src="([^"]+)"', ch)
        all_photos = list(dict.fromkeys([*photos, *vthumbs]))
        if not all_photos:
            continue

        time_m = re.search(r'<time[^>]*datetime="([^"]+)"', ch)
        listed_at = None
        if time_m:
            try:
                listed_at = datetime.fromisoformat(time_m.group(1))
            except ValueError:
                pass

        extra: dict[str, Any] = {
            "manager_turnkey_rub": price_rub,
            "tg_channel": channel,
            "tg_post_url": f"https://t.me/{channel}/{post_id}",
            "photos": all_photos,
            "detail_loaded": True,
        }
        if displacement_cc:
            extra["displacement"] = f"{displacement_cc}cc"
        if power_hp:
            extra["power_hp"] = power_hp
        if drive:
            extra["drive"] = drive
        if color:
            extra["color"] = color
        if year_month:
            extra["year_month"] = year_month
        if videos:
            extra["video_url"] = videos[0]

        items.append(
            Listing(
                source="tg",
                external_id=post_id,
                country=country,
                url=f"https://t.me/{channel}/{post_id}",
                title=clean_title,
                make=i18n.make(make) or make,
                model=i18n.model(model) or model,
                year=year,
                mileage_km=mileage_km,
                price=float(price_rub),
                currency="RUB",
                fuel=fuel,
                location="Южная Корея" if country == "KR" else "Китай",
                photo=all_photos[0],
                listed_at=listed_at,
                extra=extra,
            )
        )
    items.sort(key=lambda x: int(x.external_id) if x.external_id.isdigit() else 0, reverse=True)
    return items


class TelegramChannelSource(Source):
    name = "tg"
    country = "KR"
    currency = "RUB"
    min_poll_interval = 180

    def __init__(self, *args: Any, **kwargs: Any):
        super().__init__(*args, **kwargs)
        ch = (self.settings.company_telegram_channel or "https://t.me/RenalautoChina").rstrip("/").rsplit("/", 1)[-1].lstrip("@")
        self.channel = ch or "RenalautoChina"

    async def fetch_latest(self, limit: int = 20, **_: Any) -> list[Listing]:
        url = CHANNEL_WEB_URL.format(channel=self.channel)
        resp = await self.client.get(url, headers={"Accept": "text/html,application/xhtml+xml"})
        if resp.status_code >= 400:
            raise SourceError(f"tg: HTTP {resp.status_code} for {url}")
        found = parse_channel_html(resp.text, self.channel)
        if len(found) < min(limit, 8) and found:
            oldest = min((int(x.external_id) for x in found if x.external_id.isdigit()), default=0)
            if oldest > 1:
                resp2 = await self.client.get(url, params={"before": oldest}, headers={"Accept": "text/html,application/xhtml+xml"})
                if resp2.status_code == 200:
                    more = parse_channel_html(resp2.text, self.channel)
                    seen = {x.external_id for x in found}
                    found.extend(x for x in more if x.external_id not in seen)
        found.sort(key=lambda x: int(x.external_id) if x.external_id.isdigit() else 0, reverse=True)
        return found[:limit]
