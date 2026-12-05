// Planner for the Mac: the web app's own build (../dist), shown in a window. It is served from
// planner://app/ so the page keeps one stable origin (its saved data and sign-in live there),
// works offline, and syncs through Supabase exactly as in the browser.
const { app, BrowserWindow, protocol, net, shell } = require('electron');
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

function createWindow() {
  win = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 900,
    minHeight: 600,
    title: 'Planner',
    backgroundColor: '#121212',
    // No title bar: the window buttons sit inside the app's own top bar, centred in its 52 px.
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 16, y: 19 },
    show: false,
    webPreferences: { contextIsolation: true, sandbox: true },
  });
  win.once('ready-to-show', () => win.show());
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
  win.on('closed', () => { win = undefined; });
  // For checking a build: PLANNER_SHOT=/path.png saves a picture of the page once it has loaded.
  if (process.env.PLANNER_SHOT) {
    win.webContents.once('did-finish-load', () => setTimeout(async () => {
      fs.writeFileSync(process.env.PLANNER_SHOT, (await win.webContents.capturePage()).toPNG());
    }, 3000));
  }
  win.loadURL(`${ORIGIN}/`);
}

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
