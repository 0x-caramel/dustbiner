/* Dustbiner - UI controller: screens, scan flow, results, selection, deletion and language. */
(function () {
  'use strict';
  const Api = window.dust;
  const t = I18n.t;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const CAT = Knowledge.CAT_BY_ID;
  const YEAR = 365 * 86400000;
  const params = new URLSearchParams(location.search);
  const LANG_KEY = 'dustbiner.lang';

  const S = {
    screen: 'home', env: null, engine: 'native', admin: false, drives: [], drivesLoaded: false,
    scanRoot: null, scanUsed: 0, scanStart: 0, scanToken: 0, live: [], lastProgress: null, hasResults: false,
    summary: null, focusId: 0, focusInfo: null,
    tab: 'giants', cat: null, q: '', old: false, hideLocked: false,
    items: [], listMeta: null, cats: null,
    selection: new Map(), pinned: null, hoverItem: null,
    removing: false, mode: 'trash', recycle: null
  };

  // animated numbers (counters that "roll" towards their target)
  const roll = { files: 0, dirs: 0, bytes: 0, focus: 0, dock: 0 };
  const rollTarget = { files: 0, dirs: 0, bytes: 0, focus: 0, dock: 0 };

  // ================================================================ language
  // English by default; the main process passes the saved choice as ?lang=xx.
  function initialLang() {
    const q = params.get('lang');
    if (q && I18n.has(q)) return q;
    if (Api.kind === 'mock') {
      try { const saved = localStorage.getItem(LANG_KEY); if (saved && I18n.has(saved)) return saved; } catch (e) { /* storage unavailable */ }
    }
    return I18n.DEFAULT;
  }
  I18n.setLang(initialLang());

  // static texts in the HTML: data-i18n (text), data-i18n-html, data-i18n-title, data-i18n-ph (placeholder)
  function applyStatic(root) {
    $$('[data-i18n]', root).forEach((el) => { el.textContent = t(el.dataset.i18n); });
    $$('[data-i18n-html]', root).forEach((el) => { el.innerHTML = t(el.dataset.i18nHtml); });
    $$('[data-i18n-title]', root).forEach((el) => { el.title = t(el.dataset.i18nTitle); });
    $$('[data-i18n-ph]', root).forEach((el) => { el.placeholder = t(el.dataset.i18nPh); });
  }
  applyStatic();
  document.documentElement.lang = I18n.locale();

  function setLanguage(code) {
    if (!I18n.has(code) || code === I18n.getLang()) return;
    I18n.setLang(code);
    if (Api.setLang) Promise.resolve(Api.setLang(code)).catch(() => {});
    relocalize();
  }

  // redraws every piece of text currently on screen in the new language
  function relocalize() {
    document.documentElement.lang = I18n.locale();
    $('#tb-lang-code').textContent = I18n.getLang().toUpperCase();
    applyStatic();
    renderCaption();
    renderRecycleLabel();
    if (S.drivesLoaded) renderDrives();
    renderAdminHint();
    updateDock();
    if (S.hasResults) {
      renderTitlebar();
      renderCats();
      refreshFocusInfo().catch(() => {});
      refreshList(false).catch(() => {});
    }
    $('#inspector')._key = null;
    showInspector(null);
    Galaxy.dirty = true;
  }

  function openLangMenu() {
    if (menu.classList.contains('show') && menu._owner === 'lang') { closeMenu(); return; }
    const r = $('#tb-lang').getBoundingClientRect();
    const cur = I18n.getLang();
    openMenu(r.right, r.bottom + 8, I18n.LANGS.map((l) => ({
      icon: l.code === cur ? 'i-check' : 'i-blank', label: l.name, sub: l.code.toUpperCase(), on: l.code === cur,
      run: () => setLanguage(l.code)
    })), { alignRight: true, owner: 'lang' });
  }

  // ================================================================ helpers
  function itemKey(it) { return it.k === 'f' ? 'f' + it.i : 'd' + it.id; }
  function refOf(it) { return it.k === 'f' ? { k: 'f', i: it.i } : { k: 'd', id: it.id }; }
  function classify(it) {
    if (!it._cls) it._cls = Knowledge.classify(it.p, it.k === 'd');
    return it._cls;
  }
  function colorOf(it) {
    if (it.k !== 'd') return (CAT[it.c] || CAT.other).color;
    const cat = (it.p && Knowledge.locationCategory(it.p)) || it.dom;
    return (CAT[cat] || {}).color || '#8f96c4';
  }
  function iconOf(it) { return it.k === 'd' ? Fmt.icon('i-folder') : Fmt.catIcon(it.c); }
  function engineName() { return t(S.engine === 'native' ? 'engine.native' : 'engine.js'); }
  function threadCount() { return Math.min(Math.max(navigator.hardwareConcurrency || 8, 4), 16); }

  function toast(kind, title, text, actions, ms) {
    const el = document.createElement('div');
    el.className = 'toast ' + kind;
    const icon = { ok: 'i-check', err: 'i-warn', info: 'i-info', hot: 'i-spiral' }[kind] || 'i-info';
    el.innerHTML = Fmt.icon(icon) + '<div><div class="toast-title">' + Fmt.esc(title) + '</div>' + (text ? '<div class="toast-text">' + text + '</div>' : '') +
      '<div class="toast-acts"></div></div><button class="toast-x" title="' + Fmt.esc(t('common.close')) + '">' + Fmt.icon('i-x') + '</button>';
    const acts = $('.toast-acts', el);
    (actions || []).forEach((a) => {
      const b = document.createElement('button');
      b.className = 'btn ghost small';
      b.textContent = a.label;
      b.onclick = () => { close(); a.run(); };
      acts.appendChild(b);
    });
    if (!actions || !actions.length) acts.remove();
    const close = () => { el.classList.add('out'); setTimeout(() => el.remove(), 360); };
    $('.toast-x', el).onclick = close;
    $('#toasts').appendChild(el);
    if (ms !== 0) setTimeout(close, ms || 6500);
    return close;
  }

  function setScreen(name) {
    S.screen = name;
    document.body.classList.remove('is-home', 'is-scan', 'is-results');
    document.body.classList.add('is-' + name);
    FX.setMode(name);
    hideTooltip();
    closeMenu();
    if (name === 'home') Universe.setMode({ spin: 0.55, heat: 0.55, intensity: 1, horizon: 0.34 });
    if (name === 'scan') Universe.setMode({ spin: 2.3, heat: 1, intensity: 1, horizon: 0.36 });
    if (name === 'results') Universe.setMode({ spin: 0.42, heat: 0.45, intensity: 1, horizon: 0.42 });
    updateDock();
    requestAnimationFrame(placeHole);
  }

  // where the black hole sits on each screen
  function placeHole(snap) {
    let x, y, r;
    if (S.screen === 'home') {
      const rc = $('#home-hole').getBoundingClientRect();
      x = rc.left + rc.width * 0.5; y = rc.top + rc.height * 0.5;
      r = Math.min(rc.width * 0.46, rc.height * 0.4);
    } else if (S.screen === 'scan') {
      const rc = $('#scan-hole').getBoundingClientRect();
      x = rc.left + rc.width / 2; y = rc.top + rc.height / 2;
      r = Math.min(rc.width, rc.height) * 0.3;
    } else {
      const c = Galaxy.center();
      x = c.x; y = c.y; r = c.r0 * 1.12;
    }
    Universe.setHole(x, y, r, snap === true);
  }

  // ================================================================ HOME
  async function loadHome() {
    try {
      const info = await Api.env();
      S.env = info.env;
      S.engine = info.engine;
      Knowledge.setEnv(info.env);
    } catch (e) { /* keep the default environment */ }
    renderCaption();
    try { S.drives = await Api.drives(); } catch (e) { S.drives = []; }
    S.drivesLoaded = true;
    renderDrives();
    Api.driveDetails().then((d) => {
      S.admin = !!(d && d.admin);
      const map = {};
      ((d && d.disks) || []).forEach((x) => { map[String(x.id || '').toUpperCase()] = x; });
      S.drives.forEach((dr) => { const x = map[dr.letter + ':']; if (x) { dr.label = x.label; dr.type = x.type; } });
      renderDrives();
      renderAdminHint();
    }).catch(() => {});
  }

  function renderCaption() {
    $('#hole-caption').innerHTML = t('home.caption', { engine: Fmt.esc(engineName()), threads: threadCount() });
  }

  function renderDrives() {
    const host = $('#drives');
    if (!S.drives.length) { host.innerHTML = '<div class="list-empty" style="position:static">' + Fmt.esc(t('home.noDrives')) + '</div>'; return; }
    host.innerHTML = S.drives.map((d, i) => {
      const used = Math.max(0, d.total - d.free), pct = d.total ? used / d.total : 0;
      const kind = d.type === 2 ? 'i-usb' : d.type === 4 ? 'i-net' : 'i-drive';
      const name = d.label || (d.letter === 'C' ? t('home.localDisk') : t('home.disk', { letter: d.letter }));
      const hot = pct > 0.9 ? '#ff3d6e' : pct > 0.75 ? '#ff8a3d' : '#b48cff';
      const grad = 'linear-gradient(90deg, #5c9dff, ' + (pct > 0.5 ? '#b48cff, ' : '') + hot + ')';
      return '<button class="drive" data-root="' + Fmt.esc(d.root) + '" style="animation-delay:' + (0.65 + i * 0.08) + 's">' +
        '<div class="drive-icon"><span class="drive-letter">' + d.letter + ':</span><svg class="i drive-kind"><use href="#' + kind + '"/></svg></div>' +
        '<div><div class="drive-top"><span class="drive-name">' + Fmt.esc(name) + '</span><span class="drive-free">' + Fmt.esc(t('home.free', { size: Fmt.bytes(d.free) })) + '</span></div>' +
        '<div class="drive-bar"><i style="width:' + (pct * 100).toFixed(1) + '%;background:' + grad + ';box-shadow:0 0 14px ' + hot + '80"></i></div>' +
        '<div class="drive-bottom"><span>' + Fmt.esc(t('home.used', { size: Fmt.bytes(used), pct: Fmt.pct(pct) })) + '</span><span>' + Fmt.bytes(d.total) + '</span></div></div>' +
        '<svg class="i drive-go"><use href="#i-chev"/></svg></button>';
    }).join('');
  }

  function renderAdminHint() {
    const el = $('#admin-hint');
    if (S.admin || !Api.elevate || Api.kind === 'mock') { el.innerHTML = S.admin ? Fmt.icon('i-shield') + ' ' + Fmt.esc(t('home.adminOn')) : ''; return; }
    el.innerHTML = Fmt.icon('i-shield') + ' <span>' + Fmt.esc(t('home.adminOff')) + '</span> <button id="elevate">' + Fmt.esc(t('home.elevate')) + '</button>';
    $('#elevate').onclick = () => Api.elevate().then((ok) => { if (!ok) toast('info', t('home.elevateCancelled')); });
  }

  // ================================================================ SCAN
  async function startScan(root) {
    closeMenu();
    S.scanRoot = root;
    const drive = S.drives.find((d) => d.root.toUpperCase() === String(root).toUpperCase());
    S.scanUsed = drive ? Math.max(1, drive.total - drive.free) : 0;
    S.live = [];
    S.lastProgress = null;
    S.scanStart = performance.now();
    roll.files = roll.dirs = roll.bytes = 0;
    rollTarget.files = rollTarget.dirs = rollTarget.bytes = 0;
    $('#live-list').innerHTML = '';
    $('#scan-path').textContent = '';
    $('#scan-pct').textContent = '';
    FX.setProgress(S.scanUsed ? 0 : -1);
    clearSelection(true);
    S.pinned = null;
    setScreen('scan');
    try {
      const r = await Api.scan(root);
      S.engine = r && r.engine || S.engine;
    } catch (e) {
      toast('err', t('scan.errStart'), Fmt.esc(e.message || e));
      setScreen(S.hasResults ? 'results' : 'home');
    }
  }

  function onScanEvent(m) {
    if (!m) return;
    if (m.type === 'progress') {
      if (S.screen !== 'scan') return;
      S.lastProgress = m;
      rollTarget.files = m.files; rollTarget.dirs = m.dirs; rollTarget.bytes = m.bytes;
      if (S.scanUsed) FX.setProgress(Math.min(0.995, m.bytes / S.scanUsed));
      if (m.path) {
        const name = Fmt.baseName(m.path);
        const dir = Fmt.dirOf(m.path);
        $('#scan-path').innerHTML = Fmt.esc(Fmt.middle(dir, 90)) + '\\<b>' + Fmt.esc(name) + '</b>';
        if (Math.random() < 0.4) FX.text(name);
      }
    } else if (m.type === 'giant') {
      if (S.screen !== 'scan') return;
      S.live.push(m);
      S.live.sort((a, b) => b.bytes - a.bytes);
      S.live = S.live.slice(0, 6);
      renderLive();
      FX.text(Fmt.baseName(m.path));
    } else if (m.type === 'done') {
      finishScan(m);
    } else if (m.type === 'error') {
      toast('err', t('scan.errStopped'), Fmt.esc(m.code === 'engine' ? t('scan.errEngine', { code: String(m.detail) }) : (m.error || '')));
      setScreen(S.hasResults ? 'results' : 'home');
    } else if (m.type === 'cancelled') {
      if (S.screen === 'scan') setScreen(S.hasResults ? 'results' : 'home');
    }
  }

  // live list of the giants spotted: reuses existing rows, animates only the new ones
  function renderLive() {
    const ol = $('#live-list');
    const existing = new Map();
    for (const li of ol.children) existing.set(li.dataset.path, li);
    const keep = new Set();
    S.live.forEach((g, idx) => {
      keep.add(g.path);
      let li = existing.get(g.path);
      if (!li) {
        const c = (CAT[g.cat] || CAT.other).color;
        li = document.createElement('li');
        li.className = 'new';
        li.addEventListener('animationend', () => li.classList.remove('new'), { once: true });
        li.dataset.path = g.path;
        li.style.setProperty('--c', c);
        li.innerHTML = '<div class="tile" style="--c:' + c + '">' + Fmt.catIcon(g.cat) + '</div><div style="min-width:0"><div class="live-name">' + Fmt.esc(Fmt.baseName(g.path)) + '</div><div class="live-dir">' + Fmt.esc(Fmt.middle(Fmt.dirOf(g.path), 48)) + '</div></div><div class="live-size">' + Fmt.bytes(g.bytes) + '</div>';
      }
      if (ol.children[idx] !== li) ol.insertBefore(li, ol.children[idx] || null);
    });
    for (const [p, li] of existing) if (!keep.has(p)) li.remove();
  }

  async function finishScan(m) {
    S.summary = m.summary;
    S.hasResults = true;
    S.focusId = 0;
    S.cat = null; S.q = ''; S.old = false;
    $('#search').value = '';
    $('#t-old').classList.remove('on');
    FX.setProgress(1);
    rollTarget.files = m.summary.files; rollTarget.bytes = m.summary.bytes; rollTarget.dirs = m.summary.dirs;
    try {
      const tree = await Api.query('tree', { id: 0, depth: 6, minFrac: 0.0012 });
      setScreen('results');
      requestAnimationFrame(() => {
        Galaxy.resize();
        Galaxy.setData(tree);
        placeHole();
        setTimeout(() => FX.shock([255, 190, 140]), 350);
        Universe.pulse(1);
      });
      renderTitlebar();
      await Promise.all([refreshFocusInfo(), refreshList(false), refreshCats()]);
      refreshRecycle();
      const ms = m.summary.ms || (performance.now() - S.scanStart);
      const text = t('scan.doneText', { files: t('count.files', { n: m.summary.files }), time: Fmt.duration(ms) }) +
        (m.summary.denied ? ' · ' + t('scan.denied', { n: m.summary.denied }) : '');
      toast('hot', t('scan.done'), Fmt.esc(text), null, 5000);
    } catch (e) {
      toast('err', t('res.errRead'), Fmt.esc(e.message || e));
      setScreen('home');
    }
  }

  // ================================================================ RESULTS
  function renderTitlebar() {
    const s = S.summary;
    if (!s) return;
    $('#tb-root span').textContent = s.root;
    $('#tb-stats').textContent = [t('count.files', { n: s.files }), t('count.folders', { n: s.dirs }), Fmt.duration(s.ms), t('tb.engine', { engine: engineName() })].join(' · ');
  }

  async function refreshFocusInfo() {
    const [info, anc] = await Promise.all([Api.query('dirInfo', { id: S.focusId }), Api.query('ancestors', { id: S.focusId })]);
    S.focusInfo = info;
    rollTarget.focus = info.b;
    $('#crumbs').innerHTML = anc.map((a, i) => (i ? '<span class="sep">›</span>' : '') + '<button data-id="' + a.id + '"' + (a.id === S.focusId ? ' class="cur"' : '') + '>' + Fmt.esc(a.n) + '</button>').join('');
    $('#focus-meta').textContent = t('count.files', { n: info.f }) + ' · ' + t('count.folders', { n: info.dirs });
    if (!S.pinned || S.pinned.k === 'd') showInspector(null);
  }

  async function refreshCats() {
    S.cats = await Api.query('catStats', { id: S.focusId });
    renderCats();
  }

  function renderCats() {
    const cs = S.cats;
    if (!cs) return;
    const total = Math.max(1, cs.total);
    const bars = cs.cats.filter((c) => c.b / total > 0.002).map((c) => '<i data-cat="' + c.id + '" class="' + (S.cat === c.id ? 'on' : '') + '" style="--c:' + CAT[c.id].color + ';flex-grow:' + c.b + '" title="' + Fmt.esc(CAT[c.id].label + ' · ' + Fmt.bytes(c.b)) + '"></i>');
    if (cs.small / total > 0.002) bars.push('<i class="small" style="flex-grow:' + cs.small + '" title="' + Fmt.esc(t('res.smallFiles', { size: Fmt.bytes(cs.small) })) + '"></i>');
    const dna = $('#dna');
    dna.innerHTML = bars.join('');
    dna.classList.toggle('filtered', !!S.cat);
    const chips = $('#chips');
    chips.innerHTML = cs.cats.slice(0, 9).map((c) => '<button class="chip' + (S.cat === c.id ? ' on' : '') + '" data-cat="' + c.id + '" style="--c:' + CAT[c.id].color + '"><span class="dot"></span>' + Fmt.esc(CAT[c.id].label) + ' <b>' + Fmt.bytes(c.b) + '</b></button>').join('');
    chips.classList.toggle('filtered', !!S.cat);
  }

  async function refreshList(animate) {
    const token = (S.listToken = (S.listToken || 0) + 1);
    let items, meta;
    if (S.tab === 'giants') {
      const r = await Api.query('giants', { id: S.focusId, limit: 1500, cat: S.cat, q: S.q || null, before: S.old ? Date.now() - YEAR : 0 });
      items = r.items; meta = { count: r.count, bytes: r.bytes };
    } else {
      const r = await Api.query('children', { id: S.focusId, limit: 1500 });
      items = r.items.map((x) => Object.assign(x, { p: Fmt.join(r.base, x.n) }));
      const q = (S.q || '').toLowerCase();
      items = items.filter((x) => (!S.cat || (x.k === 'f' && x.c === S.cat) || (x.k === 'd' && x.dom === S.cat)) && (!q || x.n.toLowerCase().includes(q)) && (!S.old || x.k === 'd' || x.m < Date.now() - YEAR));
      meta = { count: items.length, bytes: items.reduce((s, x) => s + x.b, 0), small: r.small, more: r.more };
    }
    if (token !== S.listToken) return;
    if (S.hideLocked) items = items.filter((x) => classify(x).level !== 'locked');
    items.forEach((x) => { x.key = itemKey(x); });
    S.items = items;
    S.listMeta = meta;
    S.maxBytes = items.reduce((m, x) => Math.max(m, x.b), 1);
    list.setItems(items, animate);
    $('#panel-count').innerHTML = '<b>' + Fmt.int(meta.count) + '</b> ' + Fmt.esc(t(S.tab === 'giants' ? 'word.files' : 'word.items', { n: meta.count })) + ' · <b>' + Fmt.bytes(meta.bytes) + '</b>';
    let empty = $('#list-empty');
    if (!items.length) {
      if (!empty) { empty = document.createElement('div'); empty.id = 'list-empty'; empty.className = 'list-empty'; $('#list').appendChild(empty); }
      empty.innerHTML = '<div class="big">' + Fmt.esc(t('res.emptyTitle')) + '</div>' + Fmt.esc(t(S.cat || S.q || S.old ? 'res.emptyFiltered' : 'res.emptyClean'));
    } else if (empty) empty.remove();
  }

  function renderRow(it, i, el) {
    const cls = classify(it);
    const locked = cls.level === 'locked';
    const sel = S.selection.has(it.key);
    const c = colorOf(it);
    el.className = 'row' + (sel ? ' sel' : '') + (it.k === 'd' ? ' dir' : '') + (S.pinned && S.pinned.key === it.key ? ' hl' : '');
    el.style.setProperty('--c', c);
    const tagLevel = cls.level === 'ok' ? (cls.label ? 'ok' : '') : cls.level;
    const tag = tagLevel ? '<span class="tag ' + tagLevel + '" title="' + Fmt.esc(cls.tip) + '">' + Fmt.esc(cls.label) + '</span>' : '';
    const sub = it.k === 'd' ? t('count.files', { n: it.f }) : Fmt.ago(it.m);
    const dir = it.k === 'd' ? '' : Fmt.dirOf(it.p);
    const w = Math.max(2, Math.round((it.b / S.maxBytes) * 100));
    el.innerHTML =
      (locked ? '<span class="ck lock" title="' + Fmt.esc(cls.tip) + '">' + Fmt.icon('i-lock') + '</span>' : '<button class="ck" data-act="sel" title="' + Fmt.esc(t('act.select')) + '">' + Fmt.icon('i-check') + '</button>') +
      '<span class="rank">' + String(i + 1).padStart(2, '0') + '</span>' +
      '<div class="tile">' + iconOf(it) + '</div>' +
      '<div class="cell-main"><div class="r-name">' + Fmt.esc(it.n) + '</div><div class="r-sub">' + tag + '<span class="r-path">' + Fmt.esc(it.k === 'd' ? sub : sub + ' · ' + Fmt.middle(dir, 64)) + '</span></div></div>' +
      '<div class="cell-side"><div class="r-size">' + Fmt.bytesHtml(it.b) + '</div><div class="r-bar"><i style="width:' + w + '%"></i></div></div>' +
      '<div class="r-acts">' +
      (it.k === 'd' ? '<button class="ibtn" data-act="enter" title="' + Fmt.esc(t('act.enter')) + '">' + Fmt.icon('i-enter') + '</button>' : '<button class="ibtn" data-act="locate" title="' + Fmt.esc(t('act.locate')) + '">' + Fmt.icon('i-spiral') + '</button>') +
      '<button class="ibtn" data-act="reveal" title="' + Fmt.esc(t('act.reveal')) + '">' + Fmt.icon('i-reveal') + '</button>' +
      (!locked ? '<button class="ibtn hot" data-act="dust" title="' + Fmt.esc(t('act.dustNow')) + '">' + Fmt.icon('i-trash') + '</button>' : '') +
      '</div>';
  }

  // ---------------------------------------------------------------- galaxy navigation
  async function focusDir(id, opts) {
    opts = opts || {};
    if (S.removing) return;
    const token = (S.focusToken = (S.focusToken || 0) + 1);
    try {
      const tree = await Api.query('tree', { id, depth: 6, minFrac: 0.0012 });
      if (token !== S.focusToken) return;
      if (!Galaxy.node('d' + id)) {
        const anc = await Api.query('ancestors', { id });
        for (let k = 1; k < anc.length; k++) {
          if (!Galaxy.node('d' + anc[k].id)) {
            const sub = await Api.query('tree', { id: anc[k - 1].id, depth: 1, minFrac: 0 });
            Galaxy.graft(sub);
          }
        }
      }
      Galaxy.graft(tree);
      Galaxy.focusDir(id, opts.animate !== false);
      S.focusId = id;
      if (S.pinned && S.pinned.k === 'd') S.pinned = null;
      await Promise.all([refreshFocusInfo(), refreshList(false), refreshCats()]);
      $('#list').scrollTop = 0;
      if (opts.pulse) setTimeout(() => Galaxy.pulse(opts.pulse), 950);
    } catch (e) {
      toast('err', t('res.errFolder'), Fmt.esc(e.message || e));
    }
  }

  function goUp() {
    if (!S.focusInfo || S.focusInfo.parent < 0) return;
    focusDir(S.focusInfo.parent);
  }

  async function locateFile(it) {
    if (it.k !== 'f') return;
    await focusDir(it.d, { pulse: 'f' + it.i });
  }

  // ---------------------------------------------------------------- inspector
  function showInspector(it, transient) {
    const el = $('#inspector');
    const target = it || S.pinned || null;
    if (!target) { el.classList.add('empty'); el._key = null; return; }
    if (el._key === (target.key || itemKey(target)) + (transient ? 't' : '') && !target._focus) return;
    el._key = (target.key || itemKey(target)) + (transient ? 't' : '');
    el.classList.remove('empty');
    const isDir = target.k === 'd';
    const cls = target._focus ? null : classify(target);
    const c = colorOf(target);
    const preview = !transient && !isDir && S.pinned && S.pinned.key === target.key ? Knowledge.previewKind(target.n) : null;
    const stat = (value, label, title) => '<div><b' + (title ? ' title="' + Fmt.esc(title) + '"' : '') + '>' + value + '</b><span>' + Fmt.esc(label) + '</span></div>';
    const btn = (act, icon, label) => '<button class="btn ghost small" data-iact="' + act + '">' + Fmt.icon(icon) + '<span>' + Fmt.esc(label) + '</span></button>';
    let html = '';
    if (preview) {
      const url = Fmt.fileUrl(target.p);
      html += '<div class="insp-preview">' + (preview === 'image' ? '<img alt="" src="' + Fmt.esc(url) + '">' : '<video muted loop autoplay playsinline preload="metadata" src="' + Fmt.esc(url) + '"></video>') + '</div>';
    }
    const ext = Knowledge.extOf(target.n);
    const kind = target._focus ? t('insp.current') : isDir ? t('insp.folder') : (CAT[target.c] || CAT.other).label + (ext ? ' · .' + ext : '');
    html += '<div class="insp-body"><div class="insp-top"><div class="tile" style="--c:' + c + '">' + iconOf(target) + '</div><div style="min-width:0"><div class="insp-name">' + Fmt.esc(target.n) + '</div>' +
      '<div class="insp-kind">' + Fmt.esc(kind) + '</div></div></div>' +
      '<div class="insp-path">' + Fmt.esc(target.p) + '</div><div class="insp-stats">';
    const share = S.summary && S.summary.bytes ? target.b / S.summary.bytes : 0;
    if (isDir) {
      html += stat(Fmt.bytes(target.b), t('insp.onDisk')) + stat(Fmt.int(target.f), t('word.files', { n: target.f })) + stat(Fmt.pct(share), t('insp.ofTotal'));
    } else {
      // when the space used on disk differs a lot from the size (compressed, sparse or cloud-only file), say so
      const differs = target.s != null && Math.abs(target.s - target.b) > Math.max(4096, target.b * 0.1);
      html += stat(Fmt.bytes(target.b), t('insp.onDisk')) + stat(Fmt.esc(Fmt.ago(target.m)), t('insp.modified'), Fmt.date(target.m)) +
        (differs ? stat(Fmt.bytes(target.s), t('insp.realSize')) : stat(Fmt.pct(share), t('insp.ofTotal')));
    }
    html += '</div>';
    if (cls && cls.tip) html += '<div class="insp-tip ' + cls.level + '">' + Fmt.icon(cls.level === 'ok' ? 'i-bulb' : cls.level === 'locked' ? 'i-lock' : 'i-warn') + '<div>' + Fmt.esc(cls.tip) + '</div></div>';
    if (!transient) {
      html += '<div class="insp-acts">';
      if (target._focus) {
        if (target.parent >= 0) html += btn('up', 'i-up', t('insp.up'));
        html += btn('reveal', 'i-reveal', t('insp.show'));
      } else {
        if (isDir) html += btn('enter', 'i-enter', t('insp.enter'));
        html += btn('reveal', 'i-reveal', t('insp.show'));
        if (!isDir && Knowledge.isOpenable(target.n)) html += btn('open', 'i-open', t('insp.open'));
        if (cls.level !== 'locked') html += btn('sel', 'i-select', t(S.selection.has(itemKey(target)) ? 'insp.deselect' : 'insp.select'));
      }
      html += '</div>';
    }
    html += '</div>';
    el.innerHTML = html;
    el._item = target;
    const media = $('img, video', el);
    if (media) {
      media.addEventListener(media.tagName === 'IMG' ? 'load' : 'loadeddata', () => media.classList.add('ok'));
      media.addEventListener('error', () => { const pv = $('.insp-preview', el); if (pv) pv.remove(); });
    }
  }

  function pin(it) {
    S.pinned = it ? Object.assign({}, it, { key: itemKey(it) }) : null;
    $('#inspector')._key = null;
    showInspector(null);
    list.refresh();
  }

  // ---------------------------------------------------------------- selection
  function toggleSelect(it, force) {
    const key = itemKey(it);
    const cls = classify(it);
    if (cls.level === 'locked') { toast('info', t('act.protected'), Fmt.esc(cls.tip)); return; }
    const on = force == null ? !S.selection.has(key) : force;
    if (on) S.selection.set(key, Object.assign({}, it, { key }));
    else S.selection.delete(key);
    syncSelection();
  }

  function clearSelection(silent) {
    S.selection.clear();
    if (!silent) syncSelection();
  }

  function syncSelection() {
    list.refresh();
    Galaxy.setMarked(new Set(S.selection.keys()));
    updateDock();
    if (S.pinned) { $('#inspector')._key = null; showInspector(null); }
  }

  function selectionBytes() {
    const sel = [...S.selection.values()];
    const dirs = sel.filter((x) => x.k === 'd').map((x) => x.p.toLowerCase() + '\\');
    return sel.reduce((s, x) => (dirs.some((d) => x.p.toLowerCase().startsWith(d)) ? s : s + x.b), 0);
  }

  function updateDock() {
    const n = S.selection.size;
    const show = n > 0 && S.screen === 'results';
    $('#dock').classList.toggle('show', show);
    $('#list').classList.toggle('with-dock', show);
    if (!n) return;
    rollTarget.dock = selectionBytes();
    const files = [...S.selection.values()].filter((x) => x.k === 'f').length;
    const dirs = n - files;
    const parts = [];
    if (files) parts.push(t('count.files', { n: files }));
    if (dirs) parts.push(t('count.folders', { n: dirs }));
    $('#dock-count').textContent = t('dock.selected', { what: parts.join(' + '), n });
  }

  // ---------------------------------------------------------------- pulverize
  function openConfirm(items) {
    items = items || [...S.selection.values()];
    if (!items.length) return;
    const n = items.length;
    const total = items.reduce((s, x) => s + x.b, 0);
    const [num, unit] = Fmt.bytesParts(total);
    const risky = items.filter((x) => classify(x).level === 'danger');
    const cloud = items.filter((x) => classify(x).id === 'onedrive');
    const root = $('#modal-root');
    root.innerHTML = '<div class="modal" role="dialog" aria-modal="true">' +
      '<h2>' + Fmt.esc(t('confirm.title', { n })) + '</h2>' +
      '<p class="sub">' + Fmt.esc(t('confirm.sub', { n })) + '</p>' +
      '<div class="modal-big"><b>' + num + '</b><span>' + unit + '</span></div>' +
      '<div class="modal-list">' + items.slice(0, 60).map((x) => {
        const cl = classify(x);
        return '<div class="mitem' + (cl.level === 'danger' ? ' danger' : '') + '"><div class="tile" style="--c:' + colorOf(x) + '">' + iconOf(x) + '</div><div style="min-width:0"><div class="mitem-name">' + Fmt.esc(x.n) + '</div><div class="mitem-path">' + Fmt.esc(Fmt.middle(x.p, 70)) + '</div></div><div class="mitem-size">' + Fmt.bytes(x.b) + '</div></div>';
      }).join('') + (n > 60 ? '<div class="mitem-path" style="text-align:center;padding:6px">' + Fmt.esc(t('confirm.more', { n: n - 60 })) + '</div>' : '') + '</div>' +
      (risky.length ? '<div class="warnbox">' + Fmt.icon('i-warn') + '<div><b>' + Fmt.esc(t('confirm.risky', { n: risky.length })) + '</b> ' + Fmt.esc(classify(risky[0]).tip) + '</div></div>' : '') +
      (cloud.length ? '<div class="warnbox soft">' + Fmt.icon('i-info') + '<div>' + Fmt.esc(t('confirm.cloud', { n: cloud.length })) + '</div></div>' : '') +
      '<div class="seg" id="seg-mode">' +
      '<button data-mode="trash" class="' + (S.mode === 'trash' ? 'on' : '') + '">' + Fmt.icon('i-trash') + '<b>' + Fmt.esc(t('confirm.trash')) + '</b><span>' + Fmt.esc(t('confirm.trashSub')) + '</span></button>' +
      '<button data-mode="permanent" class="perm ' + (S.mode === 'permanent' ? 'on' : '') + '">' + Fmt.icon('i-bolt') + '<b>' + Fmt.esc(t('confirm.perm')) + '</b><span>' + Fmt.esc(t('confirm.permSub')) + '</span></button></div>' +
      '<div class="modal-foot"><button class="btn ghost" data-close>' + Fmt.esc(t('common.cancel')) + '</button><button class="hold" id="hold"><span class="hold-fill"></span><span class="hold-label">' + Fmt.icon('i-spiral') + '<span>' + Fmt.esc(t('confirm.hold')) + '</span></span></button></div></div>';
    root.classList.add('open');
    root.onclick = (e) => { if (e.target === root || e.target.closest('[data-close]')) closeModal(); };
    $$('#seg-mode button', root).forEach((b) => { b.onclick = () => { S.mode = b.dataset.mode; $$('#seg-mode button', root).forEach((x) => x.classList.toggle('on', x === b)); }; });
    setupHold($('#hold'), () => { closeModal(); pulverize(items, S.mode); });
    setTimeout(() => $('#hold').focus(), 60);
  }

  function closeModal() {
    const root = $('#modal-root');
    root.classList.remove('open');
    setTimeout(() => { if (!root.classList.contains('open')) root.innerHTML = ''; }, 400);
  }

  // "hold to confirm" button: a timer decides when it fires, the animation only shows it
  function setupHold(btn, done) {
    const DUR = 1050;
    let p = 0, holding = false, fired = false, t0 = 0, timer = 0, raf = 0, relAt = 0, relP = 0;
    const paint = () => {
      const now = performance.now();
      p = holding ? Math.min(1, (now - t0) / DUR) : Math.max(0, relP - (now - relAt) / 350);
      btn.style.setProperty('--p', p.toFixed(4));
      if ((holding && p < 1) || (!holding && p > 0)) raf = requestAnimationFrame(paint);
    };
    const start = (e) => {
      if (e) e.preventDefault();
      if (fired || holding) return;
      holding = true;
      btn.classList.add('holding');
      t0 = performance.now() - p * DUR;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(paint);
      timer = setTimeout(() => {
        if (!holding || fired) return;
        fired = true;
        btn.style.setProperty('--p', '1');
        Universe.pulse(0.5);
        done();
      }, Math.max(0, (1 - p) * DUR));
    };
    const stop = () => {
      if (!holding) return;
      holding = false;
      clearTimeout(timer);
      btn.classList.remove('holding');
      relAt = performance.now(); relP = p;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(paint);
    };
    btn.addEventListener('pointerdown', start);
    btn.addEventListener('pointerup', stop);
    btn.addEventListener('pointerleave', stop);
    btn.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) start(e); });
    btn.addEventListener('keyup', (e) => { if (e.key === 'Enter' || e.key === ' ') stop(); });
  }

  async function pulverize(items, mode) {
    if (S.removing) return;
    S.removing = true;
    $('#dock-go').disabled = true;
    let freed = 0, okCount = 0;
    const errors = [];
    const byKey = new Map(items.map((x) => [itemKey(x), x]));
    const off = Api.on('remove:progress', (res) => {
      const key = res.ref.k === 'f' ? 'f' + res.ref.i : 'd' + res.ref.id;
      const it = byKey.get(key);
      if (res.ok) {
        okCount++;
        freed += res.bytes || 0;
        S.selection.delete(key);
        vanish(key, it);
      } else {
        errors.push({ it, error: res.error });
        const el = list.elFor(key);
        if (el) { el.classList.remove('err'); void el.offsetWidth; el.classList.add('err'); }
      }
      updateDock();
    });
    try {
      await Api.remove(items.map(refOf), mode);
    } catch (e) {
      errors.push({ it: null, error: e.message || String(e) });
    }
    off();
    await new Promise((r) => setTimeout(r, 650));
    S.removing = false;
    $('#dock-go').disabled = false;
    Galaxy.setMarked(new Set(S.selection.keys()));
    await afterRemoval();
    if (okCount) {
      const size = Fmt.bytes(freed);
      const trash = mode === 'trash';
      toast('ok', t(trash ? 'done.trashTitle' : 'done.permTitle', { size }), Fmt.esc(t(trash ? 'done.trashText' : 'done.permText', { n: okCount })),
        trash ? [{ label: t('rb.empty'), run: emptyRecycleFlow }, { label: t('rb.open'), run: () => Api.openRecycle() }] : null, 9000);
      FX.shock([255, 160, 120]);
      refreshRecycle();
    }
    if (errors.length) {
      const lines = errors.slice(0, 4).map((e) => '<b>' + Fmt.esc(e.it ? e.it.n : t('common.error')) + '</b>: ' + Fmt.esc(e.error)).join('<br>');
      toast('err', t('done.errTitle', { n: errors.length }), lines + (errors.length > 4 ? '<br>…' : ''), null, 12000);
    }
  }

  // effect: the row dissolves into dust that flies into the black hole
  function vanish(key, it) {
    const color = it ? colorOf(it) : '#ff8a3d';
    const el = list.elFor(key);
    if (el && el.getBoundingClientRect().height) {
      const r = el.getBoundingClientRect();
      const listRect = $('#list').getBoundingClientRect();
      if (r.bottom > listRect.top && r.top < listRect.bottom) {
        el.classList.add('vanish');
        FX.dustRect(r, color, { sweep: 0.7 });
      }
    } else {
      const pt = Galaxy.arcPoint(key);
      if (pt) FX.dustPoint(pt.x, pt.y, color, 220, 40);
    }
    Galaxy.applyRemoval(key, it ? it.b : 0);
  }

  async function afterRemoval() {
    try {
      S.summary = await Api.query('summary');
      renderTitlebar();
      // if the folder we are looking at is gone, climb to the closest ancestor that still exists
      const anc = await Api.query('ancestors', { id: S.focusId });
      let alive = 0;
      for (const a of anc) {
        if (a.id !== 0) {
          const ok = await Api.query('resolve', { items: [{ k: 'd', id: a.id }] });
          if (!ok.length) break;
        }
        alive = a.id;
        const info = await Api.query('dirInfo', { id: a.id });
        Galaxy.setDirBytes(a.id, info.b);
      }
      if (alive !== S.focusId) { await focusDir(alive); return; }
      const tree = await Api.query('tree', { id: S.focusId, depth: 6, minFrac: 0.0012 });
      Galaxy.graft(tree);
      if (S.pinned && !S.items.some((x) => x.key === S.pinned.key)) S.pinned = null;
      await Promise.all([refreshFocusInfo(), refreshList(true), refreshCats()]);
    } catch (e) { /* the next navigation realigns everything */ }
  }

  // ---------------------------------------------------------------- recycle bin
  function renderRecycleLabel() {
    $('#tb-recycle-label').textContent = S.recycle && S.recycle.bytes ? t('tb.recycleSize', { size: Fmt.bytes(S.recycle.bytes) }) : t('tb.recycle');
  }

  async function refreshRecycle() {
    try {
      S.recycle = await Api.recycleInfo();
      renderRecycleLabel();
    } catch (e) { /* optional */ }
  }

  function emptyRecycleFlow() {
    const info = S.recycle;
    const root = $('#modal-root');
    const parts = info ? Fmt.bytesParts(info.bytes) : null;
    root.innerHTML = '<div class="modal"><h2>' + Fmt.esc(t('rb.title')) + '</h2><p class="sub">' + t('rb.sub') + '</p>' +
      '<div class="modal-big"><b>' + (parts ? parts[0] : '?') + '</b><span>' + (parts ? parts[1] + ' · ' + Fmt.esc(t('count.items', { n: info.items })) : '') + '</span></div>' +
      '<div class="modal-foot"><button class="btn ghost" data-close>' + Fmt.esc(t('common.cancel')) + '</button><button class="btn ghost" data-open>' + Fmt.esc(t('rb.open')) + '</button>' +
      '<button class="hold" id="hold"><span class="hold-fill"></span><span class="hold-label">' + Fmt.icon('i-trash') + '<span>' + Fmt.esc(t('rb.hold')) + '</span></span></button></div></div>';
    root.classList.add('open');
    root.onclick = (e) => {
      if (e.target === root || e.target.closest('[data-close]')) closeModal();
      if (e.target.closest('[data-open]')) { closeModal(); Api.openRecycle(); }
    };
    setupHold($('#hold'), async () => {
      closeModal();
      const close = toast('info', t('rb.emptying'), Fmt.esc(t('rb.emptyingText')), null, 0);
      const ok = await Api.emptyRecycle().catch(() => false);
      close();
      if (ok) {
        toast('ok', t('rb.emptied'), Fmt.esc(info ? t('rb.emptiedText', { size: Fmt.bytes(info.bytes) }) : t('rb.emptiedNoSize')));
        FX.shock([140, 220, 255]);
        Universe.pulse(1);
      } else toast('err', t('rb.failed'));
      refreshRecycle();
    });
  }

  // ---------------------------------------------------------------- tooltip and menus
  const tip = $('#tooltip');
  function showTooltip(html, x, y) {
    tip.innerHTML = html;
    tip.classList.add('show');
    const w = tip.offsetWidth, h = tip.offsetHeight;
    let tx = x + 16, ty = y + 18;
    if (tx + w > innerWidth - 8) tx = x - w - 12;
    if (ty + h > innerHeight - 8) ty = y - h - 12;
    tip.style.transform = 'translate(' + tx + 'px,' + ty + 'px)';
  }
  function hideTooltip() { tip.classList.remove('show'); }

  const menu = $('#menu');
  function openMenu(x, y, entries, opts) {
    opts = opts || {};
    menu.innerHTML = entries.map((e, i) => (e === '-' ? '<hr>' :
      '<button role="menuitem" data-i="' + i + '" class="' + (e.hot ? 'hot' : '') + (e.on ? ' on' : '') + '"' + (e.disabled ? ' disabled' : '') + '>' +
      Fmt.icon(e.icon) + '<span class="m-label">' + Fmt.esc(e.label) + '</span>' + (e.sub ? '<span class="m-sub">' + Fmt.esc(e.sub) + '</span>' : '') + '</button>')).join('');
    menu.classList.add('show');
    menu._owner = opts.owner || null;
    const w = menu.offsetWidth, h = menu.offsetHeight;
    const left = opts.alignRight ? x - w : x;
    menu.style.left = Math.max(8, Math.min(left, innerWidth - w - 8)) + 'px';
    menu.style.top = Math.min(y, innerHeight - h - 8) + 'px';
    menu.onclick = (ev) => { const b = ev.target.closest('button'); if (!b) return; closeMenu(); entries[+b.dataset.i].run(); };
  }
  function closeMenu() { menu.classList.remove('show'); menu._owner = null; }

  function itemMenu(it, x, y) {
    const cls = classify(it);
    const sel = S.selection.has(itemKey(it));
    const entries = [];
    if (it.k === 'd') entries.push({ icon: 'i-enter', label: t('act.enter'), run: () => focusDir(it.id) });
    else entries.push({ icon: 'i-spiral', label: t('act.locate'), run: () => locateFile(it) });
    entries.push({ icon: 'i-reveal', label: t('act.reveal'), run: () => act('reveal', it) });
    if (it.k === 'f' && Knowledge.isOpenable(it.n)) entries.push({ icon: 'i-open', label: t('act.open'), run: () => act('open', it) });
    entries.push({ icon: 'i-copy', label: t('act.copyPath'), run: () => { Api.copy(it.p); toast('ok', t('act.copied'), Fmt.esc(Fmt.middle(it.p, 80)), null, 2500); } });
    entries.push('-');
    entries.push({ icon: 'i-select', label: t(sel ? 'act.removeSel' : 'act.addSel'), disabled: cls.level === 'locked', run: () => toggleSelect(it) });
    entries.push({ icon: 'i-trash', label: t('act.dust'), hot: true, disabled: cls.level === 'locked', run: () => openConfirm([Object.assign({}, it, { key: itemKey(it) })]) });
    openMenu(x, y, entries);
  }

  async function act(what, it) {
    try {
      if (what === 'reveal') await Api.reveal(refOf(it));
      if (what === 'open') await Api.open(refOf(it));
    } catch (e) { toast('err', t('act.failed'), Fmt.esc(String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''))); }
  }

  // ---------------------------------------------------------------- galaxy -> item
  function nodeItem(n) {
    if (!n || n.core) return null;
    if (n.k === 'f') return { k: 'f', i: n.i, n: n.n, p: n.path, b: n.b, c: n.c, m: n.m, d: n.parent ? n.parent.id : 0 };
    if (n.k === 'd') return { k: 'd', id: n.id, n: n.n, p: n.path, b: n.b, f: n.f, dom: n.dom, parent: n.parent ? n.parent.id : -1 };
    return null;
  }

  function galaxyHover(n, ev) {
    if (!n) { hideTooltip(); if (S.hoverItem) { S.hoverItem = null; $('#inspector')._key = null; showInspector(null); } return; }
    if (n.core) {
      const p = S.focusInfo && S.focusInfo.parent >= 0;
      if (p) showTooltip('<div class="tt-name">' + Fmt.esc(t('gal.up')) + '</div><div class="tt-meta">' + Fmt.esc(t('gal.upHint')) + '</div>', ev.clientX, ev.clientY);
      else hideTooltip();
      return;
    }
    const total = S.focusInfo ? S.focusInfo.b : 0;
    const name = n.k === 'r' ? t('gal.small', { n: n.f }) : n.n;
    const extra = n.k === 'd' ? ' · ' + Fmt.esc(t('count.files', { n: n.f })) : n.k === 'f' ? ' · ' + Fmt.esc((CAT[n.c] || CAT.other).label) : '';
    const meta = '<b>' + Fmt.bytes(n.b) + '</b> · ' + Fmt.pct(total ? n.b / total : 0) + extra;
    showTooltip('<div class="tt-name">' + Fmt.esc(name) + '</div><div class="tt-meta">' + meta + '</div>', ev.clientX, ev.clientY);
    const it = nodeItem(n);
    if (it) { it.key = itemKey(it); S.hoverItem = it; showInspector(it, true); }
  }

  function galaxyClick(n, ev) {
    if (n.core) { goUp(); return; }
    if (n.k === 'd') focusDir(n.id);
    else if (n.k === 'f') {
      const it = nodeItem(n);
      if (ev.ctrlKey || ev.shiftKey) toggleSelect(it);
      else { pin(it); list.scrollToKey('f' + n.i); }
    } else if (n.k === 'r' && n.id !== S.focusId) focusDir(n.id);
  }

  // ================================================================ event wiring
  let list;
  function wire() {
    list = new VList($('#list'), $('#list-inner'), 62, renderRow);

    $('#drives').addEventListener('click', (e) => { const b = e.target.closest('.drive[data-root]'); if (b) startScan(b.dataset.root); });
    $('#drives').addEventListener('mouseover', (e) => {
      const b = e.target.closest('.drive');
      if (!b || S.screen !== 'home') return;
      const r = b.getBoundingClientRect(), hr = $('#home-hole').getBoundingClientRect();
      Universe.setHole(hr.left + hr.width * 0.5 - (hr.left + hr.width * 0.5 - r.right) * 0.06, hr.top + hr.height * 0.5 + (r.top + r.height / 2 - (hr.top + hr.height / 2)) * 0.08, Math.min(hr.width * 0.46, hr.height * 0.4) * 1.04);
      Universe.setMode({ spin: 0.95, heat: 0.75 });
    });
    $('#drives').addEventListener('mouseleave', () => { if (S.screen === 'home') { placeHole(); Universe.setMode({ spin: 0.55, heat: 0.55 }); } });
    $('#pick-folder').onclick = async () => { const p = await Api.pickFolder(); if (p) startScan(p); };
    $('#back-results').onclick = () => setScreen('results');
    $('#scan-cancel').onclick = () => Api.cancelScan();
    $('#brand').onclick = () => { if (S.screen === 'results') { setScreen('home'); $('#back-results').hidden = !S.hasResults; } };
    $('#tb-new').onclick = () => { setScreen('home'); $('#back-results').hidden = !S.hasResults; };
    $('#tb-rescan').onclick = () => { if (S.scanRoot) startScan(S.scanRoot); };
    $('#tb-recycle').onclick = () => { refreshRecycle().then(emptyRecycleFlow); };
    $('#tb-lang').onclick = openLangMenu;

    $('#crumbs').addEventListener('click', (e) => { const b = e.target.closest('button[data-id]'); if (b) focusDir(+b.dataset.id); });
    $('#focus-reveal').onclick = () => act('reveal', { k: 'd', id: S.focusId });

    $('#tabs').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-tab]');
      if (!b || b.dataset.tab === S.tab) return;
      S.tab = b.dataset.tab;
      $$('#tabs button').forEach((x) => x.classList.toggle('on', x === b));
      $('#list').scrollTop = 0;
      refreshList(false);
    });
    const pickCat = (cat) => { S.cat = S.cat === cat ? null : cat; renderCats(); $('#list').scrollTop = 0; refreshList(false); };
    $('#chips').addEventListener('click', (e) => { const b = e.target.closest('[data-cat]'); if (b) pickCat(b.dataset.cat); });
    $('#dna').addEventListener('click', (e) => { const b = e.target.closest('[data-cat]'); if (b) pickCat(b.dataset.cat); });
    let qt = 0;
    $('#search').addEventListener('input', (e) => { clearTimeout(qt); qt = setTimeout(() => { S.q = e.target.value.trim(); $('#list').scrollTop = 0; refreshList(false); }, 180); });
    $('#t-old').onclick = (e) => { S.old = !S.old; e.currentTarget.classList.toggle('on', S.old); refreshList(false); };
    $('#t-hide').onclick = (e) => { S.hideLocked = !S.hideLocked; e.currentTarget.classList.toggle('on', S.hideLocked); refreshList(false); };

    $('#list').addEventListener('click', (e) => {
      const row = e.target.closest('.row');
      if (!row || !row._item) return;
      const it = row._item;
      const a = e.target.closest('[data-act]');
      if (a) {
        e.stopPropagation();
        const k = a.dataset.act;
        if (k === 'sel') toggleSelect(it);
        else if (k === 'reveal') act('reveal', it);
        else if (k === 'enter') focusDir(it.id);
        else if (k === 'locate') locateFile(it);
        else if (k === 'dust') openConfirm([Object.assign({}, it, { key: itemKey(it) })]);
        return;
      }
      if (e.ctrlKey || e.shiftKey) { toggleSelect(it); return; }
      pin(it);
      if (it.k === 'f') { const p = Galaxy.node('f' + it.i); if (p) Galaxy.pulse('f' + it.i); }
      else if (Galaxy.node('d' + it.id)) Galaxy.pulse('d' + it.id);
    });
    $('#list').addEventListener('dblclick', (e) => {
      const row = e.target.closest('.row');
      if (!row || !row._item || e.target.closest('[data-act]')) return;
      const it = row._item;
      if (it.k === 'd') focusDir(it.id); else locateFile(it);
    });
    $('#list').addEventListener('contextmenu', (e) => {
      const row = e.target.closest('.row');
      if (!row || !row._item) return;
      e.preventDefault();
      itemMenu(row._item, e.clientX, e.clientY);
    });

    $('#inspector').addEventListener('click', (e) => {
      const b = e.target.closest('[data-iact]');
      const it = $('#inspector')._item;
      if (!b || !it) return;
      const k = b.dataset.iact;
      if (k === 'up') goUp();
      else if (k === 'enter') focusDir(it.id);
      else if (k === 'reveal') act('reveal', it._focus ? { k: 'd', id: it.id } : it);
      else if (k === 'open') act('open', it);
      else if (k === 'sel') toggleSelect(it);
    });

    $('#dock-clear').onclick = () => clearSelection();
    $('#dock-go').onclick = () => openConfirm();

    Galaxy.init($('#galaxy'), $('#galaxy-glow'), $('#galaxy-canvas'), {
      onHover: galaxyHover,
      onClick: galaxyClick,
      onContext: (n, ev) => { const it = nodeItem(n); if (it) itemMenu(it, ev.clientX, ev.clientY); }
    });

    document.addEventListener('mousedown', (e) => { if (!e.target.closest('#menu, #tb-lang')) closeMenu(); });
    window.addEventListener('blur', closeMenu);
    document.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT') { if (e.key === 'Escape') e.target.blur(); return; }
      if (e.key === 'Escape') {
        if ($('#modal-root').classList.contains('open')) closeModal();
        else if (menu.classList.contains('show')) closeMenu();
        else if (S.screen === 'scan') Api.cancelScan();
        else if (S.selection.size) clearSelection();
      } else if (S.screen === 'results' && !$('#modal-root').classList.contains('open')) {
        if (e.key === 'Backspace') goUp();
        else if (e.key === 'Delete' && S.selection.size) openConfirm();
        else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); $('#search').focus(); }
      }
    });

    window.addEventListener('resize', () => requestAnimationFrame(placeHole));
    Api.on('scan:event', onScanEvent);

    // drop a folder (or a file) on the window to scan it
    let dragDepth = 0;
    document.addEventListener('dragenter', (e) => { e.preventDefault(); if (S.screen !== 'scan') { dragDepth++; document.body.classList.add('dragging'); } });
    document.addEventListener('dragover', (e) => { e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'; });
    document.addEventListener('dragleave', () => { dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) document.body.classList.remove('dragging'); });
    document.addEventListener('drop', (e) => {
      e.preventDefault();
      dragDepth = 0;
      document.body.classList.remove('dragging');
      if (S.screen === 'scan' || S.removing) return;
      const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      const p = f && Api.pathForFile ? Api.pathForFile(f) : '';
      if (p) startScan(p);
      else if (f) toast('info', t('drop.errTitle'), Fmt.esc(t('drop.errText')));
    });
  }

  // ================================================================ animation loop
  let last = performance.now();
  function loop(now) {
    const dt = Math.min(0.25, (now - last) / 1000);
    last = now;
    const s = 1 - Math.exp(-dt * 7);
    for (const k in roll) roll[k] += (rollTarget[k] - roll[k]) * s;
    if (S.screen === 'scan') {
      placeHole();
      $('#st-files').textContent = Fmt.int(roll.files);
      $('#st-dirs').textContent = Fmt.int(roll.dirs);
      $('#scan-bytes').innerHTML = Fmt.bytesHtml(roll.bytes);
      const el = (performance.now() - S.scanStart) / 1000;
      $('#st-time').innerHTML = Fmt.dec1(el) + '<small>' + Fmt.esc(t('unit.s')) + '</small>';
      $('#st-speed').innerHTML = Fmt.int(el > 0.3 ? roll.files / el : 0) + '<small>' + Fmt.esc(t('scan.perSec')) + '</small>';
      if (S.scanUsed) $('#scan-pct').textContent = Fmt.pctInt(Math.min(99, Math.floor((roll.bytes / S.scanUsed) * 100)) / 100);
    }
    if (S.screen === 'results') {
      $('#focus-big').innerHTML = Fmt.bytesHtml(roll.focus);
      if (S.selection.size) $('#dock-size').innerHTML = Fmt.bytesHtml(roll.dock);
      if (!Galaxy.zoom) placeHole();
    }
    Universe.frame(dt);
    Galaxy.frame(dt, now);
    FX.frame(dt);
    requestAnimationFrame(loop);
  }

  // ================================================================ boot
  function boot() {
    Universe.init($('#universe'));
    FX.init($('#fx'));
    wire();
    relocalize();
    setScreen('home');
    placeHole(true);
    loadHome().then(() => {
      if (params.get('scan')) startScan(params.get('scan'));
      else if (params.get('demo') === 'results' || params.get('demo') === 'scan') startScan('C:\\');
    });
    requestAnimationFrame(loop);
  }

  if (document.fonts && document.fonts.ready) document.fonts.ready.then(boot); else boot();
})();
