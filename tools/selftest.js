'use strict';
// Headless end-to-end self-test: creates a test folder, scans it with the real Electron process
// (native engine + tree), deletes two test files (one to the Recycle Bin with --trash) and checks
// that the protected scan root is refused and that every language translates the rules.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const root = path.join(__dirname, '..');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dustbiner-selftest-'));
const mk = (rel, size) => {
  const p = path.join(dir, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, Buffer.alloc(size, 7));
};
mk('video/test-movie.mp4', 9 * 1024 * 1024);
mk('archives/backup.zip', 6 * 1024 * 1024);
mk('trash-me-dustbiner-selftest.bin', 4 * 1024 * 1024);
mk('delete-me-dustbiner-selftest.bin', 3 * 1024 * 1024);
for (let i = 0; i < 40; i++) mk(`project/src/file-${i}.js`, 1000 + i * 50);
mk('project/node_modules/some-package/index.js', 200000);

const out = path.join(dir, 'report.json');
const electron = require(path.join(root, 'node_modules', 'electron'));
const args = [root, '--selftest', dir, out];
if (process.argv.includes('--trash')) args.push('--selftest-trash'); // also tries the Recycle Bin (leaves a 4 MB test file in it)
const r = spawnSync(electron, args, { stdio: 'inherit', timeout: 180000 });
const report = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : null;
console.log(report ? (report.ok ? '\nSELF-TEST PASSED' : '\nSELF-TEST FAILED') : '\nNo report (exit code ' + r.status + ')');
try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* never mind */ }
process.exit(report && report.ok ? 0 : 1);
