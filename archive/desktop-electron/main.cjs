// Planner for the Mac: the web app's own build (../dist), shown in a window. It is served from
// planner://app/ so the page keeps one stable origin (its saved data and sign-in live there),
// works offline, and syncs through Supabase exactly as in the browser.
const { app, BrowserWindow, Menu, Notification, ipcMain, protocol, net, shell, screen } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');

const ORIGIN = 'planner://app';
const webRoot = app.isPackaged ? path.join(process.resourcesPath, 'web') : path.join(__dirname, '..', 'dist');

// Like https for the page: storage, fetch and secure-context features all work.
protocol.registerSchemesAsPrivileged([
  { scheme: 'planner', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]);

// One copy of the app: opening it again brings the window forward.
if (!app.requestSingleInstanceLock()) app.quit();

let win;

// planner:// links from elsewhere (the menu bar engine, ios/Mac): planner://task/<id> opens that
// task, anything else just brings the window up. One that arrives before the window is ready
// waits for it.
let pendingLink;
function openLink(url) {
  let u;
  try { u = new URL(url); } catch { return; }
  if (!win) { pendingLink = url; if (app.isReady()) createWindow(); return; }
  if (win.isMinimized()) win.restore();
  win.show(); win.focus();
  if (u.host === 'task' && u.pathname.length > 1) {
    const id = decodeURIComponent(u.pathname.slice(1));
    if (win.webContents.isLoading()) { pendingLink = url; return; }
    win.webContents.send('open-task', id);
  }
}
app.on('will-finish-launching', () => {
  app.on('open-url', (e, url) => { e.preventDefault(); openLink(url); });
});

// The window's size and place are kept between launches (the page keeps its own layout: panels,
// their widths, the view).
const stateFile = () => path.join(app.getPath('userData'), 'window-state.json');
function loadBounds() {
  try {
    const s = JSON.parse(fs.readFileSync(stateFile(), 'utf8'));
    // Only where a screen still is (a display may have been unplugged since).
    const seen = screen.getAllDisplays().some((d) => {
      const a = d.workArea;
      return s.x < a.x + a.width - 80 && s.x + s.width > a.x + 80 && s.y >= a.y - 20 && s.y < a.y + a.height - 80;
    });
    return seen ? s : { width: s.width, height: s.height, maximized: s.maximized, fullScreen: s.fullScreen };
  } catch { return {}; }
}
function saveBounds() {
  if (!win || win.isDestroyed()) return;
  const b = win.isMaximized() || win.isFullScreen() ? win.getNormalBounds() : win.getBounds();
  try { fs.writeFileSync(stateFile(), JSON.stringify({ ...b, maximized: win.isMaximized(), fullScreen: win.isFullScreen() })); } catch { /* ignore */ }
}

function createWindow() {
  const saved = loadBounds();
  win = new BrowserWindow({
    width: saved.width ?? 1320,
    height: saved.height ?? 860,
    ...(saved.x !== undefined && saved.y !== undefined ? { x: saved.x, y: saved.y } : {}),
    minWidth: 900,
    minHeight: 600,
    title: 'Planner',
    backgroundColor: '#121212',
    // No title bar: the window buttons sit inside the app's own top bar, centred in its 52 px.
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 16, y: 19 },
    show: false,
    webPreferences: { contextIsolation: true, sandbox: true, preload: path.join(__dirname, 'preload.cjs') },
  });
  win.once('ready-to-show', () => {
    if (saved.fullScreen) win.setFullScreen(true); else if (saved.maximized) win.maximize();
    win.show();
  });
  let saveTimer;
  const saveSoon = () => { clearTimeout(saveTimer); saveTimer = setTimeout(saveBounds, 400); };
  for (const ev of ['resize', 'move', 'maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen']) win.on(ev, saveSoon);
  win.on('close', saveBounds);
  // Tells the page it's in the Mac app, so its top bar makes room for the buttons and drags the window.
  win.webContents.on('dom-ready', () => win.webContents.executeJavaScript("document.documentElement.classList.add('mac-app')"));
  // Links to other sites open in the browser, not in the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (!url.startsWith(ORIGIN)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith(ORIGIN)) { e.preventDefault(); shell.openExternal(url); }
  });
  // Right-click in text you can edit (task notes, titles, search): the spelling suggestions for the
  // word under the pointer, Learn Spelling and Look Up, then Cut, Copy, Paste and Select All.
  // Elsewhere (task cards, blocks) the page shows its own menus.
  win.webContents.on('context-menu', (_e, params) => {
    if (!params.isEditable) return;
    const wc = win.webContents;
    const word = params.misspelledWord;
    const items = [];
    if (word) {
      for (const s of params.dictionarySuggestions.slice(0, 6)) items.push({ label: s, click: () => wc.replaceMisspelling(s) });
      if (!params.dictionarySuggestions.length) items.push({ label: 'No Guesses Found', enabled: false });
      items.push({ label: 'Learn Spelling', click: () => wc.session.addWordToSpellCheckerDictionary(word) });
      items.push({ type: 'separator' });
    }
    const pick = params.selectionText.trim() || word;
    if (pick && process.platform === 'darwin') {
      items.push({ label: `Look Up \u201c${pick.length > 24 ? `${pick.slice(0, 24)}\u2026` : pick}\u201d`, click: () => wc.showDefinitionForSelection() });
      items.push({ type: 'separator' });
    }
    const f = params.editFlags;
    items.push(
      { label: 'Cut', role: 'cut', enabled: f.canCut },
      { label: 'Copy', role: 'copy', enabled: f.canCopy },
      { label: 'Paste', role: 'paste', enabled: f.canPaste },
      { type: 'separator' },
      { label: 'Select All', role: 'selectAll', enabled: f.canSelectAll },
    );
    Menu.buildFromTemplate(items).popup({ window: win });
  });
  win.webContents.on('did-finish-load', () => { if (pendingLink) { const l = pendingLink; pendingLink = undefined; setTimeout(() => openLink(l), 300); } });
  win.on('closed', () => { win = undefined; });
  win.loadURL(`${ORIGIN}/`);
}

// The Dock icon's number: how many tasks are left today, sent by the page (preload.cjs).
// A reminder from the page, shown by macOS. Clicking it brings the window up on that task.
const shown = new Set();
ipcMain.on('notify', (e, title, body, taskId) => {
  if (e.sender !== win?.webContents || !Notification.isSupported()) return;
  const n = new Notification({ title, body, silent: false });
  shown.add(n); // keep a reference until it's dismissed, or the click is lost
  n.on('click', () => { if (win) { win.show(); win.focus(); if (taskId) win.webContents.send('open-task', taskId); } shown.delete(n); });
  n.on('close', () => shown.delete(n));
  n.show();
});

ipcMain.on('badge', (e, n) => {
  if (e.sender !== win?.webContents) return;
  app.setBadgeCount(Number.isInteger(n) && n > 0 ? Math.min(n, 999) : 0);
});

app.whenReady().then(() => {
  // The web build's files, with the single-page fallback: any unknown path is the app.
  protocol.handle('planner', (req) => {
    const rel = decodeURIComponent(new URL(req.url).pathname);
    let file = path.normalize(path.join(webRoot, rel));
    if (!file.startsWith(webRoot) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(webRoot, 'index.html');
    return net.fetch(pathToFileURL(file).toString());
  });
  // Unpackaged runs (npm start) show the real icon in the Dock too.
  const devIcon = path.join(__dirname, 'build', 'icon.png');
  if (process.platform === 'darwin' && !app.isPackaged && fs.existsSync(devIcon)) app.dock.setIcon(devIcon);
  createWindow();
});

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
// On the Mac the app stays open with no windows; clicking the Dock icon opens one.
app.on('activate', () => { if (!win) createWindow(); });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
