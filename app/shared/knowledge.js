/* Dustbiner - shared knowledge: file categories, protection rules and tips.
   UMD module: works with require() in the main process and as a <script> in the UI.
   Labels and tips are looked up in the current language every time they are read. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./i18n.js'));
  else root.Knowledge = factory(root.I18n);
})(typeof self !== 'undefined' ? self : this, function (I18n) {
  'use strict';
  const T = (key) => (I18n ? I18n.t(key) : key);

  const CATS = [
    { id: 'video', color: '#ff4f8b', exts: 'mp4 mkv avi mov wmv flv webm m4v mpg mpeg m2ts mts vob 3gp ogv rm rmvb divx f4v' },
    { id: 'image', color: '#ffad42', exts: 'jpg jpeg png gif bmp tif tiff webp heic heif raw cr2 cr3 nef arw dng orf rw2 psd psb xcf ico svg avif jxl exr hdr tga dds kra' },
    { id: 'audio', color: '#ffe45c', exts: 'mp3 wav flac aac ogg oga m4a wma aiff aif opus mid midi ape als flp wv' },
    { id: 'archive', color: '#b48cff', exts: 'zip rar 7z tar gz tgz bz2 xz zst lz4 lzma cab arj tbz2 txz' },
    { id: 'disk', color: '#ff6a55', exts: 'iso img vhd vhdx avhdx vmdk vdi qcow2 dmg wim esd cue nrg mdf mds swm' },
    { id: 'ai', color: '#2ff3c8', exts: 'gguf safetensors ckpt pt pth onnx h5 pb tflite mlmodel ggml npz' },
    { id: 'app', color: '#5c9dff', exts: 'exe msi msix msixbundle appx appxbundle msp apk xapk dll sys ocx drv jar' },
    { id: 'game', color: '#a8ff4f', exts: 'pak upk tfc bundle assets resource ress vpk bsa ba2 esm esp forge rpf ucas utoc wad big gcf archive bnk pck cpk xpak ff iwd sabl sabs awb acb wem' },
    { id: 'doc', color: '#86ffb6', exts: 'pdf doc docx xls xlsx xlsm ppt pptx odt ods odp txt rtf md csv epub mobi one msg eml pst ost' },
    { id: 'code', color: '#59ddff', exts: 'js ts jsx tsx mjs cjs py pyc java class c cpp h hpp cs go rs rb php html css scss json xml yaml yml toml ini sql db sqlite sqlite3 mdb accdb ldf log map wasm lock node pdb ldb' },
    { id: 'system', color: '#9aa0cc', exts: '' },
    { id: 'other', color: '#6d7399', exts: '' }
  ];
  const CAT_BY_ID = {};
  const EXT = new Map();
  for (const c of CATS) {
    Object.defineProperty(c, 'label', { get: () => T('cat.' + c.id), enumerable: true });
    CAT_BY_ID[c.id] = c;
    for (const e of c.exts.split(/\s+/)) if (e) EXT.set(e, c.id);
  }
  const SYSTEM_FILES = new Set(['pagefile.sys', 'hiberfil.sys', 'swapfile.sys', 'dumpstack.log.tmp', 'dumpstack.log', 'bootmgr', 'bootnxt', 'memory.dmp']);

  function extOf(name) {
    const i = name.lastIndexOf('.');
    return i > 0 && name.length - i <= 13 ? name.slice(i + 1).toLowerCase() : '';
  }
  function categoryOfExt(ext) { return EXT.get(ext) || 'other'; }
  function categoryOf(name) {
    const lower = name.toLowerCase();
    if (SYSTEM_FILES.has(lower)) return 'system';
    return categoryOfExt(extOf(lower));
  }

  // ---- environment (real Windows paths, set by the main process) ----
  let ENV = null;
  function norm(p) {
    if (!p) return '';
    let s = String(p).replace(/\//g, '\\').toLowerCase();
    if (s.length > 3 && s.endsWith('\\')) s = s.slice(0, -1);
    return s;
  }
  function setEnv(e) {
    e = e || {};
    const home = e.userProfile || 'C:\\Users\\user';
    ENV = {
      systemRoot: norm(e.systemRoot || 'C:\\Windows'),
      programFiles: norm(e.programFiles || 'C:\\Program Files'),
      programFilesX86: norm(e.programFilesX86 || 'C:\\Program Files (x86)'),
      programData: norm(e.programData || 'C:\\ProgramData'),
      userProfile: norm(home),
      usersRoot: norm(e.usersRoot || home.replace(/\\[^\\]+\\?$/, '')),
      appData: norm(e.appData || home + '\\AppData\\Roaming'),
      localAppData: norm(e.localAppData || home + '\\AppData\\Local'),
      oneDrive: norm(e.oneDrive || ''),
      appDir: norm(e.appDir || ''),
      downloads: norm(e.downloads || home + '\\Downloads')
    };
    ENV.containers = new Set([
      ENV.usersRoot, ENV.userProfile, ENV.appData, ENV.localAppData, norm(home + '\\AppData'),
      ENV.programFiles, ENV.programFilesX86, ENV.programData, ENV.oneDrive, ENV.downloads,
      norm(home + '\\Desktop'), norm(home + '\\Documents'), norm(home + '\\Pictures'),
      norm(home + '\\Videos'), norm(home + '\\Music'), norm(home + '\\OneDrive'),
      norm(ENV.localAppData + '\\Temp'), norm(ENV.localAppData + '\\Packages')
    ].filter(Boolean));
  }
  setEnv(null);

  function under(p, base) { return !!base && (p === base || p.startsWith(base + '\\')); }

  // A verdict: level (locked | danger | warn | ok) + rule id. Label and tip come from the dictionary.
  function R(level, id) {
    return {
      level,
      id,
      get label() { return id ? T('rule.' + id) : ''; },
      get tip() { return id ? T('rule.' + id + '.tip') : ''; }
    };
  }

  const ROOT_FILES = {
    'pagefile.sys': R('locked', 'pagefile'),
    'hiberfil.sys': R('locked', 'hiberfil'),
    'swapfile.sys': R('locked', 'swapfile'),
    'dumpstack.log.tmp': R('locked', 'bootLogTmp'),
    'dumpstack.log': R('locked', 'bootLog'),
    'bootmgr': R('locked', 'bootFile'),
    'bootnxt': R('locked', 'bootFile')
  };
  const ROOT_DIRS = {
    'system volume information': R('locked', 'sysRestore'),
    '$recycle.bin': R('locked', 'recycleBin'),
    'recovery': R('locked', 'recovery'),
    '$winreagent': R('locked', 'winReAgent'),
    '$sysreset': R('locked', 'sysReset'),
    '$windows.~bt': R('locked', 'winSetupBt'),
    '$windows.~ws': R('locked', 'winSetupWs'),
    'windows.old': R('locked', 'windowsOld'),
    'boot': R('locked', 'bootDir'),
    'efi': R('locked', 'bootDir'),
    'config.msi': R('locked', 'configMsi')
  };

  function classify(path, isDir) {
    const p = norm(path);
    const name = p.slice(p.lastIndexOf('\\') + 1);
    const ext = isDir ? '' : extOf(name);
    const E = ENV;

    if (/^[a-z]:\\?$/.test(p) || /^\\\\[^\\]+\\[^\\]+$/.test(p)) return R('locked', 'wholeDrive');
    if (E.appDir && under(p, E.appDir)) return R('locked', 'self');

    const rootMatch = /^[a-z]:\\([^\\]+)/.exec(p);
    if (rootMatch) {
      const top = rootMatch[1];
      const depth1 = p.indexOf('\\', 3) === -1;
      if (depth1 && !isDir && ROOT_FILES[top]) return ROOT_FILES[top];
      if (ROOT_DIRS[top] && p.slice(0, 2) === E.systemRoot.slice(0, 2)) return ROOT_DIRS[top];
      if (top === '$recycle.bin' || top === 'system volume information') return ROOT_DIRS[top];
    }

    if (under(p, E.systemRoot)) {
      const rel = p.slice(E.systemRoot.length + 1);
      if (rel === 'memory.dmp') return R('warn', 'memoryDump');
      if (/^(minidump|livekernelreports)(\\|$)/.test(rel)) return R('warn', 'crashReports');
      if (/^temp(\\|$)/.test(rel) && rel !== 'temp') return R('warn', 'winTemp');
      if (/^winsxs(\\|$)/.test(rel)) return R('locked', 'winsxs');
      if (/^installer(\\|$)/.test(rel)) return R('locked', 'installerCache');
      if (/^softwaredistribution(\\|$)/.test(rel)) return R('locked', 'windowsUpdate');
      return R('locked', 'windows');
    }

    if (E.containers.has(p)) return R('locked', 'container');

    if (ext === 'vhdx' || ext === 'vhd' || ext === 'avhdx' || ext === 'vmdk' || ext === 'vdi' || ext === 'qcow2') {
      if (name === 'ext4.vhdx') return R('danger', 'wslDisk');
      if (p.includes('docker')) return R('danger', 'dockerDisk');
      return R('danger', 'vmDisk');
    }
    if (ext === 'pst' || ext === 'ost') return R('danger', 'outlook');
    if (/\\steamapps\\common\\/.test(p) || /\\epic games\\/.test(p)) return R('danger', 'game');
    if (under(p, E.programFiles) || under(p, E.programFilesX86)) return R('danger', 'program');
    if (under(p, E.programData)) return R('danger', 'programData');
    if (p.includes('\\.git\\') || (isDir && name === '.git')) return R('danger', 'git');
    if (/\\(google\\chrome|microsoft\\edge|bravesoftware\\brave-browser|opera software|vivaldi)\\user data(\\|$)/.test(p) || /\\mozilla\\firefox\\profiles(\\|$)/.test(p)) {
      if (/\\(cache|code cache|gpucache|cache2|shadercache|grshadercache)(\\|$)/.test(p)) return R('ok', 'browserCache');
      return R('danger', 'browserData');
    }
    if (under(p, E.localAppData + '\\packages')) return R('danger', 'storeApp');

    if (/\\(temp|tmp)(\\|$)/.test(p)) return R('ok', 'temp');
    if (/\\(npm-cache|yarn\\cache|pnpm\\store|pip\\cache|\.cache|nuget\\packages|\.gradle\\caches|\.m2\\repository|crashdumps|cache|caches|code cache|gpucache|shadercache|d3dscache|nvidia\\dxcache)(\\|$)/.test(p))
      return R('ok', 'cache');
    if (/\\node_modules(\\|$)/.test(p)) return R('ok', 'nodeModules');
    if (E.oneDrive && under(p, E.oneDrive) || /\\onedrive( - [^\\]+)?\\/.test(p)) return R('warn', 'onedrive');
    if (under(p, E.appData) || under(p, E.localAppData)) return R('warn', 'appData');

    if (/\\(videos\\nvidia|videos\\captures|medal\\clips|obs studio\\recordings|radeon relive|xbox game bar)(\\|$)/.test(p) || (/\\(captures|clips|recordings)\\/.test(p) && categoryOfExt(ext) === 'video'))
      return R('ok', 'recording');
    if (categoryOfExt(ext) === 'ai') return R('ok', 'aiModel');
    if (ext === 'iso' || ext === 'img') return R('ok', 'diskImage');
    if ((ext === 'exe' || ext === 'msi') && under(p, E.downloads)) return R('ok', 'installer');
    if (ext === 'dmp') return R('ok', 'crashDump');
    if (ext === 'log' || ext === 'etl') return R('ok', 'log');
    if (under(p, E.downloads)) return R('ok', 'download');
    return R('ok', '');
  }

  const RISKY_OPEN = new Set(('exe msi bat cmd com scr ps1 psm1 vbs vbe js jse wsf wsh lnk reg hta cpl msc jar appx appxbundle msix msixbundle ' +
    'dll sys inf pif application gadget msp url scf ws sct chm iso img vhd vhdx').split(' '));
  function isOpenable(name) { return !RISKY_OPEN.has(extOf(name)); }

  const PREVIEW = { image: new Set('jpg jpeg png gif bmp webp avif ico svg'.split(' ')), video: new Set('mp4 webm mov m4v ogv mkv'.split(' ')) };
  function previewKind(name) {
    const e = extOf(name);
    if (PREVIEW.image.has(e)) return 'image';
    if (PREVIEW.video.has(e)) return 'video';
    return null;
  }

  function isSystemPath(path) { return under(norm(path), ENV.systemRoot); }

  // Category suggested by the location (used to color folders): Windows = system, launcher libraries = games.
  const GAME_DIRS = /\\(steamapps\\common|epic games|xboxgames|riot games|gog games|gog galaxy\\games|ubisoft game launcher\\games|ea games|origin games|rockstar games|battle\.net)(\\|$)/;
  function locationCategory(path) {
    const p = norm(path);
    if (under(p, ENV.systemRoot)) return 'system';
    if (GAME_DIRS.test(p)) return 'game';
    return null;
  }

  return { CATS, CAT_BY_ID, extOf, categoryOf, categoryOfExt, setEnv, classify, isOpenable, previewKind, isSystemPath, locationCategory };
});
