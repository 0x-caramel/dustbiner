'use strict';
// Copies the variable fonts (OFL license) and their licenses from node_modules into the UI folder,
// so the app works offline and the license travels with the fonts.
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const dest = path.join(root, 'app', 'renderer', 'fonts');
fs.mkdirSync(dest, { recursive: true });
const fonts = [
  ['@fontsource-variable/unbounded', 'unbounded-latin-wght-normal.woff2', 'unbounded.woff2', 'OFL-Unbounded.txt'],
  ['@fontsource-variable/geist', 'geist-latin-wght-normal.woff2', 'geist.woff2', 'OFL-Geist.txt'],
  ['@fontsource-variable/geist-mono', 'geist-mono-latin-wght-normal.woff2', 'geist-mono.woff2', 'OFL-GeistMono.txt']
];
for (const [pkg, file, name, license] of fonts) {
  const dir = path.join(root, 'node_modules', pkg);
  fs.copyFileSync(path.join(dir, 'files', file), path.join(dest, name));
  fs.copyFileSync(path.join(dir, 'LICENSE'), path.join(dest, license));
  console.log('font ->', name, '+', license);
}
