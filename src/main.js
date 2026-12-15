const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn, execFile } = require('child_process');
const lib = require('./library');
const platforms = require('./platforms');
const updater = require('./updater');
const ach = require('./achievements');
const overlay = require('./overlay');

// The unlock pop-up plays a short chime without any click first.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

// Test hooks: isolated data folder, auto-added library folder, screenshot-and-quit.
if (process.env.NOOK_DATA) app.setPath('userData', process.env.NOOK_DATA);
if (process.env.NOOK_NO_GPU) app.disableHardwareAcceleration();

const DATA_FILE = () => path.join(app.getPath('userData'), 'library.json');
let state = { settings: { folders: [], theme: 'midnight' }, games: {} };
let win = null;

function load() {
  try { state = { ...state, ...JSON.parse(fs.readFileSync(DATA_FILE(), 'utf8')) }; } catch {}
  const s = state.settings;
  if (typeof s.steamApiKey !== 'string') s.steamApiKey = '';
  s.overlay = { enabled: true, sound: true, position: 'bottom-right', ...(s.overlay || {}) };
}
let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    fs.mkdirSync(path.dirname(DATA_FILE()), { recursive: true });
    fs.writeFileSync(DATA_FILE(), JSON.stringify(state, null, 2));
  }, 200);
}
function saveNow() {
  clearTimeout(saveTimer);
  fs.mkdirSync(path.dirname(DATA_FILE()), { recursive: true });
  fs.writeFileSync(DATA_FILE(), JSON.stringify(state, null, 2));
}

function publicState() {
  const games = Object.values(state.games)
    .filter((g) => !g.missing)
    .map((g) => ({ ...g, running: running.has(g.id) }));
  const plats = platforms.list().filter((p) => p.id !== 'pc').map((p) => ({
    id: p.id, name: p.name, status: p.status,
    emulators: (p.emulators || []).map((e) => e.name), extensions: p.romExtensions || [],
    config: emu(p.id),
  }));
  // The API key never leaves the main process; the UI only learns whether one is set.
  const { steamApiKey, ...settings } = state.settings;
  settings.hasSteamApiKey = !!steamApiKey;
  return { settings, games, platforms: plats, version: app.getVersion(), update: updater.get() };
}
function emu(id) {
  state.settings.emulation = state.settings.emulation || {};
  return (state.settings.emulation[id] = state.settings.emulation[id] || { emulatorExe: null, romFolders: [] });
}
function push() {
  if (win && !win.isDestroyed()) win.webContents.send('state', publicState());
}

// ---------- scanning + store info ----------
let metaQueue = Promise.resolve();
function rescan() {
  state.games = lib.scanFolders(state.settings.folders, state.games);
  save();
  push();
  for (const g of Object.values(state.games)) {
    const needsArt = g.metaStatus === 'ok' && g.meta && g.meta.assets === undefined; // info saved by v0.1
    if (!g.missing && (g.metaStatus === 'pending' || g.metaStatus === 'error' || needsArt)) queueMeta(g.id);
    else if (!g.missing && g.appId) { refreshUnlocks(g.id); queueAchList(g.id); }
  }
}
function queueMeta(id) {
  metaQueue = metaQueue.then(async () => {
    const g = state.games[id];
    if (!g) return;
    g.metaStatus = 'loading';
    push();
    try {
      const { appId, meta } = await lib.resolveMeta(g);
      g.appId = appId;
      g.meta = meta;
      g.metaStatus = meta ? 'ok' : 'notfound';
      if (appId) { refreshUnlocks(id); queueAchList(id); }
    } catch (e) {
      g.metaStatus = 'error';
      g.metaError = String(e.message || e);
    }
    save();
    push();
    await new Promise((r) => setTimeout(r, 350)); // be gentle with the store
  });
}

// ---------- achievements ----------
const LIST_MAX_AGE = 7 * 24 * 3600 * 1000;
let achQueue = Promise.resolve();
const ensureAch = (g) => (g.ach = g.ach || { appId: g.appId, list: null, unlocked: {}, sources: [] });

// Load (or refresh) a game's achievement list: names, descriptions, icons, rarity.
function queueAchList(id, force = false) {
  achQueue = achQueue.then(async () => {
    const g = state.games[id];
    if (!g?.appId) return;
    const a = ensureAch(g);
    const keyTag = state.settings.steamApiKey ? 'key' : 'nokey';
    const l = a.list;
    if (!force && l && l.appId === g.appId && l.keyTag === keyTag && Date.now() - l.fetchedAt < LIST_MAX_AGE) return;
    try {
      const s = await ach.loadSchema(g.appId, g.folder, state.settings.steamApiKey);
      a.list = { ...s, appId: g.appId, keyTag };
      save();
      push();
    } catch {}
  });
}

// Read unlock files; returns achievements that are new since last time.
function refreshUnlocks(id, { announce = false } = {}) {
  const g = state.games[id];
  if (!g?.appId) return [];
  const a = ensureAch(g);
  if (a.appId !== g.appId) { a.appId = g.appId; a.unlocked = {}; a.list = null; } // game re-matched
  const { unlocks, sources } = ach.readUnlocks(g.appId, g.folder);
  a.sources = sources;
  const fresh = [];
  for (const [name, t] of unlocks) {
    if (!(name in a.unlocked)) { a.unlocked[name] = t; fresh.push({ name, t }); }
  }
  if (fresh.length) {
    save();
    push();
    if (announce) announce_(g, fresh);
  }
  return fresh;
}

function announce_(g, fresh) {
  const o = state.settings.overlay;
  if (process.env.NOOK_LOG_ACH) console.log('UNLOCK', Date.now(), g.folderName, fresh.map((f) => f.name).join(','));
  if (!o.enabled) return;
  const now = Date.now() / 1000;
  for (const { name, t } of fresh) {
    if (t > 1 && now - t > 600) continue; // older unlocks found late: record, don't pop up
    const info = g.ach?.list?.list?.find((x) => x.name === name);
    overlay.show({
      title: info?.title || name,
      desc: info?.desc || g.meta?.name || g.name,
      icon: info?.icon || null,
      percent: info?.percent ?? null,
      game: g.meta?.name || g.name,
      theme: state.settings.theme,
      sound: o.sound,
      position: o.position,
    });
  }
}

const watcher = new ach.Watcher((id) => refreshUnlocks(id, { announce: true }));

// ---------- launching + playtime ----------
const running = new Map(); // id -> { start, lastSeen }
let pollTimer = null;

function listProcessPaths() {
  return new Promise((resolve) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      'Get-CimInstance Win32_Process | Where-Object ExecutablePath | ForEach-Object { $_.ExecutablePath }'],
    { windowsHide: true, maxBuffer: 8 * 1024 * 1024 }, (err, out) => {
      resolve(err ? null : out.split(/\r?\n/).map((s) => s.trim().toLowerCase()).filter(Boolean));
    });
  });
}

function endSession(id) {
  const r = running.get(id);
  running.delete(id);
  const g = state.games[id];
  if (!r || !g) return;
  refreshUnlocks(id, { announce: true }); // catch anything written right as the game closed
  watcher.unwatch(id);
  const seconds = Math.max(0, Math.round((r.lastSeen - r.start) / 1000));
  if (seconds >= 5) {
    g.play.total += seconds;
    g.play.sessions.push({ start: r.start, end: r.lastSeen, seconds });
    g.play.last = r.lastSeen;
  }
  save();
}

async function poll() {
  if (!running.size) { clearInterval(pollTimer); pollTimer = null; return; }
  const paths = await listProcessPaths();
  if (!paths) return;
  const now = Date.now();
  for (const [id, r] of running) {
    const g = state.games[id];
    const root = g.folder.toLowerCase().replace(/\\?$/, '\\');
    const alive = paths.some((p) => p.startsWith(root));
    if (alive) r.lastSeen = now;
    else if (now - r.start > 20000) endSession(id); // 20s grace for launchers that hand off
  }
  push();
}

async function launch(id) {
  const g = state.games[id];
  if (!g || !g.exe) return { ok: false, error: 'No executable found for this game. Use "Fix match" to choose one.' };
  if (running.has(id)) return { ok: true };
  try {
    await new Promise((resolve, reject) => {
      const child = spawn(g.exe, [], { cwd: path.dirname(g.exe), detached: true, stdio: 'ignore' });
      child.once('error', reject);
      child.once('spawn', resolve);
      child.unref();
    });
  } catch (e) {
    // e.g. the game needs admin rights: let Windows handle it (shows UAC).
    const err = await shell.openPath(g.exe);
    if (err) return { ok: false, error: err };
  }
  const now = Date.now();
  running.set(id, { start: now, lastSeen: now });
  if (!pollTimer) pollTimer = setInterval(poll, 10000);
  if (g.appId) {
    refreshUnlocks(id); // baseline: what was already unlocked before this session
    watcher.watch(id, g.appId, g.folder);
  }
  push();
  return { ok: true };
}

// ---------- window ----------
function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 600,
    backgroundColor: '#0e1116',
    title: 'Nook',
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'), { hash: process.env.NOOK_ROUTE || '' });
  // Links open in the normal browser, never inside Nook.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  // Coming back to Nook: pick up unlocks from games played outside it.
  win.on('focus', () => { for (const g of Object.values(state.games)) if (g.appId && !g.missing) refreshUnlocks(g.id); });

  if (process.env.NOOK_SHOT) {
    win.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        if (process.env.NOOK_PROBE) {
          const r = await win.webContents.executeJavaScript(`[[40,100],[40,140],[600,350],[1100,300]].map(([x,y]) => { const e = document.elementFromPoint(x,y); return x+','+y+' -> '+(e ? e.tagName + '.' + e.className + ' ' + (e.textContent||'').trim().slice(0,25) : 'none'); }).join('\\n')`);
          console.log('PROBE\n' + r);
        }
        let img = await win.webContents.capturePage();
        for (let i = 0; i < 3 && img.isEmpty(); i++) {
          win.restore(); win.show();
          await new Promise((r) => setTimeout(r, 1000));
          img = await win.webContents.capturePage();
        }
        fs.writeFileSync(process.env.NOOK_SHOT, img.toPNG());
        app.quit();
      }, Number(process.env.NOOK_SHOT_DELAY || 6000));
    });
  }
}

ipcMain.handle('getState', () => publicState());
ipcMain.handle('addFolder', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Choose a folder that contains your games', properties: ['openDirectory'] });
  if (r.canceled || !r.filePaths[0]) return publicState();
  if (!state.settings.folders.includes(r.filePaths[0])) state.settings.folders.push(r.filePaths[0]);
  rescan();
  return publicState();
});
ipcMain.handle('removeFolder', (_e, folder) => {
  state.settings.folders = state.settings.folders.filter((f) => f !== folder);
  for (const g of Object.values(state.games)) if (g.library === folder) g.missing = true;
  save();
  return publicState();
});
ipcMain.handle('rescan', () => { rescan(); return publicState(); });
ipcMain.handle('refetch', (_e, id) => { const g = state.games[id]; if (g) { g.metaStatus = 'pending'; queueMeta(id); } return publicState(); });
ipcMain.handle('setTheme', (_e, theme) => { state.settings.theme = theme; save(); return publicState(); });
ipcMain.handle('launch', (_e, id) => launch(id));
ipcMain.handle('openFolder', (_e, id) => { const g = state.games[id]; if (g) shell.openPath(g.folder); });
ipcMain.handle('setMatch', async (_e, id, query) => {
  const g = state.games[id];
  if (!g) return { ok: false };
  const q = String(query || '').trim();
  let appId = /^\d+$/.test(q) ? Number(q) : null;
  const m = q.match(/\/app\/(\d+)/);
  if (m) appId = Number(m[1]);
  if (!appId && q) appId = await lib.searchStore(q).catch(() => null);
  if (!appId) return { ok: false, error: 'No match found on the Steam store.' };
  g.appId = appId;
  g.appIdLocked = true;
  g.metaStatus = 'pending';
  queueMeta(id);
  return { ok: true };
});
// Emulation groundwork: only stores where the emulator and game files live, for now.
ipcMain.handle('setEmulator', async (_e, platformId) => {
  const p = platforms.PLATFORMS[platformId];
  if (!p) return publicState();
  const r = await dialog.showOpenDialog(win, { title: `Choose the emulator for ${p.name}`, filters: [{ name: 'Programs', extensions: ['exe'] }], properties: ['openFile'] });
  if (!r.canceled && r.filePaths[0]) { emu(platformId).emulatorExe = r.filePaths[0]; save(); }
  return publicState();
});
ipcMain.handle('addRomFolder', async (_e, platformId) => {
  const p = platforms.PLATFORMS[platformId];
  if (!p) return publicState();
  const r = await dialog.showOpenDialog(win, { title: `Choose a folder with ${p.name} games`, properties: ['openDirectory'] });
  const c = emu(platformId);
  if (!r.canceled && r.filePaths[0] && !c.romFolders.includes(r.filePaths[0])) { c.romFolders.push(r.filePaths[0]); save(); }
  return publicState();
});
ipcMain.handle('clearEmulation', (_e, platformId) => {
  state.settings.emulation[platformId] = { emulatorExe: null, romFolders: [] };
  save();
  return publicState();
});

// Achievements + pop-up settings
ipcMain.handle('setApiKey', (_e, key) => {
  state.settings.steamApiKey = String(key || '').trim().replace(/[^A-Za-z0-9]/g, '');
  save();
  for (const g of Object.values(state.games)) if (g.appId && !g.missing) queueAchList(g.id, true);
  return publicState();
});
ipcMain.handle('setOverlay', (_e, patch) => {
  const o = state.settings.overlay;
  if (typeof patch?.enabled === 'boolean') o.enabled = patch.enabled;
  if (typeof patch?.sound === 'boolean') o.sound = patch.sound;
  if (['bottom-right', 'bottom-left', 'top-right', 'top-left'].includes(patch?.position)) o.position = patch.position;
  save();
  return publicState();
});
ipcMain.handle('testOverlay', () => {
  const o = state.settings.overlay;
  overlay.show({ kind: 'test', title: 'Into the Deep', desc: 'This is how unlocks will look in-game.', theme: state.settings.theme, sound: o.sound, position: o.position });
});
ipcMain.handle('refreshAch', (_e, id) => { refreshUnlocks(id); queueAchList(id, true); return publicState(); });
ipcMain.on('overlay-idle', () => overlay.hide());

ipcMain.handle('checkUpdates', () => { updater.check(); return publicState(); });
ipcMain.handle('installUpdate', () => {
  for (const id of [...running.keys()]) endSession(id);
  saveNow();
  updater.install();
});

ipcMain.handle('pickExe', async (_e, id) => {
  const g = state.games[id];
  if (!g) return publicState();
  const r = await dialog.showOpenDialog(win, { title: `Choose the .exe for ${g.name}`, defaultPath: g.folder, filters: [{ name: 'Programs', extensions: ['exe'] }], properties: ['openFile'] });
  if (!r.canceled && r.filePaths[0]) { g.exe = r.filePaths[0]; g.exeLocked = true; save(); push(); }
  return publicState();
});

app.whenReady().then(() => {
  load();
  if (process.env.NOOK_SEED_FOLDER && !state.settings.folders.includes(process.env.NOOK_SEED_FOLDER)) {
    state.settings.folders.push(process.env.NOOK_SEED_FOLDER);
  }
  if (process.env.NOOK_THEME) state.settings.theme = process.env.NOOK_THEME;
  for (const g of Object.values(state.games)) if (g.metaStatus === 'loading') g.metaStatus = 'pending';
  createWindow();
  rescan();
  updater.init(() => push());
  if (process.env.NOOK_TEST_LAUNCH) {
    const g = Object.values(state.games).find((x) => x.folderName === process.env.NOOK_TEST_LAUNCH);
    if (g) setTimeout(() => launch(g.id), 1500);
  }
});

app.on('before-quit', () => {
  for (const id of [...running.keys()]) endSession(id);
  watcher.closeAll();
  overlay.destroy();
  saveNow();
});
app.on('window-all-closed', () => app.quit());
// The pop-up window must not keep Nook alive once the main window is closed.
app.on('browser-window-created', (_e, w) => w.on('closed', () => { if (w === win) app.quit(); }));
