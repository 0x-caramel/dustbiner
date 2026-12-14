'use strict';
// Creates the "Dustbiner.lnk" shortcut (with the app icon) that starts Dustbiner without a console window.
// node tools/make-shortcut.js            -> in the project folder
// node tools/make-shortcut.js --desktop  -> on the Desktop too
const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');

const root = path.join(__dirname, '..');
const exe = path.join(root, 'node_modules', 'electron', 'dist', 'electron.exe');
const ico = path.join(root, 'assets', 'icon.ico');
if (!fs.existsSync(exe)) {
  console.error('Electron is not installed yet: run "npm install" first, then "npm start" once.');
  process.exit(1);
}
const q = (s) => "'" + String(s).replace(/'/g, "''") + "'";
const targets = [path.join(root, 'Dustbiner.lnk')];
if (process.argv.includes('--desktop')) targets.push('DESKTOP');
for (const t of targets) {
  const lnk = t === 'DESKTOP' ? "(Join-Path ([Environment]::GetFolderPath('Desktop')) 'Dustbiner.lnk')" : q(t);
  const ps = '$s=(New-Object -ComObject WScript.Shell).CreateShortcut(' + lnk + ');' +
    '$s.TargetPath=' + q(exe) + ';$s.Arguments=' + q('"' + root + '"') + ';$s.WorkingDirectory=' + q(root) + ';' +
    '$s.IconLocation=' + q(ico + ',0') + ";$s.Description='Dustbiner - find the files eating your disk';$s.Save();$s.FullName";
  const out = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { encoding: 'utf8' }).trim();
  console.log('shortcut ->', out);
}
