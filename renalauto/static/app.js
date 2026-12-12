(() => {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

  // --- цели Метрики: переход в MAX с любой страницы ------------------------------
  document.addEventListener('click', e => {
    const a = e.target.closest('a[href*="max.ru/"]');
    if (a && window.ym && window.YM_ID) window.ym(window.YM_ID, 'reachGoal', 'max');
  });

  // --- «проверить в реестре ФНС»: у egrul.nalog.ru нет ссылки на карточку, поэтому ИНН копируем в буфер --------
  document.addEventListener('click', e => {
    const a = e.target.closest('[data-copy]');
    if (!a) return;
    navigator.clipboard?.writeText(a.dataset.copy).catch(() => {});
    const note = document.createElement('div');
    note.className = 'copy-note'; note.textContent = a.dataset.copyNote || 'Скопировано';
    document.body.appendChild(note);
    setTimeout(() => note.remove(), 3500);
  });

  // --- окно «Связаться»: открывается из шапки на любой странице ----------------------
  const contactDlg = document.getElementById('contact-dlg');
  if (contactDlg && contactDlg.showModal) {
    document.addEventListener('click', e => {
      if (e.target.closest('[data-contact-open]')) { contactDlg.showModal(); return; }
      if (!contactDlg.open) return;
      // закрываем по крестику, по клику мимо окна и по переходу к разделу сайта
      if (e.target === contactDlg || e.target.closest('#contact-dlg [data-close], #contact-dlg .cdlg-nav a')) contactDlg.close();
    });
  }

  // --- заявки --------------------------------------------------------------
  document.querySelectorAll('form[data-lead]').forEach(form => {
    form.noValidate = true;  // показываем понятные встроенные сообщения в .form-msg вместо браузерных тултипов
    // «Куда прислать расчёт: Почта» — показать поле для адреса
    form.addEventListener('change', e => {
      if (e.target.name !== 'contact_via') return;
      const box = form.querySelector('[data-via-email]');
      if (!box) return;
      const on = e.target.value === 'почта';
      box.hidden = !on;
      box.querySelector('input').required = on;
      if (on) box.querySelector('input').focus();
    });
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const msg = form.querySelector('.form-msg');
      msg.innerHTML = '';
      form.querySelectorAll('.field-invalid').forEach(el => el.classList.remove('field-invalid'));
      const nameEl = form.elements.name;
      const phoneEl = form.elements.phone;
      const tgEl = form.elements.telegram;
      const consentEl = form.elements.consent;
      if (nameEl && !nameEl.value.trim()) {
        nameEl.classList.add('field-invalid');
        msg.innerHTML = '<p class="error">Укажите, как к вам обращаться.</p>';
        nameEl.focus();
        return;
      }
      const rawPhone = (phoneEl?.value || '').trim();
      const rawTg = (tgEl?.value || '').trim();
      if (!rawPhone && !rawTg) {
        (phoneEl || tgEl)?.classList.add('field-invalid');
        msg.innerHTML = '<p class="error">Укажите телефон или ник в Telegram / MAX, чтобы менеджер мог ответить.</p>';
        (phoneEl || tgEl)?.focus();
        return;
      }
      if (consentEl && !consentEl.checked) {
        consentEl.classList.add('field-invalid');
        msg.innerHTML = '<p class="error">Отметьте согласие на обработку персональных данных.</p>';
        consentEl.focus();
        return;
      }
      const data = Object.fromEntries(new FormData(form).entries());
      for (const k of Object.keys(data)) if (data[k] === '') delete data[k];
      delete data.consent;  // галочка обязательна в форме, на сервер не уходит
      if (data.phone && (data.phone.startsWith('@') || /[a-zA-Zа-яА-ЯёЁ]/.test(data.phone))) {
        if (!data.telegram) data.telegram = data.phone;
        delete data.phone;
      }
      if (data.contact_via) {  // как удобнее ответить — менеджер видит в комментарии
        const via = data.contact_via === 'почта' && data.email ? `почта ${data.email}` : data.contact_via;
        data.comment = `Ответить: ${via}` + (data.comment ? `. ${data.comment}` : '');
        delete data.contact_via;
      }
      delete data.email;
      if (!data.phone && !data.telegram) {
        msg.innerHTML = '<p class="error">Укажите телефон или ник в Telegram / MAX, чтобы менеджер мог ответить.</p>';
        return;
      }
      if (data.budget_rub) data.budget_rub = parseInt(data.budget_rub, 10);
      data.page = location.pathname;
      const btn = form.querySelector('button[type=submit]');
      const maxUrl = document.querySelector('a[href*="max.ru/"]')?.href;  // после заявки — мягко в канал
      btn.disabled = true;
      try {
        const res = await fetch('/api/leads', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(data)});
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.detail && typeof body.detail === 'string' ? body.detail : 'Не удалось отправить');
        form.innerHTML = '<div class="thanks"><span class="thanks-ico" aria-hidden="true">✓</span><b>Заявка принята</b>' +
          `<span>${data.kind === 'callback' ? 'Менеджер свяжется с вами в ближайшее время.' : 'Менеджер посчитает стоимость и свяжется с вами в ближайшее время.'}</span>` +
          (maxUrl ? `<a class="thanks-max" href="${esc(maxUrl)}" target="_blank" rel="noopener">Пока ждёте — выдачи и подборки в канале MAX →</a>` : '') + '</div>';
        form.dispatchEvent(new CustomEvent('lead:sent', {bubbles: true}));
        if (window.ym && window.YM_ID) window.ym(window.YM_ID, 'reachGoal', 'lead');
      } catch (err) {
        msg.innerHTML = `<p class="error">${esc(err.message)}. Попробуйте ещё раз.</p>`;
        btn.disabled = false;
      }
    });
  });

  // --- пришли с лендинга «вылетом» машины: фото на странице машины проявляется
  try {
    if (sessionStorage.getItem('car-fly')) {
      sessionStorage.removeItem('car-fly');
      document.documentElement.classList.add('from-fly');
    }
  } catch (err) { /* приватный режим */ }

  // --- переключатель «Стоянка / Список»: выбранные фильтры переезжают вместе с человеком ---
  const VIEW_KEYS = ['budget', 'country', 'year_from', 'make', 'model', 'q'];
  document.querySelectorAll('[data-view-link]').forEach(a => a.addEventListener('click', () => {
    const now = new URLSearchParams(location.search), qs = new URLSearchParams();
    for (const k of VIEW_KEYS) if (now.get(k)) qs.set(k, now.get(k));
    a.href = a.dataset.viewLink + (qs.toString() ? '?' + qs : '') + (a.dataset.viewHash || '');
  }));

  // --- фильтр каталога: те же поля, что на стоянке; выбор сразу применяется ---
  const cat = document.querySelector('form[data-cat-filter]');
  if (cat) {
    const range = cat.querySelector('[data-pf-budget]'), out = cat.querySelector('[data-pf-budget-out]');
    const go = () => { clearTimeout(go.t); go.t = setTimeout(() => cat.requestSubmit ? cat.requestSubmit() : cat.submit(), 450); };
    range.addEventListener('input', () => {
      const any = +range.value >= +range.max;
      cat.elements.budget.value = any ? '' : range.value;
      out.textContent = any ? 'любой' : `до ${(range.value / 1e6).toLocaleString('ru-RU', {maximumFractionDigits: 2})} млн ₽`;
      range.style.setProperty('--fill', `${(range.value - range.min) / (range.max - range.min) * 100}%`);
      cat.querySelectorAll('[data-pf-quick]').forEach(b => b.classList.toggle('on', +b.dataset.pfQuick === +range.value));
    });
    range.addEventListener('change', go);
    cat.querySelectorAll('[data-pf-quick]').forEach(b => b.addEventListener('click', () => {
      range.value = b.dataset.pfQuick;
      range.dispatchEvent(new Event('input'));
      go();
    }));
    cat.querySelectorAll('select').forEach(sel => sel.addEventListener('change', () => {
      if (sel.name === 'make') cat.elements.model.value = '';  // модели у каждой марки свои
      go();
    }));
    cat.addEventListener('submit', () => {  // пустые поля в адрес не попадают — ссылка остаётся короткой
      for (const el of cat.elements) if (el.name && (el.value === '' || (el.name === 'sort' && el.value === 'new'))) el.disabled = true;
      cat.classList.add('busy');
    });
    cat.querySelector('[data-pf-toggle]')?.addEventListener('click', e => {
      e.currentTarget.setAttribute('aria-expanded', String(cat.classList.toggle('open')));
    });
  }

  // --- галерея -------------------------------------------------------------
  const main = document.getElementById('main-photo');
  document.querySelectorAll('[data-photo]').forEach(btn => btn.addEventListener('click', () => {
    main.src = btn.dataset.photo;
    document.querySelectorAll('[data-photo]').forEach(b => b.classList.toggle('on', b === btn));
  }));

  // --- проверка VIN --------------------------------------------------------
  const labels = {ok: 'Явных проблем не найдено', warning: 'Есть замечания', danger: 'Есть серьёзные проблемы'};
  function renderReport(r) {
    const d = r.decoded;
    const items = r.checks.map(c => `<div class="item ${c.severity}">${esc(c.detail)}</div>`).join('');
    const h = r.history;
    const hist = h ? `<h3>История (${esc(h.source)})</h3>
      <div class="item ${h.flags && h.flags.length ? 'danger' : 'info'}">ДТП: по своей вине ${h.accidents_own}, по чужой ${h.accidents_other} ·
      смен владельца ${h.owner_changes}${h.accident_cost_own_krw ? ' · выплаты ' + h.accident_cost_own_krw.toLocaleString('ru-RU') + ' ₩' : ''}</div>` : '';
    const nhtsa = r.external && r.external.nhtsa && Object.keys(r.external.nhtsa).length
      ? `<div class="item info">NHTSA: ${esc(Object.entries(r.external.nhtsa).filter(([k]) => !k.startsWith('Error')).map(([k, v]) => k + ': ' + v).join(', '))}</div>` : '';
    const seen = r.listings && r.listings.length
      ? `<div class="item info">В нашей базе объявлений: ${r.listings.length}</div>` : '';
    return `<p class="verdict ${r.verdict === 'danger' ? 'bad' : r.verdict === 'warning' ? 'warn' : 'ok'}">${labels[r.verdict]}</p>
      <p><code>${esc(r.vin)}</code> · ${esc(d.country || 'страна не определена')} · ${esc(d.manufacturer || 'производитель не определён')}
      ${d.model_year ? ' · модельный год ' + d.model_year : ''}</p>${items}${hist}${nhtsa}${seen}`;
  }
  async function showReport(url) {
    const box = document.getElementById('report');
    box.innerHTML = '<p class="muted">Проверяем…</p>';
    try {
      const res = await fetch(url);
      const body = await res.json();
      box.innerHTML = res.ok ? renderReport(body) : `<p class="error">${esc(body.detail)}</p>`;
    } catch (err) {
      box.innerHTML = '<p class="error">Не удалось выполнить проверку. Попробуйте позже.</p>';
    }
  }
  document.querySelectorAll('[data-vin-report]').forEach(b => b.addEventListener('click', () => showReport(b.dataset.vinReport)));
  document.querySelectorAll('form[data-vin-form]').forEach(f => f.addEventListener('submit', e => {
    e.preventDefault();
    const q = new FormData(f).get('vin').trim().replace(/\s+/g, '');
    if (q) location.href = '/vin/' + encodeURIComponent(q);
  }));

  // --- живая лента -----------------------------------------------------------
  const grid = document.getElementById('grid');
  if (grid && window.EventSource && grid.dataset.stream !== undefined) {
    const dot = document.getElementById('live-dot'), text = document.getElementById('live-text');
    const es = new EventSource('/api/stream?' + (grid.dataset.stream || ''));
    let added = 0;
    es.onopen = () => { dot.classList.add('on'); text.textContent = 'Новые объявления появляются здесь автоматически'; };
    es.onerror = () => { dot.classList.remove('on'); text.textContent = 'Переподключаемся…'; };
    es.addEventListener('new', async e => {
      const ev = JSON.parse(e.data);
      const l = ev.listing;
      if (grid.querySelector(`[data-key="${CSS.escape(l.source + ':' + l.external_id)}"]`)) return;
      const res = await fetch(`/partials/card/${encodeURIComponent(l.source)}/${encodeURIComponent(l.external_id)}${location.search}`);
      if (res.status !== 200) return;
      const tpl = document.createElement('template');
      tpl.innerHTML = (await res.text()).trim();
      if (tpl.content.firstElementChild) {
        grid.prepend(tpl.content.firstElementChild);
        added += 1;
        text.textContent = `Новых объявлений с момента открытия: ${added}`;
      }
    });
  }
})();


// «Скопировать ИНН» и другие кнопки копирования
document.addEventListener('click', e => {
  const b = e.target.closest('[data-copy]');
  if (!b) return;
  const done = () => { const t = b.textContent; b.textContent = 'Скопировано'; b.classList.add('done'); setTimeout(() => { b.textContent = t; b.classList.remove('done'); }, 1800); };
  navigator.clipboard?.writeText(b.dataset.copy).then(done, () => { window.prompt('Скопируйте:', b.dataset.copy); });
});
