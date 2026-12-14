'use strict';
// Compiles native/dustscan.cs -> bin/dustscan.exe with the csc.exe that ships with Windows.
const path = require('path');
const { compile, PROJECT_ROOT } = require('../app/main/native.js');

if (process.platform !== 'win32') {
  console.log('dustscan: not on Windows, the JavaScript engine will be used.');
  process.exit(0);
}
compile(path.join(PROJECT_ROOT, 'native', 'dustscan.cs'), path.join(PROJECT_ROOT, 'bin', 'dustscan.exe'))
  .then(out => console.log('dustscan compiled ->', out))
  .catch(err => { console.warn('dustscan not compiled (the JavaScript engine will be used):', err.message); });
