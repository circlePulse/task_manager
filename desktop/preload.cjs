// The one thing the page may ask of the Mac app: the number on its Dock icon ("N left today").
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('plannerApp', {
  setBadge: (n) => ipcRenderer.send('badge', Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0),
});
