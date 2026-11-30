// Cambridge+ — statyczny panel. Czyta gotowy data.json (publikowany przez GitHub Actions).
const $app = document.getElementById('app');
let DB = null;

// ---------- narzędzia ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseISO = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const monday = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
const toMin = (t) => { if (!t) return 0; const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const nowMin = () => { const n = new Date(); return n.getHours() * 60 + n.getMinutes(); };
const DAYS = ['Pon', 'Wt', 'Śr', 'Czw', 'Pt', 'Sob', 'Nd'];
const DAYS_LONG = ['Poniedziałek', 'Wtorek', 'Środa', 'Czwartek', 'Piątek', 'Sobota', 'Niedziela'];
const MONTHS = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];
const fmtDate = (d) => `${d.getDate()} ${MONTHS[d.getMonth()]}`;
const fmtDur = (min) => (min >= 60 ? `${Math.floor(min / 60)} h ${min % 60 ? (min % 60) + ' min' : ''}` : `${min} min`).trim();
const plural = (n, a, b, c) => (n === 1 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? b : c);
const ago = (ts) => {
  if (!ts) return 'nieznany czas';
  const s = Math.round(Date.now() / 1000 - ts);
  if (s < 90) return 'przed chwilą';
  if (s < 3600) return `${Math.round(s / 60)} min temu`;
  if (s < 86400) return `${Math.round(s / 3600)} h temu`;
  return `${Math.round(s / 86400)} dni temu`;
};
const PALETTE = ['#3b5bfd', '#7c4dff', '#e5489b', '#f08c00', '#10a37f', '#0891b2', '#e5484d', '#8b5cf6', '#0284c7', '#65a30d', '#d97706', '#db2777'];
const colorFor = (s) => { let h = 0; for (const c of String(s)) h = (h * 31 + c.codePointAt(0)) >>> 0; return PALETTE[h % PALETTE.length]; };
const store = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem('cb_' + k)) ?? d; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem('cb_' + k, JSON.stringify(v)); } catch {} },
  del: (k) => { try { localStorage.removeItem('cb_' + k); } catch {} },
};
function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2600);
}
const weekKeys = (wk) => Object.keys(wk || {}).sort();
const clampWeek = (wk, want) => {
  const ks = weekKeys(wk); if (!ks.length) return null;
  if (wk[want]) return want;
  return ks.reduce((best, k) => (Math.abs(parseISO(k) - parseISO(want)) < Math.abs(parseISO(best) - parseISO(want)) ? k : best), ks[0]);
};

const I = {
  today: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
  week: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4.5" width="18" height="16" rx="3"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  door: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 21h16M6 21V4.5A1.5 1.5 0 0 1 7.5 3h9A1.5 1.5 0 0 1 18 4.5V21"/><circle cx="14.5" cy="12" r=".9" fill="currentColor"/></svg>',
  book: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5"/></svg>',
  bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/></svg>',
  gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  left: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>',
  right: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>',
  pin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="9" r="2.5"/></svg>',
  user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>',
  clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  refresh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.6-6.4L21 8"/><path d="M21 3v5h-5"/></svg>',
  star: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="m12 2.8 2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.6l-5.8 3.1 1.1-6.5L2.6 9.6l6.5-.9z"/></svg>',
  starO: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="m12 2.8 2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.6l-5.8 3.1 1.1-6.5L2.6 9.6l6.5-.9z"/></svg>',
  x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  chev: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="m6 9 6 6 6-6"/></svg>',
};

// ---------- routing ----------
const ROUTES = [
  ['dzis', 'Dziś', I.today], ['tydzien', 'Tydzień', I.week], ['kierunki', 'Kierunki', I.search],
  ['sale', 'Sale', I.door], ['indeks', 'Indeks', I.book], ['zmiany', 'Zmiany', I.bell], ['ustawienia', 'Ustawienia', I.gear],
];
const MOBILE_TABS = ['dzis', 'tydzien', 'kierunki', 'sale', 'indeks'];
function currentRoute() {
  const h = location.hash.replace(/^#\/?/, '');
  const [name, qs] = h.split('?');
  return { name: name || 'dzis', params: Object.fromEntries(new URLSearchParams(qs || '')) };
}
const go = (name, params) => { location.hash = '#/' + name + (params ? '?' + new URLSearchParams(params) : ''); };

function shell() {
  const r = currentRoute().name;
  const nav = ([k, label, icon]) => `<button class="${k === r || (k === 'kierunki' && r === 'plan') || (k === 'sale' && r === 'sala') ? 'on' : ''}" data-go="${k}">${icon}<span>${label}</span></button>`;
  return `<div class="shell">
    <header class="topbar glass">
      <div class="brand"><span class="brand-mark"></span>Cambridge<small>+</small></div>
      <nav class="nav">${ROUTES.map(nav).join('')}</nav>
      <div class="mobile-tools"><button data-go="zmiany" aria-label="Zmiany">${I.bell}</button><button data-go="ustawienia" aria-label="Ustawienia">${I.gear}</button></div>
      <button class="status" data-go="ustawienia" title="Dane z Cambridge">${I.clock}<span class="hide-sm">${esc(ago(DB && DB.generated))}</span></button>
    </header>
    <main id="view"></main>
    <div class="foot">Dane z systemu Cambridge WSF · zaktualizowano ${esc(ago(DB && DB.generated))}</div>
  </div>
  <nav class="tabbar glass">${ROUTES.filter(([k]) => MOBILE_TABS.includes(k)).map(nav).join('')}</nav>`;
}

document.addEventListener('click', (e) => {
  const g = e.target.closest('[data-go]');
  if (g) { e.preventDefault(); go(g.dataset.go); }
});

function route() {
  document.querySelectorAll('.scrim').forEach((s) => s.remove());
  const r = currentRoute();
  if (!document.querySelector('.shell')) $app.innerHTML = shell();
  else document.querySelectorAll('.nav button, .tabbar button').forEach((b) => {
    const k = b.dataset.go;
    b.classList.toggle('on', k === r.name || (k === 'kierunki' && r.name === 'plan') || (k === 'sale' && r.name === 'sala'));
  });
  const view = document.getElementById('view');
  view.className = 'view'; void view.offsetWidth; view.className = 'view';
  clearInterval(route.tick);
  window.scrollTo({ top: 0 });
  const fn = { dzis: viewToday, tydzien: viewWeek, kierunki: viewPrograms, plan: viewPlan, sale: viewRooms, sala: viewRoom, indeks: viewIndex, zmiany: viewChanges, ustawienia: viewSettings }[r.name] || viewToday;
  fn(view, r.params);
}

const evChips = (e) => `<span class="chip strong">${I.clock}${e.start}–${e.end}</span>${e.room ? `<span class="chip strong">${I.pin}Sala ${esc(e.room)}</span>` : ''}${e.teacher ? `<span class="chip">${I.user}${esc(e.teacher)}</span>` : ''}`;
function tlItem(e, nm) {
  const isToday = e.date === iso(new Date());
  const cls = isToday && toMin(e.end) <= nm ? 'past' : isToday && toMin(e.start) <= nm && toMin(e.end) > nm ? 'current' : '';
  return `<div class="tl-item ${cls}" style="--c:${colorFor(e.subject)}" data-ev='${esc(JSON.stringify(e))}'>
    <div class="tl-time"><span>${e.start}</span><span>${e.end}</span></div>
    <div class="tl-body"><h3>${esc(e.subject)}</h3><div class="sub">${e.room ? `<span>Sala ${esc(e.room)}</span>` : ''}${e.teacher ? `<span>${esc(e.teacher)}</span>` : ''}</div></div></div>`;
}
const greeting = () => { const h = new Date().getHours(); return h < 5 ? 'Dobranoc' : h < 12 ? 'Dzień dobry' : h < 18 ? 'Cześć' : 'Dobry wieczór'; };
const emptyCard = (emoji, title, sub) => `<div class="glass card empty"><div class="big">${emoji}</div><h2>${esc(title)}</h2>${sub ? `<p class="muted">${esc(sub)}</p>` : ''}</div>`;

// ---------- Dziś ----------
function viewToday(v) {
  const wk = (DB.myPlan && DB.myPlan.weeks) || {};
  if (!weekKeys(wk).length) { v.innerHTML = emptyCard('🗓', 'Brak planu', 'Dane jeszcze się nie pobrały. Zajrzyj za chwilę.'); return; }
  const render = () => {
    const today = new Date(), todayISO = iso(today), nm = nowMin();
    const wkKey = clampWeek(wk, iso(monday(today)));
    const events = (wk[wkKey] || {}).events || [];
    // zbuduj listę nadchodzących z wszystkich pobranych tygodni
    const all = weekKeys(wk).flatMap((k) => wk[k].events).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
    const todays = all.filter((e) => e.date === todayISO);
    const cur = todays.find((e) => toMin(e.start) <= nm && toMin(e.end) > nm);
    const next = all.find((e) => e.date > todayISO || (e.date === todayISO && toMin(e.start) > nm));
    let hero;
    if (cur) {
      const pct = ((nm - toMin(cur.start)) / (toMin(cur.end) - toMin(cur.start))) * 100;
      hero = `<div class="now-label"><span class="live"></span>Trwa teraz</div><div class="subject">${esc(cur.subject)}</div>
        <div class="meta">${evChips(cur)}</div>
        <div class="progress"><div class="bar"><i style="width:${pct.toFixed(1)}%"></i></div>
        <div class="row"><span>${cur.start}</span><span>zostało ${fmtDur(toMin(cur.end) - nm)}</span><span>${cur.end}</span></div></div>`;
    } else if (next) {
      const isToday = next.date === todayISO, d = parseISO(next.date);
      hero = `<div class="now-label" style="color:var(--ink-2)">${isToday ? 'Następne zajęcia' : 'Najbliższe zajęcia'}</div>
        <div class="subject">${esc(next.subject)}</div><div class="meta">${evChips(next)}</div>
        <div class="progress"><div class="eyebrow">${isToday ? 'zaczyna się za' : esc(DAYS_LONG[(d.getDay() + 6) % 7]) + ', ' + fmtDate(d)}</div>
        <div class="countdown">${isToday ? fmtDur(toMin(next.start) - nm) : next.start}</div></div>`;
    } else hero = `<div class="empty" style="margin:auto"><div class="big">🌿</div><h2>Wolne</h2><p class="muted">W pobranym planie nie ma więcej zajęć.</p></div>`;
    const list = todays.length ? `<div class="timeline">${todays.map((e) => tlItem(e, nm)).join('')}</div>` : `<div class="empty"><div class="big">☕️</div>Dziś bez zajęć</div>`;
    const weekMin = events.reduce((a, e) => a + toMin(e.end) - toMin(e.start), 0);
    const avg = DB.index && DB.index.info ? DB.index.info.average : null;
    v.innerHTML = `<div class="head"><div><div class="eyebrow">${esc(DAYS_LONG[(today.getDay() + 6) % 7])}, ${fmtDate(today)}</div><h1>${greeting()}</h1>
        <p>${todays.length ? `Dziś ${todays.length} ${plural(todays.length, 'zajęcia', 'zajęcia', 'zajęć')}.` : 'Dziś nie masz zajęć.'}</p></div>
        <button class="btn" data-go="tydzien">${I.week}Cały tydzień</button></div>
      <div class="grid g-2">
        <section class="glass hero">${hero}</section>
        <section class="glass card"><div class="section-title"><h2>Plan na dziś</h2><span class="faint hide-sm">${esc((DB.myPlan && DB.myPlan.title) || '')}</span></div>${list}</section>
      </div>
      <div class="grid g-3" style="margin-top:18px">
        <div class="glass stat"><div class="v">${events.length}</div><div class="l">zajęć w tym tygodniu</div></div>
        <div class="glass stat"><div class="v">${Math.round(weekMin / 60)} h</div><div class="l">w sali w tym tygodniu</div></div>
        <div class="glass stat"><div class="v">${esc(avg || '—')}</div><div class="l">średnia ocen</div></div>
      </div>`;
  };
  render();
  route.tick = setInterval(render, 30000);
}

// ---------- widok tygodnia ----------
function weekView(data, { showPlan = false } = {}) {
  const evs = data.events || [];
  if (!evs.length) return { html: '<div class="glass card empty"><div class="big">🌤</div><h2>Brak zajęć w tym tygodniu</h2><p class="muted">Dla tego tygodnia plan jest pusty. Sprawdź inny tydzień strzałkami powyżej.</p></div>', bind() {} };
  let cols = 5;
  if (evs.some((e) => e.day === 6)) cols = 7; else if (evs.some((e) => e.day === 5)) cols = 6;
  const startH = Math.min(8, ...evs.map((e) => Math.floor(toMin(e.start) / 60)));
  const endH = Math.max(18, ...evs.map((e) => Math.ceil(toMin(e.end) / 60)));
  const H = 64, px = (m) => ((m - startH * 60) / 60) * H, total = (endH - startH) * H;
  const todayISO = iso(new Date());
  const days = data.days || [];
  const heads = days.slice(0, cols).map((d) => { const dt = parseISO(d.date); return `<div class="wk-head ${d.date === todayISO ? 'today' : ''}"><div class="d">${DAYS[(dt.getDay() + 6) % 7]}</div><div class="n">${dt.getDate()}</div></div>`; }).join('');
  const hours = Array.from({ length: endH - startH + 1 }, (_, i) => `<span style="top:${i * H}px">${pad(startH + i)}:00</span>`).join('');
  const lines = Array.from({ length: endH - startH }, (_, i) => `<div class="hl" style="top:${i * H}px"></div>`).join('');
  const colsHtml = days.slice(0, cols).map((d, di) => {
    const dayEvs = evs.filter((e) => e.day === di).map((e) => ({ ...e, s: toMin(e.start), en: toMin(e.end) }));
    dayEvs.sort((a, b) => a.s - b.s || b.en - a.en);
    const groups = []; let g = null;
    for (const e of dayEvs) { if (!g || e.s >= g.end) { g = { items: [], end: e.en }; groups.push(g); } g.items.push(e); g.end = Math.max(g.end, e.en); }
    for (const gr of groups) { const lanes = []; for (const e of gr.items) { let l = lanes.findIndex((end) => end <= e.s); if (l < 0) { l = lanes.length; lanes.push(0); } lanes[l] = e.en; e.lane = l; } gr.items.forEach((e) => (e.lanes = lanes.length)); }
    const blocks = dayEvs.map((e) => {
      const h = Math.max(22, px(e.en) - px(e.s) - 3), w = 100 / e.lanes;
      return `<div class="ev ${h < 48 ? 'short' : ''}" style="--c:${colorFor(e.subject)};top:${px(e.s) + 1}px;height:${h}px;left:calc(${e.lane * w}% + 3px);width:calc(${w}% - 6px)" data-ev='${esc(JSON.stringify(e))}'>
        <b>${esc(e.subject)}</b><small>${e.start}–${e.end}${e.room ? ' · ' + esc(e.room) : ''}</small>${h > 74 ? `<small>${esc(showPlan && e.plan ? e.plan : e.teacher || '')}</small>` : ''}</div>`;
    }).join('');
    const now = d.date === todayISO && nowMin() >= startH * 60 && nowMin() <= endH * 60 ? `<div class="nowline" style="top:${px(nowMin())}px"></div>` : '';
    return `<div class="wk-col ${d.date === todayISO ? 'today' : ''}" style="height:${total}px">${lines}${blocks}${now}</div>`;
  }).join('');
  const agendaDays = days.slice(0, Math.max(cols, 5));
  let pick = Math.max(0, agendaDays.findIndex((d) => d.date === todayISO));
  if (!agendaDays[pick] || !evs.some((e) => e.day === pick)) { const f = agendaDays.findIndex((d, i) => evs.some((e) => e.day === i)); if (f >= 0) pick = f; }
  const strip = agendaDays.map((d, i) => { const dt = parseISO(d.date); return `<button class="${i === pick ? 'on' : ''} ${evs.some((e) => e.day === i) ? 'has' : ''}" data-day="${i}"><span class="d">${DAYS[(dt.getDay() + 6) % 7]}</span><span class="n">${dt.getDate()}</span><span class="pip"></span></button>`; }).join('');
  const agenda = (i) => { const l = evs.filter((e) => e.day === i); return l.length ? `<div class="timeline">${l.map((e) => tlItem(e, nowMin())).join('')}</div>` : '<div class="empty"><div class="big">🌤</div>Brak zajęć tego dnia</div>'; };
  return {
    html: `<div class="days-strip">${strip}</div><div class="glass agenda">${agenda(pick)}</div>
      <div class="glass week"><div class="week-grid" style="--cols:${cols}"><div></div>${heads}<div class="wk-hours" style="height:${total}px">${hours}</div>${colsHtml}</div></div>`,
    bind(root) { root.querySelectorAll('.days-strip button').forEach((b) => b.addEventListener('click', () => { root.querySelectorAll('.days-strip button').forEach((x) => x.classList.toggle('on', x === b)); root.querySelector('.agenda').innerHTML = agenda(+b.dataset.day); })); },
  };
}

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-ev]'); if (!el) return;
  const ev = JSON.parse(el.dataset.ev); const d = ev.date ? parseISO(ev.date) : null;
  sheet(`<div class="eyebrow" style="color:${colorFor(ev.subject)}">${d ? esc(DAYS_LONG[(d.getDay() + 6) % 7]) + ', ' + fmtDate(d) : ''}</div>
    <h2 style="font-size:26px;letter-spacing:-.03em;margin-top:6px">${esc(ev.subject)}</h2>
    <dl class="detail-list"><dt>Godziny</dt><dd>${ev.start}–${ev.end} · ${fmtDur(toMin(ev.end) - toMin(ev.start))}</dd>
    ${ev.room ? `<dt>Sala</dt><dd>${esc(ev.room)}</dd>` : ''}${ev.teacher ? `<dt>Prowadzący</dt><dd>${esc(ev.teacher)}</dd>` : ''}
    ${ev.plan ? `<dt>Plan</dt><dd>${esc(ev.plan)}</dd>` : ''}${(ev.extra || []).length ? `<dt>Uwagi</dt><dd>${esc(ev.extra.join(' · '))}</dd>` : ''}</dl>`);
});
function sheet(html) {
  const s = document.createElement('div'); s.className = 'scrim';
  s.innerHTML = `<div class="sheet glass" role="dialog"><button class="btn icon ghost close" aria-label="Zamknij">${I.x}</button>${html}</div>`;
  const close = () => { s.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => e.key === 'Escape' && close();
  s.addEventListener('click', (e) => { if (e.target === s || e.target.closest('.close')) close(); });
  document.addEventListener('keydown', onKey); document.body.appendChild(s); return { el: s, close };
}

function weekNav(weeksObj, week, title, sub, onWeek) {
  const ks = weekKeys(weeksObj), m = parseISO(week);
  const i = ks.indexOf(week);
  const prev = i > 0 ? ks[i - 1] : null, next = i >= 0 && i < ks.length - 1 ? ks[i + 1] : null;
  const isThis = iso(monday(new Date())) === week;
  setTimeout(() => {
    const p = document.querySelector('[data-wk="prev"]'), n = document.querySelector('[data-wk="next"]'), t = document.querySelector('[data-wk="this"]');
    if (p) p.onclick = () => prev && onWeek(prev);
    if (n) n.onclick = () => next && onWeek(next);
    if (t) t.onclick = () => { const tw = clampWeek(weeksObj, iso(monday(new Date()))); onWeek(tw); };
  }, 0);
  return `<div class="head"><div><div class="eyebrow">${esc(sub || '')}</div><h1>${esc(title)}</h1></div>
    <div class="weekbar"><div class="seg"><button data-wk="prev" ${prev ? '' : 'disabled'} aria-label="Poprzedni">${I.left.replace('<svg', '<svg width="16" height="16"')}</button>
    <button data-wk="this" class="${isThis ? 'on' : ''}">Ten tydzień</button>
    <button data-wk="next" ${next ? '' : 'disabled'} aria-label="Następny">${I.right.replace('<svg', '<svg width="16" height="16"')}</button></div>
    <span class="range">${fmtDate(m)} – ${fmtDate(addDays(m, 6))}</span></div></div>`;
}
document.addEventListener('keydown', (e) => {
  if (e.target.closest('input,select,textarea') || document.querySelector('.scrim')) return;
  if (e.key === 'ArrowLeft') document.querySelector('[data-wk="prev"]')?.click();
  if (e.key === 'ArrowRight') document.querySelector('[data-wk="next"]')?.click();
});

// ---------- Tydzień ----------
function viewWeek(v, p) {
  const wk = (DB.myPlan && DB.myPlan.weeks) || {};
  if (!weekKeys(wk).length) { v.innerHTML = emptyCard('🗓', 'Brak planu'); return; }
  const week = p.week && wk[p.week] ? p.week : clampWeek(wk, iso(monday(new Date())));
  const data = wk[week];
  const wv = weekView(data);
  v.innerHTML = weekNav(wk, week, 'Mój tydzień', (DB.myPlan && DB.myPlan.title) || 'Plan zajęć', (w) => go('tydzien', { week: w })) + wv.html;
  wv.bind(v);
}

// ---------- Kierunki ----------
function viewPrograms(v) {
  const favs = store.get('favs', []);
  const progs = DB.programs || [];
  const row = (p) => {
    const fav = favs.some((f) => f.row === p.row);
    const yr = (p.code.match(/20\d\d/) || [''])[0];
    return `<div class="row-item" data-row="${p.row}" style="--c:${colorFor(p.course)}">
      <div class="ic">${esc(yr.slice(2) || '—')}</div>
      <div class="tx"><b>${esc(p.schedule)}</b><span>${esc(p.course)} · ${esc(p.mode)}</span></div>
      <div class="end"><button class="star ${fav ? 'on' : ''}" data-fav="${p.row}" aria-label="Ulubione">${fav ? I.star : I.starO}</button>${I.right.replace('<svg', '<svg width="18" height="18"')}</div></div>`;
  };
  v.innerHTML = `<div class="head"><div><div class="eyebrow">Harmonogramy innych kierunków</div><h1>Kierunki i roczniki</h1>
    <p>Plany kierunków pobrane dla Twojej grupy. Listę ustawia się w pliku config.json.</p></div></div>
    <section class="glass card"><div class="section-title"><h2>Dostępne plany</h2><span class="faint">${progs.length}</span></div>
    ${progs.length ? `<div class="list">${progs.map(row).join('')}</div>` : '<div class="empty"><div class="big">🎬</div>Nie pobrano żadnych kierunków. Dodaj je w config.json (sekcja „programs”).</div>'}</section>`;
  v.querySelectorAll('[data-row]').forEach((el) => el.addEventListener('click', (e) => {
    if (e.target.closest('[data-fav]')) {
      e.stopPropagation(); const r = +e.target.closest('[data-fav]').dataset.fav;
      const p = progs.find((x) => x.row === r); let f = store.get('favs', []);
      const on = f.some((x) => x.row === r); f = on ? f.filter((x) => x.row !== r) : [...f, p]; store.set('favs', f);
      const s = e.target.closest('[data-fav]'); s.classList.toggle('on', !on); s.innerHTML = on ? I.starO : I.star;
      return;
    }
    go('plan', { row: el.dataset.row });
  }));
}
function viewPlan(v, p) {
  const prog = (DB.programs || []).find((x) => String(x.row) === String(p.row));
  const back = `<button class="btn ghost" data-go="kierunki" style="margin:-6px 0 6px -6px">${I.left.replace('<svg', '<svg width="16" height="16"')}Kierunki</button>`;
  if (!prog || !weekKeys(prog.weeks).length) { v.innerHTML = back + emptyCard('🎬', 'Brak danych', 'Ten plan nie został pobrany.'); return; }
  const week = p.week && prog.weeks[p.week] ? p.week : clampWeek(prog.weeks, iso(monday(new Date())));
  const wv = weekView(prog.weeks[week]);
  v.innerHTML = back + weekNav(prog.weeks, week, prog.title || prog.schedule, `${prog.course} · ${prog.mode}`, (w) => go('plan', { row: p.row, week: w })) + wv.html;
  wv.bind(v);
}

// ---------- Sale ----------
const EXTERNAL = /ul\.|muzeum|teatr|kraków|gładyszów|wfdif|parking|patio|online|plener|wirtualny|klub|galeria|heliograf|grip|non stop|orka|foto wydruki|liceum|gimnaz/i;
function viewRooms(v, p) {
  const rooms = DB.rooms;
  if (!rooms || !rooms.list) { v.innerHTML = emptyCard('🚪', 'Brak danych o salach'); return; }
  const at = p.at ? new Date(p.at) : new Date();
  const atLocal = `${iso(at)}T${pad(at.getHours())}:${pad(at.getMinutes())}`;
  const wkKey = clampWeek(rooms.weeks, iso(monday(at)));
  const byRoom = (rooms.weeks && rooms.weeks[wkKey]) || {};
  const day = iso(at), m = at.getHours() * 60 + at.getMinutes();
  const list = rooms.list.map((room) => {
    const evs = (byRoom[room.id] || []).filter((e) => e.date === day).sort((a, b) => toMin(a.start) - toMin(b.start));
    const cur = evs.find((e) => toMin(e.start) <= m && toMin(e.end) > m);
    const next = evs.find((e) => toMin(e.start) > m);
    const ext = EXTERNAL.test(room.name) && !/^WSF/i.test(room.name);
    return { ...room, cur, next, ext };
  });
  const tile = (r) => {
    let st, badge;
    if (r.cur) { badge = '<span class="badge busy">zajęta</span>'; st = `${esc(r.cur.subject)} · do ${r.cur.end}`; }
    else if (r.next && toMin(r.next.start) - m <= 30) { badge = '<span class="badge soon">za chwilę</span>'; st = `od ${r.next.start}: ${esc(r.next.subject)}`; }
    else { badge = '<span class="badge">wolna</span>'; st = r.next ? `wolna do ${r.next.start}` : 'wolna do końca dnia'; }
    return `<button class="room-tile" data-room="${r.id}" data-name="${esc((r.name + ' ' + r.code).toLowerCase())}"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><span class="code">${esc(r.code)}</span>${badge}</div><span class="nm">${esc(r.name)}</span><span class="st">${st}</span></button>`;
  };
  const inside = list.filter((r) => !r.ext), free = inside.filter((r) => !r.cur), busy = inside.filter((r) => r.cur);
  const isNow = Math.abs(at - new Date()) < 120000;
  const warn = !wkKey || !Object.keys(byRoom).length ? '<div class="banner glass warn" style="margin-bottom:16px"><div class="tx">Dla tego dnia nie pobrano zajętości sal — pokazuję, co jest dostępne.</div></div>' : '';
  v.innerHTML = `<div class="head"><div><div class="eyebrow">Zajętość sal</div><h1>Sale</h1><p>Które sale są wolne i co się w nich dzieje.</p></div>
    <div class="weekbar"><input class="input" type="datetime-local" id="at" value="${atLocal}" style="width:auto"><button class="btn" id="now">Teraz</button></div></div>
    ${warn}<section class="glass card"><div class="section-title"><h2 id="ft">${isNow ? 'Teraz' : esc(fmtDate(at)) + ', ' + pad(at.getHours()) + ':' + pad(at.getMinutes())} · ${free.length} wolnych</h2><input class="input" id="flt" placeholder="Szukaj sali…" style="max-width:220px"></div>
    <div class="rooms-grid">${free.sort((a, b) => (a.next ? toMin(a.next.start) : 9999) < (b.next ? toMin(b.next.start) : 9999) ? 1 : -1).map(tile).join('')}</div>
    <div class="divider"></div><div class="section-title"><h2>Zajęte</h2><span class="faint">${busy.length}</span></div><div class="rooms-grid">${busy.map(tile).join('') || '<div class="faint">—</div>'}</div>
    <div class="divider"></div><details><summary class="section-title" style="cursor:pointer"><h2>Poza budynkiem i inne</h2><span class="faint">${list.length - inside.length}</span></summary><div class="rooms-grid">${list.filter((r) => r.ext).map(tile).join('')}</div></details></section>`;
  v.querySelector('#at').addEventListener('change', (e) => go('sale', { at: e.target.value }));
  v.querySelector('#now').addEventListener('click', () => go('sale'));
  v.querySelectorAll('[data-room]').forEach((b) => b.addEventListener('click', () => go('sala', { id: b.dataset.room, week: wkKey || iso(monday(at)) })));
  v.querySelector('#flt').addEventListener('input', (e) => { const q = e.target.value.trim().toLowerCase(); v.querySelectorAll('[data-room]').forEach((b) => (b.style.display = !q || b.dataset.name.includes(q) ? '' : 'none')); if (q) v.querySelector('details').open = true; });
}
function viewRoom(v, p) {
  const rooms = DB.rooms, room = rooms && rooms.list.find((r) => String(r.id) === String(p.id));
  const back = `<button class="btn ghost" data-go="sale" style="margin:-6px 0 6px -6px">${I.left.replace('<svg', '<svg width="16" height="16"')}Sale</button>`;
  if (!rooms) { v.innerHTML = back + emptyCard('🚪', 'Brak danych'); return; }
  // zbuduj widok tygodnia sali z rooms.weeks
  const week = p.week && rooms.weeks[p.week] ? p.week : clampWeek(rooms.weeks, iso(monday(new Date())));
  const evs = ((rooms.weeks[week] || {})[p.id]) || [];
  const mon = parseISO(week);
  const days = Array.from({ length: 7 }, (_, i) => ({ date: iso(addDays(mon, i)) }));
  const wv = weekView({ title: room ? room.name : 'Sala', days, events: evs }, { showPlan: true });
  v.innerHTML = back + weekNav(rooms.weeks, week, room ? room.name : 'Sala', `${evs.length} ${plural(evs.length, 'rezerwacja', 'rezerwacje', 'rezerwacji')} w tygodniu`, (w) => go('sala', { id: p.id, week: w })) + wv.html;
  wv.bind(v);
}

// ---------- Indeks ----------
const markClass = (m) => { if (!m) return 'none'; const n = parseFloat(m.replace(',', '.')); if (!isNaN(n)) return n >= 4.75 ? 'm5' : n >= 3.75 ? 'm4' : n >= 3 ? 'm3' : 'm2'; return /^zal/.test(m) ? 'zal' : /b\.?\s?zal|nzal|niezal/.test(m) ? 'm2' : ''; };
function viewIndex(v) {
  const d = DB.index;
  if (!d || !d.semesters) { v.innerHTML = emptyCard('🎓', 'Brak indeksu', 'Oceny nie zostały pobrane.'); return; }
  const ects = d.semesters.reduce((a, s) => a + s.ects, 0), ectsMax = d.semesters.reduce((a, s) => a + s.ectsMax, 0);
  const marksAll = d.semesters.flatMap((s) => s.categories.flatMap((c) => c.subjects.flatMap((x) => x.modules.map((m) => m.mark).filter(Boolean))));
  const pending = d.semesters.flatMap((s) => s.categories.flatMap((c) => c.subjects.flatMap((x) => x.modules.filter((m) => !m.mark || m.mark === '*********')))).length;
  v.innerHTML = `<div class="head"><div><div class="eyebrow">Album ${esc(d.album || '')}</div><h1>Indeks</h1><p>${esc(d.plan || '')}</p></div></div>
    <div class="grid g-3" style="margin-bottom:18px">
      <div class="glass stat"><div class="v">${esc(d.info.average || '—')}</div><div class="l">średnia ogólna</div></div>
      <div class="glass stat"><div class="v">${ects.toFixed(0)}<span class="faint" style="font-size:18px"> / ${ectsMax.toFixed(0)}</span></div><div class="l">punkty ECTS</div></div>
      <div class="glass stat"><div class="v">${marksAll.length}</div><div class="l">ocen · ${pending} ${plural(pending, 'czeka', 'czekają', 'czeka')}</div></div></div>
    <div class="grid">${d.semesters.slice().reverse().map((s, i) => semCard(s, i === 0)).join('')}</div>`;
}
function semCard(s, open) {
  const pct = s.ectsMax ? Math.round((s.ects / s.ectsMax) * 100) : 0;
  return `<details class="glass sem" ${open ? 'open' : ''}><summary>
    <div class="ring" style="--p:${pct}"><span>${s.average != null ? s.average.toFixed(2) : '—'}</span></div>
    <div><h2 style="text-transform:capitalize">${esc(s.name)}</h2><div class="muted" style="font-size:13.5px;margin-top:4px">${s.ects} z ${s.ectsMax} ECTS · ${s.finished ? 'zakończony' : 'w trakcie'}</div>
    <div class="faint" style="font-size:12.5px">${esc(s.schedule || '')}</div></div><span class="chev">${I.chev}</span></summary>
    <div class="body">${s.categories.map((c) => `<div class="cat"><h4>${esc(c.name)}</h4>${c.subjects.map(subjRow).join('')}</div>`).join('')}</div></details>`;
}
function subjRow(x) {
  const teachers = [...new Set(x.modules.map((m) => m.teacher).filter(Boolean))].join(', ');
  return `<div class="subj"><div class="tx"><b>${esc(x.name)}</b><span>${x.ects != null ? x.ects + ' ECTS · ' : ''}${esc(teachers)}</span></div>
    <div class="marks">${x.modules.map((m) => { const mk = m.mark && m.mark !== '*********' ? m.mark : null; return `<span class="mark ${markClass(mk)}" title="${esc(m.type || '')}${m.date ? ' · ' + esc(m.date) : ''}">${esc(mk || '—')}</span>`; }).join('')}</div></div>`;
}

// ---------- Zmiany (wykrywane po stronie przeglądarki) ----------
function gradeSnapshot() {
  const out = {};
  if (DB.index) for (const s of DB.index.semesters) for (const c of s.categories) for (const sub of c.subjects) sub.modules.forEach((m, i) => { if (m.mark && m.mark !== '*********') out[`${s.name}|${sub.name}|${m.type}|${i}`] = m.mark; });
  return out;
}
function viewChanges(v) {
  const now = gradeSnapshot();
  const prev = store.get('marksSnap', null);
  const changes = store.get('changelog', []);
  if (prev) {
    const fresh = [];
    for (const k in now) if (prev[k] !== now[k]) { const [, subject, type] = k.split('|'); fresh.push({ at: DB.generated, title: `Nowa ocena: ${subject}`, detail: `${type}: ${now[k]}` }); }
    if (fresh.length) { const log = [...fresh, ...changes].slice(0, 50); store.set('changelog', log); }
  }
  store.set('marksSnap', now);
  const log = store.get('changelog', []);
  v.innerHTML = `<div class="head"><div><div class="eyebrow">Powiadomienia</div><h1>Zmiany</h1><p>Nowe oceny wykryte przy Twoich wizytach w panelu.</p></div></div>
    <section class="glass card">${log.length ? `<div class="list">${log.map((c) => `<div class="change"><div style="display:flex;gap:10px;align-items:baseline"><span>🎓</span><b style="flex:1">${esc(c.title)}</b><span class="when">${esc(ago(c.at))}</span></div>${c.detail ? `<pre>${esc(c.detail)}</pre>` : ''}</div>`).join('')}</div>` : '<div class="empty"><div class="big">✨</div>Na razie bez nowych ocen. Panel zapamięta stan i pokaże, co się zmieni.</div>'}</section>`;
}

// ---------- Ustawienia ----------
function viewSettings(v) {
  v.innerHTML = `<div class="head"><div><div class="eyebrow">Panel</div><h1>Ustawienia</h1></div></div>
  <div class="grid g-2">
    <section class="glass card"><div class="section-title"><h2>Dane</h2></div>
      <dl class="detail-list" style="margin-top:4px"><dt>Konto</dt><dd>${esc((ACCOUNT && ACCOUNT.name) || DB.user || '—')}</dd><dt>Student</dt><dd>${esc(DB.user || '—')}</dd><dt>Zaktualizowano</dt><dd>${esc(ago(DB.generated))}</dd>
      <dt>Plan</dt><dd>${esc(weekKeys((DB.myPlan || {}).weeks).length)} ${plural(weekKeys((DB.myPlan || {}).weeks).length, 'tydzień', 'tygodnie', 'tygodni')}</dd></dl>
      <p class="muted" style="font-size:13px;margin-top:14px">Dane odświeżają się automatycznie kilka razy dziennie. Możesz wymusić teraz w „Actions → Sync Cambridge” na GitHubie.</p></section>
    <section class="glass card"><div class="section-title"><h2>Kalendarz w telefonie</h2></div>
      <p class="muted" style="margin-top:0">Zasubskrybuj plan w Kalendarzu Apple/Google — aktualizuje się sam. Adres jest tajny (zależy od kodu dostępu).</p>
      <div class="code-box"><span id="ics-url">…</span><button class="btn" id="ics-copy">Kopiuj</button></div>
      <div style="margin-top:10px"><a class="btn" id="ics-add" href="#">${I.week}Dodaj do Kalendarza</a></div></section>
    <section class="glass card"><div class="section-title"><h2>Na iPhonie jak aplikacja</h2></div>
      <p class="muted" style="margin-top:0">Udostępnij → „Do ekranu początkowego”. Panel otworzy się pełnoekranowo, bez paska Safari.</p></section>
    <section class="glass card"><div class="section-title"><h2>Dostęp</h2></div>
      <p class="muted" style="margin-top:0">Dane są zaszyfrowane. Panel odszyfrowuje je Twoim kodem dostępu i pamięta go na tym urządzeniu.</p>
      <button class="btn" id="logout" style="margin-top:6px">Wyloguj i zapomnij kod</button></section>
  </div>`;
  v.querySelector('#logout').addEventListener('click', logout);
  // tajny adres kalendarza z tokenu kodu dostępu
  if (PASS && ACCOUNT && ACCOUNT.enc !== false) {
    sha256hex(PASS + 'ics').then((h) => {
      const abs = new URL(icsUrl(ACCOUNT, h.slice(0, 16)), location.href).href;
      const span = v.querySelector('#ics-url'), copy = v.querySelector('#ics-copy'), add = v.querySelector('#ics-add');
      if (span) span.textContent = abs;
      if (copy) copy.dataset.copy = abs;
      if (add) add.href = abs.replace(/^https?:/, 'webcal:');
    });
  } else {
    const span = v.querySelector('#ics-url'); if (span) span.textContent = 'dostępny po zalogowaniu kodem';
  }
}
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-copy]'); if (!b) return;
  try { await navigator.clipboard.writeText(b.dataset.copy); toast('Skopiowano'); } catch { toast('Nie udało się skopiować'); }
});

// ---------- logowanie + szyfrowanie ----------
let ACCOUNT = null, PASS = null;
const accounts = () => (window.CAMBRIDGE_ACCOUNTS || []).length ? window.CAMBRIDGE_ACCOUNTS : [{ id: 'default', name: 'Panel', data: window.CAMBRIDGE_DATA || 'data.enc', enc: window.CAMBRIDGE_DATA ? false : true }];
const b64bytes = (s) => Uint8Array.from(atob(s.trim()), (c) => c.charCodeAt(0));
async function sha256hex(s) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
async function decryptBlob(b64, passphrase) {
  const raw = b64bytes(b64);
  const salt = raw.slice(0, 16), iv = raw.slice(16, 28), ct = raw.slice(28);
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 200000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
  return JSON.parse(new TextDecoder().decode(pt));
}
async function loadAccount(acct, passphrase) {
  const url = acct.data + (location.hostname === 'localhost' ? '?t=' + Date.now() : '');
  const r = await fetch(url, { cache: 'no-store' });
  if (!r.ok) throw new Error('Nie udało się pobrać danych (HTTP ' + r.status + ').');
  if (acct.enc === false) return await r.json();
  const blob = await r.text();
  try { return await decryptBlob(blob, passphrase); }
  catch (e) { const err = new Error('bad-pass'); err.badPass = true; throw err; }
}
function icsUrl(acct, token) { return acct.data.replace(/[^/]*$/, '') + 'plan-' + token + '.ics'; }

// Logowanie: użytkownik (wpisywany ręcznie) + hasło. Nazwa wskazuje konto, hasło je odszyfrowuje.
function findAccount(typed) {
  const u = (typed || '').trim().toLowerCase();
  return accounts().find((a) => (a.name || '').toLowerCase() === u || (a.id || '').toLowerCase() === u) || null;
}
function showLogin(preErr) {
  const lastUser = store.get('user', '');
  $app.innerHTML = `<div class="auth"><div class="glass">
    <div class="brand-mark"></div><h1>Cambridge+</h1>
    <p>Zaloguj się, aby odblokować panel.</p>
    <form id="lf">
      <div class="field"><label>Użytkownik</label><input class="input" type="text" name="user" autocapitalize="words" autocomplete="username" value="${esc(lastUser)}" placeholder="np. Remi" required ${lastUser ? '' : 'autofocus'}></div>
      <div class="field"><label>Hasło</label><input class="input" type="password" name="pass" autocomplete="current-password" required ${lastUser ? 'autofocus' : ''}></div>
      <label style="display:flex;gap:8px;align-items:center;font-size:13.5px;color:var(--ink-2);padding-left:2px"><input type="checkbox" name="remember" checked style="width:auto">Zapamiętaj mnie na tym urządzeniu</label>
      <button class="btn primary" style="justify-content:center;padding:12px;margin-top:4px">Wejdź</button>
      <div class="err" id="le">${preErr ? esc(preErr) : ''}</div>
    </form></div></div>`;
  document.getElementById('lf').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target, btn = f.querySelector('button'), err = document.getElementById('le');
    const acct = findAccount(f.user.value);
    if (!acct) { err.textContent = 'Nie ma takiego użytkownika.'; return; }
    btn.innerHTML = '<span class="spin"></span>';
    try {
      DB = await loadAccount(acct, f.pass.value);
      ACCOUNT = acct; PASS = f.pass.value;
      store.set('acct', acct.id); store.set('user', f.user.value.trim());
      if (f.remember.checked) store.set('pass:' + acct.id, f.pass.value); else store.del('pass:' + acct.id);
      start();
    } catch (er) {
      err.textContent = er.badPass ? 'Złe hasło.' : (er.message || 'Błąd połączenia.');
      btn.textContent = 'Wejdź';
    }
  });
}
function logout() {
  if (ACCOUNT) { try { localStorage.removeItem('cb_pass:' + ACCOUNT.id); } catch {} }
  PASS = null; DB = null; location.hash = ''; showLogin();
}

function start() {
  if (!location.hash) location.hash = '#/dzis';
  if (!document.querySelector('.shell')) $app.innerHTML = '';
  route();
}

// ---------- bootstrap ----------
async function boot() {
  const accs = accounts();
  const acctId = store.get('acct', accs[0].id);
  const acct = accs.find((a) => a.id === acctId) || accs[0];
  const saved = store.get('pass:' + acct.id, null);
  if (acct.enc === false) { // tryb bez szyfrowania (test)
    try { DB = await loadAccount(acct, null); ACCOUNT = acct; return start(); } catch (e) { return showLogin(e.message); }
  }
  if (!saved) return showLogin();
  $app.innerHTML = `<div class="auth"><div class="glass"><div class="brand-mark"></div><h1>Cambridge+</h1><p>Odblokowuję…</p><span class="spin"></span></div></div>`;
  try { DB = await loadAccount(acct, saved); ACCOUNT = acct; PASS = saved; start(); }
  catch (e) { try { localStorage.removeItem('cb_pass:' + acct.id); } catch {} showLogin(e.badPass ? null : e.message); }
}
window.addEventListener('hashchange', () => { if (DB) route(); });
boot();
