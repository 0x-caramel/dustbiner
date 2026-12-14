'use strict';
// Writes the README feature icons (docs/icons/*.svg): the app's own stroke icons on a dark tile,
// drawn with the plasma gradient. Plain SVG (no fonts, no scripts) so GitHub renders them as is.
// Usage: node tools/readme/icons.js
const fs = require('fs');
const path = require('path');

const OUT = path.join(__dirname, '..', '..', 'docs', 'icons');
fs.mkdirSync(OUT, { recursive: true });

const ICONS = {
  bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  galaxy: '<path d="M10.5 12a1.5 1.5 0 0 1 3 0 3 3 0 0 1-6 0 4.5 4.5 0 0 1 9 0 6 6 0 0 1-12 0 7.5 7.5 0 0 1 15 0"/>',
  giants: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/><path d="M12 3a9 9 0 0 1 9 9M12 6.5A5.5 5.5 0 0 1 17.5 12"/>',
  shield: '<path d="M12 3 5 6v5.5c0 4.4 3 8.2 7 9.5 4-1.3 7-5.1 7-9.5V6z"/><path d="m9 12 2 2 4-4"/>',
  dust: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12.5A1.5 1.5 0 0 0 8.5 21h7a1.5 1.5 0 0 0 1.5-1.5L18 7M9 7V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V7"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  bulb: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.6.5 1 1.3 1 2.1V16h5.2v-.1c0-.8.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>'
};

for (const [name, body] of Object.entries(ICONS)) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">
  <defs>
    <linearGradient id="g" gradientUnits="userSpaceOnUse" x1="3" y1="3" x2="21" y2="21">
      <stop offset="0" stop-color="#ffd27a"/><stop offset=".35" stop-color="#ff8a3d"/><stop offset=".7" stop-color="#ff3d6e"/><stop offset="1" stop-color="#b04dff"/>
    </linearGradient>
    <radialGradient id="h" cx=".3" cy=".2" r=".9">
      <stop offset="0" stop-color="#2a2552"/><stop offset="1" stop-color="#0b0c1c"/>
    </radialGradient>
  </defs>
  <rect x="1" y="1" width="62" height="62" rx="17" fill="url(#h)" stroke="#ffffff" stroke-opacity=".1"/>
  <g transform="translate(14 14) scale(1.5)" fill="none" stroke="url(#g)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${body}</g>
</svg>
`;
  fs.writeFileSync(path.join(OUT, name + '.svg'), svg);
}
console.log('icons ->', Object.keys(ICONS).map((n) => n + '.svg').join(', '));
