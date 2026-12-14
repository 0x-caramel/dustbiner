/* Dustbiner - fake API for the browser preview (inside Electron window.dust already exists and this file does nothing).
   Builds a realistic disk, then simulates the scan and the deletion using the same ScanTree as the real app.
   No real file is ever touched. */
(function () {
  'use strict';
  if (window.dust) return;

  const GB = 1024 ** 3, MB = 1024 ** 2, KB = 1024;
  const params = new URLSearchParams(location.search);
  const SPEED = +params.get('speed') || 1;

  function rng(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function buildDisk(root) {
    const r = rng(7 + root.length);
    const between = (a, b) => a + (b - a) * r();
    const dirs = [], files = [];
    const dir = (parent, name) => { const d = { id: dirs.length, parent: parent ? parent.id : -1, name, files: 0, bytes: 0, sc: 0, sb: 0, flags: 0 }; dirs.push(d); return d; };
    const file = (d, name, bytes, ageDays) => { bytes = Math.round(bytes); d.files++; d.bytes += bytes; files.push([d.id, bytes, name, Date.now() - (ageDays == null ? between(2, 900) : ageDays) * 86400000]); };
    const small = (d, count, avg) => { const b = Math.round(count * avg); d.files += count; d.bytes += b; d.sc += count; d.sb += b; };
    const path = (parent, ...names) => { let d = parent; for (const n of names) d = dir(d, n); return d; };

    const R = dir(null, root);
    if (/^C:\\$/i.test(root)) {
      file(R, 'pagefile.sys', 32 * GB, 1); file(R, 'hiberfil.sys', 25.4 * GB, 3); file(R, 'swapfile.sys', 256 * MB, 1);
      const svi = dir(R, 'System Volume Information'); svi.flags = 1;
      const bin = path(R, '$Recycle.Bin', 'S-1-5-21-3127784-1041');
      file(bin, '$RZ8K1QX.zip', 1.3 * GB, 40); small(bin, 140, 2 * MB);

      const W = dir(R, 'Windows');
      file(W, 'MEMORY.DMP', 2.1 * GB, 120);
      const s32 = dir(W, 'System32'); small(s32, 21000, 210 * KB); file(s32, 'MRT.exe', 190 * MB, 30);
      const drv = dir(s32, 'DriverStore'); small(drv, 9000, 520 * KB);
      const sxs = dir(W, 'WinSxS'); small(sxs, 64000, 140 * KB);
      const inst = dir(W, 'Installer');
      for (let i = 0; i < 16; i++) file(inst, Math.floor(r() * 0xfffff).toString(16) + '.msi', between(40, 420) * MB, between(30, 900));
      const sd = path(W, 'SoftwareDistribution', 'Download'); small(sd, 600, 4.2 * MB);
      small(dir(W, 'Fonts'), 1200, 600 * KB);
      small(dir(W, 'Temp'), 800, 900 * KB);

      const PF = dir(R, 'Program Files');
      const nv = dir(PF, 'NVIDIA Corporation'); small(nv, 2400, 760 * KB);
      const vs = path(PF, 'Video Studio', 'Video Studio 2025'); small(vs, 5200, 1.2 * MB); file(vs, 'VideoStudio.exe', 480 * MB, 60);
      const dk = path(PF, 'Docker', 'Docker'); small(dk, 900, 3.1 * MB);
      const off = path(PF, 'Microsoft Office', 'root'); small(off, 7000, 600 * KB);
      const bl = path(PF, 'Blender Foundation', 'Blender 4.2'); small(bl, 6100, 210 * KB);

      const X86 = dir(R, 'Program Files (x86)');
      const games = path(X86, 'Steam', 'steamapps', 'common');
      const sf = path(games, 'Starfall Odyssey', 'archive', 'pc', 'content');
      for (let i = 0; i < 14; i++) file(sf, 'basegame_' + (i + 1) + '_' + ['gamedata', 'engine', 'textures', 'audio'][i % 4] + '.archive', between(1.2, 6.5) * GB, 220);
      const iv = path(games, 'Ironveil Chronicles', 'Data');
      file(iv, 'Textures.pak', 19.4 * GB, 400); file(iv, 'VirtualTextures.pak', 23.8 * GB, 400); file(iv, 'World.pak', 7.9 * GB, 400); file(iv, 'Shared.pak', 4.4 * GB, 400);
      const nd = path(games, 'Neon Drift', 'game', 'neon');
      for (let i = 0; i < 40; i++) file(nd, 'pak01_' + String(i).padStart(3, '0') + '.vpk', between(90, 105) * MB, 30);
      small(dir(X86, 'Microsoft'), 4000, 300 * KB);

      const PD = dir(R, 'ProgramData');
      small(dir(PD, 'Package Cache'), 900, 2.4 * MB);
      small(dir(PD, 'NVIDIA'), 300, 1.8 * MB);

      const U = path(R, 'Users', 'alex');
      const vid = dir(U, 'Videos');
      file(vid, 'Iceland road trip 2023.mp4', 18.4 * GB, 480);
      file(vid, 'Wedding film - Emma & Noah (4K).mov', 42.7 * GB, 690);
      const cap = dir(vid, 'Captures');
      for (let i = 0; i < 7; i++) file(cap, '2024-1' + (i % 3) + '-0' + (i + 1) + ' 21-1' + i + '-55.mkv', between(4, 15) * GB, between(20, 300));
      const dl = dir(U, 'Downloads');
      file(dl, 'Win11_24H2_English_x64.iso', 6.1 * GB, 200); file(dl, 'ubuntu-24.04.1-desktop-amd64.iso', 5.9 * GB, 340);
      file(dl, 'phone_backup_2022.zip', 14.2 * GB, 800); file(dl, 'VideoEditor_19.1_Setup.zip', 3.6 * GB, 95);
      file(dl, 'blender-4.2.3-windows-x64.msi', 318 * MB, 70); file(dl, 'SteamSetup.exe', 2.3 * MB, 500);
      file(dl, 'Wedding photos (originals).rar', 9.8 * GB, 640); small(dl, 640, 3.2 * MB);
      const docs = dir(U, 'Documents');
      small(docs, 3100, 420 * KB); file(docs, 'Thesis - FINAL (v12).docx', 48 * MB, 900);
      const ol = path(docs, 'Outlook'); file(ol, 'alex@example.com.ost', 6.8 * GB, 1);
      const pic = dir(U, 'Pictures');
      const raw = dir(pic, 'RAW 2024');
      for (let i = 0; i < 60; i++) file(raw, 'IMG_' + (4120 + i) + '.CR3', between(24, 31) * MB, between(30, 300));
      small(dir(pic, 'Photos 2019-2024'), 9000, 4.1 * MB);
      const mus = dir(U, 'Music');
      for (let i = 0; i < 24; i++) file(mus, ['Nebula Drift', 'Echo Harbor', 'Midnight Static', 'Paper Comets'][i % 4] + ' - Track ' + (i + 1) + '.flac', between(28, 60) * MB);
      const ai = path(U, 'AI', 'models');
      file(ai, 'llama-3.3-70b-instruct.Q4_K_M.gguf', 39.6 * GB, 60); file(ai, 'flux1-dev.safetensors', 22.2 * GB, 120);
      file(ai, 'wan2.1_t2v_14B_fp16.safetensors', 28.6 * GB, 40); file(ai, 'sdxl_base_1.0.safetensors', 6.5 * GB, 500);
      const pr = dir(U, 'Projects');
      const nm = path(pr, 'online-shop', 'node_modules'); small(nm, 48000, 22 * KB);
      for (let i = 0; i < 6; i++) file(dir(nm, ['@next', 'typescript', 'esbuild', '@swc', 'sharp', 'prisma'][i]), 'bundle.node', between(30, 160) * MB, 30);
      const git = path(pr, 'online-shop', '.git', 'objects', 'pack'); file(git, 'pack-4f2a91c.pack', 310 * MB, 10);
      const bd = path(pr, 'mobile-app', 'android', 'app', 'build'); small(bd, 4200, 520 * KB);
      const L = path(U, 'AppData', 'Local');
      file(path(L, 'Docker', 'wsl', 'disk'), 'docker_data.vhdx', 61.4 * GB, 2);
      file(path(L, 'wsl', '{bb40cadd-88c6-46a3-a87d}'), 'ext4.vhdx', 48.3 * GB, 1);
      const tmp = dir(L, 'Temp'); small(tmp, 5200, 310 * KB); file(tmp, 'gpu-driver-crash-2024.dmp', 920 * MB, 210); file(tmp, 'chrome_installer.log', 120 * MB, 90);
      small(path(L, 'Google', 'Chrome', 'User Data', 'Default', 'Cache', 'Cache_Data'), 21000, 64 * KB);
      small(dir(L, 'npm-cache'), 31000, 41 * KB);
      small(path(L, 'Packages', 'SpotifyAB.SpotifyMusic'), 1200, 2.8 * MB);
      const Ro = path(U, 'AppData', 'Roaming');
      small(path(Ro, 'Spotify', 'Storage'), 1400, 3.1 * MB); small(dir(Ro, 'discord'), 900, 700 * KB);
      const desk = dir(U, 'Desktop'); file(desk, 'final_render_v3.mp4', 7.8 * GB, 15); file(desk, 'Video project FINAL.prproj', 310 * MB, 15); small(desk, 120, 2.2 * MB);
      const od = path(U, 'OneDrive', 'Documents'); small(od, 1500, 1.1 * MB); file(od, 'iPhone_Backup_2021.zip', 11.4 * GB, 1200);
    } else if (/^D:\\$/i.test(root)) {
      const film = dir(R, 'Movies');
      ['Big Buck Bunny', 'Sintel', 'Tears of Steel', 'Cosmos Laundromat', 'Spring', 'Elephants Dream', 'Agent 327', 'Coffee Run']
        .forEach((t) => file(film, t + ' (2160p).mkv', between(28, 78) * GB, between(100, 1600)));
      const bk = dir(R, 'Backup');
      file(bk, 'System image 2023.vhdx', 312 * GB, 600); file(bk, 'NAS_Backup_2022.7z', 188 * GB, 900);
      small(dir(R, 'Photos'), 41000, 5.2 * MB);
      const iso = dir(R, 'ISO'); file(iso, 'Windows 10 22H2.iso', 5.8 * GB, 1100); file(iso, 'Office 2021.img', 4.4 * GB, 1000);
    } else {
      for (let i = 0; i < 12; i++) file(R, ['clip', 'export', 'raw', 'render'][i % 4] + '_' + (i + 1) + ['.mp4', '.zip', '.iso', '.psd'][i % 4], between(0.2, 9) * GB);
      small(R, 900, 1.4 * MB);
      small(dir(R, 'Misc'), 2000, 600 * KB);
    }

    const lines = [];
    let total = 0, nfiles = 0;
    for (const d of dirs) { total += d.bytes; nfiles += d.files; }
    lines.push(['H', nfiles, dirs.length, total, total, 1, 12, 0, 0].join('\t'));
    for (const d of dirs) lines.push(['D', d.id, d.parent, d.files, d.bytes, d.bytes, d.sc, d.sb, d.flags, d.name].join('\t'));
    for (const f of files) lines.push(['F', f[0], f[1], f[1], Math.round(f[3]), 32, f[2]].join('\t'));
    const pathOf = (id) => { const parts = []; for (let x = id; x > 0; x = dirs[x].parent) parts.push(dirs[x].name); return (root.endsWith('\\') ? root : root + '\\') + parts.reverse().join('\\'); };
    return { lines, total, nfiles, ndirs: dirs.length, files, dirs, pathOf };
  }

  // ------------------------------------------------------------------ fake API
  const listeners = { 'scan:event': new Set(), 'remove:progress': new Set() };
  const emit = (ch, data) => listeners[ch].forEach((cb) => { try { cb(data); } catch (e) { console.error(e); } });
  const wait = (ms) => new Promise((res) => setTimeout(res, ms));
  let tree = null;
  let scanTimer = null;
  let token = 0;

  const ENV = { userProfile: 'C:\\Users\\alex', downloads: 'C:\\Users\\alex\\Downloads', oneDrive: 'C:\\Users\\alex\\OneDrive' };
  Knowledge.setEnv(ENV);

  const DRIVES = [
    { root: 'C:\\', letter: 'C', total: 1863 * GB, free: 1863 * GB - 0 },
    { root: 'D:\\', letter: 'D', total: 3726 * GB, free: 1890 * GB },
    { root: 'E:\\', letter: 'E', total: 119 * GB, free: 71 * GB }
  ];
  const cDisk = buildDisk('C:\\');
  DRIVES[0].free = DRIVES[0].total - cDisk.total * 1.035;

  function query(op, a) {
    a = a || {};
    if (!tree) return Promise.reject(new Error('No scan available'));
    const t = tree;
    const map = {
      summary: () => t.summary(), tree: () => t.tree(a.id, a.depth, a.minFrac), giants: () => t.giants(a.id, a), children: () => t.children(a.id, a.limit),
      catStats: () => t.catStats(a.id), dirInfo: () => t.dirInfo(a.id), fileInfo: () => t.fileInfo(a.i), ancestors: () => t.ancestors(a.id),
      denied: () => t.deniedDirs(a.limit), resolve: () => t.resolve(a.items || []), markDeleted: () => t.markDeleted(a.items || [])
    };
    if (!map[op]) return Promise.reject(new Error('op ' + op));
    return wait(8).then(() => JSON.parse(JSON.stringify(map[op]())));
  }

  window.dust = {
    kind: 'mock',
    env: () => Promise.resolve({ env: ENV, version: '1.0.0', engine: 'native' }),
    setLang: (code) => { try { localStorage.setItem('dustbiner.lang', code); } catch (e) { /* storage unavailable */ } return Promise.resolve(code); },
    drives: () => wait(250).then(() => DRIVES.map((d) => Object.assign({}, d))),
    driveDetails: () => wait(600).then(() => ({ admin: false, disks: [{ id: 'C:', label: 'Windows', type: 3 }, { id: 'D:', label: 'Archive', type: 3 }, { id: 'E:', label: 'USB DRIVE', type: 2 }] })),
    pickFolder: () => wait(200).then(() => 'C:\\Users\\alex\\Downloads\\Video projects'),
    scan(root) {
      const my = ++token;
      clearInterval(scanTimer);
      tree = null;
      const disk = /^C:\\$/i.test(root) ? cDisk : buildDisk(root);
      const dur = (params.get('demo') === 'results' ? 1400 : 7000) / SPEED;
      const t0 = performance.now();
      const sampleDirs = disk.dirs.filter((d, i) => i > 0).map((d) => disk.pathOf(d.id));
      const order = disk.files.slice().sort(() => r2() - 0.5);
      let fi = 0;
      const top = [];
      setTimeout(() => emit('scan:event', { type: 'engine', engine: 'native' }), 30);
      scanTimer = setInterval(() => {
        if (my !== token) return clearInterval(scanTimer);
        const p = Math.min(1, (performance.now() - t0) / dur);
        const e = 1 - Math.pow(1 - p, 1.6);
        emit('scan:event', { type: 'progress', files: Math.round(disk.nfiles * e), dirs: Math.round(disk.ndirs * e), bytes: Math.round(disk.total * e), errors: 1, path: sampleDirs[Math.floor(r2() * sampleDirs.length)], elapsed: performance.now() - t0 });
        const upto = Math.floor(order.length * e);
        for (; fi < upto; fi++) {
          const f = order[fi];
          if (top.length < 10 || f[1] > top[top.length - 1]) {
            top.push(f[1]); top.sort((x, y) => y - x); if (top.length > 10) top.length = 10;
            const pth = disk.pathOf(f[0]) + '\\' + f[2];
            emit('scan:event', { type: 'giant', bytes: f[1], path: pth, cat: Knowledge.categoryOf(f[2]) });
          }
        }
        if (p >= 1) {
          clearInterval(scanTimer);
          const t = new ScanTree(root);
          for (const l of disk.lines) t.addLine(l);
          t.finalize();
          t.info.ms = Math.round(performance.now() - t0);
          tree = t;
          emit('scan:event', { type: 'done', summary: t.summary(), engine: 'native' });
        }
      }, 100);
      return Promise.resolve({ root, engine: 'native' });
    },
    cancelScan() { token++; clearInterval(scanTimer); setTimeout(() => emit('scan:event', { type: 'cancelled' }), 50); return Promise.resolve(true); },
    query,
    async remove(items, mode) {
      const resolved = tree.resolve(items);
      const out = [];
      for (const it of resolved) {
        await wait(110 + Math.random() * 90);
        const ref = it.k === 'f' ? { k: 'f', i: it.i } : { k: 'd', id: it.id };
        const cls = Knowledge.classify(it.path, it.k === 'd');
        let res;
        if (cls.level === 'locked') res = { ref, ok: false, error: I18n.t('err.protected', { label: cls.label }) };
        else if (/\.ost$|\.log$/i.test(it.name)) res = { ref, ok: false, error: I18n.t('err.busy') };
        else { tree.markDeleted([ref]); res = { ref, ok: true, bytes: it.b }; }
        out.push(res);
        emit('remove:progress', res);
      }
      return out;
    },
    reveal: () => Promise.resolve(true),
    open: () => Promise.resolve(true),
    copy: (t) => (navigator.clipboard ? navigator.clipboard.writeText(t).catch(() => {}) : Promise.resolve()),
    recycleInfo: () => Promise.resolve({ bytes: 3.4 * GB, items: 57 }),
    emptyRecycle: () => wait(900).then(() => true),
    openRecycle: () => Promise.resolve(true),
    elevate: () => Promise.resolve(false),
    on(ch, cb) { if (!listeners[ch]) return () => {}; listeners[ch].add(cb); return () => listeners[ch].delete(cb); }
  };
  const r2 = rng(99);
})();
