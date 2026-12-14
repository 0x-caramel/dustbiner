/* Dustbiner - locale-aware formatting and small helpers (numbers, sizes, dates, paths). */
(function () {
  'use strict';
  const t = I18n.t;

  // Intl formatters are rebuilt only when the language changes.
  let F = null;
  function fm() {
    const loc = I18n.locale();
    if (F && F.loc === loc) return F;
    F = {
      loc,
      nf0: new Intl.NumberFormat(loc, { maximumFractionDigits: 0 }),
      nf1: new Intl.NumberFormat(loc, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
      nf2: new Intl.NumberFormat(loc, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
      pc0: new Intl.NumberFormat(loc, { style: 'percent', maximumFractionDigits: 0 }),
      pc1: new Intl.NumberFormat(loc, { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 }),
      rtf: new Intl.RelativeTimeFormat(loc, { numeric: 'auto' }),
      dtf: new Intl.DateTimeFormat(loc, { day: 'numeric', month: 'short', year: 'numeric' }),
      units: I18n.raw('units.bytes') || ['B', 'KB', 'MB', 'GB', 'TB', 'PB']
    };
    return F;
  }

  function bytesParts(b) {
    const f = fm();
    b = Math.max(0, +b || 0);
    let u = 0;
    while (b >= 1024 && u < f.units.length - 1) { b /= 1024; u++; }
    let n;
    if (u === 0) n = f.nf0.format(b);
    else if (b >= 100) n = f.nf0.format(b);
    else if (b >= 10) n = f.nf1.format(b);
    else n = f.nf2.format(b);
    return [n, f.units[u]];
  }

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const Fmt = {
    bytesParts,
    bytes(b) { const p = bytesParts(b); return p[0] + ' ' + p[1]; },
    bytesHtml(b) { const p = bytesParts(b); return p[0] + '<small>' + p[1] + '</small>'; },
    int(n) { return fm().nf0.format(Math.round(+n || 0)); },
    dec1(n) { return fm().nf1.format(+n || 0); },
    pct(x) {
      const f = fm();
      x = +x || 0;
      if (x >= 0.1) return f.pc0.format(x);
      if (x >= 0.01) return f.pc1.format(x);
      if (x > 0) return '<' + f.pc0.format(0.01);
      return f.pc0.format(0);
    },
    pctInt(x) { return fm().pc0.format(+x || 0); },
    ago(ms) {
      if (!ms) return '—';
      const rtf = fm().rtf;
      const diff = (ms - Date.now()) / 1000;
      const a = Math.abs(diff);
      if (a < 3600) return rtf.format(Math.round(diff / 60), 'minute');
      if (a < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
      if (a < 86400 * 30) return rtf.format(Math.round(diff / 86400), 'day');
      if (a < 86400 * 365) return rtf.format(Math.round(diff / (86400 * 30.4)), 'month');
      return rtf.format(Math.round(diff / (86400 * 365)), 'year');
    },
    date(ms) { return ms ? fm().dtf.format(new Date(ms)) : '—'; },
    duration(ms) {
      const s = (ms || 0) / 1000;
      if (!(ms >= 1000)) return t('fmt.ms', { n: Math.max(1, Math.round(ms || 0)) });
      if (s < 60) return t('fmt.s', { n: fm().nf1.format(s) });
      return t('fmt.min', { m: Math.floor(s / 60), s: Math.round(s % 60) });
    },
    esc,
    // shortens a path in the middle, keeping its beginning and its end
    middle(str, max) {
      str = String(str || '');
      if (str.length <= max) return str;
      const keepEnd = Math.ceil(max * 0.62), keepStart = Math.max(3, max - keepEnd - 1);
      return str.slice(0, keepStart) + '…' + str.slice(str.length - keepEnd);
    },
    dirOf(p) { const i = p.lastIndexOf('\\'); return i > 2 ? p.slice(0, i) : p.slice(0, i + 1); },
    baseName(p) { const s = p.replace(/\\+$/, ''); return s.slice(s.lastIndexOf('\\') + 1) || p; },
    join(base, name) { return (base.endsWith('\\') ? base : base + '\\') + name; },
    fileUrl(p) {
      const parts = String(p).replace(/\\/g, '/').split('/');
      return 'file:///' + parts.map((s, i) => (i === 0 ? s : encodeURIComponent(s))).join('/');
    },
    hexRgb(hex) {
      const h = hex.replace('#', '');
      return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
    }
  };

  const CAT_ICON = { video: 'i-video', image: 'i-image', audio: 'i-audio', archive: 'i-archive', disk: 'i-disk', ai: 'i-ai', app: 'i-app', game: 'i-game', doc: 'i-doc', code: 'i-code', system: 'i-system', other: 'i-other' };
  Fmt.icon = (id, cls) => '<svg class="i' + (cls ? ' ' + cls : '') + '"><use href="#' + id + '"/></svg>';
  Fmt.catIcon = (cat) => Fmt.icon(CAT_ICON[cat] || 'i-other');

  window.Fmt = Fmt;
})();
