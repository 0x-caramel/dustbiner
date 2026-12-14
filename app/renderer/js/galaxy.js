/* Dustbiner - the "galaxy": a navigable radial diagram around the black hole.
   Each ring is one level of folders; the color tells which kind of file dominates inside. */
(function () {
  'use strict';
  const TAU = Math.PI * 2;
  const MAX_RINGS = 5;
  const RING_W = [1.3, 1.12, 1.0, 0.9, 0.8];
  const NEUTRAL = [74, 80, 122];

  const G = {
    container: null, canvas: null, glow: null, ctx: null, gctx: null,
    nodes: new Map(), root: null, focus: null,
    view: { w0: 0, w1: TAU, fd: 0 }, zoom: null,
    hover: null, marked: new Set(), pulseKey: null, pulseT: 0,
    reveal: 1, revealStart: 0, settleUntil: 0, dirty: true,
    w: 0, h: 0, cx: 0, cy: 0, R: 100, r0: 30, bounds: [], dpr: 1,
    cb: {}, measure: new Map(), dots: null, stripes: null, mouse: null
  };

  // ------------------------------------------------------------------ geometry
  function computeBounds() {
    const sum = RING_W.reduce((a, b) => a + b, 0);
    const thick = (G.R - G.r0) / sum;
    G.bounds = [G.r0];
    for (let i = 0; i < MAX_RINGS; i++) G.bounds.push(G.bounds[i] + thick * RING_W[i]);
    G.thick = thick;
  }
  function ringR(x) {
    if (x <= 0) return G.r0 + x * G.thick * RING_W[0];
    if (x >= MAX_RINGS) return G.bounds[MAX_RINGS] + (x - MAX_RINGS) * G.thick * RING_W[MAX_RINGS - 1];
    const k = Math.floor(x), f = x - k;
    return G.bounds[k] + f * (G.bounds[k + 1] - G.bounds[k]);
  }

  G.init = function (container, glowCanvas, canvas, callbacks) {
    G.container = container; G.canvas = canvas; G.glow = glowCanvas;
    G.ctx = canvas.getContext('2d');
    G.gctx = glowCanvas.getContext('2d');
    G.cb = callbacks || {};
    makePatterns();
    new ResizeObserver(() => G.resize()).observe(container);
    canvas.addEventListener('mousemove', onMove);
    canvas.addEventListener('mouseleave', () => { G.mouse = null; setHover(null, null); });
    canvas.addEventListener('click', onClick);
    canvas.addEventListener('contextmenu', onContext);
    G.resize();
  };

  G.resize = function () {
    // layout size (not affected by the CSS transforms of the screen transitions)
    G.dpr = Math.min(window.devicePixelRatio || 1, 2);
    G.w = G.container.clientWidth; G.h = G.container.clientHeight;
    if (!G.w || !G.h) return;
    G.canvas.width = Math.round(G.w * G.dpr); G.canvas.height = Math.round(G.h * G.dpr);
    G.glow.width = Math.round(G.w * 0.5); G.glow.height = Math.round(G.h * 0.5);
    G.cx = G.w / 2; G.cy = G.h / 2;
    G.R = Math.max(80, (Math.min(G.w, G.h) / 2 - 6) * 0.95);
    G.r0 = G.R * 0.27;
    computeBounds();
    G.dirty = true;
  };

  function makePatterns() {
    const d = document.createElement('canvas'); d.width = d.height = 6;
    const dc = d.getContext('2d'); dc.fillStyle = 'rgba(190,195,255,0.55)'; dc.beginPath(); dc.arc(3, 3, 0.9, 0, TAU); dc.fill();
    G.dots = G.ctx.createPattern(d, 'repeat');
    const s = document.createElement('canvas'); s.width = s.height = 10;
    const sc = s.getContext('2d'); sc.strokeStyle = 'rgba(255,90,120,0.9)'; sc.lineWidth = 2.2;
    sc.beginPath(); sc.moveTo(-2, 12); sc.lineTo(12, -2); sc.moveTo(-2, 2); sc.lineTo(2, -2); sc.moveTo(8, 12); sc.lineTo(12, 8); sc.stroke();
    G.stripes = G.ctx.createPattern(s, 'repeat');
  }

  // ------------------------------------------------------------------ data
  const keyOf = (d) => (d.k === 'f' ? 'f' + d.i : d.k === 'r' ? 'r' + d.id : 'd' + d.id);

  function colorFor(n) {
    if (n.k === 'r') return NEUTRAL;
    if (n.k === 'f') return Fmt.hexRgb((Knowledge.CAT_BY_ID[n.c] || Knowledge.CAT_BY_ID.other).color);
    let cat = n.dom, share = n.share || 0;
    const loc = n.path ? Knowledge.locationCategory(n.path) : null;
    if (loc) { cat = loc; share = 1; }
    if (!cat) return NEUTRAL;
    const c = Fmt.hexRgb(Knowledge.CAT_BY_ID[cat].color);
    const t = Math.max(0.18, Math.min(1, (share - 0.15) / 0.55));
    return [0, 1, 2].map((i) => Math.round(NEUTRAL[i] + (c[i] - NEUTRAL[i]) * t));
  }

  function ingest(data, parent, depth, seen) {
    const key = keyOf(data);
    let n = G.nodes.get(key);
    if (!n) { n = { key, alpha: G.reveal < 1 ? 1 : 0, x0: null, x1: null }; G.nodes.set(key, n); }
    seen.add(key);
    n.k = data.k; n.id = data.id; n.i = data.i; n.n = data.n; n.b = data.b; n.f = data.f; n.fl = data.fl; n.m = data.m;
    n.parent = parent; n.depth = depth; n.ghost = false;
    if (data.k === 'f') n.c = data.c;
    if (data.k === 'd') { n.dom = data.dom; n.share = data.share; }
    n.path = data.k === 'r' ? null : parent ? Fmt.join(parent.path, data.n) : data.n;
    n.rgb = colorFor(n);
    if (data.k === 'd' && Array.isArray(data.c)) n.kids = data.c.map((c) => ingest(c, n, depth + 1, seen));
    else if (data.k !== 'd') n.kids = null;
    return n;
  }

  function collect(n, out) { if (n.kids) for (const k of n.kids) { out.push(k); collect(k, out); } }

  function layout(n, a0, a1) {
    n.a0 = a0; n.a1 = a1;
    if (n.x0 == null) { n.x0 = a0; n.x1 = a1; }
    if (!n.kids || !n.kids.length) return;
    let sum = 0;
    for (const k of n.kids) if (!k.ghost) sum += Math.max(0, k.b);
    const denom = Math.max(sum, n.b, 1);
    let a = a0;
    for (const k of n.kids) {
      const w = k.ghost ? 0 : (a1 - a0) * Math.max(0, k.b) / denom;
      layout(k, a, a + w);
      a += w;
    }
  }

  G.setData = function (data) {
    G.nodes.clear();
    G.reveal = 0; G.revealStart = performance.now();
    G.root = ingest(data, null, 0, new Set());
    layout(G.root, 0, TAU);
    G.focus = G.root;
    G.view = { w0: 0, w1: TAU, fd: 0 };
    G.zoom = null; G.hover = null;
    G.dirty = true;
  };

  // replaces the subtree of a folder with more detailed data (or data updated after a deletion)
  G.graft = function (data) {
    const n = G.nodes.get('d' + data.id);
    if (!n) return false;
    const before = [];
    collect(n, before);
    ingest(data, n.parent, n.depth, new Set());
    const now = [];
    collect(n, now);
    const after = new Set(now.map((x) => x.key));
    for (const old of before) {
      if (after.has(old.key)) continue;
      G.nodes.delete(old.key);
      const p = old.parent;
      // what disappears shrinks to zero instead of vanishing at once
      if (p && (p === n || after.has(p.key)) && p.kids && !p.kids.includes(old) && old.x1 - old.x0 > 1e-4) {
        old.ghost = true; old.kids = null; old.b = 0;
        G.nodes.set(old.key, old);
        p.kids.push(old);
      }
    }
    G.relayout();
    return true;
  };

  G.relayout = function () {
    if (!G.root) return;
    layout(G.root, 0, TAU);
    G.settleUntil = performance.now() + 1400;
    G.dirty = true;
  };

  // a deletion just happened: the arc shrinks right away and its ancestors lose weight
  G.applyRemoval = function (key, bytes) {
    const n = G.nodes.get(key);
    if (!n) return false;
    for (let p = n.parent; p; p = p.parent) p.b = Math.max(0, p.b - bytes);
    n.ghost = true; n.b = 0;
    G.relayout();
    return true;
  };

  G.setDirBytes = function (id, b) { const n = G.nodes.get('d' + id); if (n) n.b = b; };

  G.focusDir = function (id, animate) {
    const n = G.nodes.get('d' + id);
    if (!n) return false;
    if (animate === false) { G.focus = n; G.zoom = null; G.dirty = true; return true; }
    G.zoom = { from: { w0: G.view.w0, w1: G.view.w1, fd: G.view.fd }, t0: performance.now(), dur: 900 };
    G.focus = n;
    setHover(null, null);
    G.dirty = true;
    return true;
  };

  G.node = (key) => G.nodes.get(key);
  G.setMarked = function (keys) { G.marked = keys; G.dirty = true; };
  G.pulse = function (key) { G.pulseKey = key; G.pulseT = performance.now(); G.dirty = true; };
  G.center = function () {
    const r = G.container.getBoundingClientRect();
    return { x: r.left + G.cx, y: r.top + G.cy, r0: G.r0, R: G.R };
  };
  G.arcPoint = function (key) {
    const n = G.nodes.get(key);
    if (!n || !G.root) return null;
    const W = G.view.w1 - G.view.w0;
    const ring = n.depth - G.view.fd;
    if (ring < 1 || ring > MAX_RINGS) return null;
    const f = (((n.x0 + n.x1) / 2) - G.view.w0) / W;
    if (f < 0 || f > 1) return null;
    const a = f * TAU - TAU / 4, rr = (ringR(ring - 1) + ringR(ring)) / 2;
    const r = G.container.getBoundingClientRect();
    return { x: r.left + G.cx + Math.cos(a) * rr, y: r.top + G.cy + Math.sin(a) * rr };
  };

  // ------------------------------------------------------------------ interaction
  function ringAt(d) {
    for (let k = 1; k <= MAX_RINGS; k++) if (d >= G.bounds[k - 1] && d < G.bounds[k]) return k;
    return -1;
  }

  function pick(px, py) {
    if (!G.root || !G.focus) return null;
    const dx = px - G.cx, dy = py - G.cy, d = Math.hypot(dx, dy);
    if (d < G.r0) return { core: true };
    if (G.zoom) return null;
    const ring = ringAt(d);
    if (ring < 0) return null;
    let ang = Math.atan2(dy, dx) + TAU / 4;
    if (ang < 0) ang += TAU;
    const abs = G.view.w0 + (ang / TAU) * (G.view.w1 - G.view.w0);
    const target = G.focus.depth + ring;
    let n = G.focus;
    while (n.depth < target) {
      if (!n.kids) return null;
      let next = null;
      for (const k of n.kids) if (!k.ghost && abs >= k.x0 && abs < k.x1) { next = k; break; }
      if (!next) return null;
      n = next;
    }
    return n;
  }

  function setHover(n, ev) {
    if (n === G.hover) { if (G.cb.onHover && n) G.cb.onHover(n, ev); return; }
    G.hover = n;
    G.dirty = true;
    G.container.classList.toggle('pointer', !!n);
    if (G.cb.onHover) G.cb.onHover(n, ev);
  }

  function local(ev) { return [ev.offsetX, ev.offsetY]; }
  function onMove(ev) { const [x, y] = local(ev); G.mouse = [x, y]; const p = pick(x, y); setHover(p, ev); }
  function onClick(ev) { const [x, y] = local(ev); const p = pick(x, y); if (p && G.cb.onClick) G.cb.onClick(p, ev); }
  function onContext(ev) { ev.preventDefault(); const [x, y] = local(ev); const p = pick(x, y); if (p && !p.core && G.cb.onContext) G.cb.onContext(p, ev); }

  // ------------------------------------------------------------------ animation
  const easeIO = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);

  G.frame = function (dt, now) {
    if (!G.root) return;
    let anim = G.dirty;
    if (now < G.settleUntil) {
      const s = 1 - Math.exp(-dt * 8);
      for (const n of G.nodes.values()) {
        n.x0 += (n.a0 - n.x0) * s; n.x1 += (n.a1 - n.x1) * s;
        if (n.alpha < 1) n.alpha = Math.min(1, n.alpha + dt * 2.2);
      }
      anim = true;
      G.settled = false;
    } else if (!G.settled) {
      for (const [key, n] of G.nodes) {
        n.x0 = n.a0; n.x1 = n.a1; n.alpha = 1;
        if (n.ghost) { G.nodes.delete(key); if (n.parent && n.parent.kids) n.parent.kids = n.parent.kids.filter((k) => k !== n); }
      }
      G.settled = true;
      anim = true;
    }
    if (G.zoom) {
      const t = Math.min(1, (now - G.zoom.t0) / G.zoom.dur), e = easeIO(t);
      G.view.w0 = G.zoom.from.w0 + (G.focus.x0 - G.zoom.from.w0) * e;
      G.view.w1 = G.zoom.from.w1 + (G.focus.x1 - G.zoom.from.w1) * e;
      G.view.fd = G.zoom.from.fd + (G.focus.depth - G.zoom.from.fd) * e;
      if (t >= 1) G.zoom = null;
      anim = true;
    } else {
      G.view.w0 = G.focus.x0; G.view.w1 = G.focus.x1; G.view.fd = G.focus.depth;
    }
    if (G.reveal < 1) { G.reveal = Math.min(1, (now - G.revealStart) / 1700); anim = true; }
    if (G.pulseKey && now - G.pulseT < 2600) anim = true; else if (G.pulseKey) { G.pulseKey = null; anim = true; }
    if (anim) draw(now);
    G.dirty = false;
  };

  // ------------------------------------------------------------------ drawing
  function related(n, h) {
    if (!h || h.core) return true;
    for (let p = n; p; p = p.parent) if (p === h) return true;
    for (let p = h; p; p = p.parent) if (p === n) return true;
    return false;
  }
  function isMarked(n) {
    if (!G.marked.size) return false;
    for (let p = n; p; p = p.parent) if (G.marked.has(p.key)) return true;
    return false;
  }

  function fitText(ctx, text, max) {
    const mk = ctx.font + '|' + text;
    let w = G.measure.get(mk);
    if (w == null) { w = ctx.measureText(text).width; if (G.measure.size > 4000) G.measure.clear(); G.measure.set(mk, w); }
    if (w <= max) return [text, w];
    let lo = 0, hi = text.length;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (ctx.measureText(text.slice(0, m) + '…').width <= max) lo = m; else hi = m - 1; }
    if (lo < 3) return [null, 0];
    const t = text.slice(0, lo) + '…';
    return [t, ctx.measureText(t).width];
  }

  function draw(now) {
    const ctx = G.ctx, g = G.gctx;
    ctx.setTransform(G.dpr, 0, 0, G.dpr, 0, 0);
    ctx.clearRect(0, 0, G.w, G.h);
    g.setTransform(0.5, 0, 0, 0.5, 0, 0);
    g.clearRect(0, 0, G.w, G.h);
    const W = G.view.w1 - G.view.w0;
    if (W <= 0) return;
    ctx.translate(G.cx, G.cy);
    g.translate(G.cx, G.cy);
    const labels = [];
    const stable = !G.zoom && G.reveal >= 1;

    const visit = (n) => {
      const ring = n.depth - G.view.fd;
      if (ring > MAX_RINGS + 0.999) return;
      const s0 = (n.x0 - G.view.w0) / W, s1 = (n.x1 - G.view.w0) / W;
      if (s1 <= 0 || s0 >= 1) return;
      const f0 = Math.max(0, s0), f1 = Math.min(1, s1);
      const outer = ringR(Math.min(ring, MAX_RINGS + 1));
      if ((f1 - f0) * TAU * Math.max(outer, 1) < 0.45) return;
      if (ring >= 0.02) arc(n, ring, f0, f1, labels, now);
      if (n.kids) for (const k of n.kids) visit(k);
    };
    visit(G.root);

    if (stable) for (const L of labels) label(ctx, L);

    // "go back" ring in the center
    if (G.hover && G.hover.core && G.focus !== G.root) {
      ctx.strokeStyle = 'rgba(255,220,190,0.35)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([3, 5]);
      ctx.beginPath(); ctx.arc(0, 0, G.r0 - 4, 0, TAU); ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  function arc(n, ring, f0, f1, labels, now) {
    const ctx = G.ctx, g = G.gctx;
    if (G.reveal < 1) {
      const loc = easeOut(Math.max(0, Math.min(1, (G.reveal - (ring - 1) * 0.1) / 0.55)));
      f1 = Math.min(f1, loc);
      if (f1 <= f0) return;
    }
    let rIn = ringR(ring - 1), rOut = ringR(ring);
    let alpha = n.alpha == null ? 1 : n.alpha;
    if (ring < 1) alpha *= Math.max(0, ring);
    if (ring > MAX_RINGS) alpha *= Math.max(0, MAX_RINGS + 1 - ring);
    if (alpha <= 0.01) return;
    const a0 = f0 * TAU - TAU / 4, a1 = f1 * TAU - TAU / 4;
    const r0p = Math.max(1, rIn + 1.2), r1p = rOut - 1.2;
    if (r1p <= r0p) return;
    const span = a1 - a0;
    const padO = Math.min(span * 0.3, 1.1 / r1p), padI = Math.min(span * 0.3, 1.1 / r0p);
    const path = new Path2D();
    path.arc(0, 0, r1p, a0 + padO, a1 - padO);
    path.arc(0, 0, r0p, a1 - padI, a0 + padI, true);
    path.closePath();

    const hovered = G.hover === n;
    const dim = G.hover && !G.hover.core && !related(n, G.hover);
    const depthShade = 1 - Math.min(0.32, (Math.max(ring, 1) - 1) * 0.075);
    let [r, gg, b] = n.rgb;
    if (hovered) { r = r + (255 - r) * 0.3; gg = gg + (255 - gg) * 0.3; b = b + (255 - b) * 0.3; }
    else { r *= depthShade; gg *= depthShade; b *= depthShade; }
    let a = (n.k === 'r' ? 0.3 : n.k === 'f' ? 0.95 : 0.88) * alpha * (dim ? 0.42 : 1);
    const fill = `rgba(${r | 0},${gg | 0},${b | 0},${a.toFixed(3)})`;
    ctx.fillStyle = fill;
    ctx.fill(path);
    if (n.k === 'r') { ctx.globalAlpha = alpha * (dim ? 0.3 : 0.6); ctx.fillStyle = G.dots; ctx.fill(path); ctx.globalAlpha = 1; }
    else {
      // soft highlight on the outer edge
      ctx.strokeStyle = `rgba(255,255,255,${(0.07 * alpha * (dim ? 0.4 : 1)).toFixed(3)})`;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(0, 0, r1p - 0.5, a0 + padO, a1 - padO); ctx.stroke();
      g.fillStyle = `rgba(${r | 0},${gg | 0},${b | 0},${(a * (hovered ? 1 : 0.85)).toFixed(3)})`;
      g.fill(path);
    }
    if (isMarked(n)) {
      ctx.fillStyle = G.stripes;
      ctx.globalAlpha = 0.85 * alpha;
      ctx.fill(path);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = 'rgba(255,90,120,0.95)';
      ctx.lineWidth = 1.6;
      ctx.stroke(path);
    }
    if (hovered) {
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 1.5;
      ctx.stroke(path);
    }
    if (G.pulseKey === n.key) {
      const t = (now - G.pulseT) / 1000;
      const k = 0.5 + 0.5 * Math.sin(t * 9);
      ctx.strokeStyle = `rgba(255,230,200,${(0.5 + 0.5 * k) * Math.max(0, 1 - t / 2.6)})`;
      ctx.lineWidth = 2 + 3 * k;
      ctx.stroke(path);
      g.fillStyle = 'rgba(255,240,220,0.9)';
      g.fill(path);
    }
    if (ring >= 0.98 && ring <= 2.02 && n.k !== 'r') labels.push({ n, ring: Math.round(ring), a0, a1, rIn: r0p, rOut: r1p, dim });
  }

  function label(ctx, L) {
    const { n, ring, a0, a1, rIn, rOut, dim } = L;
    const span = a1 - a0, rMid = (rIn + rOut) / 2, arcLen = span * rMid, thick = rOut - rIn;
    const mid = (a0 + a1) / 2;
    const alpha = dim ? 0.35 : 0.95;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.75)';
    ctx.shadowBlur = 4;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = ring === 1 ? '600 12px Geist, sans-serif' : '500 11px Geist, sans-serif';
    if (arcLen > 44 && thick > 16) {
      const [t] = fitText(ctx, n.n, Math.min(arcLen - 14, rMid * 1.5));
      if (t) {
        const bottom = Math.sin(mid) > 0.05;
        ctx.rotate(mid);
        ctx.translate(rMid, 0);
        ctx.rotate(bottom ? -Math.PI / 2 : Math.PI / 2);
        const showSize = ring === 1 && thick > 40 && arcLen > 64;
        ctx.fillStyle = `rgba(255,255,255,${alpha})`;
        ctx.fillText(t, 0, showSize ? -6 : 0);
        if (showSize) {
          ctx.font = '500 10px "Geist Mono", monospace';
          ctx.fillStyle = `rgba(255,255,255,${alpha * 0.6})`;
          ctx.fillText(Fmt.bytes(n.b), 0, 8);
        }
      }
    } else if (span * rIn > 12 && thick > 42) {
      const [t] = fitText(ctx, n.n, thick - 12);
      if (t) {
        const left = Math.cos(mid) < 0;
        ctx.rotate(mid);
        ctx.translate(rMid, 0);
        if (left) ctx.rotate(Math.PI);
        ctx.fillStyle = `rgba(255,255,255,${alpha * 0.9})`;
        ctx.fillText(t, 0, 0);
      }
    }
    ctx.restore();
  }

  window.Galaxy = G;
})();
