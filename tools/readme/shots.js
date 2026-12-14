'use strict';
// Renders the README images into docs/ using the real UI with the fake demo disk (mock.js) - no real file is read.
// Usage: npx electron tools/readme/shots.js
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

const ROOT = path.join(__dirname, '..', '..');
const OUT = path.join(ROOT, 'docs');
const SCALE = 2; // render at 2x and downscale: crisper text and smoother edges
const W = 1440, H = 900;

// keep this tool's browser data out of the user's AppData, and start every run with clean zoom levels
app.setPath('userData', path.join(os.tmpdir(), 'dustbiner-readme-shots'));
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
app.on('window-all-closed', () => { /* keep running between windows */ });
fs.mkdirSync(OUT, { recursive: true });

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function open(file, query, w, h, transparent) {
  const win = new BrowserWindow({
    width: w, height: h, useContentSize: true, show: false, frame: false,
    transparent: !!transparent, backgroundColor: transparent ? '#00000000' : '#03040a',
    webPreferences: { offscreen: { deviceScaleFactor: SCALE }, partition: 'readme-shots', backgroundThrottling: false, contextIsolation: true, sandbox: true }
  });
  win.webContents.setFrameRate(60);
  await win.loadFile(file, { query });
  return win;
}

const js = (win, code) => win.webContents.executeJavaScript(code, true);

async function shot(win, name, width) {
  const img = await win.webContents.capturePage();
  const out = img.resize({ width, quality: 'best' });
  fs.writeFileSync(path.join(OUT, name), out.toJPEG(88));
  console.log(name.padEnd(16), JSON.stringify(img.getSize()), '->', JSON.stringify(out.getSize()), Math.round(fs.statSync(path.join(OUT, name)).size / 1024) + ' KB');
}

// Windows 11 caption buttons (the real ones are drawn by the OS, outside the web page)
const CAPTION = `(() => {
  const d = document.createElement('div');
  d.style.cssText = "position:fixed;top:0;right:0;height:44px;display:flex;z-index:99;font:10px 'Segoe Fluent Icons','Segoe MDL2 Assets';color:#c9ccef;pointer-events:none";
  d.innerHTML = ['\\uE921', '\\uE922', '\\uE8BB'].map((g) => '<span style="width:46px;display:grid;place-items:center">' + g + '</span>').join('');
  document.body.appendChild(d);
  // full-resolution black hole (the app renders it at reduced resolution for speed)
  Universe.canvas.width = Math.round(innerWidth * devicePixelRatio);
  Universe.canvas.height = Math.round(innerHeight * devicePixelRatio);
})()`;

const rowAction = (name, sel) => `(() => {
  const row = [...document.querySelectorAll('.row')].find((r) => r._item && r._item.n === ${JSON.stringify(name)});
  if (!row) return false;
  (${sel ? "row.querySelector('.ck')" : 'row'}).click();
  return true;
})()`;

async function main() {
  const index = path.join(ROOT, 'app', 'renderer', 'index.html');

  // ---- download buttons (transparent PNG, cropped to the button)
  for (const kind of ['primary', 'portable']) {
    const b = await open(path.join(__dirname, 'button.html'), { kind }, 640, 140, true);
    await js(b, 'document.fonts.ready');
    await wait(400);
    const r = await js(b, "(() => { const e = document.querySelector('.b').getBoundingClientRect(); return { x: Math.floor(e.x), y: Math.floor(e.y), width: Math.ceil(e.width), height: Math.ceil(e.height) }; })()");
    const img = await b.webContents.capturePage(r);
    const name = 'button-' + kind + '.png';
    fs.writeFileSync(path.join(OUT, name), img.toPNG());
    console.log(name.padEnd(16), JSON.stringify(img.getSize()), Math.round(fs.statSync(path.join(OUT, name)).size / 1024) + ' KB');
    b.destroy();
  }

  // ---- hero banner
  const banner = await open(path.join(__dirname, 'banner.html'), {}, 1600, 600);
  await js(banner, 'document.fonts.ready.then(() => window.ready(3))');
  await wait(300);
  await shot(banner, 'banner.jpg', 1600);
  banner.destroy();

  // ---- home, scan, results, confirm, pulverize
  const win = await open(index, { lang: 'en' }, W, H);
  await js(win, 'document.fonts.ready');
  await js(win, CAPTION);
  await wait(3600);
  await shot(win, 'home.jpg', 1920);

  await js(win, "document.querySelector('.drive[data-root]').click()");
  await wait(4300);
  await shot(win, 'scan.jpg', 1920);

  for (let i = 0; i < 40 && !(await js(win, "document.body.classList.contains('is-results')")); i++) await wait(250);
  await wait(2600);
  await js(win, "document.querySelectorAll('.toast').forEach((t) => t.remove())");
  for (const n of ['llama-3.3-70b-instruct.Q4_K_M.gguf', 'wan2.1_t2v_14B_fp16.safetensors', 'flux1-dev.safetensors']) {
    await js(win, rowAction(n, true));
    await wait(250);
  }
  await js(win, rowAction('llama-3.3-70b-instruct.Q4_K_M.gguf', false));
  await wait(1800);
  await shot(win, 'results.jpg', 1920);

  await js(win, "document.querySelector('#dock-go').click()");
  await wait(900);
  await shot(win, 'confirm.jpg', 1920);

  await js(win, "document.querySelector('#hold').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))");
  await wait(1700);
  await shot(win, 'pulverize.jpg', 1920);
  win.destroy();
}

app.whenReady().then(main).then(() => app.exit(0), (e) => { console.error(e); app.exit(1); });
