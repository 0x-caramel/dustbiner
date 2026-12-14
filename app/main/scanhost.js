'use strict';
// Scan process (Electron utilityProcess, or child_process.fork in tests).
// Runs the native engine (or the JavaScript fallback), builds the tree and answers the UI queries.
const { spawn } = require('child_process');
const ScanTree = require('../shared/scantree.js');
const Knowledge = require('../shared/knowledge.js');
const { jsScan } = require('./jsscan.js');

const port = process.parentPort || null;
const send = (m) => { if (port) port.postMessage(m); else if (process.send) process.send(m); };
const onMessage = (cb) => { if (port) port.on('message', (e) => cb(e.data)); else process.on('message', cb); };

let tree = null;
let token = 0;
let child = null;
let js = null;

function stopCurrent() {
  if (child) { try { child.kill(); } catch (e) { /* already closed */ } child = null; }
  if (js) { js.cancel(); js = null; }
}

function startScan(msg) {
  stopCurrent();
  const my = ++token;
  tree = null;
  const t = new ScanTree(msg.root);
  let finished = false;
  const started = Date.now();

  const handleLine = (line) => {
    if (my !== token || !line) return;
    const c = line.charCodeAt(0);
    if (c === 80) { // P files dirs bytes errors path
      const p = line.split('\t');
      send({ type: 'progress', token: my, files: +p[1], dirs: +p[2], bytes: +p[3], errors: +p[4], path: p[5] || '', elapsed: Date.now() - started });
    } else if (c === 66) { // B bytes path
      const tab = line.indexOf('\t', 2);
      const p = line.slice(tab + 1);
      send({ type: 'giant', token: my, bytes: +line.slice(2, tab), path: p, cat: Knowledge.categoryOf(p.slice(p.lastIndexOf('\\') + 1)) });
    } else if (c === 69) { // E
      finished = true;
      const t0 = Date.now();
      t.finalize();
      tree = t;
      send({ type: 'done', token: my, summary: t.summary(), buildMs: Date.now() - t0, engine: msg.exe ? 'native' : 'js' });
    } else {
      t.addLine(line);
    }
  };

  const runJs = () => {
    send({ type: 'engine', token: my, engine: 'js' });
    js = jsScan(msg.root, handleLine);
    js.done.catch((err) => send({ type: 'error', token: my, error: String(err && err.message || err) }));
  };

  if (!msg.exe) return runJs();

  let buf = '';
  let gotOutput = false;
  child = spawn(msg.exe, [msg.root, String(msg.threads || 8)], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  send({ type: 'engine', token: my, engine: 'native', pid: child.pid });
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    gotOutput = true;
    buf += chunk;
    let i = 0, j;
    while ((j = buf.indexOf('\n', i)) !== -1) { handleLine(buf.slice(i, j)); i = j + 1; }
    buf = i ? buf.slice(i) : buf;
  });
  child.stderr.on('data', () => {});
  child.on('error', () => { if (my === token && !gotOutput) { child = null; runJs(); } });
  child.on('close', (code) => {
    if (my !== token) return;
    child = null;
    if (buf) { handleLine(buf); buf = ''; }
    if (!finished) {
      if (!gotOutput) runJs();
      else send({ type: 'error', token: my, code: 'engine', detail: code, error: 'Scan engine stopped (code ' + code + ').' });
    }
  });
}

function answer(msg) {
  let result = null, error = null;
  try {
    if (!tree || !tree.ready) throw new Error('No scan available');
    const a = msg.args || {};
    switch (msg.op) {
      case 'summary': result = tree.summary(); break;
      case 'tree': result = tree.tree(a.id, a.depth, a.minFrac); break;
      case 'giants': result = tree.giants(a.id, a); break;
      case 'children': result = tree.children(a.id, a.limit); break;
      case 'catStats': result = tree.catStats(a.id); break;
      case 'dirInfo': result = tree.dirInfo(a.id); break;
      case 'fileInfo': result = tree.fileInfo(a.i); break;
      case 'ancestors': result = tree.ancestors(a.id); break;
      case 'denied': result = tree.deniedDirs(a.limit); break;
      case 'resolve': result = tree.resolve(a.items || []); break;
      case 'markDeleted': result = tree.markDeleted(a.items || []); break;
      default: throw new Error('Unknown operation: ' + msg.op);
    }
  } catch (e) { error = e.message; }
  send({ type: 'reply', id: msg.id, result, error });
}

onMessage((msg) => {
  if (!msg || typeof msg !== 'object') return;
  if (msg.type === 'env') Knowledge.setEnv(msg.env);
  else if (msg.type === 'scan') startScan(msg);
  else if (msg.type === 'cancel') { stopCurrent(); token++; tree = null; send({ type: 'cancelled' }); }
  else if (msg.type === 'query') answer(msg);
});

process.on('exit', stopCurrent);
