'use strict';
// Safe bridge between the UI and the main process: explicit channels only, no Node in the renderer.
const { contextBridge, ipcRenderer, webUtils } = require('electron');

const invoke = (channel, ...args) => ipcRenderer.invoke(channel, ...args);
const EVENTS = new Set(['scan:event', 'remove:progress']);

contextBridge.exposeInMainWorld('dust', {
  kind: 'electron',
  env: () => invoke('app:env'),
  setLang: (code) => invoke('app:setLang', code),
  drives: () => invoke('drives:list'),
  driveDetails: () => invoke('drives:details'),
  pickFolder: () => invoke('dialog:pickFolder'),
  scan: (root) => invoke('scan:start', root),
  cancelScan: () => invoke('scan:cancel'),
  query: (op, args) => invoke('scan:query', op, args),
  remove: (items, mode) => invoke('fs:remove', items, mode),
  reveal: (ref) => invoke('shell:reveal', ref),
  open: (ref) => invoke('shell:open', ref),
  copy: (text) => invoke('clipboard:write', text),
  recycleInfo: () => invoke('recycle:info'),
  emptyRecycle: () => invoke('recycle:empty'),
  openRecycle: () => invoke('recycle:open'),
  elevate: () => invoke('app:elevate'),
  pathForFile: (file) => { try { return webUtils.getPathForFile(file) || ''; } catch (e) { return ''; } },
  on: (channel, cb) => {
    if (!EVENTS.has(channel)) return () => {};
    const handler = (e, data) => cb(data);
    ipcRenderer.on(channel, handler);
    return () => ipcRenderer.removeListener(channel, handler);
  }
});
