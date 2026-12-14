'use strict';
// Draws the Dustbiner icon (a black hole with a plasma disk) pixel by pixel
// and saves it as assets/icon.png (256 px) and assets/icon.ico (256/128/64/48/32/24/16). No dependencies.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const OUT = path.join(__dirname, '..', 'assets');
fs.mkdirSync(OUT, { recursive: true });

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const RAMP = [[1.0, 0.88, 0.62], [1.0, 0.52, 0.16], [1.0, 0.18, 0.4], [0.6, 0.16, 1.0]];
function ramp(k) {
  const x = clamp(k, 0, 0.9999) * (RAMP.length - 1), i = Math.floor(x);
  return mix(RAMP[i], RAMP[i + 1], x - i);
}

// color at a point (u, v in [-1, 1]); returns [r, g, b, a] in 0..1
function shade(u, v) {
  const n = 5;
  const sq = Math.pow(Math.abs(u), n) + Math.pow(Math.abs(v), n);
  if (sq > 1) return [0, 0, 0, 0];
  const r = Math.hypot(u, v), a = Math.atan2(v, u);
  let col = mix([0.03, 0.025, 0.07], [0.11, 0.06, 0.2], clamp(1 - Math.hypot(u, v + 0.35) / 1.7, 0, 1));
  const R = 0.7, h = 0.36, rr = r / R;
  const lr = Math.log(Math.max(rr, 0.05));
  const spiral = 0.5 + 0.5 * Math.sin(3 * (a + 2.5 * lr));
  const spiral2 = 0.5 + 0.5 * Math.sin(7 * (a + 3.6 * lr) + 1.3);
  const prof = smooth(h, h + 0.05, rr) * (1 - smooth(0.52, 1.02, rr)) * (0.3 + 1.7 * Math.exp(-(rr - h) * 3.2));
  const disk = prof * (0.35 + 0.45 * spiral + 0.25 * spiral2);
  const k = clamp((rr - h) / (1 - h), 0, 1);
  const dop = 0.75 + 0.45 * (0.5 + 0.5 * (-0.8 * u / Math.max(r, 1e-4) - 0.6 * v / Math.max(r, 1e-4)));
  const c = ramp(k);
  col = [col[0] + c[0] * disk * 2.1 * dop, col[1] + c[1] * disk * 2.1 * dop, col[2] + c[2] * disk * 2.1 * dop];
  const ring = Math.exp(-Math.pow((rr - h - 0.012) / 0.028, 2));
  col = [col[0] + 1.0 * ring * 1.3, col[1] + 0.9 * ring * 1.3, col[2] + 0.78 * ring * 1.3];
  const glow = 0.18 * Math.exp(-Math.max(rr - h, 0) * 2.2);
  col = [col[0] + glow, col[1] + glow * 0.4, col[2] + glow * 0.35];
  const hole = 1 - smooth(h - 0.025, h + 0.002, rr);
  col = mix(col, [0, 0, 0], hole);
  col = col.map((x) => 1 - Math.exp(-x * 1.4));
  const edge = smooth(1, 0.94, sq);
  const rim = 0.08 * smooth(0.8, 1, sq) * (v < 0 ? 1 : 0.4);
  return [col[0] + rim, col[1] + rim, col[2] + rim * 1.2, edge];
}

function render(S) {
  const SS = S <= 32 ? 6 : 4;
  const px = Buffer.alloc(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      let r = 0, g = 0, b = 0, al = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const u = ((x + (sx + 0.5) / SS) / S) * 2 - 1;
          const v = ((y + (sy + 0.5) / SS) / S) * 2 - 1;
          const c = shade(u * 1.02, v * 1.02);
          r += c[0] * c[3]; g += c[1] * c[3]; b += c[2] * c[3]; al += c[3];
        }
      }
      const i = (y * S + x) * 4;
      const n = SS * SS;
      const A = al / n;
      px[i] = Math.round(clamp(A > 0 ? r / al : 0, 0, 1) * 255);
      px[i + 1] = Math.round(clamp(A > 0 ? g / al : 0, 0, 1) * 255);
      px[i + 2] = Math.round(clamp(A > 0 ? b / al : 0, 0, 1) * 255);
      px[i + 3] = Math.round(A * 255);
    }
  }
  return px;
}

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return (buf) => { let c = 0xffffffff; for (const b of buf) c = t[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
})();

function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(CRC(td));
  return Buffer.concat([len, td, crc]);
}

function png(S, px) {
  const raw = Buffer.alloc((S * 4 + 1) * S);
  for (let y = 0; y < S; y++) { raw[y * (S * 4 + 1)] = 0; px.copy(raw, y * (S * 4 + 1) + 1, y * S * 4, (y + 1) * S * 4); }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(S, 0); ihdr.writeUInt32BE(S, 4); ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

const sizes = [256, 128, 64, 48, 32, 24, 16];
const pngs = sizes.map((s) => png(s, render(s)));
fs.writeFileSync(path.join(OUT, 'icon.png'), pngs[0]);

const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(sizes.length, 4);
const dir = Buffer.alloc(16 * sizes.length);
let offset = 6 + dir.length;
sizes.forEach((s, i) => {
  const o = i * 16;
  dir[o] = s >= 256 ? 0 : s; dir[o + 1] = s >= 256 ? 0 : s; dir[o + 2] = 0; dir[o + 3] = 0;
  dir.writeUInt16LE(1, o + 4); dir.writeUInt16LE(32, o + 6);
  dir.writeUInt32LE(pngs[i].length, o + 8); dir.writeUInt32LE(offset, o + 12);
  offset += pngs[i].length;
});
fs.writeFileSync(path.join(OUT, 'icon.ico'), Buffer.concat([header, dir, ...pngs]));
console.log('icon -> assets/icon.png, assets/icon.ico');
