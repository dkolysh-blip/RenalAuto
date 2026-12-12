import json
import re

from .test_site import kb, make_client


def test_play_page_renders_scene_and_hud(settings):
    ok_car = kb(
        external_id="202",
        title="기아 K5 1.6 터보",
        make="기아",
        model="K5",
        extra={"displacement": "1,598cc", "color": "흰색"},
    )
    client, _app = make_client(settings, [ok_car])
    try:
        res = client.get("/play")
        assert res.status_code == 200
        assert 'id="gm-stage"' in res.text
        assert 'id="gm-inspector"' in res.text
        assert 'id="gm-route"' in res.text
        assert 'id="gm-order"' in res.text
        assert 'id="gm-map-layer"' in res.text
        assert 'id="gm-garage"' in res.text
        assert 'id="gm-search"' in res.text
        assert 'id="gm-mob-cards"' in res.text
        assert 'id="gm-car-pill"' in res.text
        assert 'data-gm-zone="JP"' in res.text
        assert 'id="gm-jp-soon"' in res.text
        assert 'data-gm-mission=' in res.text
        assert 'data-gm-sfx' in res.text
        m = re.search(r'<script id="play-data" type="application/json">(.*?)</script>', res.text, re.S)
        assert m, "missing play-data JSON"
        payload = json.loads(m.group(1))
        assert isinstance(payload["cars"], list) and len(payload["cars"]) == 1
        assert "photos" in payload["cars"][0]
        assert "rates" in payload
    finally:
        client.__exit__(None, None, None)


def test_calc_country_switcher_and_jpy(settings):
    client, _app = make_client(settings, [])
    try:
        page = client.get("/calc")
        assert page.status_code == 200
        assert 'id="calc-stage-svg"' in page.text
        assert 'data-cs-country="KR"' in page.text
        assert 'data-cs-country="CN"' in page.text
        assert 'data-cs-country="JP"' in page.text

        res = client.get("/api/calc?price=2000000&currency=JPY&country=JP&cc=1500&hp=115&age=mid&engine=ice")
        assert res.status_code == 200
        data = res.json()
        assert data["passable"] is True
        assert data["total_rub"] > 0
    finally:
        client.__exit__(None, None, None)
