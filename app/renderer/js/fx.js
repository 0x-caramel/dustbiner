/* Dustbiner - particles: dust sucked into the black hole, file names spiralling in, scan dial.
   The simulation advances in fixed steps, so it stays true to real time even at low frame rates. */
(function () {
  'use strict';
  const TAU = Math.PI * 2;
  const STEP = 1 / 60;
  const F = {
    canvas: null, ctx: null, w: 0, h: 0, dpr: 1,
    dust: [], texts: [], orbit: [], shocks: [],
    mode: 'home', progress: null, dialSpin: 0, time: 0,
    absorbed: 0, onAbsorb: null
  };
  const MAX_DUST = 5000;

  F.init = function (canvas) {
    F.canvas = canvas;
    F.ctx = canvas.getContext('2d');
    F.resize();
    window.addEventListener('resize', F.resize);
    for (let i = 0; i < 140; i++) F.orbit.push(newOrbiter(true));
  };

  F.resize = function () {
    F.dpr = Math.min(window.devicePixelRatio || 1, 2);
    F.w = window.innerWidth; F.h = window.innerHeight;
    F.canvas.width = Math.round(F.w * F.dpr);
    F.canvas.height = Math.round(F.h * F.dpr);
  };

  F.setMode = function (m) { F.mode = m; };
  F.setProgress = function (p) { F.progress = p; };

  function newOrbiter(initial) {
    return {
      a: Math.random() * TAU,
      d: initial ? 1.2 + Math.random() * 1.6 : 2.4 + Math.random() * 0.6,
      e: 0.55 + Math.random() * 0.25,
      tilt: -0.5 + Math.random() * 0.25,
      sp: 0.18 + Math.random() * 0.3,
      s: 0.5 + Math.random() * 1.3,
      warm: Math.random()
    };
  }

  // ----------------------------------------------------------- emitters
  F.text = function (str) {
    if (!str || F.texts.length > 18) return;
    F.texts.push({ s: str.length > 30 ? str.slice(0, 29) + '…' : str, a: Math.random() * TAU, d: 1.75 + Math.random() * 0.45, life: 0, sp: 0.42 + Math.random() * 0.3 });
  };

  // disintegrates a rectangle (CSS pixels) into dust: the trail starts on the left, like the row's fade-out
  F.dustRect = function (rect, color, opts) {
    opts = opts || {};
    const n = Math.min(opts.count || Math.round(rect.width * rect.height / 55), 900);
    const rgb = typeof color === 'string' ? Fmt.hexRgb(color) : color;
    const sweep = opts.sweep == null ? 0.75 : opts.sweep;
    for (let i = 0; i < n && F.dust.length < MAX_DUST; i++) {
      const u = Math.random();
      const x = rect.left + u * rect.width;
      const y = rect.top + Math.random() * rect.height;
      const white = Math.random() < 0.35;
      F.dust.push({
        x, y, px: x, py: y,
        vx: (Math.random() - 0.3) * 60, vy: (Math.random() - 0.5) * 50 - 18,
        delay: u * sweep + Math.random() * 0.08, age: 0,
        s: 0.6 + Math.random() * 1.6,
        r: white ? 255 : rgb[0], g: white ? 236 : rgb[1], b: white ? 220 : rgb[2],
        a: 0.55 + Math.random() * 0.45
      });
    }
  };

  F.dustPoint = function (x, y, color, n, spread) {
    const rgb = typeof color === 'string' ? Fmt.hexRgb(color) : color;
    spread = spread || 30;
    for (let i = 0; i < (n || 160) && F.dust.length < MAX_DUST; i++) {
      const a = Math.random() * TAU, sp = Math.random() * 120;
      const px = x + (Math.random() - 0.5) * spread, py = y + (Math.random() - 0.5) * spread;
      F.dust.push({ x: px, y: py, px, py, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, delay: Math.random() * 0.25, age: 0, s: 0.6 + Math.random() * 1.8, r: rgb[0], g: rgb[1], b: rgb[2], a: 0.6 + Math.random() * 0.4 });
    }
  };

  F.shock = function (color) { F.shocks.push({ t: 0, color: color || [255, 170, 110] }); };

  // ----------------------------------------------------------- simulation
  function step(h, H) {
    const hx = H.x, hy = H.y, hr = Math.max(H.r, 20), hz = Math.max(H.horizon, 8);
    F.time += h;
    if (F.mode !== 'results') {
      for (const o of F.orbit) {
        o.a += o.sp * (F.mode === 'scan' ? 3.2 : 1) / Math.pow(o.d, 1.3) * h;
        o.d -= h * (F.mode === 'scan' ? 0.22 : 0.035) * (0.4 + 1 / o.d);
        if (o.d < 0.42) Object.assign(o, newOrbiter(false));
      }
    }
    for (let i = F.texts.length - 1; i >= 0; i--) {
      const t = F.texts[i];
      t.life += h;
      t.d -= h * t.sp * (0.35 + 0.9 / t.d);
      t.a += h * 1.4 / Math.pow(t.d, 1.5);
      if (t.d < 0.5) F.texts.splice(i, 1);
    }
    let absorbed = 0;
    for (let i = F.dust.length - 1; i >= 0; i--) {
      const p = F.dust[i];
      if (p.delay > 0) { p.delay -= h; p.px = p.x; p.py = p.y; continue; }
      p.age += h;
      const dx = hx - p.x, dy = hy - p.y, d = Math.hypot(dx, dy) + 0.001;
      const ramp = Math.min(1, Math.max(0, (p.age - 0.18) * 1.6));
      const pull = ramp * (2200 + 900000 / (d + 60)) / Math.sqrt(d + 1) * 9;
      const swirl = ramp * 1400 / Math.sqrt(d + 20) * 6;
      p.vx += (dx / d * pull - dy / d * swirl) * h;
      p.vy += (dy / d * pull + dx / d * swirl) * h;
      const drag = Math.exp(-h * (ramp > 0 ? 1.6 : 3));
      p.vx *= drag; p.vy *= drag;
      if (ramp === 0) p.vy -= 25 * h;
      p.x += p.vx * h; p.y += p.vy * h;
      if (d < hz * 1.05 || p.age > 5) { F.dust.splice(i, 1); absorbed++; }
    }
    if (absorbed) {
      F.absorbed += absorbed;
      Universe.pulse(Math.min(0.12, absorbed * 0.004));
      if (F.onAbsorb) F.onAbsorb(absorbed);
    }
    for (let i = F.shocks.length - 1; i >= 0; i--) {
      F.shocks[i].t += h;
      if (F.shocks[i].t >= 1.4) F.shocks.splice(i, 1);
    }
    F.dialSpin += h * 1.6;
  }

  // ----------------------------------------------------------- drawing
  F.frame = function (dt) {
    const ctx = F.ctx;
    if (!ctx) return;
    dt = Math.min(dt, 0.5);
    const H = Universe.getHole();
    // each trail starts where the particle was in the previous frame
    for (const p of F.dust) { p.px = p.x; p.py = p.y; }
    for (let rem = dt; rem > 1e-6; rem -= STEP) step(Math.min(rem, STEP), H);

    const hx = H.x, hy = H.y, hr = Math.max(H.r, 20);
    ctx.setTransform(F.dpr, 0, 0, F.dpr, 0, 0);
    ctx.clearRect(0, 0, F.w, F.h);
    ctx.globalCompositeOperation = 'lighter';

    // orbiting dust (home and scan screens only)
    const orbitVis = F.mode === 'home' ? 1 : F.mode === 'scan' ? 1.4 : 0;
    if (orbitVis > 0) {
      for (const o of F.orbit) {
        const rr = o.d * hr;
        const ex = Math.cos(o.a) * rr, ey = Math.sin(o.a) * rr * o.e;
        const x = hx + ex * Math.cos(o.tilt) - ey * Math.sin(o.tilt);
        const y = hy + ex * Math.sin(o.tilt) + ey * Math.cos(o.tilt);
        const fade = Math.max(0, Math.min(1, (o.d - 0.42) * 2.5) * Math.min(1, (3.2 - o.d) * 1.2));
        const al = 0.22 * orbitVis * fade;
        if (al <= 0.003) continue;
        ctx.fillStyle = o.warm > 0.5 ? `rgba(255,190,140,${al.toFixed(3)})` : `rgba(190,170,255,${al.toFixed(3)})`;
        ctx.beginPath(); ctx.arc(x, y, o.s, 0, TAU); ctx.fill();
      }
    }

    if (F.mode === 'scan' && F.progress != null) drawDial(ctx, hx, hy, hr);

    if (F.texts.length) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const t of F.texts) {
        const rr = t.d * hr;
        const x = hx + Math.cos(t.a) * rr, y = hy + Math.sin(t.a) * rr * 0.92;
        const al = Math.max(0, Math.min(1, t.life * 1.8) * Math.min(1, (t.d - 0.5) * 1.4) * 0.5);
        const size = 8.5 + Math.min(3, t.d * 1.3);
        const k = Math.min(1, t.d - 0.5);
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(t.a + Math.PI / 2);
        ctx.font = `500 ${size.toFixed(1)}px "Geist Mono", monospace`;
        ctx.fillStyle = `rgba(255,${Math.round(200 + 40 * k)},${Math.round(170 + 60 * k)},${al.toFixed(3)})`;
        ctx.fillText(t.s, 0, 0);
        ctx.restore();
      }
    }

    if (F.dust.length) {
      ctx.lineCap = 'round';
      for (const p of F.dust) {
        if (p.delay > 0) continue;
        const d = Math.hypot(hx - p.x, hy - p.y);
        const near = Math.min(1, d / (hr * 0.9));
        const al = p.a * Math.min(1, p.age * 6) * (0.35 + 0.65 * near);
        ctx.strokeStyle = `rgba(${p.r},${p.g},${p.b},${al.toFixed(3)})`;
        ctx.lineWidth = p.s * (0.5 + 0.5 * near);
        ctx.beginPath(); ctx.moveTo(p.px, p.py); ctx.lineTo(p.x + 0.01, p.y); ctx.stroke();
      }
    }

    for (const s of F.shocks) {
      const k = s.t / 1.4;
      const e = 1 - Math.pow(1 - k, 3);
      const rr = hr * (0.6 + e * 3.2);
      ctx.strokeStyle = `rgba(${s.color[0]},${s.color[1]},${s.color[2]},${(0.55 * (1 - k)).toFixed(3)})`;
      ctx.lineWidth = 1 + 14 * (1 - k);
      ctx.beginPath(); ctx.arc(hx, hy, rr, 0, TAU); ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
  };

  function drawDial(ctx, hx, hy, hr) {
    const N = 144;
    const r0 = hr * 1.42, r1 = hr * 1.52, r2 = hr * 1.56;
    const p = F.progress;
    for (let i = 0; i < N; i++) {
      const f = i / N;
      const a = f * TAU - Math.PI / 2;
      let lit;
      if (p < 0) { const head = (F.dialSpin * 0.25) % 1; let dd = head - f; if (dd < 0) dd += 1; lit = dd < 0.22 ? 1 - dd / 0.22 : 0; }
      else lit = f <= p ? 1 : 0;
      const major = i % 12 === 0;
      const ca = Math.cos(a), sa = Math.sin(a);
      const ri = major ? r0 - 5 : r0;
      if (lit > 0) {
        const c = plasma(f);
        ctx.strokeStyle = `rgba(${c[0]},${c[1]},${c[2]},${(0.25 + 0.75 * lit).toFixed(3)})`;
        ctx.lineWidth = major ? 2.4 : 1.8;
      } else {
        ctx.strokeStyle = 'rgba(200,205,255,0.09)';
        ctx.lineWidth = major ? 1.6 : 1.2;
      }
      ctx.beginPath(); ctx.moveTo(hx + ca * ri, hy + sa * ri); ctx.lineTo(hx + ca * r1, hy + sa * r1); ctx.stroke();
    }
    if (p >= 0) {
      const a = p * TAU - Math.PI / 2;
      const c = plasma(p);
      ctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},0.95)`;
      ctx.beginPath(); ctx.arc(hx + Math.cos(a) * r2, hy + Math.sin(a) * r2, 3.2, 0, TAU); ctx.fill();
      ctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},0.18)`;
      ctx.beginPath(); ctx.arc(hx + Math.cos(a) * r2, hy + Math.sin(a) * r2, 10, 0, TAU); ctx.fill();
    }
    ctx.strokeStyle = 'rgba(200,205,255,0.06)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(hx, hy, r2 + 8, 0, TAU); ctx.stroke();
  }

  const STOPS = [[255, 216, 143], [255, 138, 61], [255, 61, 110], [176, 77, 255]];
  function plasma(f) {
    const x = Math.max(0, Math.min(0.9999, f)) * (STOPS.length - 1);
    const i = Math.floor(x), t = x - i, a = STOPS[i], b = STOPS[i + 1];
    return [Math.round(a[0] + (b[0] - a[0]) * t), Math.round(a[1] + (b[1] - a[1]) * t), Math.round(a[2] + (b[2] - a[2]) * t)];
  }
  F.plasma = plasma;

  window.FX = F;
})();
