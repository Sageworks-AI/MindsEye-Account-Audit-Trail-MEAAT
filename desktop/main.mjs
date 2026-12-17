// MEAAT desktop: Electron main process.
//
// Starts the engine's own HTTP server in-process on 127.0.0.1 (the same
// createServer the web build uses, production mode, serving the built
// client), shows the branded splash, then the main window. Fully offline:
// every request that is not to the embedded server on the loopback is
// cancelled. Data lives in %APPDATA%\MEAAT\data, never in the install folder.
//
// Paths: in development this file is desktop/main.mjs and ../server is the
// repository's server/. Packaged, it is resources/app.asar/main.mjs and the
// engine folders are copied next to it as resources/server, resources/core,
// ... (extraResources), so the same relative import works in both.
import { app, BrowserWindow, Menu, dialog, ipcMain, session, shell } from 'electron';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from '../server/index.mjs';
import { seedDemo } from './seed.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const HOST = '127.0.0.1';
const PREFERRED_PORT = 4000;
const ACTION_SCHEME = 'meaat-action:';

app.setName('MEAAT');

// ---- single instance ------------------------------------------------------------

if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}

let mainWin = null;
let splashWin = null;
let cppWin = null;
let engine = null;       // { server, close, port, base }
let dataDir = null;
let shuttingDown = false;

app.on('second-instance', () => {
  const w = mainWin && mainWin.isVisible() ? mainWin : splashWin || mainWin;
  if (!w) return;
  if (w.isMinimized()) w.restore();
  w.show();
  w.focus();
});

// ---- offline: loopback-only request filter ---------------------------------------

// Allowed: file: (the app's own pages inside the package), data:, devtools:,
// and http/ws to 127.0.0.1 or localhost on the embedded server's port.
// Everything else is cancelled, including any https request.
export function isAllowedRequest(rawUrl, port) {
  let u;
  try { u = new URL(rawUrl); } catch { return false; }
  if (u.protocol === 'file:' || u.protocol === 'data:' || u.protocol === 'devtools:') return true;
  if (u.protocol !== 'http:' && u.protocol !== 'ws:') return false;
  if (u.hostname !== '127.0.0.1' && u.hostname !== 'localhost') return false;
  return port != null && Number(u.port) === Number(port);
}

function lockDownSession() {
  session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
    const ok = isAllowedRequest(details.url, engine && engine.port);
    if (!ok) console.warn(`meaat: blocked ${details.url}`);
    callback({ cancel: !ok });
  });
  session.defaultSession.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
}

function hardenWindow(win) {
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, url) => {
    if (url.startsWith(ACTION_SCHEME)) {
      event.preventDefault();
      handleAction(win, url.slice(ACTION_SCHEME.length).replace(/^\/+/, '')).catch((e) => showError(e));
      return;
    }
    if (!isAllowedRequest(url, engine && engine.port)) event.preventDefault();
  });
}

const webPrefs = () => ({
  preload: join(HERE, 'preload.cjs'),
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: true,
  spellcheck: false,
});

// ---- embedded server ------------------------------------------------------------

function listen(server, port) {
  return new Promise((resolve, reject) => {
    const onError = (e) => { server.off('listening', onOk); reject(e); };
    const onOk = () => { server.off('error', onError); resolve(server.address().port); };
    server.once('error', onError);
    server.once('listening', onOk);
    server.listen(port, HOST);
  });
}

async function startEngine() {
  dataDir = join(app.getPath('userData'), 'data');
  mkdirSync(dataDir, { recursive: true });
  const created = createServer({ dataDir, production: true });
  let port;
  try {
    port = await listen(created.server, PREFERRED_PORT);
  } catch (e) {
    if (e.code !== 'EADDRINUSE') throw e;
    port = await listen(created.server, 0); // let the OS pick a free port
  }
  engine = { ...created, port, base: `http://127.0.0.1:${port}` };
  return engine;
}

async function health() {
  const res = await fetch(`${engine.base}/api/health`);
  if (!res.ok) throw new Error(`health check answered ${res.status}`);
  return res.json();
}

async function waitForHealth(ms = 15000) {
  const until = Date.now() + ms;
  let last;
  while (Date.now() < until) {
    try { return await health(); } catch (e) { last = e; await new Promise((r) => setTimeout(r, 200)); }
  }
  throw new Error(`the engine did not answer /api/health: ${last ? last.message : 'timeout'}`);
}

// ---- windows --------------------------------------------------------------------

function createSplash() {
  splashWin = new BrowserWindow({
    width: 900, height: 600, frame: false, resizable: false, center: true,
    backgroundColor: '#000000', show: false, title: 'MEAAT', webPreferences: webPrefs(),
  });
  hardenWindow(splashWin);
  splashWin.once('ready-to-show', () => splashWin.show());
  splashWin.loadFile(join(HERE, 'splash', 'splash.html'));
  splashWin.on('closed', () => {
    splashWin = null;
    if (!mainWin || !mainWin.isVisible()) app.quit(); // closed before the app opened
  });
}

function createMain() {
  mainWin = new BrowserWindow({
    width: 1440, height: 900, minWidth: 1280, minHeight: 760, show: false,
    title: 'MEAAT', backgroundColor: '#ffffff', webPreferences: webPrefs(),
  });
  hardenWindow(mainWin);
  mainWin.on('page-title-updated', (e) => e.preventDefault());
  mainWin.on('closed', () => { mainWin = null; });
}

let splashDone = false;
let engineReady = false;
let engineError = null;

function maybeShowMain() {
  if (!splashDone || !engineReady || !mainWin || engineError) return;
  mainWin.maximize();
  mainWin.show();
  mainWin.focus();
  if (splashWin) splashWin.close();
}

function showError(err) {
  engineError = err;
  const msg = String(err && err.stack ? err.message : err);
  console.error(`meaat: ${msg}`);
  if (splashWin) {
    splashWin.webContents.executeJavaScript(`window.showError && window.showError(${JSON.stringify(msg)})`).catch(() => {});
  } else {
    dialog.showErrorBox('MEAAT', msg);
  }
}

async function loadMainContent() {
  const h = await waitForHealth();
  const empty = !h.head || !h.head.seq;
  if (empty) await mainWin.loadFile(join(HERE, 'welcome', 'welcome.html'));
  else await mainWin.loadURL(`${engine.base}/`);
}

async function handleAction(win, action) {
  if (action === 'open-data-folder') {
    if (dataDir) await shell.openPath(dataDir);
  } else if (action === 'seed-demo') {
    const h = await health();
    if (!h.head || !h.head.seq) await seedDemo(engine.base);
    await mainWin.loadURL(`${engine.base}/`);
  } else if (action === 'start-empty') {
    await mainWin.loadURL(`${engine.base}/`);
  } else if (action === 'close') {
    win.close();
  }
}

// ---- C++ status ------------------------------------------------------------------

function cppReportPath() {
  const packaged = join(process.resourcesPath || '', 'cpp-report.json');
  if (app.isPackaged && existsSync(packaged)) return packaged;
  return join(HERE, 'build', 'cpp-report.json');
}

function readCppReport() {
  const p = cppReportPath();
  if (!existsSync(p)) return { missing: true, path: p, targets: [] };
  try { return { ...JSON.parse(readFileSync(p, 'utf8')), path: p }; }
  catch (e) { return { missing: true, path: p, error: `cpp-report.json is not valid JSON: ${e.message}`, targets: [] }; }
}

function openCppStatus() {
  if (cppWin) { cppWin.focus(); return; }
  cppWin = new BrowserWindow({
    width: 860, height: 560, minWidth: 640, minHeight: 400, title: 'C++ status',
    parent: mainWin || undefined, autoHideMenuBar: true, webPreferences: webPrefs(),
  });
  hardenWindow(cppWin);
  cppWin.setMenu(null);
  cppWin.loadFile(join(HERE, 'cpp-status', 'cpp-status.html'));
  cppWin.on('closed', () => { cppWin = null; });
}

// ---- backup ----------------------------------------------------------------------

async function exportJournal() {
  const src = join(dataDir, 'journal.jsonl');
  if (!existsSync(src)) {
    await dialog.showMessageBox(mainWin, { type: 'info', message: 'There is no journal yet.', detail: 'Post an entry first.' });
    return;
  }
  const today = new Date().toISOString().slice(0, 10);
  const { canceled, filePath } = await dialog.showSaveDialog(mainWin, {
    title: 'Export journal',
    defaultPath: join(app.getPath('documents'), `meaat-journal-${today}.jsonl`),
    filters: [{ name: 'MEAAT journal', extensions: ['jsonl'] }],
  });
  if (canceled || !filePath) return;
  copyFileSync(src, filePath);
  const hash = createHash('sha256').update(readFileSync(filePath)).digest('hex');
  const name = filePath.split(/[\\/]/).pop();
  writeFileSync(`${filePath}.sha256`, `${hash}  ${name}\n`);
  await dialog.showMessageBox(mainWin, { type: 'info', message: 'Journal exported.', detail: `${filePath}\nsha256 ${hash}` });
}

function aboutBox() {
  dialog.showMessageBox(mainWin, {
    type: 'info',
    title: 'About MEAAT',
    message: `MEAAT ${app.getVersion()}`,
    detail: 'MindsEye Account Audit Trail.\nSageworks AI, MindsEye division.\n\nOffline desktop app: no accounts, no cloud, no telemetry, no auto-update.\n'
      + `Data folder: ${dataDir}\nEngine: embedded on ${engine ? engine.base : 'not running'}\nTwins in use: JavaScript twins (authoritative).`,
  });
}

function buildMenu() {
  const template = [
    { label: 'File', submenu: [
      { label: 'Export journal…', click: () => exportJournal().catch(showError) },
      { label: 'Open data folder', click: () => dataDir && shell.openPath(dataDir) },
    ] },
    { label: 'View', submenu: [
      { label: 'Reload', accelerator: 'F5', click: () => mainWin && mainWin.webContents.reload() },
      { label: 'Toggle full screen', accelerator: 'F11', click: () => mainWin && mainWin.setFullScreen(!mainWin.isFullScreen()) },
    ] },
    { label: 'Help', submenu: [
      { label: 'About MEAAT', click: aboutBox },
      { label: 'C++ status', click: openCppStatus },
    ] },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ---- IPC (the only two calls the pages can make) ----------------------------------

ipcMain.on('meaat:skip-splash', () => {
  if (engineError) return; // the error card stays until the user acts
  splashDone = true;
  maybeShowMain();
});
ipcMain.handle('meaat:cpp-report', () => readCppReport());

// ---- lifecycle -------------------------------------------------------------------

app.whenReady().then(async () => {
  lockDownSession();
  buildMenu();
  createSplash();
  createMain();
  try {
    await startEngine();
    await loadMainContent();
    engineReady = true;
    maybeShowMain();
  } catch (e) {
    showError(e);
  }
});

app.on('window-all-closed', () => app.quit());

app.on('will-quit', (event) => {
  if (shuttingDown || !engine) return;
  event.preventDefault();
  shuttingDown = true;
  engine.close().catch(() => {}).finally(() => app.exit(0));
});
