'use strict';
// JavaScript fallback scan engine (slower than dustscan.exe, same output format).
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');

const MAX_OUT_FILES = 300000;

function jsScan(root, emit, opts) {
  opts = opts || {};
  const CONC = opts.concurrency || 32;
  const t0 = Date.now();
  let cancelled = false;
  let files = 0, bytes = 0, logical = 0, errors = 0, links = 0;
  let current = root;
  const dirs = [];
  const stack = [];
  const seen = new Set();
  const ext = new Map();
  const live = [];
  let liveMin = 0;

  const addDir = (parent, name, full, flags) => {
    const d = { id: dirs.length, parent: parent ? parent.id : -1, name, path: full, files: 0, bytes: 0, logical: 0, smallCount: 0, smallBytes: 0, flags, kept: null };
    dirs.push(d);
    stack.push(d);
  };
  addDir(null, root, root, 0);

  const progress = () => emit(`P\t${files}\t${dirs.length}\t${bytes}\t${errors}\t${current}`);
  const timer = setInterval(progress, 100);

  const liveGiant = (b, p) => {
    live.push(b);
    live.sort((x, y) => y - x);
    if (live.length > 10) live.length = 10;
    if (live.length === 10) liveMin = live[9];
    emit(`B\t${b}\t${p}`);
  };

  async function handle(d) {
    current = d.path;
    let ents;
    try { ents = await fsp.readdir(d.path, { withFileTypes: true }); } catch (e) { d.flags |= 1; errors++; return; }
    const toStat = [];
    for (const e of ents) {
      const full = path.join(d.path, e.name);
      if (e.isDirectory()) addDir(d, e.name, full, 0);
      else if (e.isFile()) toStat.push(e.name);
      else if (e.isSymbolicLink()) {
        // on Windows "cloud" files (OneDrive) look like links too: lstat tells the real links apart
        try {
          const st = await fsp.lstat(full);
          if (st.isSymbolicLink()) links++;
          else if (st.isDirectory()) addDir(d, e.name, full, 2);
          else toStat.push(e.name);
        } catch (err) { links++; }
      }
    }
    for (let i = 0; i < toStat.length && !cancelled; i += 64) {
      const chunk = toStat.slice(i, i + 64);
      const sts = await Promise.all(chunk.map(n => fsp.stat(path.join(d.path, n)).catch(() => null)));
      for (let k = 0; k < chunk.length; k++) {
        const st = sts[k];
        if (!st) { errors++; continue; }
        let b = st.blocks != null ? st.blocks * 512 : st.size;
        let s = st.size;
        if (st.nlink > 1) {
          const key = st.ino + ':' + st.size;
          if (seen.has(key)) { b = 0; s = 0; } else seen.add(key);
        }
        const name = chunk[k];
        d.files++; d.bytes += b; d.logical += s;
        files++; bytes += b; logical += s;
        (d.kept || (d.kept = [])).push([name, b, s, Math.round(st.mtimeMs), 0]);
        const dot = name.lastIndexOf('.');
        const ex = dot > 0 && name.length - dot <= 13 ? name.slice(dot + 1).toLowerCase() : '';
        const ev = ext.get(ex);
        if (ev) { ev[0]++; ev[1] += b; } else ext.set(ex, [1, b]);
        if (b > liveMin) liveGiant(b, path.join(d.path, name));
      }
    }
  }

  const done = new Promise((resolve) => {
    let active = 0;
    const pump = () => {
      if (cancelled) return resolve(false);
      while (active < CONC && stack.length) {
        const d = stack.pop();
        active++;
        handle(d).catch(() => { d.flags |= 4; errors++; }).finally(() => {
          active--;
          if (!stack.length && !active) resolve(true); else pump();
        });
      }
      if (!stack.length && !active) resolve(true);
    };
    pump();
  }).then((completed) => {
    clearInterval(timer);
    if (!completed || cancelled) return false;
    progress();
    // threshold: every file when there are few of them, otherwise only the biggest ones
    let kept = 0;
    const hist = new Array(64).fill(0);
    for (const d of dirs) if (d.kept) for (const f of d.kept) { hist[f[1] > 0 ? Math.floor(Math.log2(f[1])) + 1 : 0]++; kept++; }
    let threshold = 0;
    if (kept > MAX_OUT_FILES) {
      let acc = 0;
      for (let b = 63; b >= 1; b--) { acc += hist[b]; if (acc > MAX_OUT_FILES) { threshold = Math.pow(2, b); break; } }
    }
    emit(`H\t${files}\t${dirs.length}\t${bytes}\t${logical}\t${errors}\t${links}\t${Date.now() - t0}\t${threshold}`);
    for (const d of dirs) {
      let sc = d.smallCount, sb = d.smallBytes;
      if (d.kept) for (const f of d.kept) if (f[1] < threshold) { sc++; sb += f[1]; }
      emit(`D\t${d.id}\t${d.parent}\t${d.files}\t${d.bytes}\t${d.logical}\t${sc}\t${sb}\t${d.flags}\t${d.name}`);
    }
    for (const d of dirs) if (d.kept) for (const f of d.kept) if (f[1] >= threshold) emit(`F\t${d.id}\t${f[1]}\t${f[2]}\t${f[3]}\t${f[4]}\t${f[0]}`);
    for (const [k, v] of ext) emit(`X\t${k}\t${v[0]}\t${v[1]}`);
    emit('E');
    return true;
  });

  return { done, cancel() { cancelled = true; clearInterval(timer); } };
}

module.exports = { jsScan };
