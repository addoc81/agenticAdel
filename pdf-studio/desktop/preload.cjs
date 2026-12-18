// Pont minimal et sûr entre la page et le système (contextIsolation).
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('folio', {
  saveFile: (name, bytes) => ipcRenderer.invoke('save-file', name, bytes),
  openDialog: (append) => ipcRenderer.invoke('open-dialog', append),
  setDirty: (v) => ipcRenderer.send('set-dirty', v),
  ready: () => ipcRenderer.send('ready'),
  onOpenFiles: (cb) => ipcRenderer.on('open-files', (_e, items, append) => cb(items, append)),
  onMenu: (cb) => ipcRenderer.on('menu', (_e, cmd) => cb(cmd)),
  platform: process.platform,
});
