(() => {
  const dataEl = document.getElementById('play-data');
  const stage = document.getElementById('gm-stage');
  if (!dataEl || !stage) return;

  const DATA = JSON.parse(dataEl.textContent);
  const NS = 'http://www.w3.org/2000/svg';
  const ASSETS = '/static/port';
  const V = '16';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const rub = n => Math.round(n).toLocaleString('ru-RU');
  const mln = n => (n / 1e6).toFixed(2).replace('.', ',') + ' млн ₽';
  const short = n => (n / 1e6).toFixed(1).replace('.', ',');
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const label = d => d.year ? `${d.title} ${d.year}` : d.title;

  const M = 9, SPRITE = { w: 3 * M, h: 6 * M };
  const LENGTH = { sedan: 4.8, suv: 4.6, hatch: 3.9, van: 5.1 };
  const WIDTH = { sedan: 1.86, suv: 1.92, hatch: 1.76, van: 1.98 };
  const PAINTS = {
    white: '#eceef0', pearl: '#f2eee4', silver: '#c3c7cc', grey: '#8a9099',
    graphite: '#4b5058', black: '#1c1e22', blue: '#2f5fa6', red: '#c62a24',
  };
  const SINGLE_PAINT = ['byd-seal', 'byd-song', 'geely-monjaro', 'hyundai-santafe24', 'chery-tiggo8'];

  function paintOf(hex) {
    const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
    const c = rgb(hex || '#eceef0');
    let best = 'white', dist = Infinity;
    for (const [name, h] of Object.entries(PAINTS)) {
      const d = rgb(h).reduce((s, v, i) => s + (v - c[i]) ** 2, 0);
      if (d < dist) { dist = d; best = name; }
    }
    return best;
  }

  function spriteOf(d, body) {
    if (d.model) return `${d.model}-${SINGLE_PAINT.includes(d.model) ? 'native' : paintOf(d.color)}`;
    return `${body}-${paintOf(d.color)}`;
  }

  function flagSvg(zone, x, y) {
    const w = 21, h = 14, t = y - 11;
    if (zone === 'KR') {
      return `<g class="t-flag"><rect x="${x}" y="${t}" width="${w}" height="${h}" rx="1.5" fill="#fff"/>
        <path d="M${x + w / 2 - 4} ${t + h / 2} a4 4 0 0 1 8 0 Z" fill="#cd2e3a"/><path d="M${x + w / 2 - 4} ${t + h / 2} a4 4 0 0 0 8 0 Z" fill="#0047a0"/>
        <rect x="${x + 2}" y="${t + 2}" width="3" height="2" fill="#111"/><rect x="${x + w - 5}" y="${t + 2}" width="3" height="2" fill="#111"/>
        <rect x="${x + 2}" y="${t + h - 4}" width="3" height="2" fill="#111"/><rect x="${x + w - 5}" y="${t + h - 4}" width="3" height="2" fill="#111"/></g>`;
    }
    const pts = Array.from({ length: 10 }, (_, i) => {
      const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? 1.2 : 3;
      return `${i ? 'L' : 'M'}${(x + 5 + rr * Math.cos(a)).toFixed(2)} ${(t + 4.5 + rr * Math.sin(a)).toFixed(2)}`;
    }).join('') + 'Z';
    return `<g class="t-flag"><rect x="${x}" y="${t}" width="${w}" height="${h}" rx="1.5" fill="#de2910"/>
      <path d="${pts}" fill="#ffde00"/>
      ${[[9.5, 2], [11, 4], [11, 6.5], [9.5, 8.5]].map(([dx, dy]) => `<circle cx="${x + dx}" cy="${t + dy}" r=".9" fill="#ffde00"/>`).join('')}</g>`;
  }

  function layout40() {
    const W = 1200, H = 660, road = 40, a = 276, apron = 440, quay = 478, rampX = 380, ZW = 570, COLS = 10;
    const rows = [214, 338];
    const zones = [{ zone: 'KR', x0: 30 }, { zone: 'CN', x0: 610 }];
    const slots = [];
    for (const z of zones) {
      const cx = z.x0 + 24;
      for (const sy of rows) for (let i = 0; i < COLS; i++) {
        const sx = z.x0 + 76.5 + i * 51;
        slots.push({
          zone: z.zone, x: sx, y: sy, col: i,
          chip: [sx, sy + (a > sy ? -57 : 57)],
          in: [[-60, road], [cx, road], [cx, a], [sx, a], [sx, sy]],
          out: [[sx, sy], [sx, a], [cx, a], [cx, road], [-60, road]],
          ramp: z.zone === 'CN'
            ? [[sx, sy], [sx, a], [cx, a], [cx, road + 30]]
            : [[sx, sy], [sx, a], [cx, a], [cx, apron], [rampX, apron], [rampX, quay + 44]],
        });
      }
    }
    return {
      W, H, slots, quay, rampX, cols: COLS, car: 1.48, truck: road,
      ship: { x: 110, y: quay + 44, w: 620, h: 102 },
      shipTo: W + 80,
      zones: [
        { zone: 'KR', scale: { x0: 68, x1: 572, y: 404 } },
        { zone: 'CN', scale: { x0: 648, x1: 1152, y: 404 } },
      ],
      paint(g) {
        g.innerHTML = `<image class="yard-plate" href="${ASSETS}/yard-studio-${theme}.webp?v=${V}" width="${W}" height="${H}" preserveAspectRatio="none"/>
          <text x="1158" y="21" class="t-vlad-dir" text-anchor="end">ВЛАДИВОСТОК →</text>
          ${zones.map(z => `${flagSvg(z.zone, z.x0 + 62, 134)}<text x="${z.x0 + 91}" y="134" class="t-zone">${z.zone === 'KR' ? 'КОРЕЯ · ПУСАН' : 'КИТАЙ · СУЙФЭНЬХЭ'}</text>`).join('')}`;
      },
    };
  }

  function carShape(d) {
    const body = LENGTH[d.body] ? d.body : 'sedan';
    const l = LENGTH[body] * M, w = WIDTH[body] * M;
    const hw = w / 2 + 3.5, hl = l / 2 + 3.5, tk = 4.5;
    const lx = -w * 0.28, rx = w * 0.28, fy = -l / 2 + 1;
    return `
      <rect class="car-glow" x="${-w / 2 - 4}" y="${-l / 2 - 4}" width="${w + 8}" height="${l + 8}" rx="7"/>
      <g class="car-reticle" aria-hidden="true">
        <path d="M${-hw} ${-hl + tk} V${-hl} H${-hw + tk} M${hw - tk} ${-hl} H${hw} V${-hl + tk} M${-hw} ${hl - tk} V${hl} H${-hw + tk} M${hw - tk} ${hl} H${hw} V${hl - tk}"/>
      </g>
      <g class="beam" filter="url(#gm-led-blur)">
        <path d="M${lx - 1.5} ${fy} L${lx - 9} ${fy - 40} L${lx + 6} ${fy - 40} L${lx + 1.5} ${fy} Z" fill="url(#gm-led)"/>
        <path d="M${rx - 1.5} ${fy} L${rx - 6} ${fy - 40} L${rx + 9} ${fy - 40} L${rx + 1.5} ${fy} Z" fill="url(#gm-led)"/>
      </g>
      <image href="${ASSETS}/cars/${spriteOf(d, body)}.webp?v=${V}" x="${-SPRITE.w / 2}" y="${-SPRITE.h / 2}" width="${SPRITE.w}" height="${SPRITE.h}"/>
      <g class="brake"><circle cx="${-w / 2 + 3}" cy="${l / 2 - 1}" r="3" fill="url(#gm-tail)"/><circle cx="${w / 2 - 3}" cy="${l / 2 - 1}" r="3" fill="url(#gm-tail)"/></g>
      <g class="tail"><circle cx="${-w / 2 + 3}" cy="${l / 2 - 1}" r="3.4" fill="url(#gm-tail)"/><circle cx="${w / 2 - 3}" cy="${l / 2 - 1}" r="3.4" fill="url(#gm-tail)"/></g>`;
  }

  // --- Состояние сцены и игры ---
  let L, svg, gYard, gCars, gShip, gRamp, gChips, gBoard, gRoute, deck = [];
  const cars = new Map();
  let occupied = [];
  let theme = 'dusk';
  let phase = 'lobby';
  let activeZone = 'all';
  let activeBudget = '';
  let activeModel = '';
  let selectedCar = null;
  let ship = { state: 'docked', x: 0, loaded: 12 };
  const cam = { vb: null, anim: 0 };
  const range = { KR: null, CN: null };
  let raf = 0, lastT = 0;
  const SPEED = 220;

  let dispatchSeq = 0;
  let dispatchState = null; // { car, backupSlot }
  let selectedCity = { name: 'Владивосток', add: 0 };

  function setTheme(next) {
    theme = next === 'day' ? 'day' : 'dusk';
    document.body.classList.toggle('studio-dusk', theme === 'dusk');
    document.body.classList.toggle('studio-day', theme === 'day');
    stage.classList.toggle('studio-dusk', theme === 'dusk');
    stage.classList.toggle('studio-day', theme === 'day');
    const plate = gYard?.querySelector('.yard-plate');
    if (plate) plate.setAttribute('href', `${ASSETS}/yard-studio-${theme}.webp?v=${V}`);
    document.querySelectorAll('[data-gm-theme]').forEach(b => b.classList.toggle('on', b.dataset.gmTheme === theme));
  }

  function buildScene() {
    L = layout40();
    stage.innerHTML = '';
    svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${L.W} ${L.H}`);
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    svg.innerHTML = `<defs>
      <linearGradient id="gm-foam" x1="1" y1="0" x2="0" y2="0"><stop offset="0" stop-color="#fff" stop-opacity=".42"/><stop offset=".5" stop-color="#fff" stop-opacity=".12"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
      <radialGradient id="gm-wake"><stop offset="0" stop-color="#fff" stop-opacity=".45"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
      <radialGradient id="gm-dim-g" gradientUnits="userSpaceOnUse" cx="600" cy="330" r="${L.W * 0.34}">
        <stop offset=".25" stop-color="#05080c" stop-opacity="0"/><stop offset="1" stop-color="#05080c" stop-opacity=".55"/></radialGradient>
      <linearGradient id="gm-led" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#f0f6ff" stop-opacity=".85"/><stop offset=".55" stop-color="#dbeafe" stop-opacity=".28"/><stop offset="1" stop-color="#dbeafe" stop-opacity="0"/></linearGradient>
      <filter id="gm-led-blur" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="2.2"/></filter>
      <radialGradient id="gm-tail"><stop offset="0" stop-color="#ff2a1a" stop-opacity=".95"/><stop offset="1" stop-color="#ff2a1a" stop-opacity="0"/></radialGradient>
      <radialGradient id="gm-nav-r"><stop offset="0" stop-color="#ff3b2f"/><stop offset="1" stop-color="#ff3b2f" stop-opacity="0"/></radialGradient>
      <radialGradient id="gm-nav-g"><stop offset="0" stop-color="#39ff7a"/><stop offset="1" stop-color="#39ff7a" stop-opacity="0"/></radialGradient>
      <radialGradient id="gm-nav-w"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
    </defs>
    <g class="t-yard"></g>
    <g class="t-ship"></g>
    <g class="t-ramp">
      <rect x="${L.rampX - 16}" y="${L.quay - 2}" width="32" height="50" rx="2" fill="#232831" stroke="rgba(255,255,255,.16)" stroke-width="1"/>
      <line x1="${L.rampX - 11}" y1="${L.quay}" x2="${L.rampX - 11}" y2="${L.quay + 45}" stroke="#d3221c" stroke-width="1.4" stroke-opacity=".75"/>
      <line x1="${L.rampX + 11}" y1="${L.quay}" x2="${L.rampX + 11}" y2="${L.quay + 45}" stroke="#d3221c" stroke-width="1.4" stroke-opacity=".75"/>
      <line x1="${L.rampX}" y1="${L.quay + 3}" x2="${L.rampX}" y2="${L.quay + 42}" stroke="rgba(255,255,255,.32)" stroke-width="1.2" stroke-dasharray="4 4"/>
    </g>
    <g class="t-trucks"></g>
    <rect class="t-dim" width="${L.W}" height="${L.H}" fill="url(#gm-dim-g)"/>
    <g class="t-route-layer"></g><g class="t-chips"></g><g class="t-cars"></g><g class="t-board"></g>`;
    stage.appendChild(svg);
    gYard = svg.querySelector('.t-yard');
    gShip = svg.querySelector('.t-ship');
    gRamp = svg.querySelector('.t-ramp');
    gChips = svg.querySelector('.t-chips');
    gCars = svg.querySelector('.t-cars');
    gBoard = svg.querySelector('.t-board');
    gRoute = svg.querySelector('.t-route-layer');
    L.paint(gYard);
    paintShip();
    occupied = new Array(L.slots.length).fill(null);
    cam.vb = [0, 0, L.W, L.H];
    setTheme(theme);
  }

  function paintShip() {
    const s = L.ship, k = s.w / 560;
    const rows = 3, cols = 6, pitchX = 48 * k, pitchY = 23 * k, car = 0.76 * k;
    deck = [];
    let marks = '';
    for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
      const x = s.x + (154 + c * pitchX / k) * k, y = s.y + s.h / 2 + (r - 1) * pitchY;
      deck.push([x, y]);
      const d = { body: pick(['sedan', 'sedan', 'suv', 'suv', 'hatch', 'van']), color: pick(Object.values(PAINTS)) };
      marks += `<g class="deck-car" transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(90) scale(${car.toFixed(3)})" opacity="0">${carShape(d)}</g>`;
    }
    gShip.innerHTML = `<g class="ship-body">
      <g class="ship-wake">
        <ellipse cx="${s.x + 6 * k}" cy="${s.y + s.h / 2}" rx="${70 * k}" ry="${s.h * 0.42}" fill="url(#gm-wake)"/>
        <path d="M${s.x + 20 * k} ${s.y + s.h * 0.2} L${s.x - 330 * k} ${s.y - s.h * 0.5} L${s.x - 330 * k} ${s.y - s.h * 0.22} Z" fill="url(#gm-foam)"/>
        <path d="M${s.x + 20 * k} ${s.y + s.h * 0.8} L${s.x - 330 * k} ${s.y + s.h * 1.5} L${s.x - 330 * k} ${s.y + s.h * 1.22} Z" fill="url(#gm-foam)"/>
        <path class="bow-wave" d="M${s.x + 495 * k} ${s.y - s.h * 0.16} L${s.x + 566 * k} ${s.y + s.h / 2} L${s.x + 495 * k} ${s.y + s.h * 1.16}" fill="none" stroke="#fff" stroke-opacity=".4" stroke-width="${2.5 * k}" stroke-linecap="round" stroke-linejoin="round"/>
      </g>
      <g class="ship-bob">
        <image href="${ASSETS}/ship-studio.webp?v=${V}" x="${s.x - 50 * k}" y="${s.y - 30 * k}" width="${640 * k}" height="${152 * k}"/>
        ${marks}
        <g class="ship-lights">
          <ellipse cx="${s.x + 495 * k}" cy="${s.y - 6}" rx="${18 * k}" ry="${12 * k}" fill="url(#gm-nav-r)" opacity=".45"/>
          <ellipse cx="${s.x + 495 * k}" cy="${s.y + s.h + 6}" rx="${18 * k}" ry="${12 * k}" fill="url(#gm-nav-g)" opacity=".45"/>
          <circle cx="${s.x + 495 * k}" cy="${s.y + 4}" r="${6 * k + 3}" fill="url(#gm-nav-r)"/>
          <circle cx="${s.x + 495 * k}" cy="${s.y + s.h - 4}" r="${6 * k + 3}" fill="url(#gm-nav-g)"/>
          <circle cx="${s.x + 62 * k}" cy="${s.y + s.h / 2}" r="${8 * k + 3}" fill="url(#gm-nav-w)"/>
        </g>
      </g>
    </g>`;
    gShip.querySelector('.ship-body').style.transform = `translateX(${ship.x}px)`;
    gShip.querySelectorAll('.deck-car').forEach((el, i) => { if (i < ship.loaded) el.setAttribute('opacity', '1'); });
  }

  // --- Камера ---
  const ZONE_VIEWS = {
    all: () => [0, 0, L.W, L.H],
    KR: () => [16, 60, 616, 339],
    CN: () => [590, 60, 600, 330],
  };

  function setView(v) {
    cam.vb = v;
    svg.setAttribute('viewBox', v.map(n => n.toFixed(1)).join(' '));
  }

  function flyTo(target, ms = 680) {
    cancelAnimationFrame(cam.anim);
    const from = (cam.vb || [0, 0, L.W, L.H]).slice(), t0 = performance.now();
    if (reduce.matches || !ms) { setView(target); return; }
    const tick = t => {
      const k = Math.min(1, (t - t0) / ms);
      const e = k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2;
      setView(from.map((v, i) => v + (target[i] - v) * e));
      if (k < 1) cam.anim = requestAnimationFrame(tick);
    };
    cam.anim = requestAnimationFrame(tick);
  }

  function zoomBoxForCar(car) {
    const isMob = matchMedia('(max-width: 900px)').matches;
    const f = isMob ? 2.1 : 1.75;
    const w = L.W / f, h = L.H / f;
    return [
      Math.max(0, Math.min(L.W - w, car.x - w * 0.5)),
      Math.max(0, Math.min(L.H - h, car.y - h * 0.5)),
      w, h,
    ];
  }

  function setZone(zone) {
    hideTip();
    activeZone = zone in ZONE_VIEWS ? zone : 'all';
    document.querySelectorAll('[data-gm-zone]').forEach(b => b.classList.toggle('on', b.dataset.gmZone === activeZone));
    if (phase === 'lobby' || phase === 'explore') flyTo(ZONE_VIEWS[activeZone](), 650);
  }

  // --- Машины и слоты ---
  function updateRange(list) {
    for (const z of ['KR', 'CN']) {
      const prices = list.filter(d => (d.country === 'CN' ? 'CN' : 'KR') === z && d.turnkey).map(d => d.turnkey).sort((a, b) => a - b);
      range[z] = prices.length > 1 ? [prices[Math.floor(prices.length * 0.05)], prices[Math.ceil(prices.length * 0.95) - 1]] : null;
    }
  }

  function paintBoard() {
    if (!gBoard) return;
    gBoard.innerHTML = L.zones.map(z => {
      const r = range[z.zone];
      if (!z.scale || !r) return '';
      const { x0, x1, y } = z.scale;
      return `<g class="t-scale"><line x1="${x0}" x2="${x1}" y1="${y}" y2="${y}"/>
        <line x1="${x0}" x2="${x0}" y1="${y - 3.5}" y2="${y + 3.5}"/>
        <line x1="${x1}" x2="${x1}" y1="${y - 3.5}" y2="${y + 3.5}"/>
        <text x="${x0}" y="${y + 15}" text-anchor="start">от ${short(r[0])} млн ₽</text>
        <text x="${x1}" y="${y + 15}" text-anchor="end">до ${short(r[1])} млн ₽</text>
        <text class="t-scale-cap" x="${(x0 + x1) / 2}" y="${y + 15}" text-anchor="middle">← дешевле · дороже →</text></g>`;
    }).join('');
  }

  function priceCol(d, zone) {
    const r = range[zone];
    if (!r || !d.turnkey || r[1] <= r[0]) return null;
    return Math.max(0, Math.min(1, (d.turnkey - r[0]) / (r[1] - r[0]))) * (L.cols - 1);
  }

  function freeSlot(zone, d) {
    const free = L.slots.map((_, i) => i).filter(i => L.slots[i].zone === zone && !occupied[i]);
    if (!free.length) return -1;
    const col = d && priceCol(d, zone);
    if (col === null || col === undefined) return pick(free);
    const best = Math.min(...free.map(i => Math.abs(L.slots[i].col - col)));
    return pick(free.filter(i => Math.abs(L.slots[i].col - col) <= best + 0.5));
  }

  function parkedAngle(slot) {
    const s = L.slots[slot], prev = s.in[s.in.length - 2];
    return Math.atan2(s.y - prev[1], s.x - prev[0]) * 180 / Math.PI + 90;
  }

  function place(car, x, y, ang) {
    car.x = x; car.y = y; car.ang = ang;
    car.g.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${ang.toFixed(1)}) scale(${L.car})`);
  }

  function chipOn(car) {
    car.chip?.remove();
    const [x, y] = L.slots[car.slot].chip, t = car.d.turnkey;
    const g = document.createElementNS(NS, 'g');
    g.setAttribute('class', 'chip');
    g.setAttribute('transform', `translate(${x} ${y})`);
    g.innerHTML = `<rect x="-25" y="-9.5" width="50" height="19" rx="9.5"/><text y="4" text-anchor="middle">${t ? short(t) + ' млн' : '—'}</text>`;
    gChips.appendChild(g);
    car.chip = g;
  }

  const tipEl = document.getElementById('gm-tip');
  function hideTip() {
    if (!tipEl) return;
    tipEl.hidden = true;
    tipEl.innerHTML = '';
  }

  function showTip(car) {
    if (!tipEl || !car || car.state !== 'parked' || (phase !== 'lobby' && phase !== 'explore')) return;
    const d = car.d;
    const price = d.turnkey ? `≈ ${mln(d.turnkey)}` : d.price ? `≈ ${esc(d.price)} ₽` : 'по запросу';
    const sub = [d.country === 'CN' ? 'Китай' : 'Корея', d.mileage && `${d.mileage} км`, d.cc && `${(d.cc / 1000).toFixed(1).replace('.', ',')} л`].filter(Boolean).join(' · ');
    tipEl.innerHTML = `<span class="pt-flag ${d.country === 'CN' ? 'cn' : 'kr'}"></span><span class="pt-txt"><b>${esc(label(d))}</b><small>${esc(sub)}</small></span><strong>${esc(price)}</strong>`;
    tipEl.hidden = false;
    const wrap = stage.parentElement;
    const r = car.g.getBoundingClientRect(), s = wrap.getBoundingClientRect();
    const w = tipEl.offsetWidth, h = tipEl.offsetHeight;
    let left = r.left + r.width / 2 - s.left - w / 2;
    left = Math.max(8, Math.min(s.width - w - 8, left));
    let top = r.top - s.top - h - 10;
    if (top < 8) top = r.bottom - s.top + 10;
    tipEl.style.left = `${left.toFixed(1)}px`;
    tipEl.style.top = `${top.toFixed(1)}px`;
  }

  function makeCar(d, slot) {
    const g = document.createElementNS(NS, 'g');
    g.setAttribute('class', 'car');
    g.innerHTML = carShape(d);
    const car = { d, g, slot, state: 'parked', path: null, dist: 0, len: 0, x: 0, y: 0, ang: 0 };
    g.addEventListener('pointerenter', e => {
      if (e.pointerType === 'mouse') { g.classList.add('hover'); showTip(car); }
    });
    g.addEventListener('pointerleave', e => {
      if (e.pointerType === 'mouse') { g.classList.remove('hover'); hideTip(); }
    });
    g.addEventListener('click', () => {
      if (phase === 'route' || phase === 'order' || phase === 'done') return;
      hideTip();
      inspectCar(car);
    });
    gCars.appendChild(g);
    cars.set(d.key, car);
    occupied[slot] = d.key;
    place(car, L.slots[slot].x, L.slots[slot].y, parkedAngle(slot));
    chipOn(car);
    return car;
  }

  function dropCar(car) {
    car.chip?.remove();
    car.g.remove();
    cars.delete(car.d.key);
    if (car.slot >= 0 && occupied[car.slot] === car.d.key) occupied[car.slot] = null;
  }

  function parkedList() {
    return [...cars.values()].filter(c => c.state === 'parked').sort((a, b) => a.slot - b.slot);
  }

  function updateCount() {
    const el = document.querySelector('[data-gm-count]');
    if (!el) return;
    const list = parkedList();
    const kr = list.filter(c => c.d.country !== 'CN').length;
    const filtered = !!(activeBudget || activeModel || activeZone !== 'all');
    el.textContent = `${filtered ? 'Найдено: ' : ''}${list.length} авто · KR ${kr} · CN ${list.length - kr}`;
  }

  // --- Плавная фильтрация без сброса сцены ---
  let filterSeq = 0;
  async function applyFilter() {
    const my = ++filterSeq;
    const params = {};
    if (activeZone !== 'all') params.country = activeZone;
    if (activeBudget) params.budget = activeBudget;
    if (activeModel) params.q = activeModel;

    // Если фильтров нет — берём исходную сцену + /api/port/cars
    let found = DATA.cars;
    try {
      const r = await fetch('/api/port/cars?' + new URLSearchParams(params));
      if (r.ok) {
        const body = await r.json();
        found = body.cars || [];
      }
    } catch (_) {}
    if (my !== filterSeq) return;

    const filtered = !!(activeBudget || activeModel || activeZone !== 'all');
    const cap = filtered ? 20 : 17;
    const byZone = { KR: 0, CN: 0 };
    const targets = [];
    for (const d of found) {
      const z = d.country === 'CN' ? 'CN' : 'KR';
      if (byZone[z] < cap) { byZone[z]++; targets.push(d); }
    }
    const keys = new Set(targets.map(d => d.key));
    for (const c of [...cars.values()]) {
      if (!keys.has(c.d.key)) dropCar(c);
      else c.g.classList.remove('dimmed', 'car-in');
    }
    for (const d of targets) {
      if (!cars.has(d.key)) {
        const slot = freeSlot(d.country === 'CN' ? 'CN' : 'KR', d);
        if (slot >= 0) {
          const created = makeCar(d, slot);
          created.g.classList.add('car-in');
        }
      }
    }
    updateCount();
  }

  // --- Плавная езда машины и анимация доставки ---
  function smooth(path, r = 24) {
    const out = [path[0]];
    for (let i = 1; i < path.length - 1; i++) {
      const [ax, ay] = path[i - 1], [bx, by] = path[i], [cx, cy] = path[i + 1];
      const l1 = Math.hypot(bx - ax, by - ay), l2 = Math.hypot(cx - bx, cy - by);
      const rr = Math.min(r, l1 / 2, l2 / 2);
      if (!rr) { out.push(path[i]); continue; }
      const p = [bx - (bx - ax) / l1 * rr, by - (by - ay) / l1 * rr];
      const q = [bx + (cx - bx) / l2 * rr, by + (cy - by) / l2 * rr];
      for (let t = 0; t <= 1.0001; t += 1 / 8) {
        const u = 1 - t;
        out.push([u * u * p[0] + 2 * u * t * bx + t * t * q[0], u * u * p[1] + 2 * u * t * by + t * t * q[1]]);
      }
    }
    out.push(path[path.length - 1]);
    return out;
  }

  function frame(t) {
    const dt = Math.min(0.05, (t - lastT) / 1000 || 0);
    lastT = t;
    let moving = false;
    for (const car of cars.values()) {
      if (!car.path) continue;
      moving = true;
      const left = car.len - car.dist;
      const want = Math.max(0.18, Math.min(1, 0.25 + car.dist / 65, 0.18 + left / 105));
      car.v = (car.v ?? 0.18) + (want - (car.v ?? 0.18)) * Math.min(1, dt * 3.4);
      car.dist = Math.min(car.len, car.dist + SPEED * dt * car.v);
      car.g.classList.toggle('braking', left < 110 && left > 2);
      let rest = car.dist;
      for (let i = 1; i < car.path.length; i++) {
        const a = car.path[i - 1], b = car.path[i];
        const seg = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (rest <= seg || i === car.path.length - 1) {
          const p = seg ? Math.min(1, rest / seg) : 1;
          const target = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI + 90;
          const delta = ((target - car.ang + 540) % 360) - 180;
          place(car, a[0] + (b[0] - a[0]) * p, a[1] + (b[1] - a[1]) * p, car.ang + delta * Math.min(1, dt * 10));
          break;
        }
        rest -= seg;
      }
      if (car.dist >= car.len) {
        const done = car.done;
        car.path = null; car.v = 0;
        car.g.classList.remove('moving', 'braking');
        done && done();
      }
    }
    raf = moving ? requestAnimationFrame(frame) : 0;
  }

  function drive(car, path, done) {
    const s = smooth(path, 28);
    let len = 0;
    for (let i = 1; i < s.length; i++) len += Math.hypot(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]);
    car.path = s; car.len = len; car.dist = 0; car.done = done;
    car.g.classList.add('moving');
    if (reduce.matches) {
      const end = s[s.length - 1];
      place(car, end[0], end[1], car.ang);
      car.path = null;
      car.g.classList.remove('moving', 'braking');
      done && done();
      return;
    }
    if (!raf) { lastT = performance.now(); raf = requestAnimationFrame(frame); }
  }

  function drawRoute(car) {
    const rampPts = L.slots[car.slot].ramp;
    const end = rampPts[rampPts.length - 1];
    const full = [...rampPts];
    if (car.d.country === 'CN') full.push([1185, end[1]]);
    else full.push([end[0], L.ship.y + L.ship.h * 0.45], [1185, L.ship.y + L.ship.h * 0.45]);
    const pts = smooth(full, 24);
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('class', 't-route');
    path.setAttribute('d', 'M' + pts.map(p => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' L'));
    const dot = document.createElementNS(NS, 'circle');
    dot.setAttribute('class', 't-route-end');
    const lastPt = pts[pts.length - 1];
    dot.setAttribute('cx', lastPt[0].toFixed(1));
    dot.setAttribute('cy', lastPt[1].toFixed(1));
    dot.setAttribute('r', '5.5');
    gRoute.replaceChildren(path, dot);
  }

  function makeTruck() {
    const g = document.createElementNS(NS, 'g');
    g.setAttribute('class', 'truck');
    const tk = (L.car / 0.86) * 0.8;
    const onDeck = i => `translate(${-13 - i * 29} 0) rotate(90) scale(.86)`;
    let load = '';
    for (let i = 1; i < 3; i++) {
      load += `<g transform="${onDeck(i)}">${carShape({ body: pick(['sedan', 'suv']), color: pick(Object.values(PAINTS)) })}</g>`;
    }
    g.innerHTML = `<g class="truck-in" transform="scale(${tk.toFixed(3)})">
      <image href="${ASSETS}/truck-studio.webp?v=${V}" x="-95" y="-16" width="128" height="32"/>${load}</g>`;
    svg.querySelector('.t-trucks').appendChild(g);
    return { g, tk, onDeck };
  }

  const toastEl = document.getElementById('gm-mission-toast');
  function setToast(text) {
    if (!toastEl) return;
    if (!text) { toastEl.hidden = true; toastEl.textContent = ''; return; }
    toastEl.textContent = text;
    toastEl.hidden = false;
  }

  function setStageProgress(activeIdx) {
    document.querySelectorAll('#gm-r-stages li').forEach((li, idx) => {
      li.classList.toggle('done', idx < activeIdx);
      li.classList.toggle('active', idx === activeIdx);
    });
  }

  function cancelDispatch() {
    dispatchSeq++;
    gRoute?.replaceChildren();
    svg?.querySelectorAll('.t-trucks .truck').forEach(el => el.remove());
    gRamp?.classList.remove('retracted');
    setToast('');
    if (ship.state !== 'docked') {
      ship = { state: 'docked', x: 0, loaded: 12 };
      paintShip();
    }
    if (dispatchState) {
      const { car, backupSlot } = dispatchState;
      dispatchState = null;
      car.path = null; car.done = null;
      car.state = 'parked';
      car.g.style.opacity = '';
      car.g.classList.remove('moving', 'braking');
      car.slot = backupSlot;
      occupied[backupSlot] = car.d.key;
      place(car, L.slots[backupSlot].x, L.slots[backupSlot].y, parkedAngle(backupSlot));
      chipOn(car);
    }
  }

  function runDispatch(car) {
    cancelDispatch();
    const mySeq = ++dispatchSeq;
    const backupSlot = car.slot;
    dispatchState = { car, backupSlot };
    const byShip = car.d.country !== 'CN';

    setStageProgress(0);
    setToast('Этап 1: проверяем историю, пробег и толщину ЛКП…');
    drawRoute(car);

    const finishArrival = () => {
      if (mySeq !== dispatchSeq) return;
      setStageProgress(3);
      setToast('Этап 4: таможенное оформление во Владивостоке и выпуск ЭПТС…');
      setTimeout(() => {
        if (mySeq !== dispatchSeq) return;
        setStageProgress(4);
        setToast(`Этап 5: готова к выдаче (${selectedCity.name}) — можно оформлять бронь`);
      }, reduce.matches ? 0 : 1700);
    };

    setTimeout(() => {
      if (mySeq !== dispatchSeq) return;
      setStageProgress(1);
      setToast(byShip ? 'Этап 2: выезд на причал Пусана и погрузка на Ro-Ro судно…' : 'Этап 2: подача к трассе и погрузка на автовоз…');
      car.chip?.remove();
      car.state = 'moving';
      drive(car, L.slots[backupSlot].ramp, () => {
        if (mySeq !== dispatchSeq) return;
        if (byShip) {
          car.g.style.opacity = '0';
          ship.loaded = Math.min(deck.length, ship.loaded + 1);
          gShip.querySelectorAll('.deck-car')[ship.loaded - 1]?.setAttribute('opacity', '1');
          setStageProgress(2);
          setToast('Этап 3: паром отошёл от причала Пусана во Владивосток…');
          ship.state = 'leaving';
          gRamp?.classList.add('retracted');
          const body = gShip.querySelector('.ship-body');
          body.classList.add('moving');
          body.style.transition = 'transform 4.2s cubic-bezier(.45,.05,.4,1), opacity .5s';
          requestAnimationFrame(() => { body.style.transform = `translateX(${L.shipTo}px)`; });
          setTimeout(() => {
            if (mySeq !== dispatchSeq) return;
            body.classList.remove('moving');
            body.style.transition = '';
            ship.x = -L.ship.x - L.ship.w - 60;
            ship.loaded = 11;
            paintShip();
            finishArrival();
            const backBody = gShip.querySelector('.ship-body');
            backBody.classList.add('moving');
            backBody.style.transition = 'transform 4.2s cubic-bezier(.2,.7,.3,1)';
            requestAnimationFrame(() => { backBody.style.transform = 'translateX(0px)'; });
            setTimeout(() => {
              if (mySeq === dispatchSeq) {
                backBody.classList.remove('moving');
                backBody.style.transition = '';
                ship.state = 'docked'; ship.x = 0;
                gRamp?.classList.remove('retracted');
              }
            }, reduce.matches ? 0 : 4200);
          }, reduce.matches ? 0 : 4200);
        } else {
          const end = L.slots[backupSlot].ramp.at(-1);
          const { g, tk, onDeck } = makeTruck();
          const stopX = end[0] + 13 * tk;
          g.animate([{ transform: `translate(${Math.max(-140, stopX - 360)}px, ${L.truck}px)` }, { transform: `translate(${stopX}px, ${L.truck}px)` }],
            { duration: reduce.matches ? 0 : 1800, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'forwards' }).onfinish = () => {
            if (mySeq !== dispatchSeq) return;
            drive(car, [end, [end[0], L.truck]], () => {
              if (mySeq !== dispatchSeq) return;
              car.g.style.opacity = '0';
              const mine = document.createElementNS(NS, 'g');
              mine.setAttribute('transform', onDeck(0));
              mine.innerHTML = carShape(car.d);
              g.querySelector('.truck-in').appendChild(mine);
              setStageProgress(2);
              setToast('Этап 3: автовоз проходит границу в Суйфэньхэ → Владивосток…');
              g.animate([
                { transform: `translate(${stopX}px, ${L.truck}px)`, opacity: 1, offset: 0 },
                { transform: `translate(${L.W - 20}px, ${L.truck}px)`, opacity: 1, offset: 0.88 },
                { transform: `translate(${L.W + 80}px, ${L.truck}px)`, opacity: 0, offset: 1 },
              ], { duration: reduce.matches ? 0 : 3400, easing: 'cubic-bezier(.4,0,.6,1)', fill: 'forwards' }).onfinish = () => {
                g.remove();
                finishArrival();
              };
            });
          };
        }
      });
    }, reduce.matches ? 0 : 750);
  }

  // --- Переключение игровых фаз ---
  const ORDER = ['lobby', 'explore', 'inspect', 'route', 'order', 'done'];
  function setPhase(next) {
    phase = next;
    document.body.dataset.phase = next;
    const stepKey = next === 'lobby' ? 'explore' : next === 'done' ? 'order' : next;
    const idx = ['explore', 'inspect', 'route', 'order'].indexOf(stepKey);
    document.querySelectorAll('.gm-step').forEach((btn, i) => {
      btn.classList.toggle('active', i === idx);
      btn.classList.toggle('done', i < idx || next === 'done');
      btn.disabled = i > 0 && !selectedCar;
    });

    if (next === 'lobby' || next === 'explore') {
      cancelDispatch();
      svg.classList.remove('focused');
      gCars.querySelectorAll('.car.focus').forEach(el => el.classList.remove('focus'));
      flyTo(ZONE_VIEWS[activeZone](), 620);
    } else if (next === 'inspect' && selectedCar) {
      cancelDispatch();
      populateInspector(selectedCar);
      svg.classList.add('focused');
      const gDim = svg.querySelector('#gm-dim-g');
      gDim?.setAttribute('cx', selectedCar.x.toFixed(1));
      gDim?.setAttribute('cy', selectedCar.y.toFixed(1));
      flyTo(zoomBoxForCar(selectedCar), 640);
    } else if (next === 'route' && selectedCar) {
      svg.classList.remove('focused');
      populateRouteHud(selectedCar);
      flyTo(ZONE_VIEWS.all(), 580);
      runDispatch(selectedCar);
    } else if (next === 'order' && selectedCar) {
      populateOrderPass(selectedCar);
    }
  }

  function highlightCar(car) {
    gCars.querySelectorAll('.car.spot, .car.focus').forEach(el => el.classList.remove('spot', 'focus'));
    gChips.querySelectorAll('.chip.sel').forEach(el => el.classList.remove('sel'));
    car.g.classList.add('spot', 'focus');
    car.chip?.classList.add('sel');
    gCars.appendChild(car.g);
  }

  function inspectCar(car) {
    if (!car) return;
    selectedCar = car;
    highlightCar(car);
    setPhase('inspect');
  }

  function populateInspector(car) {
    const d = car.d;
    const list = parkedList();
    const idx = Math.max(0, list.indexOf(car));
    document.querySelector('[data-gm-idx]').textContent = `${idx + 1} / ${list.length || 1}`;

    const sprite = `${ASSETS}/cars/${spriteOf(d, LENGTH[d.body] ? d.body : 'sedan')}.webp?v=${V}`;
    const img = document.getElementById('gm-ins-photo');
    img.classList.remove('err');
    img.src = d.photo || sprite;
    img.alt = label(d);
    document.getElementById('gm-ins-badge').textContent = `${d.country === 'CN' ? 'Китай' : 'Корея'}${d.src ? ' · ' + d.src : ''}`;
    document.getElementById('gm-ins-title').textContent = label(d);
    document.getElementById('gm-ins-specs').textContent = [
      d.mileage && `${d.mileage} км`,
      d.cc && `${(d.cc / 1000).toFixed(1).replace('.', ',')} л`,
      d.hp && `${d.hp} л.с.`,
      d.fuel && d.fuel.toLowerCase(),
    ].filter(Boolean).join(' · ') || 'Проверенный лот площадки';

    document.getElementById('gm-ins-price').textContent = d.turnkey ? `≈ ${mln(d.turnkey)}` : 'по запросу';
    const BAR = { car: ['Авто на площадке', '#60a5fa'], duty: ['Таможня', '#f87171'], fees: ['Сборы', '#fbbf24'], fee: ['Комиссия', '#94a3b8'] };
    const lines = (d.lines || []).filter(l => BAR[l.k] && l.rub);
    document.getElementById('gm-ins-bar').innerHTML = lines.map(l => `<i style="flex:${l.rub};background:${BAR[l.k][1]}"></i>`).join('');
    document.getElementById('gm-ins-lines').innerHTML = lines.map(l => `<li><span>${BAR[l.k][0]}</span><b>${rub(l.rub)} ₽</b></li>`).join('')
      || '<li><span>Точный расчёт по инвойсу</span><b>по запросу</b></li>';

    const link = document.getElementById('gm-ins-link');
    link.href = d.path || '/cars';
    link.hidden = !d.path;
  }

  function updateRouteEstimate() {
    if (!selectedCar) return;
    const base = selectedCar.d.turnkey || 0;
    const totalEl = document.getElementById('gm-r-total');
    const subEl = document.getElementById('gm-r-sub');
    document.querySelector('[data-st-city]').textContent = selectedCity.name === 'Владивосток'
      ? 'Выдача во Владивостоке'
      : `Выдача в г. ${selectedCity.name}`;
    if (!base) {
      totalEl.textContent = 'по запросу';
      subEl.textContent = 'Менеджер посчитает авто и доставку';
      return;
    }
    if (selectedCity.add === null) {
      totalEl.textContent = `≈ ${mln(base)} + доставка`;
      subEl.textContent = `До г. ${selectedCity.name} — точный тариф у менеджера`;
      return;
    }
    const sum = base + selectedCity.add;
    totalEl.textContent = `≈ ${mln(sum)}`;
    subEl.textContent = selectedCity.add
      ? `Во Владивостоке ${mln(base)} + доставка ~${Math.round(selectedCity.add / 1000)} тыс. ₽`
      : 'Во Владивостоке с растаможкой и ЭПТС';
  }

  function populateRouteHud(car) {
    const d = car.d;
    const isCn = d.country === 'CN';
    document.getElementById('gm-r-title').textContent = label(d);
    document.getElementById('gm-r-origin').textContent = isCn ? 'Китай · граница Суйфэньхэ → Владивосток' : 'Корея · порт Пусан → Владивосток';
    document.querySelector('[data-st-load]').textContent = isCn ? 'Подача и погрузка на автовоз' : 'Погрузка на Ro-Ro паром в Пусане';
    document.querySelector('[data-st-transit]').textContent = isCn ? 'Переход Суйфэньхэ — Уссурийск' : 'Морской фрахт Пусан — Владивосток';
    updateRouteEstimate();
  }

  function populateOrderPass(car) {
    const d = car.d;
    const from = d.country === 'CN' ? 'Суйфэньхэ' : 'Пусан';
    document.getElementById('gm-ord-route').textContent = selectedCity.name === 'Владивосток'
      ? `${from} → Владивосток`
      : `${from} → Владивосток → ${selectedCity.name}`;
    const sprite = `${ASSETS}/cars/${spriteOf(d, LENGTH[d.body] ? d.body : 'sedan')}.webp?v=${V}`;
    const img = document.getElementById('gm-ord-img');
    img.classList.remove('err');
    img.src = d.photo || sprite;
    document.getElementById('gm-ord-title').textContent = label(d);
    document.getElementById('gm-ord-meta').textContent = [d.country === 'CN' ? 'Китай' : 'Корея', d.mileage && `${d.mileage} км`].filter(Boolean).join(' · ');
    const base = d.turnkey || 0;
    document.getElementById('gm-ord-price').textContent = base
      ? `≈ ${mln(selectedCity.add ? base + selectedCity.add : base)}`
      : 'по запросу';
    document.getElementById('gm-ord-form-box').hidden = false;
    document.getElementById('gm-ord-done').hidden = true;
    document.getElementById('gm-ord-err').hidden = true;
  }

  // --- Обработчики интерфейса ---
  document.querySelector('[data-gm-start]')?.addEventListener('click', () => setPhase('explore'));
  document.querySelectorAll('[data-gm-random]').forEach(b => b.addEventListener('click', () => {
    const withPhoto = parkedList().filter(c => c.d.photo && c.d.turnkey);
    inspectCar(pick(withPhoto.length ? withPhoto : parkedList()));
  }));

  document.querySelectorAll('[data-gm-theme]').forEach(b => b.addEventListener('click', () => setTheme(b.dataset.gmTheme)));
  document.querySelectorAll('[data-gm-zone]').forEach(b => b.addEventListener('click', () => {
    if (phase === 'lobby') setPhase('explore');
    setZone(b.dataset.gmZone);
    applyFilter();
  }));

  document.querySelectorAll('[data-gm-budget]').forEach(b => b.addEventListener('click', () => {
    if (phase === 'lobby') setPhase('explore');
    activeBudget = b.dataset.gmBudget;
    document.querySelectorAll('[data-gm-budget]').forEach(x => x.classList.toggle('on', x === b));
    const limit = activeBudget ? +activeBudget : Infinity;
    for (const c of parkedList()) c.g.classList.toggle('dimmed', !!(c.d.turnkey && c.d.turnkey > limit));
    applyFilter();
  }));

  document.querySelectorAll('[data-gm-model]').forEach(b => b.addEventListener('click', () => {
    if (phase === 'lobby') setPhase('explore');
    const m = b.dataset.gmModel;
    activeModel = activeModel === m ? '' : m;
    document.querySelectorAll('[data-gm-model]').forEach(x => x.classList.toggle('on', x.dataset.gmModel === activeModel));
    applyFilter();
  }));

  document.querySelectorAll('.gm-step').forEach(b => b.addEventListener('click', () => {
    if (!b.disabled) setPhase(b.dataset.step);
  }));
  document.querySelectorAll('[data-gm-back]').forEach(b => b.addEventListener('click', () => setPhase(b.dataset.gmBack)));
  document.querySelector('[data-gm-go-route]')?.addEventListener('click', () => setPhase('route'));
  document.querySelector('[data-gm-replay]')?.addEventListener('click', () => selectedCar && runDispatch(selectedCar));
  document.querySelector('[data-gm-go-order]')?.addEventListener('click', () => setPhase('order'));
  document.querySelector('[data-gm-restart]')?.addEventListener('click', () => setPhase('explore'));

  document.querySelectorAll('[data-gm-nav]').forEach(b => b.addEventListener('click', () => {
    const list = parkedList();
    if (!list.length) return;
    const cur = Math.max(0, list.indexOf(selectedCar));
    const next = list[(cur + Number(b.dataset.gmNav) + list.length) % list.length];
    inspectCar(next);
  }));

  document.querySelectorAll('#gm-r-cities [data-city]').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('#gm-r-cities [data-city]').forEach(x => x.classList.remove('on'));
    b.classList.add('on');
    selectedCity = { name: b.dataset.city, add: b.dataset.add === '' ? null : +b.dataset.add };
    updateRouteEstimate();
  }));

  let ordChannel = 'Telegram';
  document.querySelectorAll('#gm-ord-chan [data-chan]').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('#gm-ord-chan [data-chan]').forEach(x => x.classList.remove('on'));
    b.classList.add('on');
    ordChannel = b.dataset.chan;
  }));

  document.getElementById('gm-ord-form')?.addEventListener('submit', async e => {
    e.preventDefault();
    const form = e.currentTarget;
    const name = form.elements.name.value.trim();
    const phone = form.elements.phone.value.trim();
    const errEl = document.getElementById('gm-ord-err');
    if (!name || !phone) {
      errEl.textContent = 'Укажите имя и номер телефона для отправки расчёта.';
      errEl.hidden = false;
      return;
    }
    errEl.hidden = true;
    const btn = document.getElementById('gm-ord-submit');
    btn.disabled = true;
    btn.textContent = 'Фиксируем расчёт…';

    const opts = [...document.querySelectorAll('#gm-r-opts input:checked')].map(i => i.dataset.opt);
    const d = selectedCar?.d;
    const comment = [
      'Интерактивный терминал (/play)',
      d ? `Авто: ${label(d)}` : null,
      `Город: ${selectedCity.name}`,
      `Связь: ${ordChannel}`,
      opts.length ? `Опции: ${opts.join(', ')}` : null,
    ].filter(Boolean).join(' · ');

    try {
      const res = await fetch('/api/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name, phone, city: selectedCity.name, comment,
          source: d?.demo ? null : d?.source || null,
          external_id: d?.demo ? null : d?.id || null,
          budget_rub: d?.turnkey ? (selectedCity.add ? d.turnkey + selectedCity.add : d.turnkey) : null,
          kind: 'calc', page: '/play', website: form.elements.website.value,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.detail || 'Не удалось отправить заявку');
      document.getElementById('gm-ord-id').textContent = body.id ? `#${body.id}` : '';
      document.getElementById('gm-ord-summary').textContent = `${d ? label(d) : 'Автомобиль'} · доставка в г. ${selectedCity.name}. Направим подробный расчёт в ${ordChannel}.`;
      const carLink = document.getElementById('gm-ord-carlink');
      carLink.href = d?.path || '/cars';
      carLink.hidden = !d?.path;
      document.getElementById('gm-ord-form-box').hidden = true;
      document.getElementById('gm-ord-done').hidden = false;
      setPhase('done');
    } catch (err) {
      errEl.textContent = err.message || 'Ошибка соединения. Попробуйте ещё раз.';
      errEl.hidden = false;
    } finally {
      btn.disabled = false;
      btn.textContent = 'Зафиксировать расчёт →';
    }
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      if (phase === 'order') setPhase('route');
      else if (phase === 'route') setPhase('inspect');
      else if (phase === 'inspect') setPhase('explore');
    } else if (phase === 'inspect') {
      if (e.key === 'ArrowLeft') document.querySelector('[data-gm-nav="-1"]')?.click();
      if (e.key === 'ArrowRight') document.querySelector('[data-gm-nav="1"]')?.click();
    }
  });

  // --- Инициализация сцены ---
  buildScene();
  const initial = DATA.cars || [];
  updateRange(initial);
  paintBoard();

  const room = { KR: 17, CN: 17 };
  for (const d of initial) {
    const z = d.country === 'CN' ? 'CN' : 'KR';
    if (room[z] > 0) {
      const slot = freeSlot(z, d);
      if (slot >= 0) { makeCar(d, slot); room[z]--; }
    }
  }
  updateCount();
})();
