// Silnik pobierania danych z systemu Cambridge (jPalio), uruchamiany WEWNĄTRZ
// zalogowanej przeglądarki (Playwright) po stronie origin student.szkolafilmowa.pl.
// Dzięki temu wszystkie zapytania są same-origin i idą z IP przeglądarki.
//
// Wystawia globalną funkcję: window.CAMBRIDGE_BUILD(config) -> Promise<data>
(function () {
  'use strict';

  const dec = (s) => (s || '').replace(/&amp;/g, '&');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function get(path) {
    const r = await fetch(path, { credentials: 'include', cache: 'no-store' });
    return await r.text();
  }
  async function post(path, body) {
    const r = await fetch(path, {
      method: 'POST', credentials: 'include', cache: 'no-store',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(body).toString(),
    });
    return await r.text();
  }
  const dom = (h) => new DOMParser().parseFromString(h, 'text/html');
  const txt = (el) => (el ? el.textContent.replace(/ /g, ' ').replace(/\s+/g, ' ').trim() : '');

  function isLogin(h) { return h.includes('_PageID=10012') && h.length < 2000; }

  // --- menu z linkami (zawierają sumy kontrolne) ---
  function menuFrom(html) {
    const out = {};
    const re = /new menuItem\("([^"]+)",\s*"[^"]*",\s*"(\/palio\/html\.run[^"]+)"\)/g;
    let m; while ((m = re.exec(html))) out[m[1]] = dec(m[2]);
    const h = html.match(/<a[^>]+href="(\/palio\/html\.run\?_Instance=cambridge&amp;_PageID=6&amp;[^"]+)"/);
    if (h) out.__home = dec(h[1]);
    return out;
  }

  // --- parser pojedynczego zdarzenia z dymka ---
  function eventFromLines(lines) {
    const ev = { subject: null, teacher: null, start: null, end: null, room: null, plan: null, extra: [] };
    let ti = -1;
    lines.forEach((l, i) => {
      let m;
      if (ti < 0 && (m = l.match(/^(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})$/))) {
        ev.start = m[1].padStart(5, '0'); ev.end = m[2].padStart(5, '0'); ti = i;
      } else if ((m = l.match(/^Sala:\s*(.*)$/))) ev.room = m[1];
      else if ((m = l.match(/^Plan:\s*(.*)$/))) ev.plan = m[1];
    });
    if (ti >= 0) {
      const before = lines.slice(0, ti);
      if (before.length >= 2) ev.teacher = before.pop();
      ev.subject = before.join(' ') || null;
      lines.slice(ti + 1).forEach((l) => {
        if (/^(Sala|Plan):/.test(l)) return;
        if (ev.plan && /^semestr/i.test(l)) ev.plan += ' ' + l; else ev.extra.push(l);
      });
    } else { ev.subject = lines[0] || null; ev.extra = lines.slice(1); }
    return ev;
  }

  // --- tygodniowa siatka ---
  function parseWeek(d) {
    const days = [];
    d.querySelectorAll('div[style*="top: -40"]').forEach((div) => {
      const lm = (div.getAttribute('style') || '').match(/left:\s*(\d+)/);
      const dm = div.textContent.match(/(\d{2})-(\d{2})-(\d{4})/);
      if (lm && dm) {
        const di = Math.round((parseInt(lm[1]) - 20) / 130);
        const name = (div.textContent.trim().match(/^(\S+)/) || [])[1] || '';
        days[di] = { name, date: `${dm[3]}-${dm[2]}-${dm[1]}`, today: /font_red/.test(div.innerHTML) };
      }
    });
    const events = [];
    d.querySelectorAll('div[onmouseover*="showtip"]').forEach((div) => {
      const style = div.getAttribute('style') || '';
      const lm = style.match(/left:\s*([\d.]+)/); if (!lm) return;
      const bg = (style.match(/background-color:\s*(#[0-9a-fA-F]{3,6})/) || [])[1];
      const o = div.getAttribute('onmouseover') || '';
      const tm = o.match(/showtip\(\s*["'](.*?)["']\s*\)\s*;?/s); if (!tm) return;
      let tip = tm[1].replace(/&quot;/g, '"').replace(/<br\s*\/?>/gi, '\n')
        .replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
      const lines = tip.split('\n').map((s) => s.trim()).filter(Boolean);
      const ev = eventFromLines(lines);
      if (!ev.start || !ev.end) return;
      const di = Math.max(0, Math.min(6, Math.round((parseFloat(lm[1]) - 20) / 130)));
      ev.day = di; ev.date = days[di] ? days[di].date : null; ev.color = bg ? bg.toUpperCase() : null;
      events.push(ev);
    });
    events.sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
    let title = null;
    const t = d.body && d.body.innerHTML.match(/Rozkład zajęć:\s*([^<]+)/);
    if (t) title = t[1].replace(/&amp;/g, '&').trim();
    return { title, days, events };
  }

  // --- rozwiązywanie adresu "mojego planu" i skakanie po tygodniach ---
  function weekStart(dateISO) { // poniedziałek danego tygodnia -> dd-mm-yyyy
    const d = new Date(dateISO + 'T12:00:00');
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    const p = (n) => String(n).padStart(2, '0');
    return `${p(d.getDate())}-${p(d.getMonth() + 1)}-${d.getFullYear()}`;
  }
  function isoMonday(offsetWeeks) {
    const d = new Date(); d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + offsetWeeks * 7);
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }

  async function weekAt(link, isoDateMonday) {
    const html = await post(link, { _formSubmitted: 'yes', _firstDayOfWeek: weekStart(isoDateMonday) });
    const w = parseWeek(dom(html));
    return w;
  }

  async function collectWeeks(link, offsets) {
    const weeks = {};
    let title = null;
    for (const off of offsets) {
      const iso = isoMonday(off);
      try { const w = await weekAt(link, iso); weeks[iso] = { days: w.days, events: w.events }; if (w.title) title = w.title; }
      catch (e) { /* pomiń tydzień */ }
    }
    return { title, weeks };
  }

  // --- indeks ---
  function parseIndex(d) {
    const info = {};
    ['last_semester_average', 'average', 'album_number'].forEach((n) => {
      const el = d.querySelector(`input[name="${n}"]`); if (el) info[n] = el.value;
    });
    const semesters = [];
    let si = -1, ci = -1, subi = -1;
    d.querySelectorAll('tr').forEach((tr) => {
      const tds = [...tr.children].filter((c) => c.tagName === 'TD'); if (!tds.length) return;
      const first = txt(tds[0]);
      let m;
      if ((m = first.match(/^semestr\s+([IVXL]+)\s*\(średnia ocen:\s*([\d.,]*),\s*liczba punktów ECTS:\s*([\d.,]+)\s*z\s*([\d.,]+)\)/))) {
        const finished = !!tds[0].querySelector('input[type="checkbox"][checked]');
        semesters.push({ name: 'semestr ' + m[1], average: m[2] !== '' ? parseFloat(m[2].replace(',', '.')) : null,
          ects: parseFloat(m[3]), ectsMax: parseFloat(m[4]), finished,
          schedule: tds[1] ? txt(tds[1]).replace(/^rozkład zajęć\s*/, '') : null, categories: [] });
        si = semesters.length - 1; ci = -1; subi = -1; return;
      }
      if (si < 0) return;
      if (tds[0].className === 'subtable_header' && tds.length === 1) {
        semesters[si].categories.push({ name: first, subjects: [] }); ci = semesters[si].categories.length - 1; subi = -1; return;
      }
      if (ci < 0) return;
      const cls = tr.className;
      if (tds.length === 1 && (cls === 'alternateRow' || cls === 'normalRow')) {
        let name = first, ects = null;
        if ((m = first.match(/^(.*?)\s*\(liczba możliwych punktów ECTS:\s*([\d.,]+)\)/))) { name = m[1]; ects = parseFloat(m[2]); }
        semesters[si].categories[ci].subjects.push({ name, ects, modules: [] });
        subi = semesters[si].categories[ci].subjects.length - 1; return;
      }
      if (subi >= 0 && tds.length >= 9 && (cls === 'alternateRow' || cls === 'normalRow')) {
        const mk = tds[7].querySelector('select option[selected]');
        const dt = tds[8].querySelector('input[type="text"]');
        semesters[si].categories[ci].subjects[subi].modules.push({
          type: txt(tds[2]), moduleType: txt(tds[3]), counts: txt(tds[4]) === 'tak',
          passType: txt(tds[5]), teacher: txt(tds[6]),
          mark: mk ? txt(mk) : null, date: dt && dt.value ? dt.value : null,
        });
      }
    });
    return { info, semesters };
  }

  // --- sale ---
  function parseRooms(d) {
    const out = [], seen = {};
    d.querySelectorAll('tr.normalRow, tr.alternateRow').forEach((tr) => {
      const a = tr.querySelector('a[href*="_RowID="]'); if (!a) return;
      const cells = [...tr.children].filter((c) => c.tagName === 'TD').map(txt);
      const id = +(a.getAttribute('href').match(/_RowID=(\d+)/) || [])[1];
      if (!id || seen[id] || !cells[1] || cells[1] === '...') return; seen[id] = 1;
      out.push({ id, name: cells[1], code: cells[2] || cells[1], link: dec(a.getAttribute('href')) });
    });
    return out;
  }

  // --- wyszukiwarka kierunków ---
  function parseSearch(d) {
    const total = +((d.body.innerHTML.match(/znaleziono\s*<b>(\d+)<\/b>/) || [])[1] || 0);
    const items = [];
    d.querySelectorAll('tr.normalRow, tr.alternateRow').forEach((tr) => {
      const a = tr.querySelector('a[href*="_RowID="]'); if (!a) return;
      const c = [...tr.children].filter((x) => x.tagName === 'TD').map(txt);
      if (c.length < 6) return;
      const row = +(a.getAttribute('href').match(/_RowID=(\d+)/) || [])[1];
      items.push({ row, org: c[1], course: c[2], mode: c[3], code: c[4], schedule: c[5], link: dec(a.getAttribute('href')) });
    });
    return { total, items };
  }

  async function searchPrograms(menu, q) {
    const page0 = await get(menu['Harmonogramy innych zajęć']);
    const d0 = dom(page0);
    const form = d0.querySelector('form[name="search_form"]');
    const action = form ? dec(form.getAttribute('action')) : null;
    if (!action) return [];
    const base = {
      _formSubmitted: 'yes', _TypeID: '',
      search_organization_id: q.org || '', search_course_id: q.course || '',
      search_study_mode_id: q.mode || '', search_code: q.code || '',
      search_postgraduate: '', search_doctorate: '', search_doctor_seminar: '',
      search_postsecondary_study: '', search_postsecondary_course: '', search_holiday_course: '',
      search_semester_id: q.semester || '',
    };
    let all = [];
    const first = parseSearch(dom(await post(action, { ...base, _NavPageID: '1' })));
    all = first.items;
    const pages = Math.ceil(first.total / 10);
    for (let p = 2; p <= Math.min(pages, 20); p++) {
      all = all.concat(parseSearch(dom(await post(action, { ...base, _NavPageID: String(p) }))).items);
    }
    return all;
  }

  // --- opcje wyszukiwarki (lista kierunków, trybów, semestrów) ---
  async function searchOptions(menu) {
    const html = await get(menu['Harmonogramy innych zajęć']);
    const d = dom(html);
    const sel = (name) => {
      const s = d.querySelector(`select[name="${name}"]`); if (!s) return [];
      return [...s.options].filter((o) => o.value).map((o) => {
        const label = o.textContent.replace(/ /g, ' ');
        const depth = (label.match(/\|   |'   /g) || []).length;
        return { id: o.value, name: label.replace(/^[|'\s-]+/, '').trim(), depth };
      });
    };
    let semesters = [];
    const js = html.match(/<script[^>]+src="(\/palio\/html\.run\?_Instance=cambridge&amp;_PageID=5&amp;[^"]+)"/);
    if (js) {
      const t = await get(dec(js[1]));
      const re = /groupedSemesters\["INTERNAL"\]\["STUDIES"\]\.push\(\[(\d+),\s*"([^"]+)"\]\)/g;
      let m; while ((m = re.exec(t))) semesters.push({ id: m[1], name: m[2] });
    }
    return { organizations: sel('search_organization_id'), courses: sel('search_course_id'), modes: sel('search_study_mode_id'), semesters };
  }

  // ====== GŁÓWNA FUNKCJA ======
  async function build(config) {
    config = config || {};
    const weeksMy = config.weeks_my || 8;
    const weeksRooms = config.weeks_rooms || 2;

    // menu
    let menu = menuFrom(document.documentElement.innerHTML);
    if (!menu['Harmonogramy moich zajęć']) {
      if (menu.__home) menu = menuFrom(await get(menu.__home));
    }
    if (!menu['Harmonogramy moich zajęć']) throw new Error('Nie znaleziono menu Cambridge (zła sesja?)');

    const data = { generated: Math.floor(Date.now() / 1000), user: null, album: null,
      myPlan: null, index: null, rooms: null, programs: [], programIndex: [], options: null };

    const uname = document.documentElement.innerHTML.match(/użytkownik:\s*(?:<[^>]+>\s*)*([\w.\-]+)/);
    if (uname) data.user = uname[1];

    // moje plany -> link do planu
    const myList = dom(await get(menu['Harmonogramy moich zajęć']));
    const myRow = myList.querySelector('table.sort tbody a.link, a[href*="_PageID=191"][href*="_RowID="]');
    if (myRow) {
      const link = dec(myRow.getAttribute('href'));
      const tds = [...(myRow.closest('tr') ? myRow.closest('tr').children : [])].filter((c) => c.tagName === 'TD').map(txt);
      data.album = tds[1] || null;
      const offs = []; for (let i = 0; i < weeksMy; i++) offs.push(i); offs.push(-1);
      const mine = await collectWeeks(link, offs);
      data.myPlan = { title: mine.title, weeks: mine.weeks };
    }

    // indeks
    try {
      const idxList = dom(await get(menu['Moje indeksy']));
      const open = (idxList.body.innerHTML.match(/openWindow\('([^']+)'/) || [])[1];
      if (open) {
        const idx = parseIndex(dom(await get(dec(open))));
        idx.album = data.album;
        const row = idxList.querySelector('tr.normalRow, tr.alternateRow');
        if (row) { const c = [...row.children].filter((x) => x.tagName === 'TD').map(txt); idx.plan = c[1] || null; }
        data.index = idx;
      }
    } catch (e) {}

    // opcje wyszukiwarki (do UI)
    try { data.options = await searchOptions(menu); } catch (e) {}

    // sale: lista + zajętość na kilka tygodni
    try {
      const rooms = parseRooms(dom(await get(menu['Harmonogramy zajętości sal'])));
      const weeks = {};
      for (let i = 0; i < weeksRooms; i++) {
        const iso = isoMonday(i); weeks[iso] = {};
        for (const r of rooms) {
          try { const w = await weekAt(r.link, iso); if (w.events.length) weeks[iso][r.id] = w.events; }
          catch (e) {}
        }
      }
      data.rooms = { list: rooms.map((r) => ({ id: r.id, name: r.name, code: r.code })), weeks };
    } catch (e) {}

    // wybrane kierunki (z konfiguracji)
    const reqs = (config.programs || []);
    for (const q of reqs) {
      try {
        const found = await searchPrograms(menu, q);
        const pick = q.code
          ? found.filter((f) => (f.schedule + ' ' + f.code).toLowerCase().includes(String(q.code).toLowerCase()))
          : found;
        for (const it of pick.slice(0, q.limit || 3)) {
          const w = await collectWeeks(it.link, Array.from({ length: config.weeks_programs || 4 }, (_, i) => i));
          data.programs.push({ row: it.row, course: it.course, mode: it.mode, code: it.code, schedule: it.schedule, title: w.title, weeks: w.weeks });
        }
      } catch (e) {}
    }

    return data;
  }

  window.CAMBRIDGE_BUILD = build;
})();
