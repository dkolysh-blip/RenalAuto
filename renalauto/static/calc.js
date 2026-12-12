// Калькулятор итоговой цены на лендинге: считает сервер (/api/calc), здесь — только форма и вывод.
(() => {
  const form = document.querySelector('form[data-calc]');
  if (!form) return;
  const box = form.parentElement;
  const verdict = box.querySelector('[data-calc-verdict]');
  const lines = box.querySelector('[data-calc-lines]');
  const total = box.querySelector('[data-calc-total]');
  const cta = box.querySelector('[data-calc-cta]');
  const bar = box.querySelector('[data-calc-bar]'), legend = box.querySelector('[data-calc-legend]');
  const car = {el: box.querySelector('[data-calc-car]'), img: box.querySelector('[data-calc-sprite]'),
    title: box.querySelector('[data-calc-car-title]'), sub: box.querySelector('[data-calc-car-sub]')};
  const money = form.querySelector('[data-money]');
  const digits = v => String(v ?? '').replace(/\D/g, '');
  const spaced = v => digits(v).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0');
  // цвета долей в полосе «из чего складывается цена» — по порядку строк расчёта
  const SHARE_COLORS = ['#0b5c8f', '#e9a23b', '#6fa8d6', '#475467', '#dd1f1f', '#98a2b3'];
  const mln = n => (n / 1e6).toFixed(2).replace('.', ',') + ' млн ₽';
  const rub = n => Math.round(n).toLocaleString('ru-RU') + ' ₽';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  let timer = 0, seq = 0, last = null, catalog = [], chosen = null;

  // --- Страновая анимация калькулятора (Корея / Китай / Япония) -------------------
  const stageEl = document.getElementById('calc-stage');
  const stageSvg = document.getElementById('calc-stage-svg');
  const stageSub = document.querySelector('[data-cs-sub]');
  const stageStatus = document.querySelector('[data-cs-status]');
  const stageSteps = document.querySelectorAll('[data-cs-steps] li');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let stageAnimSeq = 0;

  const CALC_COUNTRIES = {
    KR: {
      sub: 'Порт Пусан → паром Ro-Ro во Владивосток',
      sprite: 'kia-k5-white',
      steps: ['Осмотр на площадке в Корее', 'Погрузка на Ro-Ro паром', 'Морской фрахт во Владивосток', 'Таможня и выпуск ЭПТС'],
      neighbors: [
        { x: 96, y: 120, sprite: 'hyundai-sonata-silver' },
        { x: 162, y: 120, sprite: 'kia-sportage-black' },
        { x: 228, y: 120, sprite: 'genesis-g80-graphite' },
        { x: 360, y: 120, sprite: 'kia-sorento-white' },
      ],
      carBayX: 294,
    },
    CN: {
      sub: 'Сухопутный хаб Суйфэньхэ → автовоз через КПП во Владивосток',
      sprite: 'zeekr-001-blue',
      steps: ['Проверка лота в Китае', 'Погрузка на автовоз', 'Переход КПП Суйфэньхэ', 'Таможня и выпуск ЭПТС'],
      neighbors: [
        { x: 96, y: 152, sprite: 'geely-monjaro-native' },
        { x: 162, y: 152, sprite: 'byd-song-native' },
        { x: 228, y: 152, sprite: 'byd-seal-native' },
        { x: 360, y: 152, sprite: 'chery-tiggo8-native' },
      ],
      carBayX: 294,
    },
    JP: {
      sub: 'Аукцион и порт Тояма → судно Ro-Ro во Владивосток (скоро в каталоге)',
      sprite: 'hyundai-palisade-silver',
      steps: ['Торги на аукционе USS / TAA', 'Доставка в порт Тояма', 'Фрахт во Владивосток', 'Таможня и выпуск ЭПТС'],
      neighbors: [
        { x: 96, y: 120, sprite: 'sedan-white' },
        { x: 162, y: 120, sprite: 'suv-grey' },
        { x: 228, y: 120, sprite: 'van-pearl' },
        { x: 360, y: 120, sprite: 'hatch-blue' },
      ],
      carBayX: 294,
    },
  };

  function calcStageSprite() {
    const c = form.elements.country?.value || 'KR';
    const eng = form.elements.engine?.value || 'ice';
    if (chosen?.sprite) return chosen.sprite;
    if (eng === 'ev') return c === 'KR' ? 'hyundai-ioniq5-silver' : 'byd-seal-native';
    return CALC_COUNTRIES[c]?.sprite || 'kia-k5-white';
  }

  function setCalcStep(idx) {
    stageSteps.forEach((li, i) => {
      li.classList.toggle('done', i < idx);
      li.classList.toggle('active', i === idx);
    });
  }

  function renderCalcStage(passable = true) {
    if (!stageEl || !stageSvg) return;
    const country = form.elements.country?.value || 'KR';
    const cfg = CALC_COUNTRIES[country] || CALC_COUNTRIES.KR;
    const mySeq = ++stageAnimSeq;
    stageEl.dataset.country = country;
    document.querySelectorAll('[data-cs-country]').forEach(b => {
      const on = b.dataset.csCountry === country;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', String(on));
    });
    if (stageSub) stageSub.textContent = cfg.sub;
    stageSteps.forEach((li, i) => {
      const sp = li.querySelector('span');
      if (sp && cfg.steps[i]) sp.textContent = cfg.steps[i];
    });
    if (stageStatus) {
      stageStatus.className = 'cs-status ' + (passable ? 'ok' : 'warn');
      stageStatus.textContent = passable ? '✓ Льготный утиль до 160 л.с.' : '⚠ Коммерческий утиль (> 160 л.с.)';
    }

    const activeSprite = calcStageSprite();
    const bays = Array.from({ length: 5 }, (_, i) => {
      const bx = 70 + i * 66;
      const by = country === 'CN' ? 114 : 84;
      return `<rect x="${bx}" y="${by}" width="52" height="78" rx="4" fill="rgba(255,255,255,.03)" stroke="rgba(255,255,255,.16)" stroke-width="1"/>
        <text x="${bx + 26}" y="${by - 6}" text-anchor="middle" class="cs-bay-t">${country === 'JP' ? 'LOT ' + (401 + i) : '0' + (i + 1)}</text>`;
    }).join('');
    const neighborImgs = cfg.neighbors.map(n =>
      `<image href="/static/port/cars/${n.sprite}.webp?v=18" x="${n.x - 21}" y="${n.y - 42}" width="42" height="84" opacity=".88"/>`
    ).join('');
    const gateColor = passable ? '#22c55e' : '#ef4444';

    if (country === 'CN') {
      stageSvg.innerHTML = `
        <rect width="1120" height="240" fill="#141820"/>
        <rect x="0" y="24" width="1120" height="58" fill="#1a202b"/>
        <line x1="0" y1="24" x2="1120" y2="24" stroke="rgba(255,255,255,.16)"/>
        <line x1="0" y1="82" x2="1120" y2="82" stroke="rgba(255,255,255,.16)"/>
        <line x1="16" y1="53" x2="1100" y2="53" stroke="rgba(255,255,255,.28)" stroke-dasharray="14 10" stroke-width="1.5"/>
        <text x="24" y="18" class="cs-zone-t">КИТАЙ · СУХОПУТНЫЙ ХАБ СУЙФЭНЬХЭ</text>
        <text x="1096" y="18" text-anchor="end" class="cs-zone-t">УССУРИЙСК · ВЛАДИВОСТОК →</text>
        ${bays}${neighborImgs}
        <g transform="translate(820 14)">
          <rect x="0" y="4" width="76" height="68" rx="4" fill="rgba(30,36,48,.9)" stroke="#d3221c" stroke-width="1.5"/>
          <text x="38" y="88" text-anchor="middle" class="cs-bay-t">КПП СУЙФЭНЬХЭ</text>
          <circle cx="10" cy="14" r="4" fill="${gateColor}"/>
          <rect class="cs-barrier" x="8" y="34" width="4" height="36" rx="2" fill="#ef4444"/>
        </g>
        <path class="cs-route" d="M294 152 L294 53 L1090 53" fill="none" stroke="#ff473e" stroke-width="2.5" stroke-dasharray="7 6"/>
        <g class="cs-truck" transform="translate(310 53)">
          <image href="/static/port/truck-studio.webp?v=18" x="-112" y="-19" width="152" height="38"/>
          <image class="cs-truck-car" href="/static/port/cars/${activeSprite}.webp?v=18" x="-44" y="-16" width="32" height="64" transform="rotate(90 -28 0)" opacity="0"/>
        </g>
        <g class="cs-car" transform="translate(294 152)">
          <image href="/static/port/cars/${activeSprite}.webp?v=18" x="-23" y="-46" width="46" height="92"/>
        </g>`;
    } else {
      const title = country === 'JP' ? 'ЯПОНИЯ · АУКЦИОН И ПОРТ ТОЯМА (СКОРО)' : 'КОРЕЯ · МОРСКОЙ ПОРТ ПУСАН';
      stageSvg.innerHTML = `
        <rect width="1120" height="240" fill="#131720"/>
        <rect x="440" y="0" width="680" height="240" fill="#0b121c"/>
        <rect x="440" y="0" width="5" height="240" fill="#d3221c"/>
        <text x="24" y="22" class="cs-zone-t">${title}</text>
        <text x="1096" y="22" text-anchor="end" class="cs-zone-t">МОРСКОЙ ПУТЬ · ВЛАДИВОСТОК →</text>
        <rect x="424" y="106" width="56" height="28" rx="3" fill="#232831" stroke="#d3221c" stroke-width="1.2"/>
        <circle cx="432" cy="96" r="4.5" fill="${gateColor}"/>
        ${bays}${neighborImgs}
        <path class="cs-route" d="M294 120 L485 120 L1085 120" fill="none" stroke="#ff473e" stroke-width="2.5" stroke-dasharray="7 6"/>
        <g class="cs-ship" transform="translate(476 62)">
          <image href="/static/port/ship-studio.webp?v=18" x="0" y="0" width="520" height="122"/>
          <image class="cs-ship-car" href="/static/port/cars/${activeSprite}.webp?v=18" x="155" y="20" width="30" height="60" transform="rotate(90 170 50)" opacity="0"/>
        </g>
        <g class="cs-car" transform="translate(294 120)">
          <image href="/static/port/cars/${activeSprite}.webp?v=18" x="-23" y="-46" width="46" height="92"/>
        </g>`;
    }

    setCalcStep(0);
    if (reduce.matches) { setCalcStep(3); return; }

    const carG = stageSvg.querySelector('.cs-car');
    if (country === 'CN') {
      const truckG = stageSvg.querySelector('.cs-truck');
      const truckCar = stageSvg.querySelector('.cs-truck-car');
      const barrier = stageSvg.querySelector('.cs-barrier');
      const driveAnim = carG?.animate([
        { transform: 'translate(294px, 152px)' },
        { transform: 'translate(294px, 74px)' },
      ], { duration: 1100, easing: 'ease-in-out', fill: 'forwards' });
      const afterDrive = () => {
        if (mySeq !== stageAnimSeq) return;
        setCalcStep(1);
        if (carG) carG.style.opacity = '0';
        if (truckCar) truckCar.setAttribute('opacity', '1');
        if (passable && barrier) barrier.animate([{ transform: 'scaleY(1)' }, { transform: 'scaleY(.15)' }], { duration: 400, fill: 'forwards' });
        setTimeout(() => {
          if (mySeq !== stageAnimSeq) return;
          setCalcStep(2);
          const tAnim = truckG?.animate([
            { transform: 'translate(310px, 53px)' },
            { transform: passable ? 'translate(1060px, 53px)' : 'translate(760px, 53px)' },
          ], { duration: 2400, easing: 'cubic-bezier(.4,0,.4,1)', fill: 'forwards' });
          if (tAnim) tAnim.onfinish = () => { if (mySeq === stageAnimSeq) setCalcStep(3); };
          else setCalcStep(3);
        }, 300);
      };
      if (driveAnim) driveAnim.onfinish = afterDrive; else afterDrive();
    } else {
      const shipG = stageSvg.querySelector('.cs-ship');
      const shipCar = stageSvg.querySelector('.cs-ship-car');
      const boardAnim = carG?.animate([
        { transform: 'translate(294px, 120px) rotate(90deg)' },
        { transform: 'translate(496px, 120px) rotate(90deg)' },
      ], { duration: 1300, easing: 'ease-in-out', fill: 'forwards' });
      const afterBoard = () => {
        if (mySeq !== stageAnimSeq) return;
        setCalcStep(1);
        if (carG) carG.style.opacity = '0';
        if (shipCar) shipCar.setAttribute('opacity', '1');
        setTimeout(() => {
          if (mySeq !== stageAnimSeq) return;
          setCalcStep(2);
          const sAnim = shipG?.animate([
            { transform: 'translate(476px, 62px)' },
            { transform: passable ? 'translate(760px, 62px)' : 'translate(540px, 62px)' },
          ], { duration: 2600, easing: 'cubic-bezier(.4,0,.4,1)', fill: 'forwards' });
          if (sAnim) sAnim.onfinish = () => { if (mySeq === stageAnimSeq) setCalcStep(3); };
          else setCalcStep(3);
        }, 350);
      };
      if (boardAnim) boardAnim.onfinish = afterBoard; else afterBoard();
    }
  }

  document.querySelectorAll('[data-cs-country]').forEach(btn => btn.addEventListener('click', () => {
    const c = btn.dataset.csCountry;
    if (form.elements.country) form.elements.country.value = c;
    const curEl = form.elements.currency;
    if (curEl && curEl.value !== 'RUB') curEl.value = c === 'CN' ? 'CNY' : c === 'JP' ? 'JPY' : 'KRW';
    run();
  }));
  document.querySelector('[data-cs-replay]')?.addEventListener('click', () => renderCalcStage(last ? last.r.passable : true));

  async function run() {
    const params = new URLSearchParams(new FormData(form));
    params.set('price', digits(params.get('price')));
    if (!(+params.get('price') > 0)) return;
    const my = ++seq;
    try {
      const res = await fetch('/api/calc?' + params);
      const r = await res.json();
      if (my !== seq) return;
      if (!res.ok) throw new Error(typeof r.detail === 'string' ? r.detail : 'Проверьте параметры');
      last = {params, r};
      verdict.className = 'calc-verdict ' + (r.passable ? 'ok' : 'bad');
      verdict.textContent = (r.passable ? '✓ ' : '✕ ') + r.verdict;
      lines.innerHTML = r.lines.map(l => `<tr><th>${esc(l.title)}${l.note ? `<small>${esc(l.note)}</small>` : ''}</th>
        <td>${l.rub === null ? '—' : (l.note === 'от этой суммы' ? 'от ' : '') + rub(l.rub)}</td></tr>`).join('');
      total.textContent = (r.total_is_from ? 'от ' : '') + rub(r.total_rub);
      const showLink = box.querySelector('a[data-calc-show]');
      if (showLink) {
        const b = Math.ceil(r.total_rub / 250000) * 250000;
        showLink.href = b < 6000000 ? `/cars?budget=${b}` : '/cars';
      }
      const parts = r.lines.filter(l => l.rub > 0), sum = parts.reduce((a, l) => a + l.rub, 0);
      bar.innerHTML = parts.map((l, i) => `<i style="flex:${l.rub} 1 0;background:${SHARE_COLORS[i % SHARE_COLORS.length]}" title="${esc(l.title)}"></i>`).join('');
      legend.innerHTML = parts.map((l, i) => `<li><i style="background:${SHARE_COLORS[i % SHARE_COLORS.length]}"></i>` +
        `<span>${esc(l.title.replace(/ \(.*\)$/, ''))}</span><b>${l.rub >= 1e6 ? mln(l.rub) : rub(l.rub)}</b><small>${Math.max(1, Math.round(l.rub / sum * 100))}\u00a0%</small></li>`).join('');
      renderCalcStage(r.passable);
    } catch (err) {
      if (my === seq) verdict.textContent = err.message;
    }
  }
  form.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 250); });
  // ссылка «Пересчитать самому» со страницы машины приносит её параметры в адресе
  const preset = new URLSearchParams(location.search);
  for (const [k, v] of preset) {
    const el = form.elements[k];
    if (!el || !v) continue;
    if (k === 'price') el.value = spaced(v); else el.value = v;
  }
  run();
  // на телефоне ручные параметры свёрнуты: их заполняет выбор марки и модели
  const more = form.querySelector('[data-calc-more]');
  if (more && !form.closest('.calc-page') && matchMedia('(max-width: 760px)').matches) more.open = false;
  form.addEventListener('submit', e => e.preventDefault());

  // «Получить точный расчёт»: подставляем параметры в комментарий формы подбора
  cta.addEventListener('click', () => {
    if (!last) return;
    const p = last.params, label = s => form.querySelector(`input[name="${s}"]:checked`)?.parentElement.textContent.trim();
    const what = car.el.hidden ? '' : car.title.textContent + ', ';
const comment = `Расчёт из калькулятора: ${what}${label('country')}, ${label('engine')}, ${label('age')}, ` +
        `${p.get('cc')} см³, ${p.get('hp')} л.с., цена ${spaced(p.get('price'))} ${p.get('currency')} — ориентировочно ${total.textContent} с растаможкой.`;
    if (window.RenalLead) {
          window.RenalLead?.open({title: 'Получить точный расчёт', note: `${what}ориентировочно ${total.textContent}. Менеджер пересчитает по вашей машине и городу.`,
        comment});
      } else {  // страница калькулятора: окно «Связаться» из шапки, расчёт уже вписан в вопрос
      const dlg = document.getElementById('contact-dlg'), field = dlg?.querySelector('textarea[name=comment]');
      if (field) field.value = comment;
      dlg?.showModal?.();
    }
  });
  // Марка → модель → год из свежих объявлений: подставляем страну, двигатель, объём и типичную цену за год
  const pickEl = {make: form.querySelector('[data-calc-make]'), model: form.querySelector('[data-calc-model]'),
    year: form.querySelector('[data-calc-year]'), info: form.querySelector('[data-calc-info]')};
  const showBtn = box.querySelector('[data-calc-show]');
  const showText = showBtn?.textContent;
  const carName = (make, model) => model.toLowerCase().startsWith(make.toLowerCase()) ? model : `${make} ${model}`;  // не «Audi Audi A4L»
  const plural = (n, a, b, c) => n % 10 === 1 && n % 100 !== 11 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? b : c;
  const opts = (sel, items, empty) => {
    sel.innerHTML = `<option value="">${empty}</option>` + items.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('');
    sel.disabled = !items.length;
  };
  const setVal = (name, value) => { const el = form.elements[name]; if (el) el.value = name === 'price' ? spaced(value) : value; };
  function showCar(title, sub, sprite) {
    car.el.hidden = !title;
    if (!title) return;
    car.title.textContent = title; car.sub.textContent = sub || '';
    car.img.parentElement.hidden = !sprite;
    if (sprite) car.img.src = sprite;
  }
  const ENGINE = {ice: 'бензин или дизель', hybrid: 'гибрид', ev: 'электро'};
  money.addEventListener('blur', () => { money.value = spaced(money.value); });
  function choose() {
    const mk = catalog.find(m => m.make === pickEl.make.value);
    const md = mk?.models.find(m => m.model === pickEl.model.value);
    chosen = md ? {make: mk.make, model: md.model, ...md} : null;
    if (showBtn) showBtn.textContent = chosen ? `Показать ${carName(chosen.make, chosen.model)} на стоянке` : showText;
    if (!chosen) {
      pickEl.info.textContent = mk ? `${mk.make}: ${mk.count} ${plural(mk.count, 'объявление', 'объявления', 'объявлений')} в ленте — выберите модель.`
        : 'Выберите машину из объявлений — подставим её параметры и цену. Или задайте всё вручную ниже.';
      showCar(null);
      return;
    }
    const y = pickEl.year.value || Object.keys(chosen.years).sort().pop();
    const yr = chosen.years[y];
    const age = new Date().getFullYear() - +y;
    setVal('country', chosen.country); setVal('engine', chosen.engine);
    setVal('age', age < 3 ? 'new' : age <= 5 ? 'mid' : 'old');
    if (chosen.cc) setVal('cc', chosen.cc);
    setVal('price', yr.price); setVal('currency', 'RUB');
    showCar(`${carName(chosen.make, chosen.model)} ${y}`,
      `${chosen.country === 'CN' ? 'из Китая' : 'из Кореи'}${chosen.cc ? ' · ' + (chosen.cc / 1000).toFixed(1).replace('.', ',') + ' л' : ''} · ${ENGINE[chosen.engine] || ''}`,
      chosen.sprite ? `/static/port/cars/${chosen.sprite}.webp?v=18` : null);
    pickEl.info.innerHTML = `<b>${esc(carName(chosen.make, chosen.model))} ${y}</b>: ${yr.n} ${plural(yr.n, 'объявление', 'объявления', 'объявлений')} в ленте, ` +
      `цена машины — типичная за этот год. Мощность в объявлениях не указана — проверьте поле «Мощность». <button type="button" data-calc-reset>Сбросить</button>`;
    run();
  }
  pickEl.make.addEventListener('change', () => {
    const mk = catalog.find(m => m.make === pickEl.make.value);
    opts(pickEl.model, mk ? mk.models.map(m => [m.model, `${m.model} (${m.count})`]) : [], mk ? 'Выберите модель' : 'Модель');
    opts(pickEl.year, [], '—');
    choose();
  });
  pickEl.model.addEventListener('change', () => {
    const md = catalog.find(m => m.make === pickEl.make.value)?.models.find(m => m.model === pickEl.model.value);
    opts(pickEl.year, md ? Object.entries(md.years).sort((a, b) => b[0] - a[0]).map(([y, v]) => [y, `${y} (${v.n})`]) : [], md ? 'Любой' : '—');
    choose();
  });
  pickEl.year.addEventListener('change', choose);
  pickEl.info.addEventListener('click', e => { if (e.target.closest('[data-calc-reset]')) resetPick(); });
  function resetPick() {
    pickEl.make.value = '';
    pickEl.make.dispatchEvent(new Event('change'));
  }
  fetch('/api/port/models').then(r => r.json()).then(data => {
    catalog = data.makes || [];
    opts(pickEl.make, catalog.map(m => [m.make, `${m.make} (${m.count})`]), 'Все марки');
    // message match: ?model=k5 из рекламы — сразу эта модель
    let match = null;
    try { match = JSON.parse(document.getElementById('port-data')?.textContent || '{}').match; } catch (_) { /* без сцены */ }
    if (match) {
      const low = match.toLowerCase();
      for (const mk of catalog) {
        const md = mk.models.find(m => carName(mk.make, m.model).toLowerCase() === low || m.model.toLowerCase() === low);
        if (md) { pickEl.make.value = mk.make; pickEl.make.dispatchEvent(new Event('change'));
          pickEl.model.value = md.model; pickEl.model.dispatchEvent(new Event('change')); break; }
      }
    }
  }).catch(() => { pickEl.info.textContent = 'Задайте параметры машины вручную.'; });

  // «Показать машины в этом бюджете»: пульт терминала получает бюджет (или выбранную модель), терминал переезжает на нужную стоянку
  showBtn?.addEventListener('click', () => {
    const pf = document.querySelector('form[data-port-filter]');
    if (!pf || !last) return;
    const sel = pf.elements.budget, sum = last.r.total_rub;
    if (chosen) {
      sel.value = '';
      if (pf.elements.q) pf.elements.q.value = carName(chosen.make, chosen.model);
    } else {
      const opt = [...sel.options].find(o => o.value && +o.value >= sum);
      sel.value = opt ? opt.value : '';
    }
    pf.elements.country.value = last.params.get('country') || '';
    pf.dispatchEvent(new Event('input', {bubbles: true}));
    document.getElementById('terminal')?.scrollIntoView({behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center'});
  });

  // Терминал передаёт сюда машину: калькулятор заполняется её параметрами
  window.RenalCalc = {
    fill(c, title, sprite) {
      if (pickEl.make.value) { pickEl.make.value = ''; opts(pickEl.model, [], 'Модель'); opts(pickEl.year, [], '—'); chosen = null;
        if (showBtn) showBtn.textContent = showText; }
      const set = (name, value) => {
        const el = form.elements[name];
        if (el instanceof RadioNodeList) el.value = value; else if (el) el.value = value;
      };
      set('country', c.country); set('engine', c.engine); set('age', c.age);
      set('cc', c.cc); set('price', spaced(c.price)); set('currency', 'RUB');
      showCar(title, `${c.country === 'CN' ? 'из Китая' : 'из Кореи'} · со стоянки`, sprite);
      pickEl.info.innerHTML = `<b>${esc(title)}</b> со стоянки: параметры подставлены. Мощность в объявлении не указана — проверьте поле «Мощность».`;
      if (more) more.open = true;
      form.elements.hp.classList.add('attn');
      setTimeout(() => form.elements.hp.classList.remove('attn'), 2400);
      run();
      document.getElementById('calc').scrollIntoView({behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
    },
  };
})();
