// What the page may ask of the Mac app: the number on its Dock icon ("N left today"), and showing
// a notification (as macOS's own, since a web page's service worker can't show them here).
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('plannerApp', {
  setBadge: (n) => ipcRenderer.send('badge', Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0),
  notify: (title, body, taskId) => ipcRenderer.send('notify', String(title).slice(0, 200), String(body ?? '').slice(0, 500), taskId ? String(taskId) : ''),
  onOpenTask: (fn) => ipcRenderer.on('open-task', (_e, id) => fn(String(id))),
});
