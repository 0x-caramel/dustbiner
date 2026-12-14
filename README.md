<div align="center">

<img src="docs/banner.jpg" alt="Dustbiner — find out which files are eating your disk, then make them vanish into the black hole" width="100%">

<br><br>

<a href="https://github.com/0x-caramel/dustbiner/releases/latest"><img src="https://img.shields.io/github/v/release/0x-caramel/dustbiner?style=for-the-badge&label=release&labelColor=0b0c1c&color=ff8a3d" alt="Latest release"></a>
<a href="https://github.com/0x-caramel/dustbiner/releases"><img src="https://img.shields.io/github/downloads/0x-caramel/dustbiner/total?style=for-the-badge&label=downloads&labelColor=0b0c1c&color=ff3d6e" alt="Downloads"></a>
<img src="https://img.shields.io/badge/Windows-10%20%7C%2011-5c9dff?style=for-the-badge&logo=windows11&logoColor=white&labelColor=0b0c1c" alt="Windows 10 and 11">
<img src="https://img.shields.io/badge/languages-7-2ff3c8?style=for-the-badge&labelColor=0b0c1c" alt="7 languages">
<a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-b48cff?style=for-the-badge&labelColor=0b0c1c" alt="MIT license"></a>

<h3>Find out which files are eating your disk.<br>Then make them vanish into the black hole.</h3>

<p><b>Dustbiner</b> scans millions of files in seconds, maps your drive as a galaxy orbiting a black hole,<br>
ranks the giants hiding in it and lets you pulverize them, <i>safely</i>.</p>

<a href="https://github.com/0x-caramel/dustbiner/releases/latest/download/Dustbiner-Setup.exe"><img src="docs/button-primary.png" height="68" alt="Download for Windows (installer)"></a>
&nbsp;
<a href="https://github.com/0x-caramel/dustbiner/releases/latest/download/Dustbiner-Portable.exe"><img src="docs/button-portable.png" height="68" alt="Download the portable version"></a>

<sub>Free and open source · No ads · No telemetry · Works 100% offline</sub>

<br><br>

<img src="docs/results.jpg" alt="Dustbiner showing the galaxy of a drive, the biggest files and three AI models selected" width="100%">

</div>

<br>

## ✦ Why you'll love it

<table>
<tr>
<td width="50%" valign="top">
<img src="docs/icons/bolt.svg" width="48" align="left" alt="">
<b>Warp-speed native engine</b><br>
A multi-threaded scanner written in C# reads whole folders at once from NTFS (<code>NtQueryDirectoryFile</code>), with no per-file calls. It counts the space files <i>really</i> use on disk, counts hard links once and never wanders into junctions.
</td>
<td width="50%" valign="top">
<img src="docs/icons/galaxy.svg" width="48" align="left" alt="">
<b>Your drive as a galaxy</b><br>
A zoomable radial map around a real-time WebGL black hole. Every ring is a level of folders; every color is the kind of file that dominates inside. Click a ring to dive in, click the black hole to climb back out.
</td>
</tr>
<tr>
<td width="50%" valign="top">
<img src="docs/icons/giants.svg" width="48" align="left" alt="">
<b>The Giants</b><br>
The heaviest files of any folder, ranked. Filter by category (video, AI models, virtual disks, games, archives…), search by name or path, or show only files nobody touched in over a year.
</td>
<td width="50%" valign="top">
<img src="docs/icons/dust.svg" width="48" align="left" alt="">
<b>Pulverize</b><br>
Select, hold the button and watch your files disintegrate into dust and fall into the black hole. Send them to the Recycle Bin (recoverable) or delete them forever. You can also empty the Recycle Bin from the app.
</td>
</tr>
<tr>
<td width="50%" valign="top">
<img src="docs/icons/shield.svg" width="48" align="left" alt="">
<b>A safety net that explains itself</b><br>
Windows, paging and hibernation files, restore points and profile folders are locked. Programs, games, WSL/Docker disks, mailboxes and Git repositories come with a clear warning, and every item tells you the <i>right</i> way to free its space.
</td>
<td width="50%" valign="top">
<img src="docs/icons/bulb.svg" width="48" align="left" alt="">
<b>Knows what your files are</b><br>
Caches, temp files, crash dumps, logs, leftover installers, ISO images, screen recordings, AI models: Dustbiner recognizes them and tells you when something is safe to delete, and why.
</td>
</tr>
<tr>
<td width="50%" valign="top">
<img src="docs/icons/globe.svg" width="48" align="left" alt="">
<b>Speaks your language</b><br>
English, Italiano, Español, Français, Deutsch, Português and 简体中文. Switch live from the title bar: numbers, sizes and dates follow your language too.
</td>
<td width="50%" valign="top">
<img src="docs/icons/lock.svg" width="48" align="left" alt="">
<b>Private by design</b><br>
Dustbiner never connects to the internet: no telemetry, no accounts, no ads. It refuses to open executables and disk images found on your drive. All the code is right here.
</td>
</tr>
</table>

## ✦ How it works

<table>
<tr>
<td width="50%" valign="top"><img src="docs/home.jpg" alt="Home screen: choose a drive or a folder"><br><b>1 · Pick a drive or a folder</b><br>Or just drag a folder onto the window.</td>
<td width="50%" valign="top"><img src="docs/scan.jpg" alt="Scan in progress, with the giants spotted so far"><br><b>2 · Watch the scan</b><br>The biggest files show up live while file names spiral into the black hole.</td>
</tr>
<tr>
<td width="50%" valign="top"><img src="docs/confirm.jpg" alt="Confirmation dialog: Recycle Bin or forever, hold to pulverize"><br><b>3 · Choose and confirm</b><br>Recycle Bin or forever. Hold the button: no accidental clicks.</td>
<td width="50%" valign="top"><img src="docs/pulverize.jpg" alt="Selected files disintegrating into dust"><br><b>4 · Pulverize</b><br>The rows turn to dust, the galaxy shrinks, the space comes back.</td>
</tr>
</table>

> **How fast?** On a typical NVMe SSD Dustbiner read **6.2 million files and 800,000 folders in about 30 seconds** (over 300,000 files per second). The very first scan after a reboot is slower, because Windows has to load the file tables from disk.

## ✦ Download

| | File | What it is |
| --- | --- | --- |
| ⬇️ | [**Dustbiner-Setup.exe**](https://github.com/0x-caramel/dustbiner/releases/latest/download/Dustbiner-Setup.exe) | **Recommended.** Installs just for you by default (no admin rights needed), adds Start menu and desktop shortcuts, uninstalls from Windows Settings. |
| ⚡ | [**Dustbiner-Portable.exe**](https://github.com/0x-caramel/dustbiner/releases/latest/download/Dustbiner-Portable.exe) | A single file, nothing to install: run it from anywhere, even a USB stick. |

**Requirements:** Windows 10 or 11, 64-bit. All releases are on the [releases page](https://github.com/0x-caramel/dustbiner/releases).

> [!NOTE]
> **“Windows protected your PC”?** Dustbiner isn't code-signed yet (certificates are expensive for a free project), so Microsoft SmartScreen may warn you the first time. Click **More info → Run anyway**. Every line of code is in this repository, and you can build the installer yourself (see below).

> [!TIP]
> Some system folders can only be read by an administrator. Click **Run as administrator** on the home screen to include them in the scan.

## ✦ The safety net

Dustbiner checks every item twice: once in the interface and once in the main process, which only receives references to scanned items (never raw paths) and re-applies the rules before touching anything.

| Level | What happens | Examples |
| --- | --- | --- |
| 🔒 **Protected** | Can't be deleted. Dustbiner explains the proper way to free that space. | `C:\Windows`, `pagefile.sys`, `hiberfil.sys` (*use* `powercfg /h off`), System Restore, the Recycle Bin folder, drive roots, your profile folders |
| 🔴 **Careful** | Deletable, with a clear warning in the confirmation. | Installed programs and games, WSL and Docker virtual disks, Outlook mailboxes, browser profiles, Git repositories |
| 🟡 **Heads-up** | Deletable, but think twice. | OneDrive files (they disappear from the cloud too), app data, crash dumps inside Windows |
| 🟢 **Usually safe** | Dustbiner tells you why. | Temp files, caches, `node_modules`, installers in Downloads, ISO images, logs, screen recordings, AI models you no longer use |

## ✦ Keyboard shortcuts

| Key | Action |
| --- | --- |
| <kbd>Ctrl</kbd> + click | Add to / remove from the selection |
| <kbd>Delete</kbd> | Pulverize the selection |
| <kbd>Backspace</kbd> | Go up one folder |
| <kbd>Ctrl</kbd> + <kbd>F</kbd> | Search |
| <kbd>Esc</kbd> | Close dialogs and menus, clear the selection or stop the scan |
| Right-click | Actions on any file or ring: show in File Explorer, open, copy path, select, pulverize |

You can also start a scan from the command line: `Dustbiner.exe --scan "D:\Games"`.

## ✦ Build it yourself

You need **Windows 10/11** and **[Node.js](https://nodejs.org) 22.12 or newer**. No Visual Studio required: the native engine is compiled with the C# compiler that already ships with Windows.

```powershell
git clone https://github.com/0x-caramel/dustbiner.git
cd dustbiner
npm install      # also compiles the native scan engine (bin/dustscan.exe)
npm start        # run Dustbiner
npm run dist     # build dist/Dustbiner-Setup.exe and dist/Dustbiner-Portable.exe
```

| Script | What it does |
| --- | --- |
| `npm run preview` | Opens the interface in your browser with a **fake demo disk** (http://localhost:5178, add `?demo=results` to jump to the galaxy, `?lang=it` to pick a language). No real file is touched. |
| `npm run selftest` | Headless end-to-end test: scans a temporary folder with the real app, deletes two test files, checks that protected items are refused and that every language translates the rules. |
| `npm run readme:images` | Re-renders the README banner, buttons, icons and screenshots from the real UI with the demo disk. |
| `npm run build:native` | Recompiles `native/dustscan.cs`. If it can't be compiled, Dustbiner falls back to a slower JavaScript engine. |

<details>
<summary><b>Project structure</b></summary>

```
app/main/        Electron main process, preload bridge, scan process, JavaScript fallback engine
app/shared/      compact scan tree, protection rules and tips, i18n engine + locales/
app/renderer/    interface: WebGL universe, galaxy, particles, virtual list
native/          dustscan.cs, the native multi-threaded scan engine
tools/           native build, icon, shortcuts, preview server, self-test, README images
docs/            images used by this README
```

The engine streams a compact line protocol (progress, live giants, folders, retained files, per-extension stats) to a utility process that builds a struct-of-arrays tree and answers the interface's queries: galaxy slices, top files, category breakdowns.

</details>

## ✦ Add your language

Dustbiner's texts live in one file per language, so a translation is a small, friendly pull request:

1. Copy `app/shared/locales/en.js` to `app/shared/locales/<code>.js` and translate the values. Keep the keys and the `{placeholders}`.
2. Add your language to `LANGS` in `app/shared/i18n.js`.
3. Add a `<script>` tag for it in `app/renderer/index.html`.
4. Run `npm run selftest`, check the interface with `npm run preview`, and open a pull request.

Bug reports and ideas are welcome in the [issues](https://github.com/0x-caramel/dustbiner/issues).

## ✦ License

[MIT](LICENSE) © 2026 0x-caramel.
The bundled fonts [Unbounded](https://github.com/googlefonts/unbounded), [Geist and Geist Mono](https://github.com/vercel/geist-font) are licensed under the [SIL Open Font License 1.1](app/renderer/fonts).

<br>

<div align="center">
<img src="assets/icon.png" width="56" alt="">
<br>
<sub>Made with stardust. If Dustbiner gave you back some gigabytes, leave a ⭐</sub>
</div>
