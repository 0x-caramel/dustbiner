/* Dustbiner - compact scan tree (struct-of-arrays) and its queries.
   Receives the engine lines (H / D / F / X) and answers the requests of the UI.
   UMD module: used by the scan process (Node) and by the browser preview (fake data). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./knowledge.js'));
  else root.ScanTree = factory(root.Knowledge);
})(typeof self !== 'undefined' ? self : this, function (Knowledge) {
  'use strict';

  const CATS = Knowledge.CATS;
  const CAT_INDEX = {};
  CATS.forEach((c, k) => { CAT_INDEX[c.id] = k; });

  function grown(arr, cap) {
    const a = new arr.constructor(cap);
    a.set(arr.subarray(0, Math.min(arr.length, cap)));
    return a;
  }

  class ScanTree {
    constructor(rootPath) {
      this.rootPath = rootPath;
      this.n = 0;
      this.names = [];
      this._dirs(1024);
      this.fn = 0;
      this.fName = [];
      this._files(1024);
      this.ext = [];
      this.info = { files: 0, dirs: 0, bytes: 0, logical: 0, errors: 0, links: 0, ms: 0, threshold: 0 };
      this.ready = false;
      this.pathCache = new Map();
    }

    _dirs(cap) {
      const spec = { parent: Int32Array, dFiles: Float64Array, dBytes: Float64Array, dLogical: Float64Array, smallCount: Float64Array, smallBytes: Float64Array, flags: Uint8Array };
      for (const k in spec) this[k] = this[k] ? grown(this[k], cap) : new spec[k](cap);
      this.dcap = cap;
    }

    _files(cap) {
      const spec = { fDir: Int32Array, fBytes: Float64Array, fSize: Float64Array, fMtime: Float64Array, fAttrs: Uint32Array };
      for (const k in spec) this[k] = this[k] ? grown(this[k], cap) : new spec[k](cap);
      this.fcap = cap;
    }

    // ---------------------------------------------------------------- building
    addLine(line) {
      const c = line.charCodeAt(0);
      if (c === 68) { // D id parent files bytes logical smallCount smallBytes flags name
        const p = line.split('\t');
        const id = +p[1];
        if (id >= this.dcap) this._dirs(Math.max(id + 1, this.dcap * 2));
        this.parent[id] = +p[2];
        this.dFiles[id] = +p[3];
        this.dBytes[id] = +p[4];
        this.dLogical[id] = +p[5];
        this.smallCount[id] = +p[6];
        this.smallBytes[id] = +p[7];
        this.flags[id] = +p[8];
        this.names[id] = p[9];
        if (id >= this.n) this.n = id + 1;
      } else if (c === 70) { // F dirId bytes size mtime attrs name
        const p = line.split('\t');
        const i = this.fn++;
        if (i >= this.fcap) this._files(this.fcap * 2);
        this.fDir[i] = +p[1];
        this.fBytes[i] = +p[2];
        this.fSize[i] = +p[3];
        this.fMtime[i] = +p[4];
        this.fAttrs[i] = +p[5];
        this.fName[i] = p[6];
      } else if (c === 88) { // X ext count bytes
        const p = line.split('\t');
        this.ext.push([p[1], +p[2], +p[3]]);
      } else if (c === 72) { // H files dirs bytes logical errors links ms threshold
        const p = line.split('\t');
        this.info = { files: +p[1], dirs: +p[2], bytes: +p[3], logical: +p[4], errors: +p[5], links: +p[6], ms: +p[7], threshold: +p[8] };
        if (this.info.dirs > this.dcap) this._dirs(this.info.dirs);
      }
    }

    finalize() {
      const n = this.n, fn = this.fn, parent = this.parent;
      parent[0] = -1;

      // subtree totals: a parent always has a smaller id than its children
      const tBytes = this.tBytes = new Float64Array(n);
      const tLogical = this.tLogical = new Float64Array(n);
      const tFiles = this.tFiles = new Float64Array(n);
      const tDirs = this.tDirs = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        tBytes[i] = this.dBytes[i]; tLogical[i] = this.dLogical[i]; tFiles[i] = this.dFiles[i]; tDirs[i] = 1;
      }
      for (let i = n - 1; i > 0; i--) {
        const p = parent[i];
        tBytes[p] += tBytes[i]; tLogical[p] += tLogical[i]; tFiles[p] += tFiles[i]; tDirs[p] += tDirs[i];
      }

      // children in CSR format, sorted by weight
      const cs = this.cStart = new Int32Array(n + 1);
      for (let i = 1; i < n; i++) cs[parent[i] + 1]++;
      for (let i = 0; i < n; i++) cs[i + 1] += cs[i];
      const cl = this.cList = new Int32Array(Math.max(n - 1, 0));
      const fill = cs.slice(0, n);
      for (let i = 1; i < n; i++) cl[fill[parent[i]]++] = i;
      for (let i = 0; i < n; i++) {
        const s = cs[i], e = cs[i + 1];
        if (e - s > 1) {
          const seg = Array.from(cl.subarray(s, e));
          seg.sort((a, b) => tBytes[b] - tBytes[a]);
          cl.set(seg, s);
        }
      }

      // pre-order visit: the subtree of v spans tin[v] .. tin[v] + tDirs[v] - 1
      const tin = this.tin = new Int32Array(n);
      const stack = new Int32Array(Math.max(n, 1));
      let sp = 0, t = 0;
      if (n > 0) stack[sp++] = 0;
      while (sp > 0) {
        const v = stack[--sp];
        tin[v] = t++;
        for (let j = cs[v + 1] - 1; j >= cs[v]; j--) stack[sp++] = cl[j];
      }

      // retained files, sorted by weight globally and per folder
      const fBytes = this.fBytes, fDir = this.fDir;
      const order = this.order = new Int32Array(fn);
      for (let i = 0; i < fn; i++) order[i] = i;
      order.sort((a, b) => fBytes[b] - fBytes[a]);
      const fs = this.fStart = new Int32Array(n + 1);
      for (let i = 0; i < fn; i++) fs[fDir[i] + 1]++;
      for (let i = 0; i < n; i++) fs[i + 1] += fs[i];
      const fl = this.fList = new Int32Array(fn);
      const ffill = fs.slice(0, n);
      for (let j = 0; j < fn; j++) { const i = order[j]; fl[ffill[fDir[i]]++] = i; }

      this.fCat = new Uint8Array(fn);
      for (let i = 0; i < fn; i++) this.fCat[i] = CAT_INDEX[Knowledge.categoryOf(this.fName[i])];
      this.dDel = new Uint8Array(n);
      this.fDel = new Uint8Array(fn);
      this._buildCatPrefix();
      this.ready = true;
    }

    // Files sorted by position in the tree + prefix sums per category:
    // the dominant category of any folder is computed in O(categories).
    _buildCatPrefix() {
      const fn = this.fn, C = CATS.length;
      if (!this.byTin) {
        const tinOf = new Int32Array(fn);
        for (let i = 0; i < fn; i++) tinOf[i] = this.tin[this.fDir[i]];
        const byTin = this.byTin = new Int32Array(fn);
        for (let i = 0; i < fn; i++) byTin[i] = i;
        byTin.sort((a, b) => tinOf[a] - tinOf[b]);
        this.sortedTin = new Int32Array(fn);
        for (let k = 0; k < fn; k++) this.sortedTin[k] = tinOf[byTin[k]];
        this.catPre = [];
        for (let c = 0; c < C; c++) this.catPre.push(new Float64Array(fn + 1));
      }
      const pre = this.catPre, byTin = this.byTin;
      for (let k = 0; k < fn; k++) {
        const i = byTin[k], cat = this.fCat[i], b = this.fDel[i] ? 0 : this.fBytes[i];
        for (let c = 0; c < C; c++) pre[c][k + 1] = pre[c][k];
        pre[cat][k + 1] += b;
      }
      this.preDirty = false;
    }

    _bound(v, upper) {
      const a = this.sortedTin;
      let lo = 0, hi = a.length;
      while (lo < hi) { const m = (lo + hi) >> 1; if (upper ? a[m] <= v : a[m] < v) lo = m + 1; else hi = m; }
      return lo;
    }

    dominant(d) {
      if (this.preDirty) this._buildCatPrefix();
      const lo = this.tin[d], hi = lo + this.tDirs[d] - 1;
      const a = this._bound(lo, false), b = this._bound(hi, true);
      let best = -1, bestV = 0;
      for (let c = 0; c < CATS.length; c++) {
        const v = this.catPre[c][b] - this.catPre[c][a];
        if (v > bestV) { bestV = v; best = c; }
      }
      const tot = this.tBytes[d];
      return best < 0 ? null : { dom: CATS[best].id, share: tot > 0 ? Math.min(1, bestV / tot) : 0 };
    }

    // ---------------------------------------------------------------- paths
    dirName(id) { return id === 0 ? this.rootPath : this.names[id]; }

    dirPath(id) {
      if (id === 0) return this.rootPath;
      let p = this.pathCache.get(id);
      if (p) return p;
      const parts = [];
      for (let x = id; x > 0; x = this.parent[x]) parts.push(this.names[x]);
      parts.reverse();
      p = (this.rootPath.endsWith('\\') ? this.rootPath : this.rootPath + '\\') + parts.join('\\');
      if (this.pathCache.size > 60000) this.pathCache.clear();
      this.pathCache.set(id, p);
      return p;
    }

    filePath(i) {
      const d = this.dirPath(this.fDir[i]);
      return (d.endsWith('\\') ? d : d + '\\') + this.fName[i];
    }

    isDirDeleted(id) {
      for (let x = id; x !== -1; x = this.parent[x]) if (this.dDel[x]) return true;
      return false;
    }

    // ---------------------------------------------------------------- descriptors
    fileInfo(i) {
      return {
        k: 'f', i, n: this.fName[i], p: this.filePath(i), d: this.fDir[i],
        b: this.fBytes[i], s: this.fSize[i], m: this.fMtime[i], a: this.fAttrs[i], c: CATS[this.fCat[i]].id
      };
    }

    dirInfo(id) {
      return {
        k: 'd', id, n: this.dirName(id), p: this.dirPath(id), b: this.tBytes[id], s: this.tLogical[id],
        f: this.tFiles[id], dirs: this.tDirs[id] - 1, fl: this.flags[id], parent: this.parent[id],
        small: this.smallBytes[id], smallCount: this.smallCount[id]
      };
    }

    ancestors(id) {
      const out = [];
      for (let x = id; x !== -1; x = this.parent[x]) out.push({ id: x, n: this.dirName(x) });
      return out.reverse();
    }

    summary() {
      let denied = 0;
      for (let i = 0; i < this.n; i++) if (this.flags[i] & 1) denied++;
      return {
        root: this.rootPath, bytes: this.tBytes[0], logical: this.tLogical[0], files: this.tFiles[0], dirs: this.n,
        errors: this.info.errors, denied, links: this.info.links, ms: this.info.ms, threshold: this.info.threshold, kept: this.fn
      };
    }

    // ---------------------------------------------------------------- queries
    // Tree for the galaxy: items below minFrac of the node are grouped into a "rest" segment.
    tree(id, depth, minFrac) {
      depth = depth || 6;
      const minAbs = Math.max(this.tBytes[id] * (minFrac == null ? 0.0015 : minFrac), 1);
      const build = (d, lvl) => {
        const node = { k: 'd', id: d, n: this.dirName(d), b: this.tBytes[d], f: this.tFiles[d], fl: this.flags[d] };
        const dm = this.dominant(d);
        if (dm) { node.dom = dm.dom; node.share = dm.share; }
        if (lvl >= depth) return node;
        const kids = [];
        let restB = this.smallBytes[d], restN = this.smallCount[d];
        for (let j = this.cStart[d]; j < this.cStart[d + 1]; j++) {
          const c = this.cList[j];
          if (this.dDel[c]) continue;
          const b = this.tBytes[c];
          if (b >= minAbs) kids.push(build(c, lvl + 1));
          else { restB += b; restN += this.tFiles[c]; }
        }
        for (let j = this.fStart[d]; j < this.fStart[d + 1]; j++) {
          const i = this.fList[j];
          if (this.fDel[i]) continue;
          const b = this.fBytes[i];
          if (b >= minAbs) kids.push({ k: 'f', i, n: this.fName[i], b, c: CATS[this.fCat[i]].id, m: this.fMtime[i] });
          else { restB += b; restN++; }
        }
        if (restB > 0) kids.push({ k: 'r', id: d, b: restB, f: restN });
        kids.sort((a, b) => b.b - a.b);
        if (kids.length) node.c = kids;
        return node;
      };
      return build(id, 0);
    }

    // The heaviest files inside a folder, with optional filters.
    giants(id, opts) {
      opts = opts || {};
      const limit = opts.limit || 1000;
      const lo = this.tin[id], hi = lo + this.tDirs[id] - 1;
      const catIdx = opts.cat ? CAT_INDEX[opts.cat] : -1;
      const q = opts.q ? String(opts.q).toLowerCase() : null;
      const before = opts.before || 0;
      const out = [];
      let count = 0, bytes = 0;
      const order = this.order;
      for (let j = 0; j < order.length; j++) {
        const i = order[j];
        if (this.fDel[i]) continue;
        const t = this.tin[this.fDir[i]];
        if (t < lo || t > hi) continue;
        if (catIdx >= 0 && this.fCat[i] !== catIdx) continue;
        if (before && this.fMtime[i] > before) continue;
        if (q && !this.fName[i].toLowerCase().includes(q) && !this.dirPath(this.fDir[i]).toLowerCase().includes(q)) continue;
        count++; bytes += this.fBytes[i];
        if (out.length < limit) out.push(this.fileInfo(i));
      }
      return { items: out, count, bytes };
    }

    // Direct content of a folder (folders + retained files), sorted by weight.
    children(id, limit) {
      limit = limit || 400;
      const items = [];
      for (let j = this.cStart[id]; j < this.cStart[id + 1]; j++) {
        const c = this.cList[j];
        if (this.dDel[c]) continue;
        const dm = this.dominant(c);
        items.push({ k: 'd', id: c, n: this.names[c], b: this.tBytes[c], f: this.tFiles[c], fl: this.flags[c], dom: dm ? dm.dom : null });
      }
      for (let j = this.fStart[id]; j < this.fStart[id + 1]; j++) {
        const i = this.fList[j];
        if (!this.fDel[i]) items.push({ k: 'f', i, n: this.fName[i], b: this.fBytes[i], s: this.fSize[i], m: this.fMtime[i], a: this.fAttrs[i], c: CATS[this.fCat[i]].id });
      }
      items.sort((a, b) => b.b - a.b);
      return {
        base: this.dirPath(id), total: this.tBytes[id], items: items.slice(0, limit), more: Math.max(0, items.length - limit),
        small: { b: this.smallBytes[id], f: this.smallCount[id] }
      };
    }

    // Breakdown by category (retained files) + the share of small files.
    catStats(id) {
      const lo = this.tin[id], hi = lo + this.tDirs[id] - 1;
      const sums = new Float64Array(CATS.length), counts = new Float64Array(CATS.length);
      let kept = 0;
      for (let i = 0; i < this.fn; i++) {
        if (this.fDel[i]) continue;
        const t = this.tin[this.fDir[i]];
        if (t < lo || t > hi) continue;
        sums[this.fCat[i]] += this.fBytes[i]; counts[this.fCat[i]]++; kept += this.fBytes[i];
      }
      const total = this.tBytes[id];
      const cats = [];
      CATS.forEach((c, k) => { if (counts[k] > 0) cats.push({ id: c.id, b: sums[k], n: counts[k] }); });
      cats.sort((a, b) => b.b - a.b);
      return { total, small: Math.max(0, total - kept), cats };
    }

    deniedDirs(limit) {
      const out = [];
      for (let i = 0; i < this.n && out.length < (limit || 60); i++) if (this.flags[i] & 1) out.push(this.dirPath(i));
      return out;
    }

    // ---------------------------------------------------------------- updates after a deletion
    markDeleted(list) {
      let freed = 0;
      this.preDirty = true;
      for (const it of list) {
        if (it.k === 'f') {
          const i = it.i;
          if (this.fDel[i]) continue;
          this.fDel[i] = 1;
          const b = this.fBytes[i], s = this.fSize[i];
          freed += b;
          for (let x = this.fDir[i]; x !== -1; x = this.parent[x]) { this.tBytes[x] -= b; this.tLogical[x] -= s; this.tFiles[x] -= 1; }
        } else if (it.k === 'd') {
          const id = it.id;
          if (id === 0 || this.dDel[id]) continue;
          this.dDel[id] = 1;
          const b = this.tBytes[id], s = this.tLogical[id], f = this.tFiles[id];
          freed += b;
          for (let x = this.parent[id]; x !== -1; x = this.parent[x]) { this.tBytes[x] -= b; this.tLogical[x] -= s; this.tFiles[x] -= f; }
          const lo = this.tin[id], hi = lo + this.tDirs[id] - 1;
          for (let i = 0; i < this.fn; i++) {
            const t = this.tin[this.fDir[i]];
            if (t >= lo && t <= hi) this.fDel[i] = 1;
          }
        }
      }
      return { freed, total: this.tBytes[0] };
    }

    // ---------------------------------------------------------------- resolution before deleting
    resolve(list) {
      const out = [];
      for (const it of list) {
        if (it.k === 'f' && it.i >= 0 && it.i < this.fn && !this.fDel[it.i] && !this.isDirDeleted(this.fDir[it.i])) {
          out.push({ k: 'f', i: it.i, path: this.filePath(it.i), b: this.fBytes[it.i], name: this.fName[it.i] });
        } else if (it.k === 'd' && it.id > 0 && it.id < this.n && !this.isDirDeleted(it.id)) {
          out.push({ k: 'd', id: it.id, path: this.dirPath(it.id), b: this.tBytes[it.id], name: this.names[it.id] });
        }
      }
      return out;
    }
  }

  return ScanTree;
});
