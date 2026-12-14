'use strict';
// Finds (or compiles on the fly) the native scan engine dustscan.exe.
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const PROJECT_ROOT = path.join(__dirname, '..', '..');

function cscCandidates() {
  const win = process.env.SystemRoot || process.env.windir || 'C:\\Windows';
  return [
    path.join(win, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'),
    path.join(win, 'Microsoft.NET', 'Framework', 'v4.0.30319', 'csc.exe')
  ];
}

// Compiles dustscan.cs with the C# compiler that ships with the .NET Framework 4 in every Windows 10/11.
function compile(src, out) {
  return new Promise((resolve, reject) => {
    const csc = cscCandidates().find(p => fs.existsSync(p));
    if (!csc) return reject(new Error('Windows C# compiler (csc.exe) not found'));
    fs.mkdirSync(path.dirname(out), { recursive: true });
    execFile(csc, ['-nologo', '-optimize+', '-unsafe', '-platform:anycpu', '-target:exe', '-out:' + out, src],
      { windowsHide: true, timeout: 60000 }, (err, stdout, stderr) => {
        if (err || !fs.existsSync(out)) return reject(new Error((stdout || '') + (stderr || '') || String(err)));
        resolve(out);
      });
  });
}

// Returns the path of the executable, compiling it if it is missing. null = use the JavaScript engine.
//   resourcesDir: the "resources" folder of the installed app (dustscan.exe ships there)
//   userDataDir:  writable fallback where the engine can be compiled
async function ensureScanner(opts) {
  if (process.platform !== 'win32') return null;
  opts = opts || {};
  const res = opts.resourcesDir || null;
  const sources = [res && path.join(res, 'native', 'dustscan.cs'), path.join(PROJECT_ROOT, 'native', 'dustscan.cs')].filter(Boolean);
  const candidates = [];
  if (res) candidates.push(path.join(res, 'bin', 'dustscan.exe'));
  candidates.push(path.join(PROJECT_ROOT, 'bin', 'dustscan.exe'));
  if (opts.userDataDir) candidates.push(path.join(opts.userDataDir, 'bin', 'dustscan.exe'));
  for (const c of candidates) if (fs.existsSync(c)) return c;
  const src = sources.find(p => fs.existsSync(p));
  if (!src) return null;
  for (const out of candidates) {
    try { return await compile(src, out); } catch (e) { /* try the next destination */ }
  }
  return null;
}

function runTool(exe, args, timeout) {
  return new Promise((resolve) => {
    execFile(exe, args, { windowsHide: true, timeout: timeout || 120000 }, (err, stdout) => {
      resolve(err && !stdout ? null : String(stdout || '').trim());
    });
  });
}

module.exports = { ensureScanner, compile, runTool, PROJECT_ROOT };
