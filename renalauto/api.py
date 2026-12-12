"""HTTP API + сайт (страницы рендерятся на сервере — их индексируют поисковики)."""

from __future__ import annotations

import asyncio
import hashlib
import hmac
import json
import logging
import re
import statistics
import time
from collections import defaultdict, deque
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager, suppress
from datetime import date
from pathlib import Path
from typing import Any, Literal
from urllib.parse import quote, urlencode

import httpx
from fastapi import Depends, FastAPI, HTTPException, Query, Request
from fastapi.responses import HTMLResponse, PlainTextResponse, RedirectResponse, Response, StreamingResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from starlette.exceptions import HTTPException as StarletteHTTPException
from pydantic import BaseModel, Field

from . import __version__, i18n
from .config import Settings
from . import customs
from .customs import TurnkeyCalc, turnkey
from .eligibility import RULES_AS_OF, engine_kind
from .events import EventHub
from .models import (LEAD_KIND_LABELS, STOCK_STATUS_LABELS, Lead, LeadIn, LeadStatus, Listing, ListingEvent, SavedFilter,
                     StockCar, StockIn, StockUpdate)
from .notify import TelegramNotifier
from .og import money, render_car
from .poller import Poller
from .rates import Rates
from .shopbot import ShopBot
from .sources import REGISTRY, Source, build_sources
from .storage import Storage
from .describe import describe
from .view import car_view, fmt_int, scene_car, sprite_file
from .vin.decoder import VinDecoded, decode
from .vin.report import VinReport, build_report, build_report_for_plate, looks_like_plate

log = logging.getLogger(__name__)
HERE = Path(__file__).parent
SSE_KEEPALIVE = 15
PAGE_SIZE = 24
POLICY_DATE = "20 октября 2026 г."  # дата редакции /privacy — менять вместе с текстом
PORT_PER_ZONE = 56  # мест в зоне терминала (Корея / Китай): 4 ряда × 14
SHOP_LIMIT = 30  # сколько машин бот для покупателей даёт пролистать за один подбор
RAIL_CARS = 12  # карточек с фото в витрине под схемой стоянки (3 ряда по 4)
CATALOG_SCAN = 1500  # сколько объявлений перебирает каталог, когда фильтр считается по цене с растаможкой
PORT_SCAN = 600  # сколько свежих объявлений перебирает пульт подбора
RATES_REFRESH = 6 * 3600

# Значение фильтра «топливо» -> как оно пишется на площадках
FUELS: dict[str, tuple[str, list[str]]] = {
    "petrol": ("Бензин", ["가솔린", "汽油"]),
    "diesel": ("Дизель", ["디젤", "柴油"]),
    "hybrid": ("Гибрид", ["하이브리드", "混", "增程"]),
    "electric": ("Электро", ["전기", "纯电", "电动"]),
    "lpg": ("Газ", ["LPG"]),
}
SORTS = [
    ("new", "Сначала новые"),
    ("price_asc", "Сначала дешёвые"),
    ("price_desc", "Сначала дорогие"),
    ("year_desc", "Сначала свежие по году"),
    ("mileage_asc", "С меньшим пробегом"),
]
POPULAR_MAKES = [
    "Hyundai", "Kia", "Genesis", "Chevrolet", "Renault Korea", "KG Mobility", "BMW", "Mercedes-Benz", "Audi",
    "Volkswagen", "Toyota", "Lexus", "Honda", "Nissan", "BYD", "Geely", "Changan", "Chery", "Haval", "Li Auto",
    "Zeekr", "Lynk & Co", "Tesla", "Volvo", "Porsche",
]

LEADS_PER_WINDOW = 5
ADMIN_COOKIE = "admin_token"
LEADS_WINDOW = 600


class IngestBody(BaseModel):
    collector: str | None = None
    fetched: int = 0
    listings: list[Listing] = Field(default_factory=list, max_length=3000)


class LeadUpdate(BaseModel):
    status: LeadStatus | None = None
    manager_note: str | None = None


class PageFilters(BaseModel):
    country: Literal["KR", "CN"] | None = None
    make: str | None = None
    model: str | None = None
    year_from: int | None = None
    mileage_max: int | None = None
    price_max: int | None = None
    fuel: str | None = None
    budget: int | None = None  # цена с растаможкой, ₽ — как ползунок на стоянке
    q: str | None = None
    sort: str = "new"
    page: int = 1

    def query(self, **extra: Any) -> str:
        """Тот же выбор фильтров в адресе — для переключателя «Стоянка / Список» и «Показать ещё»."""
        params = {"budget": self.budget, "country": self.country, "year_from": self.year_from, "make": self.make,
                  "model": self.model, "q": self.q, **extra}
        return urlencode({k: v for k, v in params.items() if v})


def _clean(value: str | None) -> str | None:
    value = (value or "").strip()
    return value or None


def _int(value: str | None) -> int | None:
    try:
        return int(str(value).replace(" ", "")) if value not in (None, "") else None
    except ValueError:
        return None


def page_filters(request: Request) -> PageFilters:
    q = request.query_params
    return PageFilters(
        country=q.get("country") if q.get("country") in ("KR", "CN") else None,
        make=_clean(q.get("make")),
        model=_clean(q.get("model")),
        year_from=_int(q.get("year_from")),
        mileage_max=_int(q.get("mileage_max")),
        price_max=_int(q.get("price_max")),
        fuel=q.get("fuel") if q.get("fuel") in FUELS else None,
        budget=_int(q.get("budget")) or None,
        q=_clean(q.get("q")),
        sort=q.get("sort") if q.get("sort") in dict(SORTS) else "new",
        page=max(1, _int(q.get("page")) or 1),
    )


def load_offices() -> list[dict[str, Any]]:
    """Офисы компании для подвала, блока доверия и разметки для поисковиков: renalauto/offices.json.

    Каждый: {"city": "Калуга", "in": "в Калуге", "address": "ул. …" или null, "postal", "region", "note", "url" (2ГИС)}.
    """
    try:
        items = json.loads((HERE / "offices.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    return [o for o in items if isinstance(o, dict) and o.get("city")]


def load_reviews() -> list[dict[str, Any]]:
    """Отзывы из 2ГИС для лендинга: renalauto/reviews.json, переносятся вручную — только настоящие.

    Каждый: {"name": "Иван", "date": "2026-09-12", "rating": 5, "text": "…", "car": "Kia K5"} (car — необязательно).
    """
    try:
        items = json.loads((HERE / "reviews.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    items = [r for r in items if isinstance(r, dict) and r.get("name") and r.get("text")]
    # сначала подробные отзывы с настоящим именем, «Городской житель» и «Имя скрыто» — в конце
    anon = lambda r: r["name"] in ("Городской житель", "Имя скрыто") or len(r["name"].replace(" ", "")) < 4
    return sorted(items, key=lambda r: (anon(r), -min(len(r["text"]), 300)))


def load_model_credits() -> list[dict[str, Any]]:
    """Авторы 3D-моделей машин на стоянке (лицензия CC BY требует указать автора): renalauto/model_credits.json."""
    try:
        return json.loads((HERE / "model_credits.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []


def _asset_version() -> str:
    """Версия статики по содержимому файлов: после обновления браузер сразу берёт новые css/js."""
    digest = hashlib.sha1(__version__.encode())
    for path in sorted((HERE / "static").glob("*")):
        if path.is_file():  # media/ (видео) версионируется по имени файла
            digest.update(path.read_bytes())
    return digest.hexdigest()[:10]


def create_app(settings: Settings | None = None, sources: dict[str, Source] | None = None) -> FastAPI:
    settings = settings or Settings()
    rates = Rates(
        {
            "KRW": settings.rate_krw_rub,
            "CNY": settings.rate_cny_rub,
            "USD": settings.rate_usd_rub,
            "EUR": settings.rate_eur_rub,
            "JPY": getattr(settings, "rate_jpy_rub", 0.52),
        }
    )
    lead_hits: dict[str, deque[float]] = defaultdict(deque)

    async def refresh_rates_forever() -> None:
        while True:
            await rates.refresh(force=True)
            await asyncio.sleep(RATES_REFRESH)

    async def sync_tg_channel_forever(storage: Storage) -> None:
        from .sources.tg_channel import TelegramChannelSource
        src = TelegramChannelSource(settings)
        try:
            while True:
                try:
                    items = await src.fetch_latest(limit=12)
                    for it in items:
                        storage.upsert(it)
                except asyncio.CancelledError:
                    raise
                except Exception as exc:  # noqa: BLE001
                    log.warning("tg channel sync failed: %s", exc)
                await asyncio.sleep(240)
        finally:
            await src.aclose()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        storage = Storage(settings.db_path)
        storage.only_sources = settings.sources or None  # на сайте — только площадки из SOURCES
        srcs = sources if sources is not None else build_sources(settings)
        hub = EventHub()
        notifier = TelegramNotifier(settings, storage=storage)
        poller = Poller(settings, storage, srcs, hub, notifier)
        app.state.storage, app.state.sources, app.state.hub, app.state.poller = storage, srcs, hub, poller
        app.state.notifier = notifier
        if settings.poller_enabled:
            poller.start()
        notifier.start()  # бот слушает /start из ссылки в админке — так подключаются чаты для заявок
        shop = app.state.shop = ShopBot(settings.telegram_catalog_bot_token, find_cars=shop_cars, top_makes=shop_makes,
                                        create_lead=shop_lead, site_url=settings.site_url, company=settings.company_name)
        shop.start()
        rates_task = asyncio.create_task(refresh_rates_forever()) if settings.rates_live else None
        tg_sync_task = asyncio.create_task(sync_tg_channel_forever(storage)) if settings.poller_enabled else None
        if not settings.admin_token:
            log.warning("ADMIN_TOKEN не задан: заявки и служебные функции недоступны")
        try:
            yield
        finally:
            for t in (rates_task, tg_sync_task):
                if t:
                    t.cancel()
                    with suppress(asyncio.CancelledError):
                        await t
            await poller.stop()
            await shop.aclose()
            await notifier.aclose()
            for source in srcs.values():
                await source.aclose()
            storage.close()

    app = FastAPI(
        title=settings.company_name,
        description="Объявления с вторичного рынка Кореи и Китая в реальном времени + проверка по VIN",
        version=__version__,
        lifespan=lifespan,
    )
    app.mount("/static", StaticFiles(directory=HERE / "static"), name="static")
    assets_v = _asset_version()
    app.state.assets_v = assets_v

    @app.middleware("http")
    async def no_stale_pages(request: Request, call_next):
        # Страницы всегда перепроверяются у сервера: после обновления сайта браузер не покажет старую версию.
        # Статика (css/js) версионируется через ?v=, её можно кэшировать.
        response = await call_next(request)
        if response.headers.get("content-type", "").startswith("text/html"):
            response.headers["Cache-Control"] = "no-cache"
        elif request.url.path.startswith("/static/") and response.status_code == 200:
            # файл с ?v= меняет адрес вместе с содержимым — браузер может хранить его год и не перепроверять
            versioned = request.query_params.get("v") == assets_v or request.url.path.startswith("/static/fonts/")
            response.headers["Cache-Control"] = (
                "public, max-age=31536000, immutable" if versioned else "public, max-age=86400")
        return response
    templates = Jinja2Templates(directory=HERE / "templates")
    offices = load_offices()
    # разметка организации для поисковиков: одно юрлицо, офисы — отдельными адресами
    org = {"@context": "https://schema.org", "@type": "AutoDealer", "name": settings.company_name, "url": settings.site_url,
           "telephone": settings.company_hotline or settings.company_phone, "email": settings.company_email,
           "legalName": settings.company_legal_name, "areaServed": "RU",
           "department": [{"@type": "AutoDealer", "name": f"{settings.company_name} — {o['city']}",
                           "telephone": settings.company_hotline or settings.company_phone,
                           "address": {"@type": "PostalAddress", "addressCountry": "RU", "addressRegion": o.get("region"),
                                       "addressLocality": o["city"], "streetAddress": o["address"],
                                       "postalCode": o.get("postal")}, **({"hasMap": o["url"]} if o.get("url") else {})}
                          for o in offices if o.get("address")]}
    org_jsonld = json.dumps({k: v for k, v in org.items() if v}, ensure_ascii=False).replace("</", "<\\/")
    templates.env.globals.update(
        lead_kinds=LEAD_KIND_LABELS,
        company=settings.company_name,
        company_phone=settings.company_phone,
        company_hotline=settings.company_hotline,
        # SMS для тех, кто не хочет ставить MAX: номер без пробелов и скобок, текст уже набран
        company_sms=("sms:" + re.sub(r"[^\d+]", "", settings.company_phone) + "?&body=" + quote("Здравствуйте! Хочу подобрать автомобиль"))
        if settings.company_phone else None,
        company_max=settings.company_max,
        company_telegram=settings.company_telegram,
        company_telegram_channel=settings.company_telegram_channel,
        company_instagram=settings.company_instagram,
        company_email=settings.company_email,
        company_legal_name=settings.company_legal_name,
        company_requisites=settings.company_requisites,
        # ИНН и ОГРН отдельно — для блока «Проверьте нас»: человек проверяет юрлицо в ФНС сам
        company_inn=(re.search(r"ИНН\s*(\d{10,12})", settings.company_requisites or "") or [None, None])[1],
        company_ogrn=(re.search(r"ОГРН\s*(\d{13,15})", settings.company_requisites or "") or [None, None])[1],
        company_address=settings.company_address,
        offices=offices,
        company_trademark=settings.company_trademark,
        org_jsonld=org_jsonld,
        company_vk=settings.company_vk,
        ym_id=settings.ym_id,
        company_2gis_rating=settings.company_2gis_rating,
        company_2gis_reviews=settings.company_2gis_reviews,
        model_credits=load_model_credits(),
        company_2gis=settings.company_2gis,
        company_avito=settings.company_avito,
        deal=dict(fee=settings.deal_fee_rub, deposit=settings.deal_deposit_rub, pick_days=settings.deal_pick_days,
                  invoice_days=settings.deal_invoice_days, delivery_weeks=settings.deal_delivery_weeks),
        site_url=settings.site_url,
        rules_as_of=RULES_AS_OF,
        fmt=fmt_int,
        asset_version=assets_v,
    )

    def header_rates() -> list[dict[str, Any]]:
        """Курсы для шапки: по ним посчитаны цены в рублях на сайте; изменение — к предыдущему курсу ЦБ."""
        out = []
        for code, k, digits, sym, name in (("USD", 1, 2, "$", "доллар"), ("EUR", 1, 2, "€", "евро"),
                                           ("CNY", 1, 2, "¥", "юань"), ("KRW", 1000, 2, "₩", "1000 вон")):
            v = rates.get(code)
            if not v:
                continue
            prev = rates.prev.get(code)
            delta = round((v - prev) * k, digits) if prev else 0
            out.append({"code": code, "sym": sym, "name": name, "per": k, "value": f"{v * k:.{digits}f}".replace(".", ","),
                        "delta": f"{abs(delta):.{digits}f}".replace(".", ",") if delta else None, "up": delta > 0})
        return out

    def rates_date() -> str | None:
        d = rates.date
        return f"{d[8:10]}.{d[5:7]}" if d else None

    def render(request: Request, name: str, status_code: int = 200, **context: Any) -> HTMLResponse:
        context.update(year=date.today().year, rates_source=rates.source, header_rates=header_rates(), rates_date=rates_date())
        shop = getattr(request.app.state, "shop", None)  # ссылка на бота появляется, когда он ответил Telegram
        context.setdefault("catalog_bot", shop.username if shop else None)
        return templates.TemplateResponse(request, name, context, status_code=status_code)

    def storage_of(request: Request) -> Storage:
        return request.app.state.storage

    def source_of(request: Request, name: str) -> Source:
        source = request.app.state.sources.get(name)
        if source is None:
            raise HTTPException(404, f"Площадка {name!r} не подключена")
        return source

    def require_admin(request: Request) -> None:
        if not settings.admin_token:
            raise HTTPException(403, "ADMIN_TOKEN не задан в .env — служебные функции отключены")
        token = (request.headers.get("X-Admin-Token") or request.query_params.get("token")
                 or request.cookies.get(ADMIN_COOKIE) or "").strip()
        if not hmac.compare_digest(token.encode(), settings.admin_token.encode()):
            raise HTTPException(403, "Нужен токен администратора")

    def admin_gate(request: Request) -> Response | None:
        """Вход в админку для людей: без пароля — форма входа; пароль из формы запоминается в браузере на 30 дней."""
        typed = (request.query_params.get("token") or "").strip()
        try:
            require_admin(request)
        except HTTPException as exc:
            return render(request, "admin_login.html", status_code=403, wrong=bool(typed),
                          disabled=not settings.admin_token, detail=exc.detail)
        if typed:  # убираем пароль из адресной строки: дальше браузер предъявляет его сам
            response = RedirectResponse(request.url.path, status_code=303)
            response.set_cookie(ADMIN_COOKIE, typed, max_age=30 * 86400, httponly=True, samesite="strict",
                                secure=request.url.scheme == "https" or request.headers.get("x-forwarded-proto") == "https")
            return response
        return None

    def client_ip(request: Request) -> str:
        forwarded = request.headers.get("X-Forwarded-For")
        if forwarded:
            return forwarded.split(",")[0].strip()
        return request.client.host if request.client else "?"

    def catalog_query(f: PageFilters, limit: int, offset: int) -> dict[str, Any]:
        """Каталог с теми же фильтрами, что на стоянке: бюджет с растаможкой, страна, год, марка и модель из справочника.

        Возвращает машины страницы, есть ли ещё, сколько всего нашлось (None — не считали) и «больше N» (перебрали не всё)."""
        storage: Storage = app.state.storage
        index = make_index(storage)
        pairs = None
        if f.make and any(mk == f.make for mk, _ in index):  # марка из справочника — точные исходные написания
            pairs = [(mk, md) for (mk_ru, md_ru), raws in index.items()
                     if mk_ru == f.make and (not f.model or md_ru == f.model) for mk, md in raws]
        legacy = bool(f.mileage_max or f.price_max or f.fuel) or bool(f.make and pairs is None) or bool(f.model and pairs is None)

        def rows(n: int, skip: int) -> list:
            if legacy:  # старые ссылки: марка текстом, пробег, топливо, цена на площадке
                return storage.search(
                    country=f.country, make=f.make, model=f.model, year_from=f.year_from, mileage_max=f.mileage_max,
                    price_usd_max=(f.price_max / rates.get("USD")) if f.price_max and rates.get("USD") else None,
                    fuels=FUELS[f.fuel][1] if f.fuel else None, sort=f.sort, passable_only=True, limit=n, offset=skip)
            if pairs is not None and not pairs:
                return []
            return storage.search_pairs(pairs, country=f.country, year_from=f.year_from, limit=n, sort=f.sort, offset=skip)

        if not (f.budget or f.q):
            got = rows(limit + 1, offset)
            total = None
            if not legacy:
                total = (storage.count_pairs(pairs, country=f.country, year_from=f.year_from) if pairs
                         else 0 if pairs is not None else storage.count_passable(country=f.country, year_from=f.year_from))
            return {"cars": [priced(car_view(l, rates)) for l in got[:limit]], "has_more": len(got) > limit,
                    "total": total, "total_more": False}
        words = [[a.lower() for a in i18n.search_aliases(w)] for w in (f.q or "").split()]
        scanned, found = rows(CATALOG_SCAN, 0), []
        for l in scanned:
            v = priced(car_view(l, rates))
            if f.budget and not (v.turnkey and v.turnkey <= f.budget):
                continue
            text = f"{l.title} {l.make or ''} {l.model or ''} {v.title}".lower()
            if all(any(a in text for a in aliases) for aliases in words):
                found.append(v)
        return {"cars": found[offset:offset + limit], "has_more": len(found) > offset + limit,
                "total": len(found), "total_more": len(scanned) >= CATALOG_SCAN}

    cc_seen: dict[tuple[str, str], list[int]] = defaultdict(list)  # объёмы по модели — из объявлений, где он указан

    def guess_cc(v) -> tuple[int | None, bool]:
        """Объём двигателя: из объявления, иначе типичный для модели по другим объявлениям, иначе 1,5 л для Китая.

        Второе значение — True, если объём угадан: цена тогда показывается «от»."""
        cc = v.eligibility.displacement_cc
        key = (v.make or "", v.model or "")
        if cc:
            seen = cc_seen[key]
            if len(seen) < 50:
                seen.append(cc)
            return cc, False
        if cc_seen.get(key):
            return int(statistics.median(cc_seen[key])), True
        return (1500, True) if v.listing.country == "CN" else (None, False)

    def quote_car(v) -> dict[str, Any]:
        """Машина для сцены + ориентировочная цена с растаможкой (мощность не известна — считаем по льготе до 160 л.с.)."""
        car = scene_car(v)
        car["src"] = v.source_name
        l, eur = v.listing, rates.get("EUR")
        engine = engine_kind(l)
        cc, guessed = guess_cc(v) if engine != "ev" else (v.eligibility.displacement_cc, False)
        mgr_rub = l.extra.get("manager_turnkey_rub")
        if mgr_rub:
            years = (date.today().year - l.year) if l.year else 3
            age = "new" if years < 3 else "mid" if years <= 5 else "old"
            car["turnkey"] = int(mgr_rub)
            car["turnkey_from"] = False
            car["cc_guessed"] = False
            car["manager_post"] = l.extra.get("tg_post_url") or l.url
            car["power_hp"] = l.extra.get("power_hp")
            car["drive"] = l.extra.get("drive")
            car["calc"] = {"country": l.country, "engine": engine, "age": age, "cc": cc or 0, "price": int(mgr_rub)}
            car["lines"] = [
                {"k": "car", "rub": None},
                {"k": "duty", "rub": None, "note": "включено в расчёт менеджера"},
                {"k": "fees", "rub": None},
                {"k": "fee", "rub": settings.deal_fee_rub},
            ]
            car["age_note"] = "точный расчёт менеджера из @RenalautoChina"
        elif v.price_rub and l.year and eur and (cc or engine == "ev"):
            years = date.today().year - l.year
            age = "new" if years < 3 else "mid" if years <= 5 else "old"
            q = turnkey(price_rub=v.price_rub, cc=cc or 0, hp=150, age=age, engine=engine, eur_rub=eur,
                        fee_rub=settings.deal_fee_rub, papers_rub=settings.deal_papers_rub,
                        logistics_rub=settings.deal_logistics_kr_rub if l.country == "KR" else settings.deal_logistics_cn_rub)
            car["turnkey"] = q.total_rub
            car["turnkey_from"] = q.total_is_from or guessed
            car["cc_guessed"] = guessed
            car["calc"] = {"country": l.country, "engine": engine, "age": age, "cc": cc or 0, "price": round(v.price_rub)}
            # расклад для карточки: машина, пошлина, сборы (утильсбор + таможенный), комиссия; без суммы — «посчитает менеджер»
            by = {ln.title: ln for ln in q.lines}
            duty = next((ln for t, ln in by.items() if t.startswith("Таможенная пошлина")), None)
            fees = [ln.rub for t, ln in by.items() if t in ("Утилизационный сбор", "Таможенный сбор") and ln.rub]
            car["lines"] = [
                {"k": "car", "rub": by["Автомобиль"].rub},
                {"k": "duty", "rub": duty.rub if duty else None, "note": duty.note if duty else None},
                {"k": "fees", "rub": sum(fees) if fees else None},
                {"k": "fee", "rub": settings.deal_fee_rub},
            ]
            car["age_note"] = {"new": "машина до 3 лет", "mid": "машина 3–5 лет", "old": "машина старше 5 лет"}[age]
        return car

    def priced(v):
        """Та же ориентировочная цена с растаможкой, что на сцене порта, — для каталога и страницы машины."""
        if v.eligibility.verdict == "bad":  # непроходной машине льготный расчёт не показываем
            return v
        q = quote_car(v)
        if q.get("turnkey"):
            v.turnkey, v.quote = q["turnkey"], q
        return v

    # --- бот для покупателей (renalauto/shopbot.py): те же машины и цены, что на сайте ---

    def shop_cars(country: str | None, budget: int | None, make: str | None) -> list[dict[str, Any]]:
        """До SHOP_LIMIT самых свежих проходных машин под страну, бюджет с растаможкой и марку."""
        storage: Storage = app.state.storage
        if make:
            pairs = [(mk, md) for (mk_ru, _md), raws in make_index(storage).items() if mk_ru == make for mk, md in raws]
            rows = storage.search_pairs(pairs, country=country, limit=PORT_SCAN) if pairs else []
        else:
            rows = storage.search(country=country, passable_only=True, limit=PORT_SCAN)
        found: list[dict[str, Any]] = []
        for l in rows:
            v = priced(car_view(l, rates))
            if v.eligibility.verdict == "bad" or (make and v.make != make):
                continue
            if budget and not (v.turnkey and v.turnkey <= budget):
                continue
            if len(found) >= SHOP_LIMIT:
                for car in found:
                    car["more"] = True
                break
            found.append({"source": l.source, "external_id": l.external_id, "path": v.path,
                          "title": v.title + (f", {l.year}" if l.year else ""), "year": l.year, "mileage_km": l.mileage_km,
                          "fuel": v.fuel, "city": v.city, "photo": v.photos[0] if v.photos else None,
                          "turnkey": v.turnkey, "price_rub": v.price_rub})
        return found

    def shop_makes(country: str | None) -> list[str]:
        """Марки для кнопок бота — по числу объявлений в выбранной стране."""
        counts: dict[str, int] = defaultdict(int)
        for c, mk, _md, n in app.state.storage.make_model_counts():
            name = i18n.make(mk)
            if name and not i18n.has_foreign(name) and (country is None or c == country):
                counts[name] += n
        return [m for m, _ in sorted(counts.items(), key=lambda kv: (-kv[1], kv[0]))]

    async def shop_lead(*, name: str, phone: str, username: str | None, source: str | None, external_id: str | None,
                        budget: int | None, country: str | None, make: str | None) -> int | None:
        """Заявка из бота — такая же, как с сайта: в базу, в админку и менеджерам в Telegram."""
        storage: Storage = app.state.storage
        listing = storage.get(source, external_id) if source and external_id else None
        asked = ", ".join(x for x in [{"KR": "Корея", "CN": "Китай"}.get(country or ""), make] if x)
        comment = "Из Telegram-бота" + (f", @{username}" if username else "") + (f". Искал: {asked}" if asked and not listing else "")
        try:
            lead = LeadIn(name=name, phone=phone, comment=comment, budget_rub=budget if not listing else None,
                          source=source if listing else None, external_id=external_id if listing else None,
                          page="telegram-bot", kind="calc" if listing else "pick")
        except ValueError:
            return None
        saved = storage.add_lead(lead, listing)
        if listing:
            saved.listing_title = car_view(listing, rates).title + (f", {listing.year}" if listing.year else "")
        if not await app.state.notifier.send_lead(saved, settings.site_url):
            log.warning("lead #%s from the catalog bot saved but not delivered to Telegram", saved.id)
        return saved.id

    def stream_query(f: PageFilters) -> str:
        params = {"country": f.country, "make": f.make, "model": f.model, "year_from": f.year_from,
                  "mileage_max": f.mileage_max}
        return urlencode({k: v for k, v in params.items() if v})

    # --- страницы ------------------------------------------------------------

    @app.get("/cars", response_class=HTMLResponse, include_in_schema=False)
    async def catalog(request: Request) -> HTMLResponse:
        """Каталог: все проходные машины с фильтрами. Главная страница — порт (/)."""
        f = page_filters(request)
        found = catalog_query(f, PAGE_SIZE, (f.page - 1) * PAGE_SIZE)
        next_url = None
        if found["has_more"]:
            params = dict(request.query_params)
            params["page"] = str(f.page + 1)
            next_url = "/cars?" + urlencode(params)
        make_index(storage_of(request))
        catalog = makes_cache["data"]["makes"]
        return render(
            request, "index.html", f=f, cars=found["cars"], total=found["total"], total_more=found["total_more"],
            next_url=next_url, catalog=catalog, models=next((m["models"] for m in catalog if m["make"] == f.make), []),
            sorts=SORTS, stream_query=None if (f.budget or f.q) else stream_query(f),  # под бюджет живая лента не фильтрует
        )

    @app.get("/partials/card/{source}/{external_id}", response_class=HTMLResponse, include_in_schema=False)
    async def card_partial(request: Request, source: str, external_id: str) -> Response:
        listing = storage_of(request).get(source, external_id)
        if listing is None:
            return Response(status_code=204)
        v = priced(car_view(listing, rates))
        if v.eligibility.verdict == "bad":
            return Response(status_code=204)
        macros = templates.env.get_template("_macros.html").module
        return HTMLResponse(str(macros.card(v, fresh=True)))

    @app.get("/port", include_in_schema=False)
    async def port_legacy(request: Request) -> RedirectResponse:
        """Старый адрес лендинга (ссылки в рекламе и мессенджерах) — на главную с теми же параметрами."""
        qs = request.url.query
        return RedirectResponse("/" + (f"?{qs}" if qs else ""), status_code=301)

    @app.get("/", response_class=HTMLResponse, include_in_schema=False)
    async def port_page(request: Request) -> Response:
        """Главная — «Порт»: терминал, куда заезжают машины из живой ленты."""
        q = request.query_params
        # старые ссылки каталога (/?make=…&fuel=…, /?page=2) — в каталог
        if any(k in q for k in ("fuel", "sort", "page", "price_max", "mileage_max", "year_to")):
            return RedirectResponse(f"/cars?{request.url.query}", status_code=301)
        q = request.query_params
        # message match: ?model=k5 / ?make=kia из ссылки рекламы (или utm_term)
        model, make = _clean(q.get("model") or q.get("utm_term")), _clean(q.get("make"))
        storage = storage_of(request)
        cars, seen = [], set()
        for country in ("KR", "CN"):
            rows = []
            if model or make:
                rows = storage.search(country=country, make=make, model=model, passable_only=True, limit=PORT_PER_ZONE)
            rows += storage.search(country=country, passable_only=True, limit=PORT_PER_ZONE)
            for l in rows:
                if l.key not in seen and len([c for c in cars if c.listing.country == country]) < PORT_PER_ZONE:
                    seen.add(l.key)
                    cars.append(car_view(l, rates))
        matched = None
        if model or make:
            hit = next((c for c in cars if (not model or model.lower() in f"{c.model} {c.title}".lower())
                        and (not make or make.lower() in f"{c.make} {c.title}".lower())), None)
            matched = ((hit.model if hit.model.lower().startswith(hit.make.lower()) else f"{hit.make} {hit.model}")
                       if hit and hit.make and hit.model
                       else " ".join(x[:1].upper() + x[1:] for x in (make, model) if x))
            # ключевая фраза из utm_term («авто из кореи») — не модель: в заголовок только то, что нашлось на стоянке
            if not hit and not q.get("model") and not make:
                matched = None
        cur = {c: rates.get(c) for c in ("CNY", "KRW", "EUR")}
        for c in cars:  # сначала собираем объёмы по моделям — для объявлений, где объём не указан
            guess_cc(c)
        # лента-чат под сценой: последние объявления с временем появления у нас
        recent = []
        fresh = [car_view(l, rates) for l in storage.search(passable_only=True, sort="new", limit=6)]
        seen = storage.first_seen([(c.listing.source, c.listing.external_id) for c in fresh])
        for c in fresh:
            guess_cc(c)
            recent.append({**quote_car(c), "seen": seen.get((c.listing.source, c.listing.external_id))})
        scene = {"cars": [quote_car(c) for c in cars], "demo": q.get("demo") == "1", "match": matched, "recent": recent,
                 "rates": {k: v for k, v in cur.items() if v}, "rates_source": rates.source}
        # уже выкупленные машины: на схеме те, что в пути, стоят на судне, а нажатие ведёт к их карточке под схемой
        stock = storage.list_stock()
        scene["stock"] = [{"id": c.id, "title": c.title + (f" {c.year}" if c.year else ""), "status": c.status,
                           "price": c.price_rub, "photo": f"/media/stock/{c.photos[0]}" if c.photos else None} for c in stock]
        # заголовок для превью ссылки в мессенджере, если ей поделились подборкой: «Авто из Кореи до 2,5 млн ₽ от 2020 г.»
        share_bits = []
        budget, year_from, country_q = _int(q.get("budget")), _int(q.get("year_from")), q.get("country")
        what = _clean(q.get("q")) or matched
        share_bits.append(f"{what} из" if what else "Авто из")
        share_bits.append({"KR": "Кореи", "CN": "Китая"}.get(country_q or "", "Кореи и Китая"))
        if budget:
            share_bits.append(f"до {budget / 1e6:.2f}".rstrip("0").rstrip(".").replace(".", ",") + " млн ₽")
        if year_from:
            share_bits.append(f"от {year_from} г.")
        share_title = " ".join(share_bits) if (budget or year_from or country_q or q.get("q")) else None
        # прислали сравнение (?cmp=encar:1,dongchedi:2) — в превью названия машин
        compared = []
        for k in (q.get("cmp") or "").split(",")[:3]:
            src, _, ext = k.partition(":")
            l = storage.get(src, ext) if src and ext else None
            if l is not None:
                compared.append(scene_car(car_view(l, rates))["title"] + (f" {l.year}" if l.year else ""))
        if len(compared) >= 2:
            share_title = "Сравнение: " + ", ".join(compared)
        def _rail_ok(c: dict[str, Any]) -> bool:
            if not c.get("photo") or not c.get("model_name"):
                return False
            t = (c.get("title") or "").strip()
            mk = (c.get("make") or "").strip()
            md = (c.get("model_name") or "").strip()
            if not t or t.lower() == mk.lower() or t.lower() in {f"{mk.lower()} new", "daewoo new", "chevrolet new"}:
                return False
            if re.match(r"^\d+-го пок", md.lower()):
                return False
            return True

        _MICRO_WORDS = ("morning", "spark", "ray", "casper", "damas", "labo", "kiwi", "bingo", "fortwo", "forfour", "mini ev", "fit")

        def _rail_rank(c: dict[str, Any]) -> tuple[int, int, int, int]:
            t = f"{c.get('title') or ''} {c.get('model_name') or ''}".lower()
            is_micro = 1 if any(w in t for w in _MICRO_WORDS) or c.get("body") in ("hatch", "van") else 0
            # На витрине сначала показываем свежие 2022–2024 кроссоверы и седаны с внешним фото _001.._005 и понятным бюджетом
            ph = c.get("photo") or ""
            m_num = re.search(r"_(\d{3})\.jpe?g", ph, re.I)
            bad_angle = 1 if (m_num and int(m_num.group(1)) > 7) else 0
            tk = c.get("turnkey") or 0
            good_price = 0 if 1_200_000 <= tk <= 4_200_000 else 1
            yr = c.get("year") or 0
            return (is_micro, bad_angle, good_price, -yr)

        rail_kr = sorted([c for c in scene["cars"] if c.get("country") == "KR" and _rail_ok(c)], key=_rail_rank)
        rail_cn = sorted([c for c in scene["cars"] if c.get("country") == "CN" and _rail_ok(c)], key=_rail_rank)
        raw_interleaved = [c for pair in zip(rail_kr, rail_cn) for c in pair] + rail_kr[len(rail_cn):] + rail_cn[len(rail_kr):]
        # Сначала ставим уникальные модели, чтобы в Hero и первом ряду не дублировались две одинаковые машины подряд
        unique_models: list[dict[str, Any]] = []
        rest_models: list[dict[str, Any]] = []
        seen_models: set[tuple[str, str]] = set()
        for c in raw_interleaved:
            mk_md = ((c.get("make") or "").lower(), (c.get("model_name") or "").lower())
            if mk_md not in seen_models:
                seen_models.add(mk_md)
                unique_models.append(c)
            else:
                rest_models.append(c)
        rail_candidates = unique_models + rest_models
        if not rail_candidates:
            rail_candidates = [c for c in scene["cars"] if c.get("photo")]
        tg_rows = storage.search(source="tg", limit=12)
        tg_rows.sort(
            key=lambda l: (len(l.extra.get("photos") or []) > 1, int(l.external_id) if l.external_id.isdigit() else 0),
            reverse=True,
        )
        tg_picks = [priced(car_view(l, rates)) for l in tg_rows[:6]]
        tg_rail = []
        for v in tg_picks:
            qc = quote_car(v)
            qc["verified_calc"] = True
            qc["hp"] = v.listing.extra.get("power_hp")
            qc["drive"] = v.listing.extra.get("drive")
            if len(v.photos) > 1:
                qc["photo"] = v.photos[1]
            if qc.get("photo"):
                tg_rail.append(qc)
        seen_rail = {c["key"] for c in rail_candidates[:8]}
        merged_rail = rail_candidates[:8] + [c for c in tg_rail if c["key"] not in seen_rail][:4] + rail_candidates[8:]
        hero_cars = rail_candidates[:3] or tg_rail[:3]
        return render(
            request, "port.html", cars=cars, matched=matched, reviews=load_reviews(), share_title=share_title,
            stock=stock, stock_labels=STOCK_STATUS_LABELS,
            tg_picks=tg_picks,
            hero_cars=hero_cars,
            rail=merged_rail[:RAIL_CARS],
            base_total=storage.count_passable(),
            scene=json.dumps(scene, ensure_ascii=False).replace("</", "<\\/"),
        )

    @app.get("/play", response_class=HTMLResponse, include_in_schema=False)
    async def play_page(request: Request) -> HTMLResponse:
        """Бесшовный игровой режим заказа авто: стоянка → осмотр → маршрут → бронь без перезагрузки."""
        storage = storage_of(request)
        _micro = ("morning", "spark", "ray", "casper", "damas", "labo", "kiwi", "bingo", "fortwo", "forfour", "mini ev", "fit")

        def _play_rank(c: dict[str, Any]) -> tuple[int, int, int, int]:
            has_ph = 0 if c.get("photo") else 1
            t = f"{c.get('title') or ''} {c.get('model_name') or ''}".lower()
            is_micro = 1 if (any(w in t for w in _micro) or c.get("body") in ("hatch", "van")) else 0
            tk = c.get("turnkey") or 0
            good_price = 0 if 1_400_000 <= tk <= 4_500_000 else 1
            fresh = 0 if (c.get("year") or 0) >= 2021 else 1
            return (has_ph, is_micro + good_price + fresh, -(c.get("year") or 0), tk)

        quoted: list[dict[str, Any]] = []
        seen: set[str] = set()
        for country in ("KR", "CN"):
            zone_cars: list[dict[str, Any]] = []
            for l in storage.search(country=country, passable_only=True, limit=PORT_PER_ZONE * 2):
                if l.key in seen:
                    continue
                seen.add(l.key)
                v = car_view(l, rates)
                guess_cc(v)
                zone_cars.append(quote_car(v))
            zone_cars.sort(key=_play_rank)
            quoted.extend(zone_cars[:PORT_PER_ZONE])

        cur = {c: rates.get(c) for c in ("CNY", "KRW", "EUR")}
        scene = {
            "cars": quoted,
            "demo": request.query_params.get("demo") == "1",
            "rates": {k: v for k, v in cur.items() if v},
            "rates_source": rates.source,
        }
        return render(
            request, "play.html",
            base_total=storage.count_passable(),
            scene_json=json.dumps(scene, ensure_ascii=False).replace("</", "<\\/"),
        )

    @app.get("/calc", response_class=HTMLResponse, include_in_schema=False)
    async def calc_page(request: Request) -> HTMLResponse:
        """Калькулятор для самостоятельного расчёта; пояснения к строкам берут ставки из тех же таблиц, что и расчёт."""
        eur = lambda x: f"{x:g}".replace(".", ",")
        band = lambda table: [(f"до {limit / 1000:g} л".replace(".", ",") if limit != float("inf") else "больше 3 л", eur(rate))
                              for limit, rate in table]
        eur_rate = rates.get("EUR") or settings.rate_eur_rub
        initial_calc = turnkey(
            price_rub=1_500_000, cc=1600, hp=150, age="mid", engine="ice",
            eur_rub=eur_rate, fee_rub=settings.deal_fee_rub,
            logistics_rub=settings.deal_logistics_kr_rub, papers_rub=settings.deal_papers_rub,
        )
        return render(
            request, "calc.html",
            calc_full=None not in (settings.deal_logistics_kr_rub, settings.deal_logistics_cn_rub, settings.deal_papers_rub),
            initial_calc=initial_calc,
            duty=dict(new_pct="48–54 %", new_min=eur(customs.DUTY_NEW[0][2]), new_max=eur(customs.DUTY_NEW[-1][2]),
                      mid=band(customs.DUTY_MID), old=band(customs.DUTY_OLD)),
            util=dict(new=customs.LOW_UTIL_RUB["new"], old=customs.LOW_UTIL_RUB["old"], hp=customs.LOW_UTIL_MAX_HP,
                      cc=customs.LOW_UTIL_MAX_CC, hp_electric=customs.LOW_UTIL_MAX_HP_ELECTRIC,
                      commercial=customs.COMMERCIAL_UTIL_FROM_RUB),
            fee_range=(customs.CUSTOMS_FEE[0][1], customs.CUSTOMS_FEE[-1][1]),
        )

    @app.get("/api/calc", response_model=TurnkeyCalc)
    async def calc(
        price: float = Query(gt=0, le=1_000_000_000),
        currency: Literal["RUB", "KRW", "CNY", "JPY", "USD", "EUR"] = "RUB",
        cc: int = Query(1600, ge=0, le=10_000),
        hp: int = Query(150, ge=0, le=2000),
        age: Literal["new", "mid", "old"] = "mid",
        engine: Literal["ice", "hybrid", "ev"] = "ice",
        country: Literal["KR", "CN", "JP"] = "KR",
    ) -> TurnkeyCalc:
        """Ориентировочная цена под ключ для физлица: пошлина, утильсбор, сборы, доставка, вознаграждение."""
        price_rub = rates.rub(price, currency)
        eur = rates.get("EUR")
        if not price_rub or not eur:
            raise HTTPException(503, "Нет курса валют — попробуйте позже")
        return turnkey(
            price_rub=price_rub, cc=cc, hp=hp, age=age, engine=engine, eur_rub=eur, fee_rub=settings.deal_fee_rub,
            logistics_rub=settings.deal_logistics_cn_rub if country == "CN" else settings.deal_logistics_kr_rub,
            papers_rub=settings.deal_papers_rub,
        )

    @app.get("/api/port/cars", include_in_schema=False)
    async def port_cars(
        request: Request,
        budget: int | None = Query(None, ge=0),
        country: Literal["KR", "CN"] | None = None,
        body: Literal["sedan", "suv", "hatch", "van"] | None = None,
        year_from: int | None = Query(None, ge=1990, le=2100),
        q: str | None = Query(None, max_length=60),
        make: str | None = Query(None, max_length=40),
        model: str | None = Query(None, max_length=60),
    ) -> dict[str, Any]:
        """Пульт терминала: машины под бюджет под ключ, страну, год, кузов, марку/модель (до 20 в зоне)."""
        storage = storage_of(request)
        pairs = None
        if make:  # марка/модель из справочника — ищем по всей базе по исходным написаниям
            pairs = [(mk, md) for (mk_ru, md_ru), raws in make_index(storage).items()
                     if mk_ru == make and (not model or md_ru == model) for mk, md in raws]
            if not pairs:
                return {"cars": [], "total": 0, "more": False}
            rows = storage.search_pairs(pairs, country=country, year_from=year_from, limit=PORT_SCAN)
        else:
            rows = storage.search(country=country, year_from=year_from, passable_only=True, limit=PORT_SCAN)
        # «Kia K5»: каждое слово ищем в исходном названии (기아, 起亚…) и в русском
        words = [[a.lower() for a in i18n.search_aliases(w)] for w in (_clean(q) or "").split()]
        found = []
        for l in rows:
            v = car_view(l, rates)
            if (make and v.make != make) or (model and v.model != model):
                continue  # марка и модель из справочника калькулятора — точное совпадение
            text = f"{l.title} {l.make or ''} {l.model or ''} {v.title}".lower()
            if not all(any(a in text for a in aliases) for aliases in words):
                continue
            car = quote_car(v)
            if body and car["body"] != body:
                continue
            if budget and not (car.get("turnkey") and car["turnkey"] <= budget):
                continue
            found.append(car)
        shown = [c for c in found if c["country"] == "KR"][:PORT_PER_ZONE] + [c for c in found if c["country"] == "CN"][:PORT_PER_ZONE]
        total, more = len(found), False
        if len(rows) >= PORT_SCAN:  # перебрали не всё: без бюджета и марки считаем по базе, иначе — «больше N»
            if pairs and not (budget or body or q):
                total = storage.count_pairs(pairs, country=country, year_from=year_from)
            elif not (budget or body or q or make or model):
                total = storage.count_passable(country=country, year_from=year_from)
            else:
                more = True
        return {"cars": shown, "total": total, "more": more}

    catalog_cache: dict[str, Any] = {"at": 0.0, "data": None}
    makes_cache: dict[str, Any] = {"at": 0.0, "index": None, "data": None}

    def make_index(storage) -> dict[tuple[str, str | None], set[tuple[str | None, str | None]]]:
        """(марка, модель) на сайте → исходные написания в базе; считается по всем объявлениям раз в 10 минут."""
        if makes_cache["index"] is not None and time.monotonic() - makes_cache["at"] < 600:
            return makes_cache["index"]
        index: dict[tuple[str, str | None], set] = defaultdict(set)
        counts: dict[str, dict[str | None, int]] = defaultdict(lambda: defaultdict(int))
        for _country, mk, md, n in storage.make_model_counts():
            mk_ru = i18n.make(mk)
            if not mk_ru or i18n.has_foreign(mk_ru):
                continue
            md_ru = i18n.model(md)
            index[(mk_ru, md_ru)].add((mk, md))
            counts[mk_ru][md_ru] += n
        makes_cache["data"] = {"makes": [
            {"make": mk, "count": sum(ms.values()),
             "models": [{"model": md, "count": n} for md, n in sorted(ms.items(), key=lambda kv: (-kv[1], kv[0] or "")) if md]}
            for mk, ms in sorted(counts.items(), key=lambda kv: (-sum(kv[1].values()), kv[0]))]}
        makes_cache["index"], makes_cache["at"] = index, time.monotonic()
        return index

    @app.get("/api/port/makes", include_in_schema=False)
    async def port_makes(request: Request) -> dict[str, Any]:
        """Фильтр порта: все марки и модели из базы с числом объявлений."""
        make_index(storage_of(request))
        return makes_cache["data"]

    @app.get("/api/port/models", include_in_schema=False)
    async def port_models(request: Request) -> dict[str, Any]:
        """Справочник калькулятора: марки и модели из свежей ленты с типичными параметрами по годам."""
        if catalog_cache["data"] is not None and time.monotonic() - catalog_cache["at"] < 300:
            return catalog_cache["data"]
        groups: dict[tuple[str, str], list] = defaultdict(list)
        for l in storage_of(request).search(passable_only=True, limit=PORT_SCAN):
            v = car_view(l, rates)
            if v.make and v.model and v.price_rub and l.year:
                groups[(v.make, v.model)].append(v)
        makes: dict[str, list[dict[str, Any]]] = defaultdict(list)
        for (make, model), vs in groups.items():
            by_year: dict[int, list] = defaultdict(list)
            for v in vs:
                by_year[v.listing.year].append(v)
            ccs = [v.eligibility.displacement_cc for v in vs if v.eligibility.displacement_cc]
            countries = [v.listing.country for v in vs]
            engines = [engine_kind(v.listing) for v in vs]
            makes[make].append({
                "model": model, "count": len(vs), "sprite": sprite_file(vs[0]),
                "country": max(set(countries), key=countries.count),
                "engine": max(set(engines), key=engines.count),
                "cc": round(statistics.median(ccs) / 100) * 100 if ccs else None,
                "years": {str(y): {"n": len(g), "price": int(round(statistics.median(v.price_rub for v in g), -4))}
                          for y, g in sorted(by_year.items(), reverse=True)},
            })
        data = {"makes": [{"make": m, "count": sum(x["count"] for x in ms),
                           "models": sorted(ms, key=lambda x: (-x["count"], x["model"]))}
                          for m, ms in sorted(makes.items(), key=lambda kv: (-sum(x["count"] for x in kv[1]), kv[0]))]}
        catalog_cache.update(at=time.monotonic(), data=data)
        return data

    @app.get("/api/port/{source}/{external_id}", include_in_schema=False)
    async def port_car(request: Request, source: str, external_id: str) -> Response:
        """Машина для сцены терминала (по событию из /api/stream). 204 — не показываем."""
        listing = storage_of(request).get(source, external_id)
        if listing is None:
            return Response(status_code=204)
        v = car_view(listing, rates)
        if v.eligibility.verdict == "bad":
            return Response(status_code=204)
        return Response(json.dumps(quote_car(v), ensure_ascii=False), media_type="application/json")

    og_cache: dict[str, bytes] = {}

    @app.get("/og/car/{source}/{external_id}.png", include_in_schema=False)
    async def og_car(request: Request, source: str, external_id: str) -> Response:
        """Превью ссылки на машину: фото, ≈ цена с растаможкой и полоска расклада."""
        listing = storage_of(request).get(source, external_id)
        if listing is None:
            return RedirectResponse("/static/brand/og.jpg")
        v = car_view(listing, rates)
        q = quote_car(v)
        key = f"{listing.key}:{q.get('turnkey')}:{q.get('photo')}"
        png = og_cache.get(key)
        if png is None:
            photo = None
            if q.get("photo"):
                with suppress(Exception):
                    async with httpx.AsyncClient(timeout=4, follow_redirects=True,
                                                 headers={"User-Agent": "Mozilla/5.0"}) as client:
                        r = await client.get(q["photo"])
                        if r.status_code == 200 and len(r.content) < 8_000_000:
                            photo = r.content
            png = await asyncio.to_thread(
                render_car, title=q["title"], sub=car_sub(v), total=q.get("turnkey"), lines=q.get("lines"),
                country=listing.country, photo=photo)
            if len(og_cache) > 300:
                og_cache.clear()
            og_cache[key] = png
        return Response(png, media_type="image/png", headers={"Cache-Control": "public, max-age=21600"})

    def car_sub(v) -> str:
        l = v.listing
        parts = [str(l.year) if l.year else None,
                 f"{fmt_int(l.mileage_km)} км" if l.mileage_km is not None else None,
                 f"{v.eligibility.displacement_cc / 1000:.1f} л" if v.eligibility.displacement_cc else v.fuel]
        return " · ".join(p for p in parts if p)

    def share_meta(v) -> dict[str, Any]:
        """Заголовок и описание ссылки на машину: «≈ X с растаможкой», расклад — в описании."""
        q = quote_car(v)
        title = f"{v.title}{f', {v.listing.year}' if v.listing.year else ''}"
        if not q.get("turnkey"):
            return {"title": title, "desc": None}
        by = {ln["k"]: ln.get("rub") for ln in q["lines"]}
        bits = [f"машина {money(by['car'])}" if by.get("car") else None,
                f"пошлина {money(by['duty'])}" if by.get("duty") else None,
                f"комиссия до {money(by['fee'])}" if by.get("fee") else None]
        return {"title": f"{title} — ≈ {money(q['turnkey'])} с растаможкой",
                "desc": " · ".join(b for b in bits if b)[:1].upper() + " · ".join(b for b in bits if b)[1:] + ". Расчёт ориентировочный, точный — у менеджера."}

    @app.get("/car/{source}/{external_id}", response_class=HTMLResponse, include_in_schema=False)
    async def car_page(request: Request, source: str, external_id: str) -> HTMLResponse:
        storage = storage_of(request)
        listing = storage.get(source, external_id)
        if listing is None:
            return render(request, "index.html", status_code=404, f=PageFilters(), cars=[], next_url=None, total=None,
                          total_more=False, catalog=[], models=[], sorts=SORTS, stream_query="")
        v = priced(car_view(listing, rates))
        similar = [
            priced(car_view(l, rates))
            for l in storage.search(make=listing.make, model=listing.model, passable_only=True, limit=5)
            if l.key != listing.key
        ][:4]
        jsonld = {
            "@context": "https://schema.org",
            "@type": "Car",
            "name": f"{v.title} {listing.year or ''}".strip(),
            "image": v.photos[:10],
            "brand": {"@type": "Brand", "name": v.make or ""},
            "vehicleModelDate": str(listing.year or ""),
            "fuelType": v.fuel or "",
            "url": settings.site_url + v.path,
        }
        if listing.mileage_km is not None:
            jsonld["mileageFromOdometer"] = {"@type": "QuantitativeValue", "value": listing.mileage_km, "unitCode": "KMT"}
        history = []
        for row in storage.history(source, external_id):  # повторные наблюдения без изменений не показываем
            if not history or (row["price"], row["mileage_km"]) != (history[-1]["price"], history[-1]["mileage_km"]):
                history.append(row)
        if v.price_rub:
            jsonld["offers"] = {"@type": "Offer", "price": v.price_rub, "priceCurrency": "RUB",
                                "availability": "https://schema.org/InStock", "url": settings.site_url + v.path}
        flag = "🇰🇷" if listing.country == "KR" else "🇨🇳"
        origin_txt = "ИЗ ЮЖНОЙ КОРЕИ 🇰🇷" if listing.country == "KR" else "ИЗ КИТАЯ 🇨🇳"
        cc_txt = f"{v.eligibility.displacement_cc / 1000:.1f} л" if v.eligibility.displacement_cc else (v.fuel or "—")
        hp_val = listing.extra.get("power_hp")
        drive_val = listing.extra.get("drive") or "2WD"
        price_val = fmt_int(round(v.turnkey, -3)) if v.turnkey else (fmt_int(v.price_rub) if v.price_rub else "по запросу")
        tg_draft = "\n".join([
            f"ПРЕДСТАВЛЯЕМ ВАМ АВТОМОБИЛЬ {origin_txt}",
            "",
            f"Вашему вниманию представлен {v.title}{f' ({listing.year})' if listing.year else ''} {flag}",
            f"1️⃣ Привод: {drive_val}",
            f"2️⃣ Цвет: {v.color or listing.extra.get('color') or 'На фото'}",
            f"3️⃣ Год выпуска: {listing.extra.get('year_month') or listing.year or '—'}",
            f"4️⃣ Пробег: {fmt_int(listing.mileage_km) + ' км' if listing.mileage_km is not None else '—'}",
            f"5️⃣ Двигатель: {cc_txt}{f' · {v.fuel}' if v.fuel and v.fuel not in cc_txt else ''}",
            *( [f"6️⃣ Мощность двигателя: {hp_val} л.с."] if hp_val else [] ),
            "",
            f"💰 Цена под ключ во Владивостоке: {price_val} ₽",
            "(с таможней, утильсбором, СБКТС и ЭПТС по актуальному курсу)",
            "",
            f"📐 Все фото, проверка и расчёт до вашего города на сайте:",
            f"{settings.site_url}{v.path}",
            "",
            f"📞 Бесплатно по РФ: {settings.company_hotline or settings.company_phone}",
            f"📱 Отдел продаж: {settings.company_phone}",
            f"💬 Канал в MAX: {settings.company_max or 'https://max.ru/channel_renalauto'}",
        ])
        return render(
            request, "car.html", v=v, similar=similar, desc=describe(v, settings.company_name), history=history,
            share=share_meta(v),
            tg_draft=tg_draft,
            jsonld=json.dumps(jsonld, ensure_ascii=False).replace("</", "<\\/"),
        )

    async def check_any(request: Request, query: str) -> VinReport:
        query = query.strip()
        kwargs = dict(storage=storage_of(request), settings=settings, sources=request.app.state.sources)
        if looks_like_plate(query):
            return await build_report_for_plate(query, **kwargs)
        return await build_report(query, **kwargs)

    @app.get("/vin", response_class=HTMLResponse, include_in_schema=False)
    async def vin_page(request: Request, vin: str | None = None) -> Response:
        if vin and vin.strip():
            return RedirectResponse(f"/vin/{quote(vin.strip())}", status_code=303)
        return render(request, "vin.html", vin=None)

    @app.get("/vin/{query}", response_class=HTMLResponse, include_in_schema=False)
    async def vin_report_page(request: Request, query: str) -> HTMLResponse:
        report = await check_any(request, query)
        cars = [priced(car_view(l, rates)) for l in report.listings[:8]]
        return render(request, "vin_report.html", report=report, cars=cars, car=cars[0] if cars else None)

    @app.get("/admin", response_class=HTMLResponse, include_in_schema=False)
    async def admin_page(request: Request, status: str | None = None) -> Response:
        if (gate := admin_gate(request)) is not None:
            return gate
        storage = storage_of(request)
        notifier = request.app.state.notifier
        return render(request, "admin.html", leads=storage.list_leads(status), stats=storage.lead_stats(),
                      tg=notifier.status(), tg_chats=storage.tg_chats(), tg_env_chat=notifier.manager_chat or notifier.default_chat,
                      tg_code=notifier.join_code)

    @app.exception_handler(StarletteHTTPException)
    async def not_found(request: Request, exc: StarletteHTTPException):
        """404 для людей — страница сайта; API и остальные ошибки — как раньше, JSON."""
        if exc.status_code == 404 and not request.url.path.startswith("/api/") and "text/html" in request.headers.get("accept", ""):
            detail = exc.detail if isinstance(exc.detail, str) and exc.detail != "Not Found" else None
            return render(request, "404.html", status_code=404, detail=detail)
        from fastapi.exception_handlers import http_exception_handler
        return await http_exception_handler(request, exc)

    @app.get("/credits", response_class=HTMLResponse, include_in_schema=False)
    async def credits(request: Request) -> HTMLResponse:
        """Авторы 3D-моделей машин на стоянке: лицензия CC BY требует их указать."""
        try:
            photos = json.loads((HERE / "photo_credits.json").read_text(encoding="utf-8"))
        except (OSError, ValueError):
            photos = []
        return render(request, "credits.html", photos=photos)

    @app.get("/privacy", response_class=HTMLResponse, include_in_schema=False)
    async def privacy(request: Request) -> HTMLResponse:
        return render(request, "privacy.html", policy_date=POLICY_DATE)

    @app.get("/favicon.ico", include_in_schema=False)
    async def favicon() -> Response:
        ico = (HERE / "static" / "favicon.ico").read_bytes()  # знак из логотипа: ворота и машина
        return Response(ico, media_type="image/x-icon", headers={"Cache-Control": "public, max-age=604800"})

    @app.get("/robots.txt", response_class=PlainTextResponse, include_in_schema=False)
    async def robots() -> str:
        return f"User-agent: *\nDisallow: /admin\nDisallow: /api/\nDisallow: /partials/\nSitemap: {settings.site_url}/sitemap.xml\n"

    @app.get("/sitemap.xml", include_in_schema=False)
    async def sitemap(request: Request) -> Response:
        urls = [f"<url><loc>{settings.site_url}/</loc><changefreq>hourly</changefreq></url>",
                f"<url><loc>{settings.site_url}/calc</loc></url>",
                f"<url><loc>{settings.site_url}/vin</loc></url>",
                f"<url><loc>{settings.site_url}/cars</loc><changefreq>hourly</changefreq></url>",
                f"<url><loc>{settings.site_url}/privacy</loc></url>"]
        for source, external_id, last_seen in storage_of(request).recent_listing_keys(5000):
            urls.append(f"<url><loc>{settings.site_url}/car/{source}/{external_id}</loc><lastmod>{last_seen[:10]}</lastmod></url>")
        body = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + "".join(urls) + "</urlset>"
        return Response(body, media_type="application/xml")

    # --- API: объявления, VIN -------------------------------------------------

    @app.get("/health")
    async def health(request: Request) -> dict[str, Any]:
        return {
            "ok": True,
            "listings": storage_of(request).count(),
            "stream_clients": request.app.state.hub.subscribers,
            "sources": request.app.state.poller.status,
            "rates": rates.as_dict(),
            "admin_token_set": bool(settings.admin_token),
            # куда уходят заявки: есть ли бот, сколько чатов подключено, когда ушла последняя и последняя ошибка
            "lead_notify": request.app.state.notifier.status(),
            "catalog_bot": request.app.state.shop.status(),
        }

    @app.get("/api/listings", response_model=list[Listing])
    async def list_listings(
        request: Request,
        source: str | None = None,
        country: Literal["KR", "CN"] | None = None,
        make: str | None = None,
        model: str | None = None,
        year_from: int | None = None,
        year_to: int | None = None,
        mileage_max: int | None = None,
        price_usd_max: float | None = None,
        vin: str | None = None,
        sort: str = "new",
        limit: int = Query(50, le=500),
        offset: int = 0,
    ) -> list[Listing]:
        return storage_of(request).search(
            source=source,
            country=country,
            make=make,
            model=model,
            year_from=year_from,
            year_to=year_to,
            mileage_max=mileage_max,
            price_usd_max=price_usd_max,
            vin=vin.upper() if vin else None,
            sort=sort,
            limit=limit,
            offset=offset,
        )

    @app.get("/api/listings/{source}/{external_id}")
    async def get_listing(request: Request, source: str, external_id: str) -> dict[str, Any]:
        storage = storage_of(request)
        listing = storage.get(source, external_id)
        if listing is None:
            raise HTTPException(404, "Объявление не найдено")
        return {"listing": listing, "view": car_view(listing, rates).as_json(), "history": storage.history(source, external_id)}

    @app.get("/api/listings/{source}/{external_id}/vin-report", response_model=VinReport)
    async def listing_vin_report(request: Request, source: str, external_id: str) -> VinReport:
        storage = storage_of(request)
        listing = storage.get(source, external_id)
        if listing is None:
            raise HTTPException(404, "Объявление не найдено")
        if not listing.vin:
            src = request.app.state.sources.get(source)
            if src is not None:
                with suppress(Exception):
                    listing = await src.fetch_detail(listing)
                    _, listing, _ = storage.upsert(listing)
        if not listing.vin:
            raise HTTPException(
                404, "Продавец не опубликовал VIN. Оставьте заявку — менеджер запросит VIN и отчёт об истории."
            )
        return await build_report(
            listing.vin, storage=storage, settings=settings, sources=request.app.state.sources, listing=listing
        )

    @app.get("/api/vin/{vin}", response_model=VinReport)
    async def vin_report(request: Request, vin: str) -> VinReport:
        return await build_report(vin, storage=storage_of(request), settings=settings, sources=request.app.state.sources)

    @app.get("/api/check/{query}", response_model=VinReport)
    async def check_api(request: Request, query: str) -> VinReport:
        """Проверка по VIN или корейскому госномеру (например, 12가3456)."""
        return await check_any(request, query)

    @app.get("/api/vin/{vin}/decode", response_model=VinDecoded)
    async def vin_decode(vin: str, year: int | None = None) -> VinDecoded:
        return decode(vin, year_hint=year)

    # --- API: заявки ----------------------------------------------------------

    @app.post("/api/leads", status_code=201)
    async def create_lead(request: Request, lead: LeadIn) -> dict[str, Any]:
        if lead.website:  # бот заполнил скрытое поле — делаем вид, что всё хорошо
            return {"ok": True}
        if not (lead.phone or lead.telegram):
            raise HTTPException(422, "Укажите телефон или контакт в MAX")
        ip = client_ip(request)
        hits = lead_hits[ip]
        now = time.monotonic()
        while hits and now - hits[0] > LEADS_WINDOW:
            hits.popleft()
        if len(hits) >= LEADS_PER_WINDOW:
            raise HTTPException(429, "Слишком много заявок подряд — попробуйте через несколько минут")
        hits.append(now)
        storage = storage_of(request)
        listing = storage.get(lead.source, lead.external_id) if lead.source and lead.external_id else None
        if lead.kind is None:
            lead = lead.model_copy(update={"kind": "calc" if listing else "pick"})
        saved = storage.add_lead(lead, listing)
        if listing:
            saved.listing_title = car_view(listing, rates).title + (f", {listing.year}" if listing.year else "")
        sent = await request.app.state.notifier.send_lead(saved, settings.site_url)
        if not sent:
            log.warning("lead #%s saved but not delivered to Telegram (check TELEGRAM_* settings)", saved.id)
        return {"ok": True, "id": saved.id}

    @app.post("/api/telegram/test", dependencies=[Depends(require_admin)])
    async def telegram_test(request: Request) -> dict[str, Any]:
        """Проверочное сообщение во все чаты, куда уходят заявки."""
        notifier = request.app.state.notifier
        chats = notifier.lead_chats()
        if not notifier.token:
            raise HTTPException(409, "Бот не подключён: задайте TELEGRAM_BOT_TOKEN в .env")
        if not chats:
            raise HTTPException(409, "Нет ни одного чата: откройте ссылку «Подключить Telegram» и нажмите «Запустить»")
        sent = [await notifier.send_text(c, "✅ Проверка: сюда будут приходить заявки с сайта.") for c in chats]
        return {"sent": sum(sent), "chats": len(chats), "error": None if all(sent) else notifier.last_error}

    @app.delete("/api/telegram/chats/{chat_id}", status_code=204, dependencies=[Depends(require_admin)])
    async def telegram_remove_chat(request: Request, chat_id: str) -> None:
        if not storage_of(request).remove_tg_chat(chat_id):
            raise HTTPException(404, "Чат не найден")

    @app.get("/api/leads", response_model=list[Lead], dependencies=[Depends(require_admin)])
    async def list_leads(request: Request, status: LeadStatus | None = None) -> list[Lead]:
        return storage_of(request).list_leads(status)

    @app.get("/api/leads/stats", dependencies=[Depends(require_admin)])
    async def leads_stats(request: Request) -> dict[str, int]:
        return storage_of(request).lead_stats()

    @app.patch("/api/leads/{lead_id}", response_model=Lead, dependencies=[Depends(require_admin)])
    async def update_lead(request: Request, lead_id: int, patch: LeadUpdate) -> Lead:
        lead = storage_of(request).update_lead(lead_id, patch.status, patch.manager_note)
        if lead is None:
            raise HTTPException(404, "Заявка не найдена")
        return lead

    # --- машины в наличии: заводит менеджер в /admin/stock, показываются на лендинге ----------------

    stock_dir = Path(settings.db_path).resolve().parent / "stock"

    def save_photo(data_url: str) -> str:
        """data:image/...;base64 → webp до 1600 px в папке наличия; возвращает имя файла."""
        import base64, io, secrets
        from PIL import Image, ImageOps
        if not data_url.startswith("data:image/") or ";base64," not in data_url:
            raise HTTPException(422, "Фото должно быть картинкой")
        raw = base64.b64decode(data_url.split(",", 1)[1], validate=False)
        if len(raw) > 15_000_000:
            raise HTTPException(413, "Фото больше 15 МБ")
        try:
            im = ImageOps.exif_transpose(Image.open(io.BytesIO(raw))).convert("RGB")
        except Exception:  # noqa: BLE001
            raise HTTPException(422, "Не удалось прочитать фото")
        im.thumbnail((1600, 1600))
        stock_dir.mkdir(parents=True, exist_ok=True)
        name = f"{secrets.token_hex(8)}.webp"
        im.save(stock_dir / name, "WEBP", quality=80, method=6)
        return name

    @app.get("/media/stock/{name}", include_in_schema=False)
    async def stock_photo(name: str) -> Response:
        if not re.fullmatch(r"[0-9a-f]{16}\.webp", name) or not (stock_dir / name).is_file():
            raise HTTPException(404)
        return Response((stock_dir / name).read_bytes(), media_type="image/webp", headers={"Cache-Control": "public, max-age=2592000, immutable"})

    @app.get("/admin/stock", response_class=HTMLResponse, include_in_schema=False)
    async def admin_stock(request: Request) -> Response:
        if (gate := admin_gate(request)) is not None:
            return gate
        return render(request, "admin_stock.html", stock=storage_of(request).list_stock(include_sold=True), labels=STOCK_STATUS_LABELS)

    @app.post("/api/stock", response_model=StockCar, status_code=201, dependencies=[Depends(require_admin)])
    async def add_stock(request: Request, car: StockIn) -> StockCar:
        photos = [save_photo(p) for p in car.photos_add]
        return storage_of(request).save_stock({**car.model_dump(exclude={"photos_add"}), "photos": photos})

    @app.patch("/api/stock/{stock_id}", response_model=StockCar, dependencies=[Depends(require_admin)])
    async def update_stock(request: Request, stock_id: int, patch: StockUpdate) -> StockCar:
        storage = storage_of(request)
        car = storage.get_stock(stock_id)
        if car is None:
            raise HTTPException(404, "Машина не найдена")
        data = car.model_dump(exclude={"id", "created_at"})
        data.update(patch.model_dump(exclude={"photos_add", "photos_remove"}, exclude_unset=True))
        data["photos"] = [p for p in data["photos"] if p not in patch.photos_remove] + [save_photo(p) for p in patch.photos_add]
        for name in patch.photos_remove:
            if re.fullmatch(r"[0-9a-f]{16}\.webp", name):
                (stock_dir / name).unlink(missing_ok=True)
        return storage.save_stock(data, stock_id)

    @app.delete("/api/stock/{stock_id}", status_code=204, dependencies=[Depends(require_admin)])
    async def delete_stock(request: Request, stock_id: int) -> Response:
        storage = storage_of(request)
        car = storage.get_stock(stock_id)
        if car is None or not storage.delete_stock(stock_id):
            raise HTTPException(404, "Машина не найдена")
        for name in car.photos:
            (stock_dir / name).unlink(missing_ok=True)
        return Response(status_code=204)

    # --- API: удалённые сборщики ----------------------------------------------------

    @app.post("/api/ingest/{source}")
    async def ingest(request: Request, source: str, body: IngestBody) -> dict[str, Any]:
        """Приём объявлений от сборщика (python -m renalauto.collector)."""
        if not settings.ingest_token:
            raise HTTPException(403, "INGEST_TOKEN не задан в .env — приём данных выключен")
        if request.headers.get("X-Ingest-Token") != settings.ingest_token:
            raise HTTPException(403, "Неверный токен сборщика")
        if source not in REGISTRY:
            raise HTTPException(404, f"Неизвестная площадка {source!r}")
        wrong = [l.external_id for l in body.listings if l.source != source]
        if wrong:
            raise HTTPException(422, f"Объявления другой площадки: {wrong[:5]}")
        counts = await request.app.state.poller.ingest(source, body.listings, body.collector)
        return {"ok": True, "counts": counts}

    # --- API: служебное ----------------------------------------------------------

    @app.get("/api/filters", response_model=list[SavedFilter], dependencies=[Depends(require_admin)])
    async def list_filters(request: Request) -> list[SavedFilter]:
        return storage_of(request).list_filters()

    @app.post("/api/filters", response_model=SavedFilter, status_code=201, dependencies=[Depends(require_admin)])
    async def add_filter(request: Request, flt: SavedFilter) -> SavedFilter:
        return storage_of(request).add_filter(flt)

    @app.delete("/api/filters/{filter_id}", status_code=204, dependencies=[Depends(require_admin)])
    async def delete_filter(request: Request, filter_id: int) -> None:
        if not storage_of(request).delete_filter(filter_id):
            raise HTTPException(404, "Фильтр не найден")

    @app.post("/api/poll/{source}", dependencies=[Depends(require_admin)])
    async def poll_now(request: Request, source: str) -> dict[str, Any]:
        """Внеочередной опрос площадки."""
        events = await request.app.state.poller.poll_once(source_of(request, source))
        return {"events": len(events), "status": request.app.state.poller.status[source]}

    @app.get("/api/stream")
    async def stream(
        request: Request,
        source: str | None = None,
        country: Literal["KR", "CN"] | None = None,
        make: str | None = None,
        model: str | None = None,
        year_from: int | None = None,
        year_to: int | None = None,
        mileage_max: int | None = None,
        price_usd_max: float | None = None,
        q: str | None = None,
    ) -> StreamingResponse:
        """Server-Sent Events: новые объявления и изменения цены в реальном времени."""
        flt = SavedFilter(
            name="stream",
            source=source,
            country=country,
            make=make,
            model=model,
            year_from=year_from,
            year_to=year_to,
            mileage_max=mileage_max,
            price_usd_max=price_usd_max,
            query=q,
        )
        hub: EventHub = request.app.state.hub

        async def events() -> AsyncIterator[str]:
            async with hub.subscribe() as queue:
                yield ": connected\n\n"
                while not await request.is_disconnected():
                    try:
                        event: ListingEvent = await asyncio.wait_for(queue.get(), timeout=SSE_KEEPALIVE)
                    except asyncio.TimeoutError:
                        yield ": keepalive\n\n"
                        continue
                    if flt.matches(event.listing):
                        yield f"event: {event.type}\ndata: {event.model_dump_json()}\n\n"

        return StreamingResponse(
            events(),
            media_type="text/event-stream",
            headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
        )

    return app
