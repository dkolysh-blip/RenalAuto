// Сцена «Порт» на лендинге: объявления из живой ленты — машины, которые заезжают на терминал.
// Сцена декоративная (aria-hidden) и стартует после загрузки страницы: без неё лендинг работает полностью.
(() => {
  const root = document.getElementById('terminal');
  const dataEl = document.getElementById('port-data');
  if (!root || !dataEl) return;
  const NS = 'http://www.w3.org/2000/svg';
  const ASSETS = '/static/port', V = '16';  // V — поднять после перерендера
  const NIGHT = new URLSearchParams(location.search).get('night') === '1';
  let studioTheme = new URLSearchParams(location.search).get('theme') === 'day' ? 'day' : 'dusk';
  const stageBox = root.closest('.port-stage-box');
  const DATA = JSON.parse(dataEl.textContent);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const goal = name => { if (window.ym && window.YM_ID) window.ym(window.YM_ID, 'reachGoal', name); };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = arr => arr[Math.floor(Math.random() * arr.length)];
  const label = d => `${d.title}${d.year ? ' ' + d.year : ''}`;
  const rub = n => Math.round(n).toLocaleString('ru-RU').replace(/,/g, ' ');
  const mln = n => (n / 1e6).toFixed(n < 1e7 ? 2 : 1).replace(/0$/, '').replace('.', ',') + ' млн ₽';

  // ролик с выдач: пропускаем чёрную титульную заставку (первые 2.8 сек) и крутим сразу живые кадры выдач
  const reel = document.querySelector('[data-reel]');
  if (reel) {
    const v = reel.querySelector('video'), snd = reel.querySelector('[data-reel-sound]');
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const skipIntro = () => { if (v.currentTime < 2.8) { try { v.currentTime = 2.8; } catch (_) {} } };
    v.addEventListener('loadedmetadata', skipIntro);
    v.addEventListener('play', skipIntro);
    new IntersectionObserver(([e]) => {
      if (e.isIntersecting && (!still || !v.muted)) { skipIntro(); v.play().catch(() => {}); } else if (!e.isIntersecting) v.pause();
    }, {threshold: .4}).observe(reel);
    snd.addEventListener('click', () => {
      v.muted = !v.muted;
      if (!v.muted) { v.currentTime = 2.8; v.play().catch(() => {}); goal('video'); }
      snd.setAttribute('aria-pressed', String(!v.muted));
      snd.textContent = v.muted ? 'Включить звук' : 'Выключить звук';
    });
  }

  // фото с выдач: по нажатию — во весь экран с подписью, откуда фото
  const shotDlg = document.getElementById('shot-dialog');
  if (shotDlg) {
    document.querySelectorAll('[data-shot]').forEach(b => b.addEventListener('click', () => {
      shotDlg.querySelector('img').src = b.dataset.shot;
      shotDlg.querySelector('img').alt = b.dataset.shotCap;
      shotDlg.querySelector('p').textContent = b.dataset.shotCap;
      shotDlg.showModal(); goal('photo');
    }));
    shotDlg.addEventListener('click', e => { if (e.target === shotDlg || e.target.closest('[data-close]')) shotDlg.close(); });
  }

  // карусель отзывов: свайп или стрелки, сама листается раз в 7 секунд, пока её не трогают
  const rv = document.querySelector('[data-rv]');
  if (rv) {
    const track = rv.querySelector('[data-rv-track]'), cards = [...track.children], count = rv.querySelector('[data-rv-count]');
    // «Читать полностью» — только у отзывов, которые не влезли в карточку
    const fit = () => cards.forEach(c => {
      const t = c.querySelector('[data-rv-text]'), b = c.querySelector('[data-rv-more]');
      if (!c.classList.contains('open')) b.hidden = t.scrollHeight <= t.clientHeight + 2;
    });
    track.addEventListener('click', e => {
      const b = e.target.closest('[data-rv-more]');
      if (!b) return;
      const c = b.closest('.rv-card'), open = c.classList.toggle('open');
      b.textContent = open ? 'Свернуть' : 'Читать полностью';
      stop();
    });
    fit(); addEventListener('resize', fit);
    const step = () => cards[0].offsetWidth + parseFloat(getComputedStyle(track).columnGap || 0);
    const at = () => Math.round(track.scrollLeft / step());
    const perView = () => Math.max(1, Math.round(track.clientWidth / step()));
    const go = i => track.scrollTo({left: i * step(), behavior: 'smooth'});
    const upd = () => { count.textContent = `${Math.min(cards.length, at() + perView())} из ${cards.length}`; };
    const next = () => go(at() + perView() >= cards.length ? 0 : at() + 1);
    rv.querySelector('[data-rv-next]').addEventListener('click', () => { stop(); next(); });
    rv.querySelector('[data-rv-prev]').addEventListener('click', () => { stop(); go(Math.max(0, at() - 1)); });
    track.addEventListener('scroll', () => requestAnimationFrame(upd), {passive: true});
    let timer = 0, seen = false;
    const stop = () => { clearInterval(timer); timer = -1; };
    ['pointerdown', 'focusin', 'wheel'].forEach(ev => track.addEventListener(ev, stop, {passive: true}));
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      new IntersectionObserver(([e]) => {
        if (timer === -1) return;
        clearInterval(timer); timer = e.isIntersecting ? setInterval(next, 7000) : 0;
        seen = seen || e.isIntersecting;
      }, {threshold: .5}).observe(rv);
      rv.addEventListener('mouseenter', () => { if (timer > 0) clearInterval(timer); });
      rv.addEventListener('mouseleave', () => { if (timer > 0) timer = setInterval(next, 7000); });
    }
    upd(); addEventListener('resize', upd);
  }
  document.querySelectorAll('[data-goal]').forEach(a => a.addEventListener('click', () => goal(a.dataset.goal)));

  // --- раскладка терминала ----------------------------------------------------
  // Две раскладки: широкая (десктоп) и узкая вертикальная полоса в 2 ряда (телефон), судно внизу.
  // Каждое место: где стоит машина и три маршрута — заезд через ворота, выезд обратно и путь к рампе.
  function wideLayout() {
    // Архитектурный терминал: по 2 ряда x 10 мест (40 слотов всего), шаг 51, справа выезд КПП -> Владивосток.
    const W = 1200, H = 660, road = 40, a = 276, apron = 440, quay = 478, rampX = 380, ZW = 570, COLS = 10;
    const rows = [214, 338];
    const zones = [{zone: 'KR', x0: 30}, {zone: 'CN', x0: 610}];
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
          ramp: z.zone === 'CN' ? [[sx, sy], [sx, a], [cx, a], [cx, road + 30]]
            : [[sx, sy], [sx, a], [cx, a], [cx, apron], [rampX, apron], [rampX, quay + 44]],
        });
      }
    }
    const ship = {x: 110, y: quay + 44, w: 620, h: 102};
    return {
      W, H, slots, quay, rampX, cols: COLS, zoom: 1.55, car: 1.48, ship, waterW: W, shipTo: W + 80,
      cranes: [], truck: road, vlad: null,
      zones: zones.map(z => ({zone: z.zone, title: [z.x0 + 52, 136], stats: [z.x0 + ZW - 14, 136], scale: {x0: z.x0 + 54, x1: z.x0 + ZW - 14, y: 398}})),
      paint(g) {
        g.innerHTML = `<image class="yard-plate" href="${ASSETS}/yard-studio-${studioTheme}.webp?v=${V}" width="${W}" height="${H}" preserveAspectRatio="none"/>
          ${zones.map(z => `<text x="${z.x0 + 82}" y="136" class="t-zone">${z.zone === 'KR' ? 'КОРЕЯ · ПУСАН' : 'КИТАЙ · СУЙФЭНЬХЭ'}</text>`).join('')}
          <text x="1188" y="15" text-anchor="end" class="t-vlad-dir">ВЛАДИВОСТОК →</text>`;
      },
    };
  }

  function narrowLayout() {
    // Телефон: те же стоянки, что на компьютере, одна под другой — 2 ряда × 5 мест, въездная полоса слева, внизу причал.
    // Те же числа — в design/blender/port.py (PHONE).
    const W = 360, H = 690, x0 = 14, COLS = 5, apron = 570, quay = 594, rampX = 180, cx = x0 + 24;
    const zones = [{zone: 'KR', y0: 52, a: 187, rows: [134, 240]}, {zone: 'CN', y0: 304, a: 439, rows: [386, 492]}];
    const slots = [];
    for (const z of zones) for (const sy of z.rows) for (let i = 0; i < COLS; i++) {
      const sx = x0 + 78 + i * 56, a = z.a;
      slots.push({
        zone: z.zone, x: sx, y: sy, col: i,
        chip: [sx, sy + (a > sy ? -44 : 44)],
        in: [[cx, -60], [cx, a], [sx, a], [sx, sy]],
        out: [[sx, sy], [sx, a], [cx, a], [cx, -60]],
        ramp: z.zone === 'CN' ? [[sx, sy], [sx, a], [cx, a], [cx, z.y0 - 20]]  // Китай уезжает по полосе наверх
          : [[sx, sy], [sx, a], [cx, a], [cx, apron], [rampX, apron], [rampX, quay + 30]],
      });
    }
    return {
      W, H, slots, quay, rampX, cols: COLS, zoom: 1.35, car: 1.35, chipK: 0.82, ship: {x: 34, y: quay + 36, w: 292, h: 48},
      zones: zones.map(z => ({zone: z.zone, title: [x0 + 56, z.y0 + 15], stats: [W - 22, z.y0 + 15], scale: null})),
      cranes: [], truck: null,
      paint(g) {
        g.innerHTML = `<image href="${ASSETS}/yard-phone.webp?v=${V}" width="${W}" height="${H}" preserveAspectRatio="none"/>
          ${zones.map(z => `
            ${flag(z.zone, x0 + 56, z.y0 + 15)}<text x="${x0 + 83}" y="${z.y0 + 15}" class="t-zone">${z.zone === 'KR' ? 'КОРЕЯ' : 'КИТАЙ'}</text>`).join('')}`;
      },
    };
  }

  // флажок зоны перед названием (x, y — левый край и базовая линия текста)
  function flag(zone, x, y) {
    const w = 21, h = 14, t = y - 11;
    return zone === 'KR'
      ? `<g class="t-flag"><rect x="${x}" y="${t}" width="${w}" height="${h}" rx="1.5" fill="#fff"/>
          <path d="M${x + w / 2 - 4} ${t + h / 2} a4 4 0 0 1 8 0 Z" fill="#cd2e3a"/><path d="M${x + w / 2 - 4} ${t + h / 2} a4 4 0 0 0 8 0 Z" fill="#0047a0"/>
          <rect x="${x + 2}" y="${t + 2}" width="3" height="2" fill="#111"/><rect x="${x + w - 5}" y="${t + 2}" width="3" height="2" fill="#111"/>
          <rect x="${x + 2}" y="${t + h - 4}" width="3" height="2" fill="#111"/><rect x="${x + w - 5}" y="${t + h - 4}" width="3" height="2" fill="#111"/></g>`
      : `<g class="t-flag"><rect x="${x}" y="${t}" width="${w}" height="${h}" rx="1.5" fill="#de2910"/>
          <path d="${starPath(x + 5, t + 4.5, 3)}" fill="#ffde00"/>
          ${[[9.5, 2], [11, 4], [11, 6.5], [9.5, 8.5]].map(([dx, dy]) => `<circle cx="${x + dx}" cy="${t + dy}" r=".9" fill="#ffde00"/>`).join('')}</g>`;
  }
  function starPath(cx, cy, r) {
    return Array.from({length: 10}, (_, i) => {
      const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.4 : r;
      return `${i ? 'L' : 'M'}${(cx + rr * Math.cos(a)).toFixed(2)} ${(cy + rr * Math.sin(a)).toFixed(2)}`;
    }).join('') + 'Z';
  }

  // шлагбаум у ворот (будка — на подложке): v — дорога горизонтальная, h — вертикальная
  function barrier(x, y, dir) {
    return dir === 'v'
      ? `<rect x="${x - 2}" y="${y - 22}" width="4" height="30" rx="2" fill="url(#t-barrier)" class="t-barrier"/>`
      : `<rect x="${x - 6}" y="${y - 2}" width="28" height="4" rx="2" fill="url(#t-barrier-h)" class="t-barrier t-barrier-h"/>`;
  }

  // --- машины сверху: спрайты из Blender (design/blender/port.py) ------------------------
  // Спрайт 6 × 3 м, нос вверх; 1 м = M единиц сцены. Цвет объявления → ближайшая краска из рендера.
  const M = 9, SPRITE = {w: 3 * M, h: 6 * M};
  const LENGTH = {sedan: 4.8, suv: 4.6, hatch: 3.9, van: 5.1};
  const WIDTH = {sedan: 1.86, suv: 1.92, hatch: 1.76, van: 1.98};
  const PAINTS = {white: '#eceef0', pearl: '#f2eee4', silver: '#c3c7cc', grey: '#8a9099', graphite: '#4b5058',
    black: '#1c1e22', blue: '#2f5fa6', red: '#c62a24'};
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
  // спрайт из настоящей 3D-модели, если она есть для этой марки и модели; у трёх моделей — один родной цвет
  const SINGLE_PAINT = ['byd-seal', 'byd-song', 'geely-monjaro', 'hyundai-santafe24', 'chery-tiggo8'];
  function spriteOf(d, body) {
    if (d.model) return `${d.model}-${SINGLE_PAINT.includes(d.model) ? 'native' : paintOf(d.color)}`;
    return `${body}-${paintOf(d.color)}`;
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
      <g class="beam" filter="url(#t-led-blur)">
        <path d="M${lx - 1.5} ${fy} L${lx - 9} ${fy - 40} L${lx + 6} ${fy - 40} L${lx + 1.5} ${fy} Z" fill="url(#t-led)"/>
        <path d="M${rx - 1.5} ${fy} L${rx - 6} ${fy - 40} L${rx + 9} ${fy - 40} L${rx + 1.5} ${fy} Z" fill="url(#t-led)"/>
      </g>
      <image href="${ASSETS}/cars/${spriteOf(d, body)}.webp?v=${V}" x="${-SPRITE.w / 2}" y="${-SPRITE.h / 2}" width="${SPRITE.w}" height="${SPRITE.h}"/>
      <g class="brake"><circle cx="${-w / 2 + 3}" cy="${l / 2 - 1}" r="3" fill="url(#t-tail)"/><circle cx="${w / 2 - 3}" cy="${l / 2 - 1}" r="3" fill="url(#t-tail)"/></g>
      <g class="tail"><circle cx="${-w / 2 + 3}" cy="${l / 2 - 1}" r="3.4" fill="url(#t-tail)"/><circle cx="${w / 2 - 3}" cy="${l / 2 - 1}" r="3.4" fill="url(#t-tail)"/></g>`;
  }

  // --- тестовые данные (?demo=1) ------------------------------------------------
  const DEMO = {
    KR: [['Kia K5', 'sedan'], ['Hyundai Sonata', 'sedan'], ['Kia Sportage', 'suv'], ['Hyundai Tucson', 'suv'],
      ['Kia Carnival', 'van'], ['Hyundai Avante', 'sedan'], ['Kia Seltos', 'suv'], ['Kia Ray', 'hatch'],
      ['Hyundai Santa Fe', 'suv'], ['Genesis G70', 'sedan'], ['Kia Sorento', 'suv'], ['Hyundai Staria', 'van']],
    CN: [['BYD Song Plus', 'suv'], ['Geely Monjaro', 'suv'], ['Changan UNI-K', 'suv'], ['Haval Jolion', 'suv'],
      ['Chery Tiggo 8', 'suv'], ['Geely Emgrand', 'sedan'], ['BYD Qin Plus', 'sedan'], ['Changan CS55', 'suv'],
      ['Toyota Camry', 'sedan'], ['Buick GL8', 'van'], ['Honda Fit', 'hatch'], ['Haval H6', 'suv']],
  };
  const DEMO_COLORS = ['#eceef0', '#eceef0', '#1c1e22', '#8a9099', '#c3c7cc', '#4b5058', '#2f5fa6', '#c62a24', '#f2eee4'];
  let demoSeq = 0;
  function demoCar(country) {
    const [title, body] = pick(DEMO[country]);
    const model = {'Hyundai Tucson': 'hyundai-tucson', 'Hyundai Santa Fe': 'hyundai-santafe24', 'Chery Tiggo 8': 'chery-tiggo8',
      'BYD Song Plus': 'byd-song', 'Geely Monjaro': 'geely-monjaro'}[title] || null;
    demoSeq += 1;
    const price = Math.round(rnd(1.2, 3.2) * 20) * 50000, year = 2019 + Math.floor(rnd(0, 5));
    const age = new Date().getFullYear() - year < 3 ? 'new' : 'mid', cc = pick([1598, 1598, 1999, 1497]);
    return {key: 'demo:' + demoSeq, source: 'demo', id: String(demoSeq), country, title, body, model, year,
      price: rub(price), photo: null, path: null, verdict: 'ok', color: pick(DEMO_COLORS), demo: true,
      turnkey: Math.round(price * rnd(1.22, 1.32) / 1000) * 1000 + 50000, turnkey_from: true,
      calc: {country, engine: 'ice', age, cc, price}, mileage: rub(Math.round(rnd(1, 9)) * 10000), cc, fuel: 'бензин',
      src: country === 'CN' ? 'Dongchedi' : 'Encar', age_note: age === 'new' ? 'машина до 3 лет' : 'машина 3–5 лет'};
  }
  // тестовые машины: расклад из ориентировочной цены
  function demoLines(d) {
    const fees = 16946, car = d.calc.price;
    return [{k: 'car', rub: car}, {k: 'duty', rub: d.turnkey - car - fees - 50000}, {k: 'fees', rub: fees}, {k: 'fee', rub: 50000}];
  }

  // --- состояние сцены -----------------------------------------------------------
  let L, svg, gYard, gCars, gShip, gRamp, gTags, gChips, gBoard, deck;
  const cars = new Map();        // key -> машина на сцене
  const queue = [];              // ждут заезда
  let occupied = [];             // место -> key
  let raf = 0, last = 0;
  let ship = {state: 'docked', x: 0, loaded: 0};
  const SPEED = 210;             // единиц сцены в секунду (динамичный ход без затягивания)

  function applyStudioTheme(theme) {
    studioTheme = theme === 'day' ? 'day' : 'dusk';
    root.classList.toggle('studio-dusk', studioTheme === 'dusk');
    root.classList.toggle('studio-day', studioTheme === 'day');
    stageBox?.classList.toggle('studio-day', studioTheme === 'day');
    if (svg) {
      svg.classList.toggle('studio-dusk', studioTheme === 'dusk');
      svg.classList.toggle('studio-day', studioTheme === 'day');
      const plate = gYard?.querySelector('.yard-plate');
      if (plate) plate.setAttribute('href', `${ASSETS}/yard-studio-${studioTheme}.webp?v=${V}`);
    }
    document.querySelectorAll('[data-port-theme]').forEach(b => b.classList.toggle('on', b.dataset.portTheme === studioTheme));
  }

  function build() {
    L = wideLayout();
    root.style.aspectRatio = `${L.W} / ${L.H}`;
    root.querySelector('svg')?.remove();
    svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${L.W} ${L.H}`);
    svg.setAttribute('preserveAspectRatio', 'xMidYMid slice');
    svg.setAttribute('class', 'terminal-svg');
    svg.innerHTML = `<defs>
      <pattern id="t-hazard" width="16" height="8" patternUnits="userSpaceOnUse" patternTransform="skewX(-45)">
        <rect width="16" height="8" fill="#e5b53a"/><rect width="8" height="8" fill="#1d1f23"/></pattern>
      <linearGradient id="t-barrier" x1="0" y1="0" x2="0" y2="1"><stop offset=".5" stop-color="#e0251f"/><stop offset=".5" stop-color="#fff"/></linearGradient>
      <linearGradient id="t-barrier-h" x1="0" y1="0" x2="1" y2="0"><stop offset=".5" stop-color="#e0251f"/><stop offset=".5" stop-color="#fff"/></linearGradient>
      <linearGradient id="t-foam" x1="1" y1="0" x2="0" y2="0"><stop offset="0" stop-color="#fff" stop-opacity=".42"/><stop offset=".5" stop-color="#fff" stop-opacity=".12"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
      <radialGradient id="t-wake"><stop offset="0" stop-color="#fff" stop-opacity=".45"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
      <radialGradient id="t-dim-g" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="${L.W * 0.3}">
        <stop offset=".25" stop-color="#05080c" stop-opacity="0"/><stop offset="1" stop-color="#05080c" stop-opacity=".62"/></radialGradient>
      <radialGradient id="t-cloud"><stop offset="0" stop-color="#000" stop-opacity=".18"/><stop offset=".6" stop-color="#000" stop-opacity=".08"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
      <linearGradient id="t-led" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#f0f6ff" stop-opacity=".82"/><stop offset=".55" stop-color="#dbeafe" stop-opacity=".28"/><stop offset="1" stop-color="#dbeafe" stop-opacity="0"/></linearGradient>
      <filter id="t-led-blur" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="2.2"/></filter>
      <radialGradient id="t-tail"><stop offset="0" stop-color="#ff2a1a" stop-opacity=".95"/><stop offset="1" stop-color="#ff2a1a" stop-opacity="0"/></radialGradient>
      <radialGradient id="t-nav-r"><stop offset="0" stop-color="#ff3b2f"/><stop offset="1" stop-color="#ff3b2f" stop-opacity="0"/></radialGradient>
      <radialGradient id="t-nav-g"><stop offset="0" stop-color="#39ff7a"/><stop offset="1" stop-color="#39ff7a" stop-opacity="0"/></radialGradient>
      <radialGradient id="t-nav-w"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
    </defs><g class="t-yard"></g>
    <g class="t-ship"></g>
    <g class="t-ramp">
      <rect x="${L.rampX - 16}" y="${L.quay - 2}" width="32" height="50" rx="2" fill="#232831" stroke="rgba(255,255,255,.16)" stroke-width="1"/>
      <line x1="${L.rampX - 11}" y1="${L.quay}" x2="${L.rampX - 11}" y2="${L.quay + 45}" stroke="#d3221c" stroke-width="1.4" stroke-opacity=".75"/>
      <line x1="${L.rampX + 11}" y1="${L.quay}" x2="${L.rampX + 11}" y2="${L.quay + 45}" stroke="#d3221c" stroke-width="1.4" stroke-opacity=".75"/>
      <line x1="${L.rampX}" y1="${L.quay + 3}" x2="${L.rampX}" y2="${L.quay + 42}" stroke="rgba(255,255,255,.32)" stroke-width="1.2" stroke-dasharray="4 4"/>
    </g>
    <g class="t-trucks"></g><rect class="t-dim" width="${L.W}" height="${L.H}" fill="url(#t-dim-g)"/>
    <g class="t-route-layer"></g><g class="t-chips"></g><g class="t-cars"></g><g class="t-board"></g><g class="t-cranes"></g><g class="t-clouds"></g><g class="t-tags"></g>`;
    applyStudioTheme(studioTheme);
    root.prepend(svg);
    gYard = svg.querySelector('.t-yard');
    gCars = svg.querySelector('.t-cars');
    gShip = svg.querySelector('.t-ship');
    gRamp = svg.querySelector('.t-ramp');
    gTags = svg.querySelector('.t-tags');
    gChips = svg.querySelector('.t-chips');
    gBoard = svg.querySelector('.t-board');
    L.paint(gYard);
    const plate = gYard.querySelector('image');
    plate.addEventListener('load', () => svg.classList.add('ready'), {once: true});
    plate.addEventListener('error', () => svg.classList.add('ready'), {once: true});
    paintVlad();
    if (!ship.loaded) ship.loaded = 11 + Math.floor(Math.random() * 5);
    paintShip();
    occupied = new Array(L.slots.length).fill(null);
    cam.vb = null; cam.car = null; cam.follow = null;
    ambient();
  }

  // --- живой фон: блики на воде, облака, тележки кранов, автовоз ------------------------
  function ambient() {
    const cranes = svg.querySelector('.t-cranes'), clouds = svg.querySelector('.t-clouds');
    cranes.innerHTML = '';  // тележки кранов убраны: сверху они читались как случайные жёлтые квадраты
    if (!NIGHT) {
      clouds.innerHTML = [0.3, 0.75].map((y, i) => `<ellipse class="cloud" cx="0" cy="${L.H * y}" rx="${L.W * (0.2 + i * 0.06)}" ry="${L.H * (0.32 - i * 0.08)}" fill="url(#t-cloud)"/>`).join('');
    }
    if (reduce.matches) {
      cranes.querySelectorAll('.trolley').forEach((t, i) => t.setAttribute('transform', `translate(0 ${L.cranes[i].y0 + 40})`));
      return;
    }
    cranes.querySelectorAll('.trolley').forEach((t, i) => {
      const {y0, y1} = L.cranes[i];
      t.animate([{transform: `translateY(${y0}px)`, offset: 0}, {transform: `translateY(${y1}px)`, offset: 0.42},
        {transform: `translateY(${y1}px)`, offset: 0.55}, {transform: `translateY(${y0}px)`, offset: 0.95}, {transform: `translateY(${y0}px)`, offset: 1}],
      {duration: 17000 + i * 4300, iterations: Infinity, easing: 'ease-in-out', delay: -i * 6000});
    });
    clouds.querySelectorAll('.cloud').forEach((c, i) => {
      const rx = +c.getAttribute('rx');
      c.animate([{transform: `translateX(${-rx}px)`}, {transform: `translateX(${L.W + rx}px)`}],
        {duration: 70000 + i * 26000, iterations: Infinity, delay: -Math.random() * 60000});
    });
    svg.querySelector('.glint-band')?.animate([{transform: 'translateX(0)'}, {transform: 'translateX(140px)'}], {duration: 16000, iterations: Infinity});
    svg.querySelector('.glint-band.b2')?.animate([{transform: 'translate(63px, 17px)'}, {transform: 'translate(-77px, 17px)'}], {duration: 23000, iterations: Infinity});
  }
  // Автовоз — рендер (design/blender/port.py truck): прицеп x −86…6, кабина 7…24; в кадре 128 × 32 с центром в x = −31.
  // Масштаб — как у машин на стоянке, чтобы машина на прицепе не становилась меньше той, что стояла на месте.
  const truckK = () => (L.car || 1) / 0.86 * 0.8;  // чуть меньше машин на стоянке: иначе автовоз шире дороги
  const onDeck = i => `translate(${-13 - i * 29} 0) rotate(90) scale(.86)`;
  function makeTruck(mine) {
    const g = document.createElementNS(NS, 'g');
    g.setAttribute('class', 'truck');
    let load = '';
    for (let i = 0; i < 3; i++) {
      const d = i === 0 && mine ? mine : {body: pick(['sedan', 'suv', 'hatch']), color: pick(Object.values(PAINTS))};
      load += `<g class="${i === 0 && mine ? 'mine' : ''}" transform="${onDeck(i)}"${i === 0 && !mine ? ' data-free opacity="0"' : ''}>${carShape(d)}</g>`;
    }
    g.innerHTML = `<g class="truck-in" transform="scale(${truckK().toFixed(3)})">
      ${NIGHT ? '<path class="beam on" d="M14 -8 L60 -16 L60 16 L14 8 Z" fill="url(#t-beam)" transform="rotate(0)"/>' : ''}
      <image href="${ASSETS}/truck-studio.webp?v=${V}" x="-95" y="-16" width="128" height="32"/>${load}<g class="cab"></g></g>`;
    svg.querySelector('.t-trucks').appendChild(g);
    return g;
  }
  function truck() {  // проезжающий автовоз без остановки (до ворот терминала Владивостока)
    if (!L.truck || reduce.matches || document.hidden) return;
    const g = makeTruck(null), endX = L.vlad ? L.vlad - 24 : L.W + 260;
    g.querySelector('[data-free]')?.setAttribute('opacity', '1');
    const anim = g.animate([
      {transform: `translate(-180px, ${L.truck}px)`, opacity: 1, offset: 0},
      {transform: `translate(${endX - 40}px, ${L.truck}px)`, opacity: 1, offset: 0.9},
      {transform: `translate(${endX}px, ${L.truck}px)`, opacity: 0, offset: 1},
    ], {duration: 10500, easing: 'linear'});
    anim.onfinish = () => g.remove();
  }
  // Машина из Китая уезжает автовозом: он подъезжает по верхней трассе, машина заезжает на прицеп, автовоз доходит до терминала Владивостока.
  function truckPickup(car, done) {
    const end = L.slots[car.slot].ramp.at(-1);
    const releaseSlot = () => { occupied[car.slot] = null; remove(car); };
    if (!L.truck || reduce.matches) {
      drive(car, [end, [end[0], -60]], 'out', () => { releaseSlot(); done && done(); });
      return;
    }
    // автовоз встаёт так, чтобы первое место на прицепе оказалось напротив въездной полосы
    const g = makeTruck(null), stop = end[0] + 13 * truckK();
    const startX = Math.max(-120, stop - 380), endX = L.vlad ? L.vlad - 20 : L.W + 220;
    const from = `translate(${startX}px, ${L.truck}px)`, at = `translate(${stop}px, ${L.truck}px)`;
    g.animate([{transform: from}, {transform: at}], {duration: 2100, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'forwards'}).onfinish = () => {
      if (!cars.has(car.d.key)) { g.remove(); return; }
      drive(car, [end, [end[0], L.truck]], 'board', () => {
        car.g.classList.add('boarding');
        g.querySelector('[data-free]')?.remove();  // первое место на прицепе ждало эту машину
        const mine = document.createElementNS(NS, 'g');
        mine.setAttribute('class', 'mine');
        mine.setAttribute('transform', onDeck(0));
        mine.innerHTML = carShape(car.d);
        g.querySelector('.truck-in').insertBefore(mine, g.querySelector('.cab'));
        setTimeout(releaseSlot, 320);
        g.animate([
          {transform: at, opacity: 1, offset: 0},
          {transform: `translate(${endX - 30}px, ${L.truck}px)`, opacity: 1, offset: 0.88},
          {transform: `translate(${endX}px, ${L.truck}px)`, opacity: 0, offset: 1},
        ], {duration: 3600, easing: 'cubic-bezier(.4,0,.6,1)', delay: 350, fill: 'forwards'})
          .onfinish = () => { g.remove(); done && done(); };
      });
    };
  }

  // --- камера: приближение к выбранной машине и переключение зон ----------------------------
  const cam = {vb: null, anim: 0, car: null, follow: null};
  let activeZone = 'all';
  const ZONE_VIEWS = {
    all: () => [0, 0, L.W, L.H],
    KR: () => [16, 60, 616, 339],
    CN: () => [590, 60, 600, 330],
  };
  const fullView = () => ZONE_VIEWS[activeZone] ? ZONE_VIEWS[activeZone]() : ZONE_VIEWS.all();
  function setView(v) {
    cam.vb = v;
    svg.setAttribute('viewBox', v.map(n => n.toFixed(1)).join(' '));
    const k = Math.max(0.72, Math.min(1, v[2] / L.W)).toFixed(3);
    if (gChips && k !== cam.chipK) { cam.chipK = k; gChips.style.setProperty('--chip-k', k); }
  }
  function zoomBox(car) {
    const isMob = matchMedia('(max-width: 640px)').matches;
    const f = isMob ? 2.25 : L.zoom, w = L.W / f, h = L.H / f;
    const at = popEl.classList.contains('docked') ? 0.3 : 0.5;
    return [Math.max(0, Math.min(L.W - w, car.x - w * at)), Math.max(0, Math.min(L.H - h, car.y - h / 2)), w, h];
  }
  function flyTo(target, ms = 750) {
    cancelAnimationFrame(cam.anim);
    const from = (cam.vb || [0, 0, L.W, L.H]).slice(), t0 = performance.now();
    if (reduce.matches) ms = 0;
    const tick = t => {
      const k = ms ? Math.min(1, (t - t0) / ms) : 1, e = k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2;
      setView(from.map((v, i) => v + (target[i] - v) * e));
      if (pop.car) position(pop.car);
      if (k < 1) cam.anim = requestAnimationFrame(tick);
    };
    cam.anim = requestAnimationFrame(tick);
  }
  function dimAt(car) {
    const g = svg.querySelector('#t-dim-g');
    g.setAttribute('cx', car.x.toFixed(1)); g.setAttribute('cy', car.y.toFixed(1));
  }
  function setZone(zone) {
    hideTip();
    activeZone = zone in ZONE_VIEWS ? zone : 'all';
    document.querySelectorAll('[data-port-zone]').forEach(b => b.classList.toggle('on', b.dataset.portZone === activeZone));
    if (!cam.car && svg) flyTo(fullView(), 680);
  }
  function focusOn(car) {
    hideTip();
    if (cam.car && cam.car !== car) cam.car.g.classList.remove('focus');
    cam.car = car;
    car.g.classList.add('focus');
    gCars.appendChild(car.g);  // поверх остальных
    gChips.querySelectorAll('.sel').forEach(c => c.classList.remove('sel'));
    if (car.chip) { car.chip.classList.add('sel'); gChips.appendChild(car.chip); }
    svg.classList.add('focused');
    dimAt(car);
    flyTo(zoomBox(car));
  }
  function unfocus() {
    if (!cam.car) return;
    cam.car.g.classList.remove('focus');
    cam.car.chip?.classList.remove('sel');
    cam.car = null; cam.follow = null;
    svg.classList.remove('focused');
    svg.querySelector('.t-route-layer').replaceChildren();
    if (matchMedia('(max-width: 640px)').matches && dockCar && dockCar.state === 'parked') flyTo(zoomBox(dockCar), 520);
    else flyTo(fullView());
  }
  // маршрут от места стоянки через паром/автовоз до терминала Владивостока
  function drawRoute(car) {
    const rampPts = L.slots[car.slot].ramp;
    const end = rampPts[rampPts.length - 1];
    const fullPts = [...rampPts];
    if (L.vlad) {
      if (car.d.country === 'CN') {
        fullPts.push([L.vlad - 16, end[1]], [L.vlad - 16, 175]);
      } else {
        const seaY = L.ship ? L.ship.y + L.ship.h * 0.45 : end[1] + 36;
        fullPts.push([end[0], seaY], [L.vlad - 36, seaY], [L.vlad - 16, 220]);
      }
    }
    const pts = smooth(fullPts, 24);
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('class', 't-route');
    path.setAttribute('d', 'M' + pts.map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' L'));
    const dot = document.createElementNS(NS, 'circle');
    dot.setAttribute('class', 't-route-end');
    const lastPt = pts[pts.length - 1];
    dot.setAttribute('cx', lastPt[0].toFixed(1));
    dot.setAttribute('cy', lastPt[1].toFixed(1));
    dot.setAttribute('r', '6');
    svg.querySelector('.t-route-layer').replaceChildren(path, dot);
  }

  // Судно — детализированный Ro-Ro рендер в кадре 640 × 152 (открытая палуба x ~148..410); 18 машиномест (3 × 6)
  function paintShip() {
    const s = L.ship, k = s.w / 560;
    const rows = 3, cols = 6, pitchX = 48 * k, pitchY = 23 * k, car = 0.76 * k;
    deck = [];
    let marks = '';
    for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
      const x = s.x + (154 + c * pitchX / k) * k, y = s.y + s.h / 2 + (r - 1) * pitchY;
      deck.push([x, y]);
      const d = {body: pick(['sedan', 'sedan', 'suv', 'suv', 'hatch', 'van']), color: pick(Object.values(PAINTS))};
      marks += `<g class="deck-car" transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(90) scale(${car.toFixed(3)})" opacity="0">${carShape(d)}</g>`;
    }
    gShip.innerHTML = `<g class="ship-body">
      <g class="ship-wake">
        <ellipse cx="${s.x + 6 * k}" cy="${s.y + s.h / 2}" rx="${70 * k}" ry="${s.h * 0.42}" fill="url(#t-wake)"/>
        <path d="M${s.x + 20 * k} ${s.y + s.h * 0.2} L${s.x - 330 * k} ${s.y - s.h * 0.5} L${s.x - 330 * k} ${s.y - s.h * 0.22} Z" fill="url(#t-foam)"/>
        <path d="M${s.x + 20 * k} ${s.y + s.h * 0.8} L${s.x - 330 * k} ${s.y + s.h * 1.5} L${s.x - 330 * k} ${s.y + s.h * 1.22} Z" fill="url(#t-foam)"/>
        <path d="M${s.x + 10 * k} ${s.y + s.h * 0.38} L${s.x - 300 * k} ${s.y + s.h * 0.3} L${s.x - 300 * k} ${s.y + s.h * 0.7} L${s.x + 10 * k} ${s.y + s.h * 0.62} Z" fill="url(#t-foam)" opacity=".7"/>
        <path class="bow-wave" d="M${s.x + 495 * k} ${s.y - s.h * 0.16} L${s.x + 566 * k} ${s.y + s.h / 2} L${s.x + 495 * k} ${s.y + s.h * 1.16}" fill="none" stroke="#fff" stroke-opacity=".4" stroke-width="${2.5 * k}" stroke-linecap="round" stroke-linejoin="round"/>
      </g>
      <g class="ship-bob">
        <image href="${ASSETS}/ship-studio.webp?v=${V}" x="${s.x - 50 * k}" y="${s.y - 30 * k}" width="${640 * k}" height="${152 * k}"/>
        ${marks}
        <g class="ship-lights">
          <ellipse cx="${s.x + 495 * k}" cy="${s.y - 6}" rx="${18 * k}" ry="${12 * k}" fill="url(#t-nav-r)" opacity=".45"/>
          <ellipse cx="${s.x + 495 * k}" cy="${s.y + s.h + 6}" rx="${18 * k}" ry="${12 * k}" fill="url(#t-nav-g)" opacity=".45"/>
          <circle cx="${s.x + 495 * k}" cy="${s.y + 4}" r="${6 * k + 3}" fill="url(#t-nav-r)"/>
          <circle cx="${s.x + 495 * k}" cy="${s.y + s.h - 4}" r="${6 * k + 3}" fill="url(#t-nav-g)"/>
          <circle cx="${s.x + 62 * k}" cy="${s.y + s.h / 2}" r="${8 * k + 3}" fill="url(#t-nav-w)"/>
        </g>
      </g>
    </g>`;
    paintOwn(deck, k);
    gShip.querySelector('.ship-body').style.transform = `translateX(${ship.x}px)`;
    gShip.querySelectorAll('.deck-car').forEach((el, i) => { if (i < ship.loaded) el.setAttribute('opacity', '1'); });
  }

  // Площадка Владивостока справа: три живых слота (B1, B2, B3) — машины, прошедшие доставку и таможню.
  // Когда паром из Кореи или автовоз из Китая доходит до Владивостока, доставленная машина встаёт в слот B1.
  const VLAD_STAGES = [
    'Таможня пройдена · ЭПТС готов',
    'Готова к выдаче во Владивостоке',
    'Отправка автовозом по РФ',
  ];
  let vladList = [];
  function ensureVladList() {
    if (vladList.length >= 3) return;
    const pool = [
      ...(DATA.stock || []).filter(c => c.photo).map(c => ({
        key: 'stock:' + c.id, stockId: c.id, title: c.title, photo: c.photo,
        turnkey: c.price || null, country: c.origin === 'Китай' ? 'CN' : 'KR',
      })),
      ...(DATA.cars || []).filter(c => c.photo && c.turnkey),
    ];
    const kr = pool.filter(c => c.country !== 'CN');
    const cn = pool.filter(c => c.country === 'CN');
    const picks = [kr[0], cn[0], kr[1] || cn[1] || pool[0]].filter(Boolean);
    for (const p of picks) {
      if (vladList.length < 3 && !vladList.some(x => x.key === p.key)) vladList.push(p);
    }
  }
  function pushVlad(d) {
    if (!d) return;
    ensureVladList();
    vladList = [{...d, justArrived: true}, ...vladList.filter(x => x.key !== d.key).map(x => ({...x, justArrived: false}))].slice(0, 3);
    paintVlad(true);
  }
  function paintVlad(flashFirst = false) {
    root.querySelector('.vlad')?.remove();
    root.classList.toggle('has-vlad', !!L.vlad);
    if (!L.vlad) return;
    ensureVladList();
    const box = document.createElement('div');
    box.className = 'vlad';
    box.innerHTML = `<div class="vlad-h"><b>Владивосток</b><span>таможня и выдача</span></div>
      ${vladList.slice(0, 3).map((c, i) => {
        const sprite = `${ASSETS}/cars/${spriteOf(c, LENGTH[c.body] ? c.body : 'sedan')}.webp?v=${V}`;
        const price = c.turnkey ? `≈ ${mln(c.turnkey)}` : c.price ? `${rub(c.price)} ₽` : 'по запросу';
        const stage = i === 0 && c.justArrived ? 'Прибыла во Владивосток · таможня' : VLAD_STAGES[i] || VLAD_STAGES[0];
        return `<button type="button" class="vlad-card${i === 0 && flashFirst ? ' arrived' : ''}" style="--i:${i}" data-vlad-i="${i}">
          <img src="${esc(c.photo || sprite)}" alt="${esc(label(c))}" loading="lazy">
          <span>
            <small class="vlad-stage">${esc(stage)}</small>
            <b>${esc(label(c))}</b>
            <em>${price} <small>с растаможкой</small></em>
          </span>
        </button>`;
      }).join('')}`;
    box.addEventListener('click', e => {
      const btn = e.target.closest('[data-vlad-i]');
      if (!btn) return;
      const item = vladList[+btn.dataset.vladI];
      if (!item) return;
      if (item.stockId) toStock(item.stockId);
      else openForm(item, cars.get(item.key) || null);
    });
    root.appendChild(box);
  }

  // На палубе 3D-судна оставляем только 3D-машины сверху (без плоских синих кружков поверх палубы).
  const OWN = (DATA.stock || []).filter(c => c.status === 'transit');
  function toStock(id) {
    goal('stock_pin');
    const card = document.getElementById(id ? `stock-${id}` : 'nalichie');
    if (!card) return;
    card.scrollIntoView({behavior: reduce.matches ? 'auto' : 'smooth', block: 'center', inline: 'center'});
    if (id) { card.classList.remove('flash'); void card.offsetWidth; card.classList.add('flash'); }
  }
  function paintOwn() {
    // Убраны 2D-кружки поверх 3D-палубы парома, которые перекрывали машины
  }

  // --- машины --------------------------------------------------------------------
  // Диапазон цен под ключ по зонам (5–95 %), чтобы раскладывать машины по шкале
  const range = {KR: null, CN: null};
  function updateRange(list) {
    for (const zone of ['KR', 'CN']) {
      const prices = list.filter(d => (d.country === 'CN' ? 'CN' : 'KR') === zone && d.turnkey).map(d => d.turnkey).sort((a, b) => a - b);
      range[zone] = prices.length > 1 ? [prices[Math.floor(prices.length * 0.05)], prices[Math.ceil(prices.length * 0.95) - 1]] : null;
    }
  }
  function priceCol(d, zone) {
    const r = range[zone];
    if (!r || !d.turnkey || r[1] <= r[0]) return null;
    return Math.max(0, Math.min(1, (d.turnkey - r[0]) / (r[1] - r[0]))) * (L.cols - 1);
  }
  function freeSlot(zone, d) {
    const free = L.slots.map((s, i) => i).filter(i => L.slots[i].zone === zone && !occupied[i]);
    if (!free.length) return -1;
    const col = d && priceCol(d, zone);
    if (col === null || col === undefined) return pick(free);
    // ближайшее свободное место к «своей» колонке шкалы; среди равных — случайный ряд
    const best = Math.min(...free.map(i => Math.abs(L.slots[i].col - col)));
    return pick(free.filter(i => Math.abs(L.slots[i].col - col) <= best + 0.5));
  }
  function makeCar(d) {
    const g = document.createElementNS(NS, 'g');
    g.setAttribute('class', 'car');
    g.innerHTML = carShape(d);
    g.addEventListener('pointerenter', e => {
      if (e.pointerType === 'mouse') { g.classList.add('hover'); showTip(car); }
    });
    g.addEventListener('pointerleave', e => {
      if (e.pointerType === 'mouse') { g.classList.remove('hover'); hideTip(); }
    });
    g.addEventListener('click', () => {
      hideTip();
      goal('car_click');
      setDockCar(car, {zoomOnMobile: true});
      drawRoute(car);
      if (matchMedia('(min-width: 900px)').matches) {
        showPop(car, true);
        if (pop.car === car) focusOn(car);
      } else {
        hidePop();
        focusOn(car);
      }
    });
    g.addEventListener('dblclick', () => { if (car.d.path) openCard(car); });
    gCars.appendChild(g);
    const car = {d, g, slot: -1, state: 'new', path: null, dist: 0, len: 0, x: 0, y: 0, ang: 0, since: performance.now()};
    cars.set(d.key, car);
    return car;
  }
  function place(car, x, y, ang) {
    car.x = x; car.y = y; car.ang = ang;
    car.g.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${ang.toFixed(1)})${L.car ? ` scale(${L.car})` : ''}`);
  }
  function parkedAngle(slot) {
    // носом от проезда — как машина заехала на место
    const s = L.slots[slot], prev = s.in[s.in.length - 2];
    return Math.atan2(s.y - prev[1], s.x - prev[0]) * 180 / Math.PI + 90;
  }
  function smooth(path, r = 16) {
    const out = [path[0]];
    for (let i = 1; i < path.length - 1; i++) {
      const [ax, ay] = path[i - 1], [bx, by] = path[i], [cx, cy] = path[i + 1];
      const l1 = Math.hypot(bx - ax, by - ay), l2 = Math.hypot(cx - bx, cy - by);
      const rr = Math.min(r, l1 / 2, l2 / 2);
      if (!rr) { out.push(path[i]); continue; }
      const p = [bx - (bx - ax) / l1 * rr, by - (by - ay) / l1 * rr], q = [bx + (cx - bx) / l2 * rr, by + (cy - by) / l2 * rr];
      for (let t = 0; t <= 1.0001; t += 1 / 8) {  // квадратичная Безье p → b → q
        const u = 1 - t;
        out.push([u * u * p[0] + 2 * u * t * bx + t * t * q[0], u * u * p[1] + 2 * u * t * by + t * t * q[1]]);
      }
    }
    out.push(path[path.length - 1]);
    return out;
  }
  function drive(car, path, state, done) {
    path = smooth(path, L.car ? 30 : 16);  // крупные машины поворачивают по широкой дуге
    let len = 0;
    for (let i = 1; i < path.length; i++) len += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
    Object.assign(car, {path, len, dist: 0, state, done});
    car.g.classList.add('moving');
    if (reduce.matches) { finish(car); return; }
    car.g.style.opacity = '';
    kick();
  }
  function finish(car) {
    const p = car.path[car.path.length - 1];
    const done = car.done;
    car.path = null; car.v = 0;
    car.g.classList.remove('moving', 'braking');
    if (car.state === 'in') place(car, p[0], p[1], parkedAngle(car.slot));
    done && done();
  }
  function step(car, dt) {
    // плавный разгон с места и длинное торможение перед остановкой; в повороте машина сбрасывает скорость
    const left = car.len - car.dist;
    const want = Math.max(0.16, Math.min(1, 0.22 + car.dist / 70, 0.16 + left / 110)) * (car.turn > 0.35 ? 0.62 : 1);
    car.v = (car.v ?? 0.16) + (want - (car.v ?? 0.16)) * Math.min(1, dt * 3.2);
    car.dist = Math.min(car.len, car.dist + SPEED * dt * car.v);
    car.g.classList.toggle('braking', left < 120 && left > 2);
    let rest = car.dist, i = 1;
    for (; i < car.path.length; i++) {
      const seg = Math.hypot(car.path[i][0] - car.path[i - 1][0], car.path[i][1] - car.path[i - 1][1]);
      if (rest <= seg || i === car.path.length - 1) {
        const t = seg ? Math.min(1, rest / seg) : 1, a = car.path[i - 1], b = car.path[i];
        const target = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI + 90;
        let delta = ((target - car.ang + 540) % 360) - 180;
        car.turn = Math.abs(delta) / 30;
        const ang = car.ang + delta * Math.min(1, dt * 9);
        place(car, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, ang);
        break;
      }
      rest -= seg;
    }
    if (car.dist >= car.len) finish(car);
  }

  function arrive(d, instant) {
    if (cars.has(d.key)) return;
    const zone = d.country === 'CN' ? 'CN' : 'KR';
    let slot = freeSlot(zone, d);
    if (slot < 0) {
      // мест нет — самая давняя машина зоны уезжает за ворота, новая встаёт на её место
      const oldest = [...cars.values()].filter(c => c.state === 'parked' && L.slots[c.slot].zone === zone)
        .sort((a, b) => a.since - b.since)[0];
      if (!oldest) { queue.push(d); return; }
      slot = oldest.slot;
      leave(oldest);
      occupied[slot] = d.key;
      setTimeout(() => enter(d, slot), reduce.matches ? 0 : 1600);
      return;
    }
    occupied[slot] = d.key;
    if (instant) {
      const car = makeCar(d);
      car.slot = slot; car.state = 'parked';
      place(car, L.slots[slot].x, L.slots[slot].y, parkedAngle(slot));
      chipOn(car);
      return;
    }
    enter(d, slot);
  }
  // ценник под ключ на асфальте у места: как табло цен
  const short = n => (n / 1e6).toFixed(1).replace('.', ',');
  function chipOn(car) {
    chipOff(car);
    const [x, y] = L.slots[car.slot].chip, t = car.d.turnkey;
    const g = document.createElementNS(NS, 'g');
    g.setAttribute('class', 'chip' + (t ? '' : ' none'));
    g.setAttribute('transform', `translate(${x} ${y})`);
    g.innerHTML = L.car  // крупные места — крупный ценник с единицей: «2,1 млн»
      ? `<g class="chip-in big" ${L.chipK ? `transform="scale(${L.chipK})"` : ''}><rect x="-28" y="-10" width="56" height="20" rx="10"/><text y="4.5" text-anchor="middle">${t ? short(t) + ' млн' : 'цена —'}</text></g>`
      : `<g class="chip-in"><rect x="-19" y="-7.5" width="38" height="15" rx="7.5"/><text y="4" text-anchor="middle">${t ? short(t) : '—'}</text></g>`;
    gChips.appendChild(g);
    car.chip = g;
  }
  function chipOff(car) { car.chip?.remove(); car.chip = null; }

  function enter(d, slot) {
    if (!L.slots[slot] || occupied[slot] !== d.key) { queue.unshift(d); return; } // раскладка сменилась
    const car = makeCar(d);
    car.slot = slot;
    const p = L.slots[slot].in[0];
    place(car, p[0], p[1], 90);
    openGate();
    drive(car, L.slots[slot].in, 'in', () => {
      car.state = 'parked';
      car.since = performance.now();
      chipOn(car);
      tag(car, d);
      hud();
    });
    hud();
  }
  function leave(car) {
    chipOff(car);
    if (occupied[car.slot] === car.d.key) occupied[car.slot] = null;
    if (pop.car === car) hidePop();
    if (cam.car === car) { cam.follow = null; unfocus(); }
    drive(car, L.slots[car.slot].out, 'out', () => remove(car));
    openGate();
  }
  function remove(car) {
    chipOff(car);
    car.g.remove();
    cars.delete(car.d.key);
    if (occupied[car.slot] === car.d.key) occupied[car.slot] = null;
    if (!filterActive() && car.d && !queue.some(q => q.key === car.d.key)) queue.push(car.d);
    hud();
  }
  function openGate() {
    const b = svg.querySelector('.t-barrier');
    if (!b || reduce.matches) return;
    b.classList.add('open');
    clearTimeout(openGate.t);
    openGate.t = setTimeout(() => b.classList.remove('open'), 1400);
  }

  // машина спокойно выезжает с места к причалу парома или к трассе автовоза без кричащей обводки
  function toRamp(car, then) {
    if (car.state !== 'parked') return;
    chipOff(car);
    drive(car, L.slots[car.slot].ramp, 'ramp', () => { car.state = 'at-ramp'; then && then(); });
  }
  function backToSlot(car) {
    car.g.classList.remove('chosen');
    drive(car, [...L.slots[car.slot].ramp].reverse(), 'back', () => {
      car.state = 'parked';
      place(car, L.slots[car.slot].x, L.slots[car.slot].y, parkedAngle(car.slot));
      chipOn(car);
    });
  }
  function depart(car) { if (car.d.country === 'CN') truckPickup(car); else load(car); }
  function load(car) {
    occupied[car.slot] = null;
    car.g.classList.add('boarding');
    setTimeout(() => remove(car), reduce.matches ? 0 : 500);
    ship.loaded = Math.min(deck.length, ship.loaded + 1);
    gShip.querySelectorAll('.deck-car')[ship.loaded - 1]?.setAttribute('opacity', '1');
  }

  // --- «Как она поедет ко мне»: выбранная машина грузится на судно (Корея) или автовоз (Китай),
  // транспорт уходит, полоса «Путь машины» под сценой идёт в такт, а машина прибывает в слот B1 Владивостока.
  let delivering = false, deliverSeq = 0, activeDeliverCar = null;
  const routeAt = t => window.RenalRoute?.at(t);
  function cancelDeliver() {
    deliverSeq++;
    delivering = false;
    svg?.querySelector('.t-route-layer')?.replaceChildren();
    if (activeDeliverCar) {
      const d = activeDeliverCar.d;
      if (cars.has(d.key)) remove(activeDeliverCar);
      arrive(d, true);
      activeDeliverCar = null;
    }
    svg?.querySelectorAll('.t-trucks .truck').forEach(el => el.remove());
    gRamp?.classList.remove('retracted');
    if (ship.state !== 'docked') {
      ship = {state: 'docked', x: 0, loaded: 11};
      paintShip();
    }
  }
  function emitRouteStage(d, stageText, modeSwitch = false) {
    if (!d) return;
    dispatchEvent(new CustomEvent('renal:car', {
      detail: {
        title: label(d),
        country: modeSwitch ? (d.country === 'CN' ? 'cn' : 'kr') : null,
        turnkey: d.turnkey,
        stageText,
        sprite: `${ASSETS}/cars/${spriteOf(d, LENGTH[d.body] ? d.body : 'sedan')}.webp?v=${V}`,
      },
    }));
  }
  function deliver(car, {zoom = false, switchTab = true, force = false} = {}) {
    if (force && delivering) cancelDeliver();
    if (delivering || !car || car.state !== 'parked') return;
    const mySeq = ++deliverSeq;
    delivering = true;
    activeDeliverCar = car;
    const d = car.d, byShip = d.country !== 'CN';
    hidePop();
    emitRouteStage(d, 'шаг 01: проверка истории и осмотр на площадке', switchTab);
    routeAt(0);
    if (zoom) { cam.follow = car; focusOn(car); }
    drawRoute(car);
    const done = () => {
      if (mySeq !== deliverSeq) return;
      svg.querySelector('.t-route-layer')?.replaceChildren();
      pushVlad(d);
      routeAt(0.75);
      emitRouteStage(d, 'шаг 04: таможня во Владивостоке и выпуск ЭПТС', false);
      setTimeout(() => {
        if (mySeq !== deliverSeq) return;
        routeAt(1);
        emitRouteStage(d, 'шаг 05: готова к выдаче во Владивостоке или отправке по РФ', false);
      }, reduce.matches ? 0 : 1800);
      setTimeout(() => {
        if (mySeq !== deliverSeq) return;
        delivering = false;
        activeDeliverCar = null;
        arrive(d, true);
        hud();
      }, reduce.matches ? 0 : 3200);
    };
    const whenDocked = fn => {
      if (mySeq !== deliverSeq) return;
      if (ship.state === 'docked') fn();
      else setTimeout(() => whenDocked(fn), 350);
    };
    setTimeout(() => {
      if (mySeq !== deliverSeq) return;
      routeAt(0.25);
      emitRouteStage(d, byShip ? 'шаг 02: бронь и погрузка в порту Пусан' : 'шаг 02: выкуп и подача на автовоз', false);
      toRamp(car, () => whenDocked(() => {
        if (mySeq !== deliverSeq) return;
        if (zoom) { cam.follow = null; unfocus(); }
        if (byShip) {
          load(car);
          gShip.querySelectorAll('.deck-car')[ship.loaded - 1]?.classList.add('mine');
          routeAt(0.5);
          emitRouteStage(d, 'шаг 03: морем из Пусана во Владивосток', false);
          ship.state = 'leaving';
          gRamp?.classList.add('retracted');
          setTimeout(() => {
            if (mySeq !== deliverSeq) return;
            shipAway(4.8, () => {
              if (mySeq !== deliverSeq) return;
              ship.loaded = 10 + Math.floor(Math.random() * 5);
              ship.x = -L.ship.x - L.ship.w - 60;
              paintShip();
              done();
              moveShip(0, 5.0, () => { if (mySeq === deliverSeq) { ship.state = 'docked'; gRamp?.classList.remove('retracted'); } });
            });
          }, reduce.matches ? 0 : 400);
        } else {
          routeAt(0.5);
          emitRouteStage(d, 'шаг 03: автовозом через границу в Уссурийск и Владивосток', false);
          truckPickup(car, done);
        }
      }));
    }, reduce.matches ? 0 : 600);
  }

  // --- судно и автовоз: поочерёдная демонстрация доставки в связке с 5 шагами под терминалом ----
  function shipCycle(switchTab = false, force = false) {
    if (force && delivering) cancelDeliver();
    if (delivering || reduce.matches || document.hidden || ship.state !== 'docked' || [...cars.values()].some(c => c.state === 'ramp' || c.state === 'at-ramp')) return;
    const krCars = [...cars.values()].filter(c => c.state === 'parked' && c.d.country !== 'CN');
    const lead = krCars.find(c => c.d.photo && c.d.turnkey) || krCars[0];
    if (!lead) return;
    deliver(lead, {zoom: false, switchTab, force});
  }
  function truckCycle(switchTab = false, force = false) {
    if (force && delivering) cancelDeliver();
    if (delivering || reduce.matches || document.hidden) return;
    const cnCars = [...cars.values()].filter(x => x.state === 'parked' && x.d.country === 'CN' && x !== cam.car);
    const lead = cnCars.find(c => c.d.photo && c.d.turnkey) || cnCars[0];
    if (!lead || !L.truck) { truck(); return; }
    deliver(lead, {zoom: false, switchTab, force});
  }
  window.RenalPort = {
    demoCountry(mode) {
      if (mode === 'cn') truckCycle(true, true);
      else shipCycle(true, true);
    },
    demoStep(idx, mode) {
      const wantCn = mode === 'cn';
      if (delivering) cancelDeliver();
      const pool = [...cars.values()].filter(c => c.state === 'parked' && (c.d.country === 'CN') === wantCn);
      const car = pool.find(c => c.d.photo && c.d.turnkey) || pool[0];
      if (!car) return;
      const stages = [
        'шаг 01: проверка истории и осмотр на площадке',
        wantCn ? 'шаг 02: выкуп и подача на автовоз' : 'шаг 02: бронь и погрузка в порту Пусан',
        wantCn ? 'шаг 03: автовозом через границу во Владивосток' : 'шаг 03: морем из Пусана во Владивосток',
        'шаг 04: таможня во Владивостоке и выпуск ЭПТС',
        'шаг 05: готова к выдаче во Владивостоке или отправке по РФ',
      ];
      emitRouteStage(car.d, stages[idx] || stages[0], false);
      if (idx === 0) { drawRoute(car); car.g.classList.add('chosen'); setTimeout(() => car.g.classList.remove('chosen'), 2200); }
      else if (idx === 3 || idx === 4) { pushVlad(car.d); }
      else { deliver(car, {zoom: false, switchTab: false, force: true}); }
    },
  };
  // Судно уходит: в раскладке с Владивостоком — доходит до его причала и «разгружается» (гаснет), иначе — за край сцены.
  function shipAway(seconds, done) {
    moveShip(L.shipTo || L.W + 40, seconds, () => {
      const body = gShip.querySelector('.ship-body');
      if (!L.shipTo) { done(); return; }
      body.style.transition = 'opacity .6s'; body.style.opacity = '0';
      setTimeout(done, 650);
    });
  }
  function moveShip(to, seconds, done) {
    const body = gShip.querySelector('.ship-body');
    body.style.transition = `transform ${seconds}s cubic-bezier(.45,.05,.4,1)`;
    body.classList.add('moving');
    setTimeout(() => body.classList.remove('moving'), seconds * 1000);
    requestAnimationFrame(() => { body.style.transform = `translateX(${to}px)`; });
    ship.x = to;
    setTimeout(() => { body.style.transition = ''; done(); }, seconds * 1000 + 50);
  }

  function frame(t) {
    const dt = Math.min(0.05, (t - last) / 1000 || 0);
    last = t;
    let moving = false;
    for (const car of cars.values()) if (car.path) { step(car, dt); moving = moving || !!car.path; }
    if (cam.follow && cam.vb) {
      const target = zoomBox(cam.follow), k = Math.min(1, dt * 3.5);
      setView(cam.vb.map((v, i) => v + (target[i] - v) * k));
      dimAt(cam.follow);
      if (cam.follow.path) moving = true;
    }
    raf = moving ? requestAnimationFrame(frame) : 0;
  }
  function kick() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } }

  function tag(car, d) {
    const text = `${label(d)}${d.turnkey ? ' · ≈ ' + mln(d.turnkey) : d.price ? ' · ' + d.price + ' ₽' : ''}`;
    const g = document.createElementNS(NS, 'g');
    g.setAttribute('class', 'arrival-tag');
    gTags.replaceChildren();  // одновременно — один ценник
    g.setAttribute('transform', `translate(${car.x.toFixed(1)} ${(car.y - 34 * (L.car || 1)).toFixed(1)})`);
    g.innerHTML = `<rect rx="7" height="22" y="-11"/><path d="M-5 11 L0 17 L5 11 Z"/><text y="4" text-anchor="middle">${esc(text)}</text>
      <text class="tag-sub" y="-16" text-anchor="middle">новое объявление</text>`;
    gTags.appendChild(g);
    const t = g.querySelector('text'), w = t.getComputedTextLength() + 18;
    const r = g.querySelector('rect');
    r.setAttribute('x', -w / 2); r.setAttribute('width', w);
    // не вылезать за край сцены
    const shift = Math.max(0, w / 2 + 6 - car.x) - Math.max(0, car.x + w / 2 + 6 - L.W);
    if (shift) [t, r, g.querySelector('.tag-sub')].forEach(el => el.setAttribute('transform', `translate(${shift} 0)`));
    setTimeout(() => g.classList.add('out'), 3200);
    setTimeout(() => g.remove(), 3800);
  }

  // --- HUD и плашки ------------------------------------------------------------------
  const toasts = root.querySelector('.terminal-toasts');
  async function share({title, text, url}) {
    goal('share');
    if (navigator.share) { try { await navigator.share({title, text, url}); } catch (err) { /* отменили */ } return; }
    try { await navigator.clipboard.writeText(url); } catch (err) { /* без доступа к буферу — ссылка видна в тосте */ }
    toast(`Ссылка скопирована — отправьте её в MAX или <a href="https://vk.com/share.php?url=${encodeURIComponent(url)}" target="_blank" rel="noopener">ВКонтакте →</a>`);
  }
  window.RenalShare = share;
  function toast(html) {
    const el = document.createElement('div');
    el.className = 'terminal-toast';
    el.innerHTML = html;
    toasts.prepend(el);
    while (toasts.children.length > 2) toasts.lastElementChild.remove();
    setTimeout(() => el.classList.add('out'), 3800);
    setTimeout(() => el.remove(), 4300);
  }
  function board() {
    if (!gBoard) return;
    const word = n => n % 10 === 1 && n % 100 !== 11 ? 'машина' : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? 'машины' : 'машин';
    gBoard.innerHTML = L.zones.map(z => {
      const here = [...cars.values()].filter(c => c.state !== 'out' && (c.d.country === 'CN' ? 'CN' : 'KR') === z.zone);
      const prices = here.map(c => c.d.turnkey).filter(Boolean);
      const stats = `${here.length} ${word(here.length)}${prices.length ? (L.W < 600 ? ' · от ' : ' · цены под ключ от ') + mln(Math.min(...prices)) : ''}`;
      let scale = '';
      const r = range[z.zone];
      if (z.scale && r) {
        const {x0, x1, y} = z.scale;
        scale = `<g class="t-scale"><line x1="${x0}" x2="${x1}" y1="${y}" y2="${y}"/>
          <line x1="${x0}" x2="${x0}" y1="${y - 3.5}" y2="${y + 3.5}"/>
          <line x1="${x1}" x2="${x1}" y1="${y - 3.5}" y2="${y + 3.5}"/>
          <text x="${x0}" y="${y + 15}" text-anchor="start">от ${short(r[0])} млн ₽</text>
          <text x="${x1}" y="${y + 15}" text-anchor="end">до ${short(r[1])} млн ₽</text>
          <text class="t-scale-cap" x="${(x0 + x1) / 2}" y="${y + 15}" text-anchor="middle">← дешевле · дороже →</text></g>`;
      }
      return `<text class="t-zone-sub t-stats" x="${z.stats[0]}" y="${z.stats[1]}" text-anchor="end">${stats}</text>${scale}`;
    }).join('');
  }
  function lotHud() {
    const el = root.querySelector('[data-hud="lot"]');
    if (!el) return;
    const list = [...cars.values()].filter(c => c.state !== 'out');
    const makes = new Set(list.map(c => c.d.make).filter(Boolean));
    el.textContent = typeof filterActive === 'function' && filterActive()
      ? `Из всей базы: ${lotName()}`
      : 'Новые объявления в реальном времени';
  }
  const psbCount = document.querySelector('[data-psb-count]');
  function hud() {
    board();
    try { lotHud(); } catch (e) { /* фильтр ещё не готов */ }
    const list = [...cars.values()].filter(c => c.state !== 'out');
    const kr = list.filter(c => c.d.country !== 'CN').length;
    const filtered = typeof filterActive === 'function' && filterActive();
    const countWord = list.length % 10 === 1 && list.length % 100 !== 11 ? 'машина' : [2, 3, 4].includes(list.length % 10) && ![12, 13, 14].includes(list.length % 100) ? 'машины' : 'машин';
    if (psbCount) psbCount.textContent = list.length ? `${filtered ? 'Фильтр: ' : ''}${list.length} на стоянке · KR ${kr} · CN ${list.length - kr}` : '';
    root.querySelector('[data-hud="count"]').textContent = `${list.length} ${countWord} на стоянке`;
  }

  // --- встроенный инспектор машины под сценой (.port-dock) + подсветка на асфальте ---
  const dockEl = document.getElementById('port-dock');
  let dockCar = null;
  const parkedList = () => [...cars.values()].filter(c => c.state === 'parked').sort((a, b) => a.slot - b.slot);
  function pickInitialDockCar({zoomOnMobile = false} = {}) {
    const list = parkedList();
    const hasPhoto = list.filter(c => c.d.photo);
    const best = hasPhoto.find(c => ['suv', 'sedan'].includes(c.d.body) && (c.d.year || 0) >= 2022 && (c.d.cc >= 1500 || c.d.cc === 0) && c.d.turnkey && c.d.turnkey >= 1600000 && c.d.turnkey <= 4200000)
      || hasPhoto.find(c => c.d.verified_calc)
      || hasPhoto.find(c => (c.d.year || 0) >= 2022 && c.d.turnkey && c.d.turnkey >= 1400000 && c.d.turnkey <= 4200000)
      || hasPhoto.find(c => (c.d.year || 0) >= 2021 && c.d.turnkey)
      || hasPhoto.find(c => c.d.turnkey)
      || hasPhoto[0]
      || list[0];
    if (best) setDockCar(best, {zoomOnMobile});
    else if (dockEl) dockEl.innerHTML = '';
  }
  function setDockCar(car, {zoomOnMobile = false} = {}) {
    if (!car || car.state !== 'parked') return;
    if (dockCar && dockCar !== car) dockCar.g.classList.remove('spot');
    dockCar = car;
    car.g.classList.add('spot');
    if (zoomOnMobile && matchMedia('(max-width: 640px)').matches) flyTo(zoomBox(car), 560);
    if (!dockEl) return;
    const d = car.d;
    const list = parkedList();
    const idx = Math.max(0, list.indexOf(car));
    const specs = [
      d.mileage && `${d.mileage} км`,
      d.cc && `${(d.cc / 1000).toFixed(1).replace('.', ',')} л`,
      d.hp && `${d.hp} л.с.`,
      d.fuel && d.fuel.toLowerCase(),
    ].filter(Boolean).join(' · ');
    const BAR_COLS = {car: '#60a5fa', duty: '#f87171', fees: '#fbbf24', fee: '#94a3b8'};
    const known = (d.lines || (d.demo && d.turnkey ? demoLines(d) : [])).filter(l => BAR_COLS[l.k] && l.rub);
    const bar = known.length ? `<div class="pd-bar" aria-hidden="true">${known.map(l => `<i style="flex:${l.rub};background:${BAR_COLS[l.k]}"></i>`).join('')}</div>` : '';
    const priceHtml = d.verified_calc && d.turnkey
      ? `<b>${rub(d.turnkey)} ₽</b><small>во Владивостоке · расчёт менеджера</small>`
      : d.turnkey
        ? `<b>≈ ${mln(d.turnkey)}</b><small>во Владивостоке с растаможкой</small>`
        : d.price ? `<b>≈ ${esc(d.price)} ₽</b><small>на площадке</small>` : `<b>по запросу</b><small>посчитает менеджер</small>`;
    const sprite = `${ASSETS}/cars/${spriteOf(d, LENGTH[d.body] ? d.body : 'sedan')}.webp?v=${V}`;
    dockEl.innerHTML = `
      <div class="pd-nav">
        <button type="button" class="pd-arrow" data-dock-nav="-1" aria-label="Предыдущая машина">←</button>
        <span class="pd-idx">${idx + 1} / ${list.length || 1}</span>
        <button type="button" class="pd-arrow" data-dock-nav="1" aria-label="Следующая машина">→</button>
      </div>
      <div class="pd-car">
        <div class="pd-thumb"><img src="${esc(d.photo || sprite)}" alt="${esc(label(d))}" onerror="this.classList.add('img-err')"></div>
        <div class="pd-meta">
          <span class="pd-badge">${d.country === 'CN' ? 'Китай' : 'Корея'}${d.src ? ' · ' + esc(d.src) : ''}</span>
          <b>${esc(label(d))}</b>
          ${specs ? `<small>${esc(specs)}</small>` : ''}
        </div>
      </div>
      <div class="pd-price">
        ${priceHtml}
        ${bar}
      </div>
      <div class="pd-acts">
        <button type="button" class="pd-btn ghost" data-dock-route>Маршрут</button>
        <button type="button" class="pd-btn main" data-dock-want>Рассчитать →</button>
        ${d.path ? `<a class="pd-link" href="${esc(d.path)}" data-goal="car_open">Подробнее ↗</a>` : ''}
      </div>`;
  }
  dockEl?.addEventListener('click', e => {
    const navBtn = e.target.closest('[data-dock-nav]');
    if (navBtn) {
      const list = parkedList();
      if (!list.length) return;
      const cur = Math.max(0, list.indexOf(dockCar));
      const next = list[(cur + Number(navBtn.dataset.dockNav) + list.length) % list.length];
      setDockCar(next, {zoomOnMobile: true});
      if (cam.car) focusOn(next);
      return;
    }
    if (e.target.closest('[data-dock-route]') && dockCar) {
      goal('car_route_demo');
      deliver(dockCar, {zoom: false, switchTab: false, force: true});
      return;
    }
    if (e.target.closest('[data-dock-want]') && dockCar) {
      goal('car_want');
      openForm(dockCar.d, dockCar);
    }
  });
  document.querySelectorAll('[data-port-zone]').forEach(b => b.addEventListener('click', () => {
    goal(`port_zone_${b.dataset.portZone}`);
    if (cam.car) { cam.follow = null; unfocus(); }
    setZone(b.dataset.portZone);
  }));
  document.querySelector('[data-port-demo]')?.addEventListener('click', () => {
    goal('car_route_demo');
    window.RenalPort?.demoCountry(activeZone === 'CN' ? 'cn' : 'kr');
  });
  document.querySelectorAll('[data-port-theme]').forEach(b => b.addEventListener('click', () => {
    goal(`port_theme_${b.dataset.portTheme}`);
    applyStudioTheme(b.dataset.portTheme);
  }));
  function setStatus(on, text) {
    root.querySelector('.hud-live .dot').classList.toggle('on', on);
    root.querySelector('[data-hud="status"]').textContent = text;
  }

  // --- быстрая плашка при наведении (.port-tip) и мини-карточка ----------------------
  const tipEl = document.getElementById('port-tip');
  const popEl = document.getElementById('port-pop');
  const stage = popEl.parentElement;
  function hideTip() {
    if (!tipEl) return;
    tipEl.hidden = true;
    tipEl.innerHTML = '';
  }
  function showTip(car) {
    if (!tipEl || !car || car.state !== 'parked') return;
    const d = car.d;
    const price = d.turnkey ? `≈ ${mln(d.turnkey)}` : d.price ? `≈ ${esc(d.price)} ₽` : 'по запросу';
    const sub = [d.country === 'CN' ? 'Китай' : 'Корея', d.mileage && `${d.mileage} км`, d.cc && `${(d.cc / 1000).toFixed(1).replace('.', ',')} л`].filter(Boolean).join(' · ');
    tipEl.innerHTML = `<span class="pt-flag ${d.country === 'CN' ? 'cn' : 'kr'}"></span><span class="pt-txt"><b>${esc(label(d))}</b><small>${esc(sub)}</small></span><strong>${esc(price)}</strong>`;
    tipEl.hidden = false;
    const r = car.g.getBoundingClientRect(), s = stage.getBoundingClientRect();
    const w = tipEl.offsetWidth, h = tipEl.offsetHeight;
    let left = r.left + r.width / 2 - s.left - w / 2;
    left = Math.max(8, Math.min(s.width - w - 8, left));
    let top = r.top - s.top - h - 10;
    if (top < 8) top = r.bottom - s.top + 10;
    tipEl.style.left = `${left.toFixed(1)}px`;
    tipEl.style.top = `${top.toFixed(1)}px`;
  }
  const pop = {car: null, pinned: false, t: 0};
  popEl.addEventListener('pointerenter', () => clearTimeout(pop.t));
  popEl.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && !pop.pinned) hidePopSoon(); });
  document.addEventListener('pointerdown', e => {
    if (pop.car && !popEl.contains(e.target) && !pop.car.g.contains(e.target)) hidePop();
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') hidePop(); });

  function showPop(car, pinned) {
    clearTimeout(pop.t);
    if (car.state !== 'parked') return;
    if (pop.car && pop.car !== car) pop.car.g.classList.remove('hover');
    pop.car = car;
    pop.pinned = pinned || pop.pinned;
    if (pop.pinned) railMark(car.d.key);
    // по нажатию карточка не висит над машиной: на компьютере — у правого края сцены, на телефоне — снизу экрана
    const wide = matchMedia('(min-width: 900px)').matches;
    popEl.classList.toggle('docked', pop.pinned && wide);
    root.classList.toggle('pop-docked', pop.pinned && wide);  // карточка у правого края — сообщения о новых объявлениях уходят
    popEl.classList.toggle('sheet', pop.pinned && !wide);
    popEl.classList.toggle('peek', !pop.pinned);  // при наведении — коротко: машина, цена и полоска; расклад и кнопки — по нажатию
    document.body.classList.toggle('pop-sheet', pop.pinned && !wide);
    car.g.classList.add('hover');
    const d = car.d;
    // выбранная машина «едет» дальше по странице — в блоке логистики
    if (pinned && pop.car !== nudge.lastCar) { nudge.lastCar = car; nudge.last = car.d; if (++nudge.seen === 2) setTimeout(nudgeShow, 2500); }
    if (pinned) dispatchEvent(new CustomEvent('renal:car', {detail: {title: label(d), country: d.country === 'CN' ? 'cn' : 'kr', turnkey: d.turnkey,
      sprite: `${ASSETS}/cars/${spriteOf(d, LENGTH[d.body] ? d.body : 'sedan')}.webp?v=${V}`}}));
    // карточка: фото, название, главное о машине и два действия — расчёт у менеджера и страница машины
    const facts = [d.cc && `${(d.cc / 1000).toFixed(1).replace('.', ',')} л`, d.mileage && `${d.mileage} км`,
      d.fuel && d.fuel.toLowerCase()].filter(Boolean).join(' · ');
    // расклад цены: из чего складываются «≈ X млн с растаможкой»
    const LINE = {car: ['Машина на площадке', 'по курсу ЦБ', '#0b5c8f'], duty: ['Таможенная пошлина', '', '#dd1f1f'],
      fees: ['Утильсбор и таможенный сбор', '', '#f2a531'], fee: ['Наше вознаграждение', 'не больше этой суммы', '#16191d']};
    const lines = (d.lines || (d.demo && d.turnkey ? demoLines(d) : null) || []).filter(l => LINE[l.k]);
    const known = lines.filter(l => l.rub);
    const sum = known.reduce((a, l) => a + l.rub, 0) || 1;
    const sub = l => l.k === 'duty' ? [d.age_note, d.cc && `${rub(d.cc)} см³`].filter(Boolean).join(', ') : LINE[l.k][1];
    const breakdown = known.length ? `
        <div class="pb-bar">${known.map(l => `<i style="flex:${l.rub};background:${LINE[l.k][2]}"></i>`).join('')}</div>
        <ul class="pb-lines">${lines.map(l => `<li><i style="background:${LINE[l.k][2]}"></i><span>${LINE[l.k][0]}${sub(l) ? `<small>${esc(sub(l))}</small>` : ''}</span>
          <b>${l.rub ? rub(l.rub) + ' ₽' : '<em>посчитает менеджер</em>'}</b></li>`).join('')}
          <li class="q"><i></i><span>Доставка, СБКТС, ЭПТС</span><b><em>посчитает менеджер</em></b></li></ul>
        <p class="pb-note">Расчёт ориентировочный: при мощности до 160 л.с., итог зависит от курса на день оплаты инвойса.</p>` : '';
    const price = d.turnkey
      ? `<div class="pb-total"><b>≈ ${mln(d.turnkey)}</b><span>во Владивостоке<br>с растаможкой</span></div>`
      : d.price ? `<div class="pb-total"><b>≈ ${esc(d.price)} ₽</b><span>на площадке, без<br>доставки и растаможки</span></div>` : '';
    const flag = d.country === 'CN' ? 'Китай' : 'Корея';
    const ICO_CMP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h6v12H4zM14 6h6v12h-6z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>';
    const ICO_SHARE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    popEl.innerHTML = `
      <button class="pop-x" type="button" data-act="close" aria-label="Закрыть">×</button>
      <div class="pb">
        <div class="pb-top">${d.photo ? `<img src="${esc(d.photo)}" alt="">` : ''}
          <div><span class="pb-flag">${flag}${d.src ? ' · ' + esc(d.src) : ''}${d.demo ? ' · тест' : ''}</span><b>${esc(label(d))}</b>${facts ? `<small>${esc(facts)}</small>` : ''}</div></div>
        ${price}${breakdown}
        <p class="pb-hint">Нажмите — расклад цены и расчёт</p>
        <div class="pb-acts">
          <button class="btn" type="button" data-act="want">Получить точный расчёт</button>
          <button type="button" class="pb-ic" data-act="deliver" title="Показать на схеме, как поедет машина"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Маршрут</span></button>
          ${d.path ? `<a class="pb-ic" href="${esc(d.path)}" data-act="more" title="Фото, характеристики и проверка"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16v12H4zM8 10h8M8 14h5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Подробнее</span></a>` : ''}
          <button type="button" class="pb-ic${cmpHas(d) ? ' on' : ''}" data-act="cmp" aria-pressed="${cmpHas(d)}" title="Сравнить с другими машинами">${ICO_CMP}<span>${cmpHas(d) ? 'В сравнении' : 'Сравнить'}</span></button>
        </div>
      </div>`;
    popEl.querySelector('[data-act="close"]').addEventListener('click', () => { cam.follow = null; hidePop(); });
    popEl.querySelector('[data-act="deliver"]')?.addEventListener('click', () => {
      goal('car_route_demo');
      deliver(car, {zoom: false, switchTab: true, force: true});
    });
    popEl.querySelector('[data-act="cmp"]').addEventListener('click', e => {
      const on = cmpToggle(d);
      e.currentTarget.classList.toggle('on', on);
      e.currentTarget.setAttribute('aria-pressed', String(on));
      e.currentTarget.querySelector('span').textContent = on ? 'В сравнении' : 'Сравнить';
    });
    popEl.querySelector('[data-act="more"]')?.addEventListener('click', e => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;  // в новой вкладке — как обычная ссылка
      e.preventDefault();
      openCard(car);
    });
    popEl.querySelector('[data-act="want"]').addEventListener('click', () => {
      cam.follow = car;
      if (cam.car !== car) focusOn(car);
      hidePop();
      goal('car_want');
      let opened = false;
      const open = () => { if (!opened) { opened = true; openForm(d, car); } };
      drawRoute(car);
      setTimeout(() => toRamp(car, open), reduce.matches ? 0 : 500);
      setTimeout(open, 2600);
    });
    popEl.hidden = false;
    position(car);
  }
  function position(car) {
    const r = car.g.getBoundingClientRect(), s = stage.getBoundingClientRect();
    const w = popEl.offsetWidth, h = popEl.offsetHeight;
    if (popEl.classList.contains('sheet')) { popEl.style.left = popEl.style.top = ''; return; }
    if (popEl.classList.contains('docked')) {  // у правого края сцены, сцену не перекрывает снаружи
      const t = root.getBoundingClientRect();
      popEl.style.left = (t.right - s.left - w - 16) + 'px';
      popEl.style.top = (t.top - s.top + Math.max(16, (t.height - h) / 2)) + 'px';
      return;
    }
    let left = r.left + r.width / 2 - s.left - w / 2;
    left = Math.max(4, Math.min(s.width - w - 4, left));
    let top = r.top - s.top - h - 10;
    if (top < 4) top = r.bottom - s.top + 10;
    popEl.style.left = left + 'px';
    popEl.style.top = top + 'px';
  }
  function hidePopSoon() { clearTimeout(pop.t); pop.t = setTimeout(() => { if (!pop.pinned) hidePop(); }, 260); }
  function hidePop() {
    clearTimeout(pop.t);
    pop.car?.g.classList.remove('hover');
    if (pop.pinned) railMark(null);
    pop.car = null; pop.pinned = false;
    popEl.hidden = true;
    root.classList.remove('pop-docked');
    if (nudge.pending) { nudge.pending = false; setTimeout(nudgeShow, 700); }
    popEl.classList.remove('docked', 'sheet');
    document.body.classList.remove('pop-sheet');
    if (!cam.follow) unfocus();
  }

  // --- переход к карточке машины: фото «вылетает» из сцены на весь экран, потом открывается страница
  function openCard(car) {
    const d = car.d;
    if (!d.path) return;
    goal('car_open');
    if (reduce.matches) { location.href = d.path; return; }
    const src = popEl.hidden ? null : popEl.querySelector('.pop-ph img');
    const from = (src || car.g).getBoundingClientRect();
    hidePop();
    const fly = document.createElement('div');
    fly.className = 'car-fly';
    const sprite = `${ASSETS}/cars/${spriteOf(d, LENGTH[d.body] ? d.body : 'sedan')}.webp?v=${V}`;
    fly.innerHTML = `<div class="car-fly-bg"></div><div class="car-fly-card">
      <img class="${d.photo ? '' : 'sprite'}" src="${esc(d.photo || sprite)}" alt="">
      <div class="car-fly-info"><b>${esc(label(d))}</b>${d.turnkey ? `<span>≈ ${mln(d.turnkey)} с растаможкой</span>` : ''}</div></div>`;
    document.body.appendChild(fly);
    const card = fly.querySelector('.car-fly-card');
    const w = Math.min(innerWidth - 32, 980), h = Math.min(innerHeight - 96, w * 0.66);
    const to = {left: (innerWidth - w) / 2, top: (innerHeight - h) / 2, width: w, height: h};
    const px = r => ({left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px'});
    card.animate([{...px(from), borderRadius: '8px', opacity: 0.6}, {...px(to), borderRadius: '20px', opacity: 1}],
      {duration: 560, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'forwards'});
    fly.querySelector('.car-fly-bg').animate([{opacity: 0}, {opacity: 1}], {duration: 420, fill: 'forwards'});
    // браузеры с переходами между страницами «доводят» фото до места на странице машины
    if (d.photo) fly.querySelector('img').style.viewTransitionName = 'car-photo';
    try { sessionStorage.setItem('car-fly', '1'); } catch (err) { /* приватный режим */ }
    setTimeout(() => { location.href = d.path; }, 600);
  }
  // вернулись «назад» из карточки — убираем заставку
  addEventListener('pageshow', () => document.querySelectorAll('.car-fly').forEach(el => el.remove()));

  // --- форма заявки с подставленной машиной ---------------------------------------------
  const dialog = document.getElementById('car-dialog');
  const form = dialog.querySelector('form');
  const blank = form.innerHTML;
  let formCar = null, sent = false;
  // заявка без конкретной машины: «Подобрать под бюджет», «Получить точный расчёт», «Хочу так же»
  function openLead({title = 'Получить полный расчёт', note = 'Оставьте телефон — менеджер подберёт машину и посчитает цену под ключ в вашем городе.', comment = ''} = {}) {
    const quiz = false; // квиз убран: сразу форма
    goal('form_open');
    if (!form.querySelector('[name="name"]')) form.innerHTML = blank;
    form.querySelector('#car-dialog-title').textContent = quiz ? 'Подберём 3 варианта' : title;
    form.querySelector('[data-cd-car]').hidden = true;
    form.querySelector('[data-car-name]').textContent = quiz ? 'Три коротких вопроса — и менеджер пришлёт подходящие машины с расчётом цены.' : note;
    form.querySelector('[name="source"]').value = '';
    form.querySelector('[name="external_id"]').value = '';
    form.querySelector('[name="comment"]').value = comment;
    quizShow(quiz);
    formCar = null;
    sent = false;
    dialog.showModal();
  }
  // квиз: бюджет → кузов → откуда; ответы уходят менеджеру, а стоянка за окном подстраивается под них
  const Q_ORDER = ['budget', 'body', 'country'];
  let qAns = {}, qAt = 0;
  function quizShow(on) {
    const qz = form.querySelector('[data-quiz]');
    if (!qz) return;
    qz.hidden = !on;
    form.querySelector('.cd-body').hidden = on;
    form.querySelector('.cd-what').hidden = on;
    form.querySelector('.cd-submit').textContent = on ? 'Получить 3 варианта' : 'Получить расчёт';
    if (on) { qAns = {}; quizGo(0); }
  }
  function quizGo(i) {
    qAt = i;
    form.querySelectorAll('[data-q]').forEach((st, k) => { st.hidden = k !== i; });
    form.querySelector('[data-q-back]').hidden = i === 0;
    form.querySelector('[data-q-bar]').style.width = `${(i / Q_ORDER.length) * 100}%`;
  }
  function quizDone() {
    const BODY = {sedan: 'седан', suv: 'кроссовер', van: 'минивэн'}, CTRY = {KR: 'из Кореи', CN: 'из Китая'};
    const b = +qAns.budget || 0;
    const want = [b ? budgetText(b) : 'бюджет от 4 млн ₽', BODY[qAns.body], CTRY[qAns.country] || 'где выгоднее'].filter(Boolean).join(' · ');
    form.querySelector('[data-quiz]').hidden = true;
    form.querySelector('.cd-body').hidden = false;
    form.querySelector('#car-dialog-title').textContent = 'Куда прислать варианты?';
    const note = form.querySelector('[data-car-name]'), head = `${want[0].toUpperCase()}${want.slice(1)}.`;
    note.textContent = `${head} Менеджер подберёт варианты среди актуальных объявлений и посчитает итоговую цену каждого.`;
    // сколько подходящих — по всем свежим объявлениям площадок, а не только по машинам на сцене
    const f = {...(b ? {budget: b} : {}), ...(qAns.country ? {country: qAns.country} : {}), ...(qAns.body ? {body: qAns.body} : {})};
    search(f).then(r => {
      if (r.total && form.querySelector('[data-car-name]') === note)
        note.textContent = `${head} Сейчас на Encar и Dongchedi подходящих объявлений: ${r.total}. Менеджер выберет лучшие и посчитает итоговую цену каждого.`;
    }).catch(() => {});
    form.querySelector('[name="comment"]').value = `Квиз: ${want}`;
    form.querySelector('[data-q-bar]').style.width = '100%';
    goal('quiz_done');
    // стоянка за окном: бюджет и страна — в фильтр, машины перестраиваются
    if (filterForm && budgetRange) {
      budgetRange.value = b || budgetRange.max;
      if (filterForm.elements.country) filterForm.elements.country.value = qAns.country || '';
      budgetRange.dispatchEvent(new Event('input', {bubbles: true}));
    }
    setTimeout(() => form.querySelector('#cd-name')?.focus(), 50);
  }
  // подсказка тем, кто смотрит машины, но заявку не оставляет: после второй открытой машины или 50 с на странице,
  // один раз за визит — «Подберём похожие до X млн?»; бюджет берём из последней открытой машины
  const nudge = {seen: 0, last: null, shown: false, lead: false};
  try { nudge.shown = sessionStorage.getItem('renal-nudge') === '1'; } catch (err) { /* без хранилища — покажем один раз до перезагрузки */ }
  const BUCKETS = [1500000, 2500000, 4000000];
  function nudgeShow() {
    if (nudge.shown || nudge.lead || dialog.open || document.hidden) return;
    if (document.body.classList.contains('pop-sheet')) { nudge.pending = true; return; }  // карточка снизу — после неё
    nudge.shown = true;
    try { sessionStorage.setItem('renal-nudge', '1'); } catch (err) { /* ничего */ }
    const t = nudge.last?.turnkey, budget = t ? (BUCKETS.find(b => b >= t) || '') : null;
    const el = document.createElement('div');
    el.className = 'nudge'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Подбор похожих машин');
    el.innerHTML = `<button type="button" class="nudge-x" aria-label="Закрыть">×</button>
      <b>${budget ? `Подобрать похожие ${budgetText(budget)}?` : budget === '' ? 'Подобрать похожие?' : 'Не нашли подходящую?'}</b>
      <span>Менеджер пришлёт 3 похожих варианта с расчётом цены. Бесплатно.</span>
      <button type="button" class="btn nudge-go">Получить расчёт</button>`;
    document.body.appendChild(el);
    goal('nudge_show');
    el.querySelector('.nudge-x').addEventListener('click', () => el.remove());
    el.querySelector('.nudge-go').addEventListener('click', () => {
      el.remove(); goal('nudge_click');
      openLead();
    });
  }
  setTimeout(nudgeShow, 50000);
  dialog.addEventListener('close', () => { if (sent) nudge.lead = true; });
  // быстрые кнопки бюджета: подставляют бюджет в фильтр и сразу открывают окно подбора на этот бюджет
  document.querySelectorAll('[data-hq]').forEach(b => b.addEventListener('click', () => {
    const val = +b.dataset.hq || 0;
    const text = val ? `до ${(val / 1e6).toLocaleString('ru-RU', {maximumFractionDigits: 2})} млн ₽` : 'любой бюджет';
    if (filterForm && budgetRange && val) {
      budgetRange.value = val;
      budgetRange.dispatchEvent(new Event('input', {bubbles: true}));
    }
    goal('quiz_budget');
    openLead({
      title: `Подберём авто ${text}`,
      note: `Менеджер выберет 3 проверенных варианта ${text} с расчётом таможни и отчётом по истории.`,
      comment: `Подбор под бюджет: ${text}`,
    });
  }));
  form.addEventListener('click', e => {
    const opt = e.target.closest('[data-q] [data-v]');
    if (opt) {
      qAns[Q_ORDER[qAt]] = opt.dataset.v;
      goal(`quiz_${Q_ORDER[qAt]}`);
      if (qAt < Q_ORDER.length - 1) quizGo(qAt + 1); else quizDone();
      return;
    }
    if (e.target.closest('[data-q-back]')) quizGo(Math.max(0, qAt - 1));
  });
  window.RenalLead = {open: openLead};
  // машины в наличии: «Забронировать» — заявка с этой машиной в комментарии
  document.querySelectorAll('[data-stock-lead]').forEach(b => b.addEventListener('click', () => {
    goal('stock_lead');
    openLead({title: 'Забронировать', note: `${b.dataset.stockLead}. Менеджер расскажет о машине, пришлёт фото и видео и объяснит, как забронировать.`,
      comment: `В наличии: ${b.dataset.stockLead}`});
  }));
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-lead-open]');
    if (b) { e.preventDefault(); openLead({quiz: b.dataset.leadOpen !== 'form'}); }
  });
  function openForm(d, car) {
    goal('form_open');
    if (!form.querySelector('[name="name"]')) form.innerHTML = blank; // после прошлой отправки
    // в шапке формы — та самая машина: фото (или вид сверху), название, ориентир по цене
    const box = form.querySelector('[data-cd-car]'), thumb = form.querySelector('[data-cd-thumb]');
    thumb.src = d.photo || `${ASSETS}/cars/${spriteOf(d, LENGTH[d.body] ? d.body : 'sedan')}.webp?v=${V}`;
    thumb.classList.toggle('sprite', !d.photo);
    form.querySelector('[data-cd-title]').textContent = label(d);
    form.querySelector('[data-cd-price]').textContent = d.turnkey ? `≈ ${mln(d.turnkey)} с растаможкой`
      : d.price ? `≈ ${d.price} ₽ на площадке` : '';
    box.hidden = false;
    form.querySelector('[data-car-name]').textContent = '';
    form.querySelector('[name="source"]').value = d.demo ? '' : d.source;
    form.querySelector('[name="external_id"]').value = d.demo ? '' : d.id;
    quizShow(false);
    form.querySelector('#car-dialog-title').textContent = 'Рассчитать стоимость';
    form.querySelector('[name="comment"]').value = '';
    formCar = car || null;
    sent = false;
    dialog.showModal();
  }
  form.addEventListener('click', e => { if (e.target.closest('[data-close]')) dialog.close(); });
  dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });
  form.addEventListener('lead:sent', () => {
    sent = true;
    const close = document.createElement('button');
    close.type = 'button'; close.className = 'btn ghost block'; close.dataset.close = ''; close.textContent = 'Вернуться к машинам';
    form.appendChild(close);
  });
  dialog.addEventListener('close', () => {
    const car = formCar;
    formCar = null;
    if (!car || !cars.has(car.d.key)) { cam.follow = null; unfocus(); return; }
    if (sent) { depart(car); toast('Заявка принята — менеджер посчитает итоговую цену'); }
    else if (car.state === 'at-ramp') backToSlot(car);
    else car.g.classList.remove('chosen');
    cam.follow = null;
    unfocus();
  });

  // --- сравнение 2–3 машин: кнопка в карточке, плашка внизу экрана, таблица и ссылка на сравнение --------
  const CMP_MAX = 3, CMP_KEY = 'renal-cmp';
  let cmp = [];
  // список хранится 3 дня, потом очищается сам
  try {
    const saved = JSON.parse(localStorage.getItem(CMP_KEY) || '{}');
    cmp = Array.isArray(saved.cars) && Date.now() - (saved.at || 0) < 3 * 864e5 ? saved.cars.filter(c => c && c.key).slice(0, CMP_MAX) : [];
  } catch (err) { cmp = []; }
  const cmpSave = () => { try { localStorage.setItem(CMP_KEY, JSON.stringify({at: Date.now(), cars: cmp})); } catch (err) { /* без хранилища — до перезагрузки */ } };
  const cmpHas = d => cmp.some(c => c.key === d.key);
  const cmpWord = n => n === 1 ? 'машина' : n < 5 ? 'машины' : 'машин';
  const cmpPick = d => ({key: d.key, source: d.source, id: d.id, title: d.title, photo: d.photo, turnkey: d.turnkey, price: d.price,
    year: d.year, mileage: d.mileage, cc: d.cc, fuel: d.fuel, country: d.country, path: d.path, demo: d.demo, body: d.body, color: d.color, model: d.model});
  const cmpImg = c => c.photo ? `<img src="${esc(c.photo)}" alt="">`
    : `<span class="cmp-sprite"><img src="${ASSETS}/cars/${spriteOf(c, LENGTH[c.body] ? c.body : 'sedan')}.webp?v=${V}" alt=""></span>`;
  const tray = document.createElement('div');
  tray.className = 'cmp-tray'; tray.hidden = true;
  document.body.appendChild(tray);
  const cmpDlg = document.createElement('dialog');
  cmpDlg.className = 'cmp-dialog'; cmpDlg.setAttribute('aria-labelledby', 'cmp-title');
  document.body.appendChild(cmpDlg);
  cmpDlg.addEventListener('click', e => { if (e.target === cmpDlg || e.target.closest('[data-close]')) cmpDlg.close(); });

  function cmpToggle(d) {
    if (cmpHas(d)) cmp = cmp.filter(c => c.key !== d.key);
    else {
      if (cmp.length >= CMP_MAX) { toast(`В сравнении уже ${CMP_MAX} машины — уберите одну`); return false; }
      cmp.push(cmpPick(d));
      goal('cmp_add');
      if (cmp.length === 1) toast('Добавили к сравнению — выберите на стоянке ещё одну машину');
    }
    cmpSave(); cmpTray();
    return cmpHas(d);
  }
  function cmpTray() {
    tray.hidden = !cmp.length;
    document.body.classList.toggle('has-cmp', cmp.length > 0);
    if (!cmp.length) return;
    tray.innerHTML = `<span class="cmp-thumbs">${cmp.map(cmpImg).join('')}</span>
      <b><span class="cmp-l">${cmp.length} ${cmpWord(cmp.length)} в сравнении</span><span class="cmp-s">Сравнение · ${cmp.length}</span></b>
      <button type="button" class="cmp-go"${cmp.length < 2 ? ' disabled' : ''}>${cmp.length < 2 ? 'Ещё одну' : 'Сравнить'}</button>
      <button type="button" class="cmp-x" aria-label="Очистить сравнение" title="Очистить сравнение">×</button>`;
    tray.querySelector('.cmp-go').addEventListener('click', () => cmpOpen());
    tray.querySelector('.cmp-x').addEventListener('click', () => {
      cmp = []; cmpSave(); cmpTray(); goal('cmp_clear');
      const cb = popEl.querySelector('[data-act="cmp"]');
      if (cb) { cb.classList.remove('on'); cb.querySelector('span').textContent = 'Сравнить'; }
    });
  }
  // лучшее в строке — зелёным: дешевле, новее, меньше пробег
  const num = v => v == null ? null : +String(v).replace(/\D/g, '') || null;
  function cmpOpen(list = cmp) {
    goal('cmp_open');
    const best = (vals, dir) => { const xs = vals.filter(v => v != null); if (xs.length < 2) return null; const b = dir < 0 ? Math.min(...xs) : Math.max(...xs); return xs.filter(v => v === b).length === xs.length ? null : b; };
    const tk = list.map(c => c.turnkey || null), yr = list.map(c => c.year || null), km = list.map(c => num(c.mileage));
    const bTk = best(tk, -1), bYr = best(yr, 1), bKm = best(km, -1);
    const cell = (v, b, text) => `<td${v != null && v === b ? ' class="best"' : ''}>${text}</td>`;
    const row = (name, cells) => `<tr><th>${name}</th>${cells.join('')}</tr>`;
    cmpDlg.innerHTML = `
      <button class="dialog-close" type="button" data-close aria-label="Закрыть">×</button>
      <h2 id="cmp-title">Сравнение</h2>
      <div class="cmp-scroll"><table class="cmp-table" style="--n:${list.length}">
        <thead><tr><th></th>${list.map(c => `<td><a href="${esc(c.path || '#')}" target="_blank" rel="noopener">${cmpImg(c)}<b>${esc(c.title)}${c.year ? ' ' + c.year : ''}</b></a>
          ${list === cmp ? `<button type="button" class="cmp-del" data-del="${esc(c.key)}" aria-label="Убрать из сравнения">Убрать</button>` : ''}</td>`).join('')}</tr></thead>
        <tbody>
          ${row('С растаможкой', list.map((c, i) => cell(tk[i], bTk, `<strong>${c.turnkey ? '≈ ' + mln(c.turnkey) : '<em>посчитает менеджер</em>'}</strong>`)))}
          ${row('Год', list.map((c, i) => cell(yr[i], bYr, c.year || '—')))}
          ${row('Пробег', list.map((c, i) => cell(km[i], bKm, c.mileage ? `${esc(c.mileage)} км` : '—')))}
          ${row('Двигатель', list.map(c => `<td>${c.cc ? `${(c.cc / 1000).toFixed(1).replace('.', ',')} л` : '—'}${c.fuel ? `<small>${esc(c.fuel.toLowerCase())}</small>` : ''}</td>`))}
          ${row('Откуда', list.map(c => `<td>${c.country === 'CN' ? 'Китай' : 'Корея'}</td>`))}
        </tbody></table></div>
      <p class="pb-note">Цены ориентировочные: при мощности до 160 л.с., по курсу ЦБ на сегодня. Доставку, СБКТС и ЭПТС посчитает менеджер.</p>
      <div class="cmp-acts">
        <button type="button" class="btn" data-cmp-want>Рассчитать ${list.length === 3 ? 'все три' : 'обе'}</button>
        <button type="button" class="btn ghost" data-cmp-share>Поделиться сравнением</button>
      </div>`;
    cmpDlg.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', () => {
      cmp = cmp.filter(c => c.key !== b.dataset.del); cmpSave(); cmpTray();
      if (pop.car && popEl.querySelector('[data-act="cmp"]') && !cmpHas(pop.car.d)) popEl.querySelector('[data-act="cmp"]').classList.remove('on');
      if (cmp.length) cmpOpen(); else cmpDlg.close();
    }));
    cmpDlg.querySelector('[data-cmp-share]').addEventListener('click', () => {
      const url = new URL(location.pathname, location.origin);
      url.searchParams.set('cmp', list.filter(c => !c.demo).map(c => `${c.source}:${c.id}`).join(','));
      const text = 'Сравниваю: ' + list.map(c => `${c.title}${c.year ? ' ' + c.year : ''}${c.turnkey ? ' — ≈ ' + mln(c.turnkey) : ''}`).join('; ') + '. Цены с растаможкой, Ренал Авто';
      share({title: 'Сравнение машин', text, url: url.href});
    });
    cmpDlg.querySelector('[data-cmp-want]').addEventListener('click', () => {
      cmpDlg.close();
      goal('cmp_want');
      const first = list.find(c => !c.demo) || list[0];
      openForm(first, null);
      form.querySelector('#car-dialog-title').textContent = 'Рассчитать сравнение';
      form.querySelector('[data-cd-title]').textContent = `${list.length} ${cmpWord(list.length)}: ${list.map(label).join(', ')}`;
      form.querySelector('[data-cd-price]').textContent = 'Посчитаем итоговую цену каждой';
      form.querySelector('[name="comment"]').value = 'Сравнение: ' + list.map(c => `${c.title}${c.year ? ' ' + c.year : ''}${c.path ? ' ' + new URL(c.path, location.origin).href : ''}`).join('; ');
    });
    if (!cmpDlg.open) cmpDlg.showModal();
  }
  cmpTray();
  // ссылка «?cmp=источник:id,…» — открыть присланное сравнение
  const cmpParam = new URLSearchParams(location.search).get('cmp');
  if (cmpParam) {
    Promise.all(cmpParam.split(',').slice(0, CMP_MAX).map(k => {
      const [src, id] = k.split(':');
      return src && id ? fetch(`/api/port/${encodeURIComponent(src)}/${encodeURIComponent(id)}`).then(r => r.status === 200 ? r.json() : null).catch(() => null) : null;
    })).then(found => {
      const list = found.filter(Boolean).map(cmpPick);
      if (list.length >= 2) cmpOpen(list);
    });
  }

  // --- новые объявления прямо на сцене: сообщения выходят по одному, живут несколько секунд и уходят ------
  // пачку из ленты ставим в очередь; на экране — не больше двух (на телефоне одно). Сверху — плашка-счётчик:
  // по нажатию раскрывает последние объявления, из любого можно перейти к машине на стоянке
  const feedBox = root.querySelector('[data-feed]');
  const FEED_GAP = 3600, FEED_LIFE = 9000, FEED_HISTORY = 8;
  const feedMax = () => matchMedia('(max-width: 640px)').matches ? 1 : 2;
  const feedQ = [], feedHist = [];
  let feedNew = 0, feedTimer = 0;
  function ago(t) {
    const s = (Date.now() - t) / 1000, d = new Date(t);
    if (s < 60) return 'только что';
    if (s < 3600) return `${Math.floor(s / 60)} мин назад`;
    if (s < 86400 && new Date().toDateString() === d.toDateString()) return `в ${d.toLocaleTimeString('ru-RU', {hour: '2-digit', minute: '2-digit'})}`;
    return d.toLocaleDateString('ru-RU', {day: 'numeric', month: 'short'});
  }
  const feedPrice = d => d.turnkey ? `≈ ${mln(d.turnkey)} с растаможкой` : d.price ? `≈ ${esc(d.price)} ₽ на площадке` : 'цену посчитает менеджер';
  const feedImg = d => d.photo ? `<img src="${esc(d.photo)}" alt="" loading="lazy">`
    : `<span class="fm-sprite"><img src="${ASSETS}/cars/${spriteOf(d, LENGTH[d.body] ? d.body : 'sedan')}.webp?v=${V}" alt=""></span>`;
  function feedOpenCar(d) {
    goal('feed_click');
    const car = cars.get(d.key);
    if (car && car.state === 'parked') { showPop(car, true); focusOn(car); } else if (d.path) location.href = d.path;
  }
  let feedStream, feedPill, feedPanel;
  if (feedBox) {
    feedBox.innerHTML = `<button type="button" class="fm-pill" aria-expanded="false"><i></i><span>Новые объявления</span><b hidden></b></button>
      <div class="fm-panel" hidden></div><div class="fm-stream"></div>`;
    [feedPill, feedPanel, feedStream] = [feedBox.querySelector('.fm-pill'), feedBox.querySelector('.fm-panel'), feedBox.querySelector('.fm-stream')];
    feedPill.addEventListener('click', e => { e.stopPropagation(); feedToggle(feedPanel.hidden); });
    document.addEventListener('click', e => { if (!feedPanel.hidden && !feedBox.contains(e.target)) feedToggle(false); });
  }
  function feedToggle(open) {
    feedPanel.hidden = !open;
    feedPill.setAttribute('aria-expanded', String(open));
    feedBox.classList.toggle('open', open);
    if (!open) return;
    goal('feed_open');
    feedPanel.innerHTML = feedHist.length ? feedHist.map(({d, at}, i) => `<button type="button" class="fm-row" data-i="${i}"><span class="fm-ph">${feedImg(d)}</span>
        <span class="fm-body"><b>${esc(label(d))}</b><em>${feedPrice(d)}</em></span><time>${ago(at)}</time></button>`).join('')
      : '<p class="fm-empty">Новые объявления появятся здесь, как только площадки их опубликуют</p>';
    feedPanel.querySelectorAll('[data-i]').forEach(b => b.addEventListener('click', () => { feedToggle(false); feedOpenCar(feedHist[+b.dataset.i].d); }));
  }
  function feedShow({d, at, fresh}) {
    const live = [...feedStream.querySelectorAll('.fm:not(.out)')];
    while (live.length >= feedMax()) feedDrop(live.shift());
    const msg = document.createElement('button');
    msg.type = 'button'; msg.className = 'fm new';
    msg.innerHTML = `<span class="fm-ph">${feedImg(d)}</span><span class="fm-body">
        <small><i></i>${fresh ? 'Новое' : 'Недавно'} · ${d.country === 'CN' ? 'Китай' : 'Корея'} · ${ago(at)}</small>
        <b>${esc(label(d))}</b><em>${feedPrice(d)}</em></span>`;
    msg.addEventListener('click', () => feedOpenCar(d));
    feedStream.appendChild(msg);
    msg.t = setTimeout(() => feedDrop(msg), FEED_LIFE);
  }
  function feedDrop(el) {
    if (!el || el.classList.contains('out')) return;
    clearTimeout(el.t); el.classList.add('out');
    setTimeout(() => el.remove(), 420);
  }
  // очередь: «печатает…» — и следующее сообщение; пауза между сообщениями, чтобы их успевали прочитать
  function feedPump() {
    feedTimer = 0;
    const item = feedQ.shift();
    if (!item || !feedStream) return;
    if (reduce.matches || !item.fresh) { feedShow(item); }
    else {
      const typing = document.createElement('div');
      typing.className = 'fm-typing'; typing.innerHTML = '<i></i><i></i><i></i>';
      feedStream.appendChild(typing);
      setTimeout(() => { typing.remove(); feedShow(item); }, 800);
    }
    if (feedQ.length) feedTimer = setTimeout(feedPump, FEED_GAP);
  }
  // --- витрина с фото: наведение на карточку подсвечивает машину на схеме и наоборот; синхронизируется с фильтром
  const rail = document.querySelector('[data-rail]');
  const RAIL_MAX = 8;
  const shortRub = v => v >= 1e6 ? `${(v / 1e6).toFixed(2).replace('.', ',')} млн` : `${rub(Math.round(v / 1000))} тыс.`;
  const railData = new Map((DATA.cars || []).map(d => [d.key, d]));
  const railCard = key => rail && [...rail.children].find(a => a.dataset.key === key);
  const railTabs = document.querySelectorAll('[data-rail-tab]');
  let activeRailTab = 'all';
  function railMark(key) {
    if (!rail) return;
    rail.querySelector('.on')?.classList.remove('on');
    const a = key && railCard(key);
    if (!a) return;
    a.classList.add('on');
  }
  function renderRailCard(d, fresh = false) {
    railData.set(d.key, d);
    const el = document.createElement('article');
    el.className = 'lr-card' + (fresh ? ' new' : '');
    el.dataset.key = d.key;
    el.dataset.country = d.country || 'KR';
    el.dataset.verified = d.verified_calc ? '1' : '0';
    const byK = Object.fromEntries((d.lines || []).filter(l => l.rub).map(l => [l.k, l.rub]));
    const custSum = (byK.duty || 0) + (byK.fees || 0);
    const feeRub = byK.fee || 50000;
    const breakdown = d.verified_calc && d.turnkey
      ? '<span class="lr-breakdown">С таможней, утильсбором, СБКТС и ЭПТС</span>'
      : d.turnkey && byK.car
        ? `<span class="lr-breakdown">Авто ${shortRub(byK.car)}${custSum ? ` · таможня ${shortRub(custSum)}` : ''} · комиссия ${shortRub(feeRub)}</span>`
        : '';
    const sub = [
      d.mileage && `${esc(d.mileage)} км`,
      d.cc && `${(d.cc / 1000).toFixed(1).replace('.', ',')} л`,
      d.hp && `${esc(d.hp)} л.с.`,
      d.drive && esc(d.drive),
      d.fuel && esc(d.fuel.toLowerCase()),
    ].filter(Boolean).join(' · ');
    const price = d.verified_calc && d.turnkey
      ? `${rub(d.turnkey)} ₽ <em>во Владивостоке · расчёт менеджера</em>`
      : d.turnkey
        ? `≈ ${rub(Math.round(d.turnkey / 1e4) * 1e4)} ₽ <em>с растаможкой во Владивостоке</em>`
        : d.price ? `≈ ${esc(d.price)} ₽ <em>на площадке</em>` : '<em>цену посчитает менеджер</em>';
    const badgeCls = d.verified_calc ? 'verified' : fresh ? 'fresh' : '';
    const badgeText = d.verified_calc
      ? `${d.country === 'KR' ? 'Корея' : 'Китай'} · точный расчёт`
      : fresh ? 'Только что' : (d.country === 'KR' ? 'Корея' : 'Китай');
    const utilBadge = d.hp && d.hp <= 160 ? '<span class="lr-util-ok">≤ 160 л.с. · льготный утиль</span>' : '';
    el.innerHTML = `<a class="lr-ph" href="${esc(d.path || '#')}" data-goal="rail_click">
        <img src="${esc(d.photo)}" alt="${esc(label(d))}" loading="lazy" decoding="async" onerror="this.classList.add('img-err')">
        <i class="${badgeCls}">${badgeText}</i>${utilBadge}
      </a>
      <div class="lr-body">
        <a class="lr-title" href="${esc(d.path || '#')}" data-goal="rail_click"><b>${esc(d.title)}${d.year ? ', ' + d.year : ''}</b></a>
        <small class="lr-sub">${sub}</small>
        <div class="lr-price-box">
          <span class="lr-price">${price}</span>
          ${breakdown}
        </div>
        <div class="lr-acts">
          <button type="button" class="btn lr-want" data-rail-want="${esc(d.key)}" data-goal="rail_want">Рассчитать</button>
          <a class="lr-more" href="${esc(d.path || '#')}" data-goal="rail_click">Подробнее →</a>
        </div>
      </div>`;
    return el;
  }
  function railAdd(d) {
    if (!rail || !d.photo || !d.path || railCard(d.key)) return;
    if (activeRailTab === 'KR' && d.country !== 'KR') return;
    if (activeRailTab === 'CN' && d.country !== 'CN') return;
    if (activeRailTab === 'verified' && !d.verified_calc) return;
    rail.prepend(renderRailCard(d, true));
    while (rail.children.length > RAIL_MAX) rail.lastElementChild.remove();
  }
  function railSync(found) {
    if (!rail) return;
    activeRailTab = 'all';
    railTabs.forEach(b => {
      const on = b.dataset.railTab === 'all';
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', String(on));
    });
    const withPhoto = found.filter(d => d.photo && d.path);
    if (!withPhoto.length) return;
    rail.replaceChildren(...withPhoto.slice(0, RAIL_MAX).map(d => renderRailCard(d, false)));
  }
  const initialRailNodes = rail ? [...rail.children] : [];
  async function applyRailTab(tab) {
    activeRailTab = tab;
    railTabs.forEach(b => {
      const on = b.dataset.railTab === tab;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', String(on));
    });
    if (!rail) return;
    if (tab === 'all' && !filterActive()) {
      initialRailNodes.forEach((n, idx) => n.classList.toggle('lr-hidden', idx >= RAIL_MAX));
      rail.replaceChildren(...initialRailNodes);
      return;
    }
    const pool = [...railData.values()].filter(d => d.photo && d.path);
    const matchesTab = d => tab === 'all' || (tab === 'verified' ? d.verified_calc : d.country === tab);
    let picked = pool.filter(matchesTab);
    if ((tab === 'KR' || tab === 'CN') && picked.length < 4 && !filterActive()) {
      try {
        const res = await search({country: tab});
        const extra = (res.found || []).filter(d => d.photo && d.path && d.country === tab);
        for (const d of extra) if (!railData.has(d.key)) railData.set(d.key, d);
        picked = [...railData.values()].filter(d => d.photo && d.path && matchesTab(d));
      } catch (_) {}
    }
    if (picked.length) rail.replaceChildren(...picked.slice(0, RAIL_MAX).map(d => renderRailCard(d, false)));
  }
  railTabs.forEach(b => b.addEventListener('click', () => { goal(`rail_tab_${b.dataset.railTab}`); applyRailTab(b.dataset.railTab); }));
  if (rail) {
    const over = e => { const a = e.target.closest('.lr-card'); return a && cars.get(a.dataset.key); };
    rail.addEventListener('pointerover', e => { const c = over(e); if (c && c.state === 'parked' && e.pointerType === 'mouse') c.g.classList.add('hover'); });
    rail.addEventListener('pointerout', e => { const c = over(e); if (c && c !== pop.car) c.g.classList.remove('hover'); });
    rail.addEventListener('click', e => {
      const btn = e.target.closest('[data-rail-want]');
      if (!btn) return;
      e.preventDefault();
      const d = railData.get(btn.dataset.railWant) || cars.get(btn.dataset.railWant)?.d;
      if (d) { goal('rail_want'); openForm(d, cars.get(d.key) || null); }
    });
  }

  // Быстрый расчёт по ссылке с Encar / Dongchedi или модели (.quick-pick)
  const qpUrlForm = document.querySelector('[data-qp-url]');
  if (qpUrlForm) {
    qpUrlForm.addEventListener('submit', e => {
      e.preventDefault();
      const val = (qpUrlForm.elements.url_or_model?.value || '').trim();
      goal('qp_url');
      openLead({
        title: val ? 'Рассчитать ваш вариант' : 'Подобрать и рассчитать авто',
        note: val
          ? `Запрос: ${val}. Проверим проходной статус, пошлину и пришлём расклад в Telegram или MAX.`
          : 'Укажите контакты — подберём варианты и посчитаем цену под ключ.',
        comment: val ? `Запрос по ссылке/модели: ${val}` : 'Быстрый расчёт с главной',
      });
    });
  }

  // Встроенный экспресс-калькулятор на главной (#home-calc)
  const homeCalc = document.querySelector('[data-home-calc]');
  if (homeCalc) {
    const hcRange = homeCalc.querySelector('[data-hc-range]');
    const hcPriceOut = homeCalc.querySelector('[data-hc-price-out]');
    const hcTotal = homeCalc.querySelector('[data-hc-total]');
    const hcStatus = homeCalc.querySelector('[data-hc-status]');
    const hcCar = homeCalc.querySelector('[data-hc-car]');
    const hcDuty = homeCalc.querySelector('[data-hc-duty]');
    const hcLabel = homeCalc.querySelector('[data-hc-label]');
    const hcCcBtns = homeCalc.querySelectorAll('[data-hc-cc] button');
    const hcPresetBtns = homeCalc.querySelectorAll('[data-hc-preset]');
    const hcSubmit = homeCalc.querySelector('[data-hc-submit]');
    let hcState = {
      country: 'KR', engine: 'ice', age: 'mid', cc: 1598, hp: 150, price: 1450000,
      label: 'Кроссовер из Кореи 1,6 л (Seltos / Sportage / Kona)',
    };
    let hcSeq = 0;

    async function updateHomeCalc() {
      const priceVal = +hcRange.value || 1450000;
      hcState.price = priceVal;
      if (hcPriceOut) hcPriceOut.textContent = `${rub(priceVal)} ₽`;
      if (hcCar) hcCar.textContent = `${rub(priceVal)} ₽`;
      if (hcLabel) hcLabel.textContent = hcState.label;
      if (hcRange) {
        const min = +hcRange.min || 700000, max = +hcRange.max || 3500000;
        hcRange.style.setProperty('--fill', `${((priceVal - min) / (max - min)) * 100}%`);
      }
      const my = ++hcSeq;
      try {
        const isEv = hcState.cc === 0;
        const q = new URLSearchParams({
          country: hcState.country,
          engine: isEv ? 'ev' : hcState.engine,
          age: isEv ? 'new' : hcState.age,
          cc: String(hcState.cc || 1600),
          hp: String(isEv ? Math.min(hcState.hp || 75, 80) : hcState.hp),
          price: String(priceVal),
          currency: 'RUB',
        });
        const res = await fetch('/api/calc?' + q);
        if (!res.ok || my !== hcSeq) return;
        const data = await res.json();
        const dutySum = (data.lines || [])
          .filter(l => l.title.startsWith('Таможенная') || l.title.startsWith('Утильсбор') || l.title.startsWith('Таможенный'))
          .reduce((a, l) => a + (l.rub || 0), 0);
        if (hcDuty) hcDuty.textContent = `${rub(Math.round(dutySum / 1000) * 1000)} ₽`;
        if (hcTotal) hcTotal.textContent = `${data.total_is_from ? 'от ' : '≈ '}${rub(Math.round(data.total_rub / 10000) * 10000)} ₽`;
        if (hcStatus) {
          hcStatus.className = 'hcs-status ' + (data.passable ? 'ok' : 'warn');
          hcStatus.textContent = data.passable ? '✓ Льготный утильсбор' : 'Коммерческий утильсбор';
        }
      } catch (_) {}
    }

    hcPresetBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        try {
          const p = JSON.parse(btn.dataset.hcPreset);
          hcPresetBtns.forEach(b => b.classList.toggle('on', b === btn));
          hcState = {...hcState, ...p};
          if (hcRange) hcRange.value = p.price;
          const targetCc = p.engine === 'ev' ? '0' : String(Math.round((p.cc || 1600) / 100) * 100);
          hcCcBtns.forEach(b => b.classList.toggle('on', b.dataset.val === targetCc));
          updateHomeCalc();
        } catch (_) {}
      });
    });

    hcCcBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        hcCcBtns.forEach(b => b.classList.toggle('on', b === btn));
        const v = +btn.dataset.val;
        hcState.cc = v;
        hcState.engine = v === 0 ? 'ev' : 'ice';
        hcState.age = v === 0 ? 'new' : 'mid';
        hcState.hp = v === 0 ? 75 : 150;
        updateHomeCalc();
      });
    });

    hcRange?.addEventListener('input', updateHomeCalc);
    hcSubmit?.addEventListener('click', () => {
      const totalTxt = hcTotal?.textContent || '';
      goal('hc_cta');
      openLead({
        title: 'Подбор 3 вариантов под ваш расчёт',
        note: `${hcState.label} · итоговый бюджет ${totalTxt} во Владивостоке.`,
        comment: `Экспресс-калькулятор: ${hcState.label}, объём ${hcState.cc ? (hcState.cc / 1000).toFixed(1) + ' л' : 'электро'}, цена авто на площадке ${rub(hcState.price)} ₽, итого с растаможкой ${totalTxt}.`,
      });
    });
    updateHomeCalc();
  }

  function chatAdd(d, {at = Date.now(), fresh = false} = {}) {
    if (!feedBox || /^\d/.test(label(d)) || feedHist.some(h => h.d.key === d.key)) return;  // без марки в названии — не в ленту
    const item = {d, at, fresh};
    feedHist.unshift(item); feedHist.length = Math.min(feedHist.length, FEED_HISTORY);
    if (fresh) {
      feedNew++;
      const n = feedPill.querySelector('b'); n.hidden = false; n.textContent = `+${feedNew}`;
      feedPill.classList.remove('bump'); void feedPill.offsetWidth; feedPill.classList.add('bump');
    }
    if (!feedPanel.hidden) feedToggle(true);  // открытый список — обновить
    feedQ.push(item);
    while (feedQ.length > 4) feedQ.shift();  // пришла пачка — показываем последние, остальные есть в списке
    if (!feedTimer) feedTimer = setTimeout(feedPump, fresh ? 300 : 1200);
  }
  window.RenalFeed = {add: d => chatAdd(d, {fresh: true}), ship: () => shipCycle(), truck: () => truck()};  // для проверки ленты из консоли
  if (feedBox) {
    // при открытии страницы — последние объявления в список, одно самое свежее — коротким сообщением
    const seed = (DATA.recent || []).slice().reverse();
    seed.forEach((d, i) => { chatAdd(d, {at: d.seen ? Date.parse(d.seen) : Date.now()}); if (i < seed.length - 1) feedQ.pop(); });
  }

  // --- данные: стартовый набор, затем живая лента (или тестовый поток) -------------------
  // --- пульт подбора: под фильтр машины уезжают и заезжают ------------------------------
  const filterForm = document.querySelector('form[data-port-filter]');
  const filterOut = filterForm?.querySelector('[data-pf-result]');
  let filter = {}, filterSeq = 0, demoPool = [];
  const filterActive = () => Object.values(filter).some(Boolean);
  function matches(d, f = filter) {
    if (f.country && d.country !== filter.country) return false;
    if (f.body && d.body !== f.body) return false;
    if (f.year_from && !(d.year && d.year >= +f.year_from)) return false;
    if (f.budget && !(d.turnkey && d.turnkey <= +f.budget)) return false;
    if (f.make && d.make !== f.make) return false;
    if (f.model && d.model_name !== f.model) return false;
    if (f.q && !d.title.toLowerCase().includes(f.q.toLowerCase())) return false;
    return true;
  }
  const RESET = ' <button type="button" class="pf-reset" data-pf-reset>Сбросить ×</button>';
  function resultText(n, total, more) {
    if (!filterActive()) return '';
    if (!n) return 'Под этот запрос машин сейчас нет — <a href="#" data-pf-lead>оставьте заявку</a>, пришлём, как только появятся.<span data-pf-near></span>' + RESET;
    const word = total % 10 === 1 && total % 100 !== 11 ? 'машина' : [2, 3, 4].includes(total % 10) && ![12, 13, 14].includes(total % 100) ? 'машины' : 'машин';
    return (more ? `Под ваш запрос — <b>больше ${total} машин</b>, на стоянке самые свежие.` : `Под ваш запрос — <b>${total} ${word}</b>.`) + RESET;
  }
  async function search(f) {
    if (DATA.demo) { const found = demoPool.filter(d => matches(d, f)); return {found, total: found.length}; }
    const res = await fetch('/api/port/cars?' + new URLSearchParams(f));
    const body = await res.json();
    return {found: body.cars, total: body.total, more: body.more};
  }
  // ничего не нашлось — предлагаем, что ослабить: бюджет, год или марку, и сколько тогда будет машин
  const RELAX = [['budget', 'поднять бюджет'], ['year_from', 'взять постарше']];  // марку не трогаем: её человек выбрал сам
  async function suggestNear(my) {
    const f = {...filter}, dropped = [], texts = [];
    for (const [key, text] of RELAX) {  // ослабляем по очереди, пока не найдутся машины
      if (!f[key]) continue;
      delete f[key]; dropped.push(key); texts.push(text);
      let r;
      try { r = await search(f); } catch (err) { return; }
      if (my !== filterSeq) return;
      if (r.total) {
        const box = filterOut.querySelector('[data-pf-near]');
        if (box) box.innerHTML = ` <button type="button" class="pf-near" data-pf-relax="${dropped.join(',')}">Показать ${r.total} ${carWord(r.total)}, если ${texts.join(' и ')} →</button>`;
        return;
      }
    }
  }
  function carWord(n) {
    return n % 10 === 1 && n % 100 !== 11 ? 'машину' : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? 'машины' : 'машин';
  }
  async function applyFilter() {
    filter = Object.fromEntries([...new FormData(filterForm)].filter(([, v]) => v !== ''));
    const my = ++filterSeq;
    let r;
    try { r = await search(filter); } catch (err) { return; }
    if (my !== filterSeq) return;
    goal('filter');
    filterOut.innerHTML = resultText(r.found.length, r.total, r.more);
    const qs = new URLSearchParams(filter);
    for (const k of ['demo', 'utm_source', 'utm_medium', 'utm_campaign']) { const v = new URLSearchParams(location.search).get(k); if (v) qs.set(k, v); }
    history.replaceState(null, '', location.pathname + (qs.toString() ? '?' + qs : '') + location.hash);
    if (r.found.length && filterActive()) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'pf-share'; b.textContent = 'Поделиться подборкой';
      b.addEventListener('click', () => share({title: document.title, text: `${lotName()}: ${r.total} ${carWord(r.total).replace('машину', 'машина')} в живой подборке Ренал Авто`, url: location.href}));
      filterOut.append(' ', b);
    }
    switchLot(r.found, lotName());
    railSync(r.found);
    lotHud();
    if (!r.found.length && filterActive()) suggestNear(my);
  }

  // Смена фильтра — «перелёт» на другую стоянку: сцена уезжает в сторону, приезжает новая,
  // уже заполненная подходящими машинами. Новые объявления из ленты по-прежнему заезжают через ворота.
  // бюджет — ползунок: крайнее правое положение — «любой»
  const budgetRange = filterForm?.querySelector('[data-pf-budget]');
  const budgetText = v => `до ${(v / 1e6).toLocaleString('ru-RU', {maximumFractionDigits: 2})} млн ₽`;
  budgetRange?.addEventListener('input', () => {
    const any = +budgetRange.value >= +budgetRange.max, text = any ? 'любой' : budgetText(+budgetRange.value);
    filterForm.elements.budget.value = any ? '' : budgetRange.value;
    filterForm.querySelector('[data-pf-budget-out]').textContent = text;
    budgetRange.setAttribute('aria-valuetext', text);
    budgetRange.style.setProperty('--fill', `${(budgetRange.value - budgetRange.min) / (budgetRange.max - budgetRange.min) * 100}%`);
    const limit = any ? Infinity : +budgetRange.value;
    for (const car of cars.values()) {
      if (car.state === 'parked') car.g.classList.toggle('dimmed', !!(car.d.turnkey && car.d.turnkey > limit));
    }
  });
  filterForm?.querySelectorAll('[data-pf-quick]').forEach(b => b.addEventListener('click', () => {
    budgetRange.value = b.dataset.pfQuick;
    budgetRange.dispatchEvent(new Event('input', {bubbles: true}));
  }));
  function syncQuick() {
    filterForm?.querySelectorAll('[data-pf-quick]').forEach(b => b.classList.toggle('on', +b.dataset.pfQuick === +budgetRange.value));
  }
  budgetRange?.addEventListener('input', syncQuick);
  if (budgetRange) syncQuick();
  function lotName() {
    const f = filterForm.elements, parts = [];
    if (f.make.value) parts.push(f.make.value + (f.model.value ? ' ' + f.model.value : ''));
    else if (f.q.value.trim()) parts.push(f.q.value.trim());
    if (f.year_from.selectedIndex) parts.push(f.year_from.selectedOptions[0].text + ' г.');
    if (f.country.selectedIndex) parts.push(f.country.selectedOptions[0].text);
    if (f.budget.value) parts.push(budgetText(+f.budget.value));
    return parts.length ? parts.join(' · ') : 'Все объявления';
  }
  let switching = 0;
  function switchLot(found, name) {
    const my = ++switching;
    hidePop(); hideTip(); cam.follow = null; unfocus();
    const filtered = typeof filterActive === 'function' && filterActive();
    const half = Math.floor(L.slots.length / 2);
    const cap = filtered ? half : Math.round(half * 0.85);
    const byZone = {KR: 0, CN: 0};
    const targetCars = [], extra = [];
    for (const d of found) {
      const z = d.country === 'CN' ? 'CN' : 'KR';
      if (byZone[z] < cap) { byZone[z]++; targetCars.push(d); }
      else extra.push(d);
    }
    const targetKeys = new Set(targetCars.map(d => d.key));
    for (const c of [...cars.values()]) {
      if (!targetKeys.has(c.d.key)) {
        chipOff(c);
        c.g.remove();
        cars.delete(c.d.key);
        if (occupied[c.slot] === c.d.key) occupied[c.slot] = null;
      } else {
        c.g.classList.remove('dimmed', 'car-in');
      }
    }
    queue.length = 0;
    for (const d of targetCars) {
      if (!cars.has(d.key)) {
        arrive(d, true);
        cars.get(d.key)?.g.classList.add('car-in');
      }
    }
    queue.push(...extra);
    hud();
    if (dockCar && cars.has(dockCar.d.key)) setDockCar(dockCar);
    else pickInitialDockCar({zoomOnMobile: true});
    setZone(filter.country || 'all');
    const sign = root.querySelector('.lot-sign');
    if (sign) {
      sign.textContent = name;
      sign.classList.toggle('show', filtered);
      if (filtered) setTimeout(() => { if (my === switching) sign.classList.remove('show'); }, 1800);
    }
  }
  const makeSel = filterForm?.querySelector('#pf-make'), modelSel = filterForm?.querySelector('#pf-model');
  let catalog = [];
  const opt = (v, text) => { const o = document.createElement('option'); o.value = v; o.textContent = text; return o; };
  function fillModels() {
    const m = catalog.find(x => x.make === makeSel.value);
    modelSel.replaceChildren(opt('', 'Все модели'), ...(m ? m.models.map(x => opt(x.model, `${x.model} · ${x.count}`)) : []));
    modelSel.disabled = !m;
  }
  const popBtns = filterForm?.querySelectorAll('[data-pf-pop]') || [];
  function syncPop(val = filterForm?.elements.q?.value || '') {
    popBtns.forEach(b => b.classList.toggle('on', val && b.dataset.pfPop.toLowerCase() === val.toLowerCase()));
  }
  popBtns.forEach(b => b.addEventListener('click', () => {
    const model = b.dataset.pfPop;
    const active = b.classList.contains('on');
    if (makeSel) { makeSel.value = ''; fillModels(); }
    filterForm.elements.q.value = active ? '' : model;
    syncPop();
    applyFilter();
  }));
  if (makeSel) {
    fetch('/api/port/makes').then(r => r.json()).then(d => {
      catalog = d.makes || [];
      makeSel.replaceChildren(opt('', 'Все марки'), ...catalog.map(m => opt(m.make, `${m.make} · ${m.count}`)));
      const u = new URLSearchParams(location.search);
      if (u.get('make')) { makeSel.value = u.get('make'); fillModels(); if (u.get('model')) modelSel.value = u.get('model'); }
    }).catch(() => {});
    makeSel.addEventListener('change', () => { filterForm.elements.q.value = ''; syncPop(''); fillModels(); });
    modelSel.addEventListener('change', () => { filterForm.elements.q.value = ''; syncPop(''); });
  }
  filterForm?.addEventListener('input', () => { clearTimeout(applyFilter.t); applyFilter.t = setTimeout(applyFilter, 350); });
  filterForm?.addEventListener('submit', e => e.preventDefault());
  // на телефоне фильтр свёрнут в одну строку, чтобы стоянка была видна сразу
  filterForm?.querySelector('[data-pf-toggle]')?.addEventListener('click', e => {
    const open = filterForm.classList.toggle('open');
    e.currentTarget.setAttribute('aria-expanded', String(open));
  });
  filterOut?.addEventListener('click', e => {
    if (e.target.closest('[data-pf-reset]')) {  // выйти из подборки: все поля — по умолчанию, стоянка — как была
      const f = filterForm.elements;
      for (const k of ['country', 'year_from', 'q', 'make', 'model']) if (f[k]) f[k].value = '';
      if (modelSel) modelSel.disabled = true;
      syncPop('');
      budgetRange.value = budgetRange.max;
      budgetRange.dispatchEvent(new Event('input', {bubbles: true}));
      goal('filter_reset');
      return;
    }
    const relax = e.target.closest('[data-pf-relax]');
    if (relax) {  // сбросить мешающий фильтр и показать машины
      const f = filterForm.elements;
      for (const k of relax.dataset.pfRelax.split(',')) {
        if (k === 'budget') budgetRange.value = budgetRange.max;
        else f[k].value = '';
      }
      budgetRange.dispatchEvent(new Event('input', {bubbles: true}));
      return;
    }
    if (!e.target.closest('[data-pf-lead]')) return;
    e.preventDefault();
    const f = filterForm.elements;
    const parts = [f.q.value, f.year_from.selectedIndex ? f.year_from.selectedOptions[0].text + ' г.' : '', f.country.selectedIndex ? 'из ' + f.country.selectedOptions[0].text : '',
      f.budget.value ? 'бюджет ' + budgetText(+f.budget.value) : ''].filter(Boolean);
    openLead({title: 'Сообщим, когда появится', note: 'Под этот запрос машин сейчас нет — менеджер напишет, когда найдёт.',
      comment: 'Ищу: ' + parts.join(', ') + '. Сообщите, когда появится.'});
  });

  // машины заезжают по одной; под фильтр — быстрее
  function feed() {
    feed.n = feed.n || 0;
    clearTimeout(feed.t);
    let delay = 4200;
    if (!document.hidden) {
      if (queue.length) { arrive(queue.shift()); delay = filterActive() ? 650 : 4200; }
      else if (DATA.demo && !filterActive()) {
        const d = demoCar(Math.random() < 0.5 ? 'KR' : 'CN');
        arrive(d);
        if (++feed.n % 3 === 0) chatAdd(d, {fresh: true});  // в тестовом режиме — каждая третья «новая»
      }
    }
    if (!reduce.matches) feed.t = setTimeout(feed, delay);
  }
  function connect() {
    if (DATA.demo) { setStatus(true, 'Тестовые данные'); return; }
    if (!window.EventSource) { setStatus(false, 'Объявления'); return; }
    const es = new EventSource('/api/stream');
    es.onopen = () => setStatus(true, 'Живая лента');
    es.onerror = () => setStatus(false, 'Переподключаемся…');
    es.addEventListener('new', async e => {
      const l = JSON.parse(e.data).listing;
      const res = await fetch(`/api/port/${encodeURIComponent(l.source)}/${encodeURIComponent(l.external_id)}`);
      if (res.status !== 200) return;
      const d = await res.json();
      chatAdd(d, {fresh: true});
      if (matches(d)) queue.unshift(d);
    });
  }

  function init() {
    build();
    let start = DATA.cars.slice();
    if (DATA.demo) {
      for (let i = 0; i < 200; i++) demoPool.push(demoCar(i % 2 ? 'CN' : 'KR'));
      if (!(DATA.recent || []).length) [3, 2, 1].forEach((k, i) => chatAdd(demoPool[i], {at: Date.now() - k * 7 * 60000}));
      if (start.length < 80) start.push(...demoPool.slice(0, 90 - start.length));
    }
    // машины из рекламной ссылки (?model=…) заезжают первыми, на глазах у посетителя
    const matched = DATA.match ? start.filter(d => d.title.toLowerCase().includes(DATA.match.toLowerCase())) : [];
    const rest = start.filter(d => !matched.includes(d));
    updateRange([...start, ...demoPool]);
    // сразу заполняем по 85 % мест каждой стоянки (~17+17 из 40): плотный живой порт с запасом под новые заезды
    const room = {KR: 0, CN: 0}, later = [];
    for (const z of Object.keys(room)) room[z] = Math.round(L.slots.filter(sl => sl.zone === z).length * 0.85);
    for (const d of rest) {
      const z = d.country === 'CN' ? 'CN' : 'KR';
      if (room[z] > 0) { room[z]--; arrive(d, true); } else later.push(d);
    }
    queue.push(...matched.slice(0, 4), ...later, ...matched.slice(4));
    hud();
    pickInitialDockCar({zoomOnMobile: true});
    connect();
    if (!reduce.matches) {
      feed.t = setTimeout(feed, 900);
      let cycleTurn = 0, cycleTimer = 0;
      const runNextCycle = () => {
        if (document.hidden || delivering) return;
        const routeBox = document.querySelector('[data-route]');
        const mode = routeBox?.dataset.mode;
        if (mode === 'cn' && cycleTurn % 2 === 0) truckCycle(false);
        else if (cycleTurn++ % 2 === 0) shipCycle(false);
        else truckCycle(false);
      };
      // Запускаем демонстрацию маршрута сразу при появлении блока #terminal на экране, затем каждые 15 с
      new IntersectionObserver(([e]) => {
        clearInterval(cycleTimer);
        if (e.isIntersecting) {
          setTimeout(runNextCycle, 1200);
          cycleTimer = setInterval(runNextCycle, 15000);
        }
      }, {threshold: 0.25}).observe(root);
      setTimeout(truck, 4500);
    } else {
      queue.splice(0).forEach(d => arrive(d, true));
    }
    if (filterForm) {  // ссылка с подборкой (?budget=…&year_from=…) или ?model=… из рекламы — сразу как фильтр
      const u = new URLSearchParams(location.search), f = filterForm.elements;
      if (u.get('budget')) { budgetRange.value = u.get('budget'); budgetRange.dispatchEvent(new Event('input')); }
      for (const k of ['country', 'year_from', 'q']) if (u.get(k) && f[k]) f[k].value = u.get(k);
      syncPop(f.q.value);
      if (['budget', 'country', 'year_from', 'q', 'make', 'model'].some(k => u.get(k)) || f.q.value) { filterForm.classList.add('open'); applyFilter(); }
    }
    let wide = !matchMedia('(max-width: 640px)').matches;
    addEventListener('resize', () => {
      if (pop.car) position(pop.car);
      const now = !matchMedia('(max-width: 640px)').matches;
      if (now === wide) return;
      wide = now;
      if (!wide && dockCar && dockCar.state === 'parked') flyTo(zoomBox(dockCar), 350);
      else if (wide && !cam.car) flyTo(fullView(), 350);
    });
  }

  const go = () => ('requestIdleCallback' in window ? requestIdleCallback(init, {timeout: 1200}) : setTimeout(init, 200));
  if (document.readyState === 'complete') go(); else addEventListener('load', go);
})();
