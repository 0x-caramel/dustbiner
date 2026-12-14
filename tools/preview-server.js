'use strict';
// Static server to see the UI in a browser with fake data (no access to real files).
// Open http://localhost:5178/renderer/index.html  (add ?demo=results to jump to the galaxy, ?lang=it to pick a language)
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', 'app');
const PORT = +process.env.PORT || 5178;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png' };

http.createServer((req, res) => {
  let url = decodeURIComponent(req.url.split('?')[0]);
  if (url === '/') { res.writeHead(302, { Location: '/renderer/index.html' }); return res.end(); }
  const file = path.normalize(path.join(ROOT, url));
  if (!file.startsWith(ROOT) || /[\\/]main[\\/]/.test(file)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('404'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(data);
  });
}).listen(PORT, '127.0.0.1', () => console.log('Dustbiner preview on http://localhost:' + PORT + '/renderer/index.html'));
