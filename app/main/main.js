'use strict';
// Dustbiner - Electron main process.
const { app, BrowserWindow, ipcMain, dialog, shell, utilityProcess, Menu, clipboard, screen } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { execFile, spawn } = require('child_process');
const I18n = require('../shared/i18n.js');
const Knowledge = require('../shared/knowledge.js');
const { ensureScanner, runTool, PROJECT_ROOT } = require('./native.js');

const t = I18n.t;
const APP_ID = 'com.dustbiner.app';

let win = null;
let host = null;
let scannerExe;
let scannerPid = null;
const pending = new Map();
let queryId = 0;
let ENV = null;

const selfTestIdx = process.argv.indexOf('--selftest');
const SELFTEST = selfTestIdx !== -1 ? { dir: process.argv[selfTestIdx + 1], out: process.argv[selfTestIdx + 2], trash: process.argv.includes('--selftest-trash') } : null;

if (!SELFTEST && !app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });
}

// ------------------------------------------------------------------ settings (language)
function settingsFile() { return path.join(app.getPath('userData'), 'settings.json'); }

function loadSettings() {
  try { return JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) || {}; } catch (e) { return {}; }
}

function saveSettings(patch) {
  const next = Object.assign(loadSettings(), patch);
  try {
    fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
    fs.writeFileSync(settingsFile(), JSON.stringify(next, null, 2));
  } catch (e) { /* settings are optional */ }
  return next;
}

function buildEnv() {
  return {
    systemRoot: process.env.SystemRoot || 'C:\\Windows',
    programFiles: process.env.ProgramFiles || 'C:\\Program Files',
    programFilesX86: process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)',
    programData: process.env.ProgramData || 'C:\\ProgramData',
    userProfile: process.env.USERPROFILE || app.getPath('home'),
    appData: process.env.APPDATA || app.getPath('appData'),
    localAppData: process.env.LOCALAPPDATA || path.join(app.getPath('home'), 'AppData', 'Local'),
    oneDrive: process.env.OneDrive || '',
    downloads: app.getPath('downloads'),
    appDir: app.isPackaged ? path.dirname(process.execPath) : PROJECT_ROOT
  };
}

// ------------------------------------------------------------------ scan process
function ensureHost() {
  if (host) return host;
  host = utilityProcess.fork(path.join(__dirname, 'scanhost.js'), [], { serviceName: 'Dustbiner Scanner', stdio: 'ignore' });
  host.on('message', onHostMessage);
  host.on('exit', () => {
    host = null;
    for (const p of pending.values()) p.reject(new Error(t('err.hostClosed')));
    pending.clear();
  });
  host.postMessage({ type: 'env', env: ENV });
  return host;
}

function onHostMessage(msg) {
  if (msg.type === 'reply') {
    const p = pending.get(msg.id);
    if (p) { pending.delete(msg.id); if (msg.error) p.reject(new Error(msg.error)); else p.resolve(msg.result); }
    return;
  }
  if (msg.type === 'engine') scannerPid = msg.pid || null;
  if (msg.type === 'done' || msg.type === 'error' || msg.type === 'cancelled') scannerPid = null;
  if (SELFTEST && SELFTEST.onEvent) SELFTEST.onEvent(msg);
  if (win && !win.isDestroyed()) win.webContents.send('scan:event', msg);
}

function hostQuery(op, args) {
  return new Promise((resolve, reject) => {
    if (!host) return reject(new Error(t('err.noScan')));
    const id = ++queryId;
    pending.set(id, { resolve, reject });
    host.postMessage({ type: 'query', id, op, args: args || {} });
  });
}

function killScanner() {
  if (scannerPid) { try { process.kill(scannerPid); } catch (e) { /* already gone */ } scannerPid = null; }
}

async function getScanner() {
  if (scannerExe === undefined) {
    scannerExe = await ensureScanner({ userDataDir: app.getPath('userData'), resourcesDir: app.isPackaged ? process.resourcesPath : null });
  }
  return scannerExe;
}

function normalizeRoot(p) {
  p = String(p || '').trim().replace(/\//g, '\\');
  if (/^[a-zA-Z]:\\?$/.test(p)) return p[0].toUpperCase() + ':\\';
  return p.replace(/\\+$/, '');
}

async function startScan(root) {
  root = normalizeRoot(root);
  let st;
  try { st = await fs.promises.stat(root); } catch (e) { throw new Error(t('err.notFound', { path: root })); }
  if (!st.isDirectory()) { root = normalizeRoot(path.dirname(root)); } // a dropped file: scan its folder
  const exe = await getScanner();
  const threads = Math.min(Math.max(os.cpus().length, 4), 16);
  ensureHost().postMessage({ type: 'scan', root, exe, threads });
  return { root, engine: exe ? 'native' : 'js' };
}

// ------------------------------------------------------------------ drives
function withTimeout(promise, ms) {
  return Promise.race([promise, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
}

async function listDrives() {
  const letters = 'CDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
  const res = await Promise.all(letters.map(async (L) => {
    const root = L + ':\\';
    try {
      const s = await withTimeout(fs.promises.statfs(root), 2000);
      const total = s.blocks * s.bsize;
      return total > 0 ? { root, letter: L, total, free: s.bavail * s.bsize } : null;
    } catch (e) { return null; }
  }));
  return res.filter(Boolean);
}

function driveDetails() {
  const script = "$ErrorActionPreference='SilentlyContinue';" +
    "$a=([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator);" +
    "$d=@(Get-CimInstance Win32_LogicalDisk | ForEach-Object { @{id=$_.DeviceID; label=$_.VolumeName; type=[int]$_.DriveType; fs=$_.FileSystem} });" +
    "@{admin=$a; disks=$d} | ConvertTo-Json -Compress -Depth 4";
  return new Promise((resolve) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
      { windowsHide: true, timeout: 20000 }, (err, stdout) => {
        try { resolve(JSON.parse(String(stdout).trim())); } catch (e) { resolve({ admin: false, disks: [] }); }
      });
  });
}

// ------------------------------------------------------------------ deletion
async function probe(r) {
  if (r.k !== 'f') return null;
  try { const fh = await fs.promises.open(r.path, 'r+'); await fh.close(); return null; } catch (e) { return e.code || null; }
}

async function explainError(err, r, mode) {
  const code = err && err.code;
  const msg = String((err && err.message) || err);
  const c = code || await probe(r);
  if (c === 'EBUSY') return t('err.busy');
  if (c === 'EPERM' || c === 'EACCES') return t('err.denied');
  if (c === 'ENAMETOOLONG') return t('err.tooLong');
  if (mode !== 'permanent' && /abort/i.test(msg)) return t('err.trashAbort');
  if (mode !== 'permanent') return t('err.trashFail');
  return t('err.deleteFail', { msg });
}

// The UI only sends references to scanned items (never raw paths): they are resolved here
// and checked again against the protection rules before anything is touched.
async function removeItems(sender, items, mode) {
  if (!Array.isArray(items) || !items.length) return [];
  const resolved = await hostQuery('resolve', { items: items.slice(0, 5000) });
  const selectedDirs = resolved.filter(r => r.k === 'd').map(r => r.path.toLowerCase() + '\\');
  const results = [];
  for (const r of resolved) {
    const ref = r.k === 'f' ? { k: 'f', i: r.i } : { k: 'd', id: r.id };
    const lower = r.path.toLowerCase();
    let res;
    if (selectedDirs.some(d => lower.startsWith(d))) {
      res = { ref, ok: true, skipped: true, bytes: 0 }; // the selected folder that contains it removes it anyway
    } else {
      const cls = Knowledge.classify(r.path, r.k === 'd');
      if (cls.level === 'locked') {
        res = { ref, ok: false, error: t('err.protected', { label: cls.label || t('err.systemItem') }) };
      } else {
        try {
          if (mode === 'permanent') await fs.promises.rm(r.path, { recursive: r.k === 'd', force: false, maxRetries: 2, retryDelay: 150 });
          else await shell.trashItem(r.path);
          res = { ref, ok: true, bytes: r.b };
        } catch (err) {
          if (!fs.existsSync(r.path)) res = { ref, ok: true, bytes: r.b, gone: true };
          else res = { ref, ok: false, error: await explainError(err, r, mode) };
        }
      }
      if (res.ok) await hostQuery('markDeleted', { items: [ref] }).catch(() => {});
    }
    results.push(res);
    if (sender && !sender.isDestroyed()) sender.send('remove:progress', res);
  }
  return results;
}

async function resolveOne(ref) {
  if (ref && ref.k === 'd' && ref.id === 0) {
    // the scan root: only to show or open it, never to delete it
    const s = await hostQuery('summary');
    return { k: 'd', id: 0, path: s.root, name: s.root };
  }
  const [r] = await hostQuery('resolve', { items: [ref] });
  if (!r) throw new Error(t('err.gone'));
  return r;
}

// ------------------------------------------------------------------ administrator
function elevate() {
  return new Promise((resolve) => {
    const q = (s) => "'" + String(s).replace(/'/g, "''") + "'";
    // the portable build runs from a temporary folder: relaunch the original .exe instead
    const exe = process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
    const args = app.isPackaged ? [] : [app.getAppPath()];
    const argList = args.length ? ' -ArgumentList ' + args.map(a => q('"' + a + '"')).join(',') : '';
    const cmd = 'Start-Process -FilePath ' + q(exe) + argList + ' -Verb RunAs';
    app.releaseSingleInstanceLock();
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', cmd], { windowsHide: true }, (err) => {
      if (err) { app.requestSingleInstanceLock(); return resolve(false); }
      resolve(true);
      setTimeout(() => app.quit(), 250);
    });
  });
}

// ------------------------------------------------------------------ IPC
function registerIpc() {
  ipcMain.handle('app:env', async () => ({ env: ENV, version: app.getVersion(), lang: I18n.getLang(), engine: (await getScanner()) ? 'native' : 'js' }));
  ipcMain.handle('app:setLang', (e, code) => {
    const lang = I18n.setLang(I18n.has(code) ? code : I18n.DEFAULT);
    saveSettings({ lang });
    return lang;
  });
  ipcMain.handle('drives:list', () => listDrives());
  ipcMain.handle('drives:details', () => driveDetails());
  ipcMain.handle('dialog:pickFolder', async () => {
    const r = await dialog.showOpenDialog(win, { title: t('dialog.pickFolder'), properties: ['openDirectory'] });
    return r.canceled || !r.filePaths.length ? null : r.filePaths[0];
  });
  ipcMain.handle('scan:start', (e, root) => startScan(root));
  ipcMain.handle('scan:cancel', () => { killScanner(); if (host) host.postMessage({ type: 'cancel' }); return true; });
  ipcMain.handle('scan:query', (e, op, args) => hostQuery(op, args));
  ipcMain.handle('fs:remove', (e, items, mode) => removeItems(e.sender, items, mode === 'permanent' ? 'permanent' : 'trash'));
  ipcMain.handle('shell:reveal', async (e, ref) => { const r = await resolveOne(ref); shell.showItemInFolder(r.path); return true; });
  ipcMain.handle('shell:open', async (e, ref) => {
    const r = await resolveOne(ref);
    if (r.k === 'f' && !Knowledge.isOpenable(r.name)) throw new Error(t('err.noOpen'));
    const err = await shell.openPath(r.path);
    if (err) throw new Error(err);
    return true;
  });
  ipcMain.handle('clipboard:write', (e, text) => { clipboard.writeText(String(text)); return true; });
  ipcMain.handle('recycle:info', async () => {
    const exe = await getScanner();
    if (!exe) return null;
    const out = await runTool(exe, ['--recycle-info'], 30000);
    const m = /^R\t(\d+)\t(\d+)/.exec(out || '');
    return m ? { bytes: +m[1], items: +m[2] } : null;
  });
  ipcMain.handle('recycle:empty', async () => {
    const exe = await getScanner();
    if (!exe) return false;
    const out = await runTool(exe, ['--recycle-empty'], 15 * 60000);
    return !!out && out.startsWith('OK');
  });
  ipcMain.handle('recycle:open', () => { spawn('explorer.exe', ['shell:RecycleBinFolder'], { detached: true, stdio: 'ignore' }).unref(); return true; });
  ipcMain.handle('app:elevate', () => elevate());
}

// ------------------------------------------------------------------ window
function createWindow() {
  const wa = screen.getPrimaryDisplay().workAreaSize;
  win = new BrowserWindow({
    width: Math.min(1500, wa.width - 40),
    height: Math.min(960, wa.height - 40),
    minWidth: 1120,
    minHeight: 720,
    backgroundColor: '#03040a',
    title: 'Dustbiner',
    icon: path.join(PROJECT_ROOT, 'assets', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#00000000', symbolColor: '#c9ccef', height: 44 },
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false
    }
  });
  const query = { lang: I18n.getLang() };
  const scanIdx = process.argv.indexOf('--scan');
  if (scanIdx !== -1 && process.argv[scanIdx + 1]) query.scan = process.argv[scanIdx + 1];
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'), { query });
  win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.on('closed', () => { win = null; });
}

// ------------------------------------------------------------------ headless self-test
async function runSelfTest() {
  const report = { ok: false, steps: [] };
  const log = (s, d) => { report.steps.push(d === undefined ? s : { s, d }); };
  try {
    const dir = SELFTEST.dir;
    const done = new Promise((resolve, reject) => {
      SELFTEST.onEvent = (m) => {
        if (m.type === 'engine') log('engine', m.engine);
        if (m.type === 'done') resolve(m);
        if (m.type === 'error') reject(new Error(m.error));
      };
    });
    await startScan(dir);
    const d = await withTimeout(done, 120000);
    log('summary', d.summary);
    const g = await hostQuery('giants', { id: 0, limit: 10 });
    log('giants', g.items.map(x => [x.n, x.b, x.c]));
    const tr = await hostQuery('tree', { id: 0, depth: 3 });
    log('tree-top', (tr.c || []).map(x => [x.k, x.n || '', x.b]));
    const trashTarget = g.items.find(x => x.n.startsWith('trash-me'));
    const permTarget = g.items.find(x => x.n.startsWith('delete-me'));
    // the Recycle Bin is only exercised on request (--selftest-trash), so it doesn't fill up on every run
    const res = await removeItems(null, [{ k: 'f', i: trashTarget.i }], SELFTEST.trash ? 'trash' : 'permanent');
    log(SELFTEST.trash ? 'trash' : 'permanent-1', res);
    const resP = await removeItems(null, [{ k: 'f', i: permTarget.i }], 'permanent');
    log('permanent', resP);
    const res2 = await removeItems(null, [{ k: 'd', id: 0 }], 'permanent');
    log('root-delete-refused', res2);
    log('exists-after', { trash: fs.existsSync(trashTarget.p), perm: fs.existsSync(permTarget.p) });
    const s2 = await hostQuery('summary');
    log('summary-after', { bytes: s2.bytes, files: s2.files });
    const rb = await runTool(await getScanner(), ['--recycle-info'], 30000);
    log('recycle-info', rb);
    const sys = path.join(ENV.systemRoot, 'System32', 'kernel32.dll');
    const rules = {
      system: Knowledge.classify(sys, false).level,
      pagefile: Knowledge.classify('C:\\pagefile.sys', false).level,
      profile: Knowledge.classify(ENV.userProfile, true).level,
      download: Knowledge.classify(path.join(ENV.downloads, 'setup.exe'), false).level,
      programs: Knowledge.classify(path.join(ENV.programFiles, 'App', 'app.exe'), false).level
    };
    log('rules', rules);
    // every language must translate the same rule (no missing keys falling back to the key itself)
    const labels = I18n.LANGS.map((l) => { I18n.setLang(l.code); return Knowledge.classify('C:\\pagefile.sys', false).label; });
    I18n.setLang(I18n.DEFAULT);
    log('labels', labels);
    const rulesOk = rules.system === 'locked' && rules.pagefile === 'locked' && rules.profile === 'locked' && rules.download === 'ok' && rules.programs === 'danger';
    const labelsOk = labels.every((x) => x && !x.startsWith('rule.')) && new Set(labels).size > 1;
    const rootRefused = !res2.length || res2[0].ok === false;
    report.ok = !fs.existsSync(trashTarget.p) && !fs.existsSync(permTarget.p) && rootRefused && rulesOk && labelsOk && s2.bytes < d.summary.bytes;
  } catch (e) {
    report.error = String(e && e.stack || e);
  }
  const text = JSON.stringify(report, null, 2);
  if (SELFTEST.out) fs.writeFileSync(SELFTEST.out, text);
  console.log(text);
  app.exit(report.ok ? 0 : 1);
}

app.setName('Dustbiner');
if (process.platform === 'win32') app.setAppUserModelId(APP_ID);

app.whenReady().then(() => {
  ENV = buildEnv();
  Knowledge.setEnv(ENV);
  I18n.setLang(loadSettings().lang || I18n.DEFAULT);
  Menu.setApplicationMenu(null);
  registerIpc();
  if (SELFTEST) return runSelfTest();
  createWindow();
});

app.on('window-all-closed', () => { killScanner(); app.quit(); });
app.on('before-quit', () => { killScanner(); if (host) { try { host.kill(); } catch (e) { /* already closed */ } } });
