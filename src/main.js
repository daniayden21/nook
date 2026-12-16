const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn, execFile } = require('child_process');
const lib = require('./library');
const platforms = require('./platforms');
const updater = require('./updater');
const ach = require('./achievements');
const overlay = require('./overlay');
const gameconfig = require('./gameconfig');
const { Mods } = require('./mods');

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
    .map(({ modDeploy, modBackup, modDirs, ...g }) => ({ ...g, mods: mods ? mods.summary(g) : [], antiCheat: mods && !g.missing ? mods.antiCheat(g.folder) : null, installed: !g.missing, running: running.has(g.id), playingSince: running.get(g.id)?.start || null }));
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
    if ((!g.missing || g.appId) && (g.metaStatus === 'pending' || g.metaStatus === 'error' || needsArt)) queueMeta(g.id);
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
      // Now that we know which game this is, it may be one that was uninstalled before.
      if (appId && lib.adoptMissing(state.games, id)) save();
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
    const fresh = !force && l && l.appId === g.appId && l.keyTag === keyTag && Date.now() - l.fetchedAt < LIST_MAX_AGE;
    if (!fresh) {
      try {
        const s = await ach.loadSchema(g.appId, g.folder, state.settings.steamApiKey);
        a.list = { ...s, appId: g.appId, keyTag };
        save();
        push();
      } catch {}
    }
    // Goldberg / GSE only records unlocks for achievements listed in steam_settings/achievements.json.
    // Many setups ship without that file, so nothing ever unlocks: give the emulator the list.
    if (!g.missing && a.list?.list?.length) {
      const written = ach.ensureEmuSchema(g.folder, a.list.list);
      if (written.length) console.log(`[ach] wrote achievement list for the emulator: ${written.join(', ')}`);
      await seedIfClosed(id);
    }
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
// A session runs from the moment Nook starts the game until its last process closes.
// While it runs it is saved every poll, so closing Nook or a crash loses nothing.
const running = new Map(); // id -> { start, lastSeen, seen, misses, pid, names:Set }
let pollTimer = null;
const POLL_MS = 5000;

function listProcesses() {
  return new Promise((resolve) => {
    // Name is visible for every process; the path is hidden for games running as admin.
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      '[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-CimInstance Win32_Process | ForEach-Object { "$($_.ProcessId)|$($_.Name)|$($_.ExecutablePath)" }'],
    { windowsHide: true, maxBuffer: 16 * 1024 * 1024 }, (err, out) => {
      if (err) return resolve(null);
      resolve(out.split(/\r?\n/).map((l) => {
        const [pid, name, ...p] = l.trim().split('|');
        return pid ? { pid: Number(pid), name: (name || '').toLowerCase(), path: p.join('|').toLowerCase() } : null;
      }).filter(Boolean));
    });
  });
}

// Every program inside the game folder (minus installers and redistributables).
function gameExeNames(folder) {
  const names = new Set();
  const walk = (dir, depth) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (e.isDirectory()) { if (depth > 0 && !/^(_commonredist|redist|directx|vcredist|__installer|support)$/i.test(e.name)) walk(path.join(dir, e.name), depth - 1); }
      else if (/\.exe$/i.test(e.name) && !/^(unins|setup|vc_?redist|dxsetup|dotnet|oalinst|crashreport|ue4prereq|installer)/i.test(e.name)) names.add(e.name.toLowerCase());
    }
  };
  walk(folder, 3);
  return names;
}

function persistSessions() {
  state.activeSessions = Object.fromEntries([...running].map(([id, r]) => [id, { start: r.start, lastSeen: r.lastSeen }]));
}

function track(id, r) {
  const g = state.games[id];
  running.set(id, { seen: false, misses: 0, pid: null, ...r, names: gameExeNames(g.folder) });
  persistSessions();
  if (!pollTimer) pollTimer = setInterval(poll, POLL_MS);
}

function endSession(id) {
  const r = running.get(id);
  running.delete(id);
  persistSessions();
  const g = state.games[id];
  if (!r || !g) return;
  refreshUnlocks(id, { announce: true }); // catch anything written right as the game closed
  setTimeout(() => seedIfClosed(id), 8000); // after the emulator has written its file on exit
  watcher.unwatch(id);
  const seconds = Math.max(0, Math.round((r.lastSeen - r.start) / 1000));
  if (seconds >= 5) {
    g.play.total += seconds;
    g.play.sessions.push({ start: r.start, end: r.lastSeen, seconds });
    g.play.last = r.lastSeen;
  }
  save();
}

let polling = false;
async function poll() {
  if (!running.size) { clearInterval(pollTimer); pollTimer = null; return; }
  if (polling) return;
  polling = true;
  try {
    const procs = await listProcesses();
    if (!procs) return;
    const now = Date.now();
    for (const [id, r] of running) {
      const g = state.games[id];
      if (!g) { running.delete(id); continue; }
      const root = g.folder.toLowerCase().replace(/\\?$/, '\\');
      const alive = procs.some((p) => p.pid === r.pid || (p.path ? p.path.startsWith(root) : r.names.has(p.name)));
      if (alive) { r.lastSeen = now; r.seen = true; r.misses = 0; continue; }
      r.misses++;
      // Closed: two misses in a row once it has been seen. Never seen: give launchers 90 s to hand off.
      if (r.seen ? r.misses >= 2 : now - r.start > 90000) endSession(id);
    }
    persistSessions();
    save();
    push();
  } finally { polling = false; }
}

// CODEX / RUNE rewrite achievements.ini when the game exits, so the list is only filled in
// while no program from the game folder is running. If that can't be checked, nothing is written.
async function seedIfClosed(id) {
  const g = state.games[id];
  if (!g || g.missing || !g.appId || !g.ach?.list?.list?.length || running.has(id)) return;
  if (g.ach.list.appId && g.ach.list.appId !== g.appId) return; // list belongs to an old match
  const procs = await listProcesses();
  if (!procs) return;
  const root = g.folder.toLowerCase().replace(/\\?$/, '\\');
  const names = gameExeNames(g.folder);
  if (procs.some((p) => (p.path ? p.path.startsWith(root) : names.has(p.name)))) return;
  try {
    const written = ach.seedEmuIni(g.folder, g.appId, g.ach.list.list);
    if (written.length) console.log(`[ach] filled in the achievement list for the emulator: ${written.join(', ')}`);
  } catch (e) { console.warn('[ach] seed failed', e); }
}

// "-dx11 -windowed "C:\some path"" -> ['-dx11', '-windowed', 'C:\some path']
function splitArgs(s) {
  return [...String(s || '').matchAll(/"([^"]*)"|(\S+)/g)].map((m) => m[1] ?? m[2]);
}

// Sessions that were running when Nook closed: keep counting if the game is still open,
// otherwise record them up to the last moment the game was seen.
function resumeSessions() {
  const saved = state.activeSessions || {};
  for (const [id, s] of Object.entries(saved)) {
    if (!state.games[id] || !s?.start) continue;
    if (Date.now() - s.lastSeen > 6 * 3600 * 1000) { running.set(id, { ...s, names: new Set() }); endSession(id); continue; }
    track(id, { start: s.start, lastSeen: s.lastSeen, seen: true });
    const g = state.games[id];
    if (g.appId) watcher.watch(id, g.appId, g.folder);
  }
  persistSessions();
  if (running.size) setTimeout(poll, 2000);
}

async function launch(id) {
  const g = state.games[id];
  if (!g || !g.exe) return { ok: false, error: 'No executable found for this game. Use "Fix match" to choose one.' };
  if (running.has(id)) return { ok: true };
  await seedIfClosed(id); // CODEX / RUNE need the full achievement list before the game starts
  const now = Date.now(); // the session starts the moment Nook starts the game
  let pid = null;
  try {
    pid = await new Promise((resolve, reject) => {
      const child = spawn(g.exe, splitArgs(g.launchArgs), { cwd: path.dirname(g.exe), detached: true, stdio: 'ignore' });
      child.once('error', reject);
      child.once('spawn', () => resolve(child.pid));
      child.once('exit', () => setTimeout(poll, 1500)); // check right away when it closes (or hands off)
      child.unref();
    });
  } catch (e) {
    // e.g. the game needs admin rights: let Windows handle it (shows UAC).
    const err = await shell.openPath(g.exe);
    if (err) return { ok: false, error: err };
  }
  track(id, { start: now, lastSeen: now, pid });
  save();
  setTimeout(poll, 3000);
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
    backgroundColor: '#0b0912',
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
        if (process.env.NOOK_EVAL) { // test hook: drive the page before the screenshot
          const out = await win.webContents.executeJavaScript(process.env.NOOK_EVAL).catch((e) => 'EVAL ERROR ' + e.message);
          console.log('EVAL ' + out);
          await new Promise((r) => setTimeout(r, 2500));
        }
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
// Release notes ship inside the app (src/release-notes/vX.Y.Z.md) for the "What's new" pop-up.
ipcMain.handle('whatsNew', (_e, v) => {
  if (!/^\d+\.\d+\.\d+$/.test(String(v))) return '';
  try { return fs.readFileSync(path.join(__dirname, 'release-notes', `v${v}.md`), 'utf8'); } catch { return ''; }
});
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
ipcMain.handle('launch', (_e, id) => (state.games[id]?.missing ? { ok: false, error: 'This game is not installed.' } : launch(id)));
ipcMain.handle('forgetGame', (_e, id) => { const g = state.games[id]; if (g?.missing) { delete state.games[id]; mods.forgetGame(id); save(); } return publicState(); });

// ---------- mods ----------
// Mods can't change while the game runs: it has the files open, and some games rewrite them on exit.
let mods = null;
const modGuard = (id) => {
  const g = state.games[id];
  if (!g || g.missing) return 'This game isn’t installed.';
  if (running.has(id)) return 'Close the game first, then change its mods.';
  return null;
};
const modCall = async (id, fn) => {
  const err = modGuard(id);
  if (err) return { ok: false, error: err, state: publicState() };
  try { const r = await fn(); push(); return { ok: true, ...(r || {}), state: publicState() }; }
  catch (e) { push(); return { ok: false, error: String(e.message || e), state: publicState() }; }
};
ipcMain.handle('modsPick', async (_e, id, folder) => {
  const g = state.games[id];
  if (!g) return { ok: false };
  const r = await dialog.showOpenDialog(win, folder
    ? { title: `Choose a mod folder for ${g.name}`, properties: ['openDirectory'] }
    : { title: `Choose a mod for ${g.name}`, filters: [{ name: 'Mods', extensions: ['zip', '7z', 'rar'] }], properties: ['openFile'] });
  if (r.canceled || !r.filePaths[0]) return { ok: false, canceled: true };
  return modCall(id, async () => ({ preview: await mods.prepare(id, r.filePaths[0]) }));
});
ipcMain.handle('modsPrepare', (_e, id, source) => modCall(id, async () => ({ preview: await mods.prepare(id, String(source)) })));
ipcMain.handle('modsRetarget', async (_e, id, token) => {
  const g = state.games[id];
  if (!g) return { ok: false };
  const r = await dialog.showOpenDialog(win, { title: 'Install the mod into this folder', defaultPath: g.folder, properties: ['openDirectory'] });
  if (r.canceled || !r.filePaths[0]) return { ok: false, canceled: true };
  try { return { ok: true, preview: mods.retarget(token, r.filePaths[0]) }; } catch (e) { return { ok: false, error: String(e.message || e) }; }
});
ipcMain.handle('modsCancel', async (_e, token) => { await mods.cancel(token); return { ok: true }; });
ipcMain.handle('modsInstall', (_e, id, token, name) => modCall(id, () => mods.install(token, name)));
ipcMain.handle('modsToggle', (_e, id, modId, on) => modCall(id, () => mods.setEnabled(id, modId, !!on)));
ipcMain.handle('modsRemove', (_e, id, modId) => modCall(id, () => mods.remove(id, modId)));
ipcMain.handle('modsVanilla', (_e, id) => modCall(id, () => mods.restoreVanilla(id)));
ipcMain.handle('modsOpenStore', (_e, id) => { const d = mods.dir(id); fs.mkdirSync(d, { recursive: true }); shell.openPath(d); });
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
  // Check it is a game. Bundles and packages (like "The Trilogy") have their own IDs but are not games.
  const details = await lib.fetchDetails(appId).catch(() => null);
  if (!details) {
    const pkg = await lib.fetchPackage(appId).catch(() => null);
    if (!pkg) return { ok: false, error: `Steam has no game with ID ${appId}.` };
    const pick = lib.bestApp(pkg.apps, g.folderName);
    if (!pick) return { ok: false, error: `${appId} is the package "${pkg.name}", not a single game. Its games: ${pkg.apps.map((a) => `${a.name} (${a.id})`).join(', ')}.` };
    appId = pick.id;
  }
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

// Game settings (Performance tab). Only files Nook found for that game can be written.
const configCache = new Map(); // game id -> last read result
async function readConfig(id) {
  const g = state.games[id];
  if (!g) return { ok: false, error: 'Game not found' };
  const r = await gameconfig.read(g, process.env.NOOK_DOCS || app.getPath('documents'));
  configCache.set(id, r);
  const userData = app.getPath('userData');
  return { ok: true, engine: r.engine, files: r.files.map((f) => ({ ...f, hasBackup: gameconfig.hasBackup(f, userData) })) };
}
const cachedFile = (id, fileId) => configCache.get(id)?.files.find((f) => f.id === fileId);
ipcMain.handle('readConfig', (_e, id) => readConfig(id));
ipcMain.handle('saveConfig', async (_e, id, fileId, edits) => {
  if (running.has(id)) return { ok: false, error: 'Close the game first. It would overwrite the changes when it exits.' };
  const file = cachedFile(id, fileId);
  if (!file) return { ok: false, error: 'Reload the settings and try again.' };
  try {
    await gameconfig.save({ file, edits: (edits || []).map((x) => ({ ref: String(x.ref), value: String(x.value) })), userData: app.getPath('userData'), mtime: file.mtime });
  } catch (e) { return { ok: false, error: String(e.message || e) }; }
  return readConfig(id);
});
ipcMain.handle('restoreConfig', async (_e, id, fileId) => {
  if (running.has(id)) return { ok: false, error: 'Close the game first.' };
  const file = cachedFile(id, fileId);
  if (!file) return { ok: false, error: 'Reload the settings and try again.' };
  try { await gameconfig.restore(file, app.getPath('userData')); } catch (e) { return { ok: false, error: String(e.message || e) }; }
  return readConfig(id);
});
ipcMain.handle('showConfigFile', (_e, id, fileId) => {
  const file = cachedFile(id, fileId);
  if (file && file.fmt !== 'registry') shell.showItemInFolder(file.path);
});
ipcMain.handle('addConfigFile', async (_e, id) => {
  const g = state.games[id];
  if (!g) return { ok: false };
  const r = await dialog.showOpenDialog(win, { title: `Choose a settings file for ${g.meta?.name || g.name}`, defaultPath: g.folder, properties: ['openFile'],
    filters: [{ name: 'Settings files', extensions: ['ini', 'cfg', 'json', 'xml', 'txt', 'conf', 'config', 'settings', 'prefs', 'vdf'] }, { name: 'All files', extensions: ['*'] }] });
  if (!r.canceled && r.filePaths[0]) {
    g.configExtra = [...new Set([...(g.configExtra || []), r.filePaths[0]])];
    save();
  }
  return readConfig(id);
});
ipcMain.handle('setLaunchArgs', (_e, id, args) => {
  const g = state.games[id];
  if (g) { g.launchArgs = String(args || '').replace(/[\r\n]/g, ' ').trim(); save(); }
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
  persistSessions();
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
  mods = new Mods({ userData: app.getPath('userData'), getGame: (id) => state.games[id], save });
  if (process.env.NOOK_SEED_FOLDER && !state.settings.folders.includes(process.env.NOOK_SEED_FOLDER)) {
    state.settings.folders.push(process.env.NOOK_SEED_FOLDER);
  }
  if (process.env.NOOK_THEME) state.settings.theme = process.env.NOOK_THEME;
  for (const g of Object.values(state.games)) if (g.metaStatus === 'loading') g.metaStatus = 'pending';
  createWindow();
  rescan();
  resumeSessions();
  updater.init(() => push());
  if (process.env.NOOK_TEST_LAUNCH) {
    const g = Object.values(state.games).find((x) => x.folderName === process.env.NOOK_TEST_LAUNCH);
    if (g) setTimeout(() => launch(g.id), 1500);
  }
});

app.on('before-quit', () => {
  persistSessions(); // a game still running keeps being counted after Nook restarts
  watcher.closeAll();
  overlay.destroy();
  saveNow();
});
app.on('window-all-closed', () => app.quit());
// The pop-up window must not keep Nook alive once the main window is closed.
app.on('browser-window-created', (_e, w) => w.on('closed', () => { if (w === win) app.quit(); }));
