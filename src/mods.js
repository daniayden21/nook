// Mod manager (0.6.0).
//
// How it works:
// - Every mod is unpacked into Nook's own storage: <userData>/mods/<gameId>/<modId>/files.
// - A mod is a list of files, each with a destination inside the game folder.
// - "Deploying" copies the files into the game. Before a game file is replaced for the first
//   time, the original is copied to <userData>/mods/<gameId>/_backup/. Turning the mod off puts
//   the original back. Nothing is ever deleted from the game that Nook didn't put there.
// - When two enabled mods have the same file, the one turned on last wins. Turning it off
//   hands the file back to the other mod (or to the original).
// - If a file Nook placed was changed by something else (a game update, another tool), Nook
//   leaves it alone instead of overwriting or deleting it.
//
// Placement (0.6.0): Unreal Engine .pak mods go to Content/Paks/~mods automatically. Everything
// else is copied into the game folder (or a folder the user picks), after stripping wrapper
// folders. The user always sees the plan before anything is copied.

const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');

const PAK_EXT = /\.(pak|utoc|ucas|sig)$/i;
const DOC_FILE = /(^|[\\/])(readme|read me|license|licence|changelog|credits|instructions?)[^\\/]*$|\.(url|md|pdf|nfo)$/i;
const SKIP_DIRS = /^(engine|_redist|redist|_commonredist|__installer)$/i;

// ---------- small helpers ----------
const newId = () => crypto.randomBytes(6).toString('hex');
const key = (rel) => rel.replace(/\//g, '\\').toLowerCase();
const norm = (rel) => rel.replace(/\//g, '\\').replace(/^\\+|\\+$/g, '');

function inside(root, p) {
  const r = path.resolve(root) + path.sep;
  const x = path.resolve(p);
  return x.toLowerCase().startsWith(r.toLowerCase());
}
// A destination relative to the game folder must stay inside it.
function safeRel(rel) {
  const n = norm(path.normalize(rel || ''));
  if (!n || path.isAbsolute(n) || n.split('\\').some((s) => s === '..' || s === '')) return null;
  return n;
}
async function listFiles(root) {
  const out = [];
  const walk = async (dir) => {
    for (const e of await fsp.readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isSymbolicLink()) continue; // never follow links out of the mod
      if (e.isDirectory()) await walk(full);
      else if (e.isFile()) out.push(path.relative(root, full));
    }
  };
  await walk(root);
  return out;
}
async function copyDir(src, dst) {
  for (const rel of await listFiles(src)) {
    await fsp.mkdir(path.dirname(path.join(dst, rel)), { recursive: true });
    await fsp.copyFile(path.join(src, rel), path.join(dst, rel));
  }
}
function statOf(p) { try { const s = fs.statSync(p); return { size: s.size, mtimeMs: Math.round(s.mtimeMs) }; } catch { return null; } }
const sameStat = (a, b) => a && b && a.size === b.size && Math.abs(a.mtimeMs - b.mtimeMs) < 2000;

// ---------- archives ----------
// .zip / .7z: 7-Zip (bundled). .rar: Windows' own tar (libarchive), present since Windows 10 1803.
function sevenZip() {
  const packed = process.resourcesPath ? path.join(process.resourcesPath, '7za.exe') : null;
  if (packed && fs.existsSync(packed)) return packed;
  return path.join(__dirname, '..', 'node_modules', '7zip-bin', 'win', 'x64', '7za.exe');
}
function run(exe, args) {
  return new Promise((resolve, reject) => {
    execFile(exe, args, { windowsHide: true, maxBuffer: 32 * 1024 * 1024 }, (err, _out, errOut) => (err ? reject(new Error(String(errOut || err.message).trim().split('\n').pop())) : resolve()));
  });
}
const ARCHIVE = /\.(zip|7z|rar)$/i;
async function extract(file, dest) {
  await fsp.mkdir(dest, { recursive: true });
  if (/\.rar$/i.test(file)) {
    const tar = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
    try { await run(tar, ['-xf', file, '-C', dest]); }
    catch { throw new Error('Nook couldn’t open this .rar file. Extract it yourself (for example with 7-Zip) and drop the folder on Nook instead.'); }
  } else {
    // 7-Zip drops "..\" parts of paths, so nothing can be written outside dest.
    try { await run(sevenZip(), ['x', '-y', '-bd', `-o${dest}`, file]); }
    catch (e) { throw new Error(`Nook couldn’t open this archive (${e.message || 'unknown error'}). Is it password-protected or damaged?`); }
  }
}

// ---------- the placement plan ----------
// <Game>/<Project>/Content/Paks for Unreal Engine games (not the Engine folder).
function findPaksDir(gameFolder) {
  const direct = path.join(gameFolder, 'Content', 'Paks');
  if (fs.existsSync(direct)) return direct;
  let entries = [];
  try { entries = fs.readdirSync(gameFolder, { withFileTypes: true }); } catch {}
  for (const e of entries) {
    if (!e.isDirectory() || SKIP_DIRS.test(e.name)) continue;
    const p = path.join(gameFolder, e.name, 'Content', 'Paks');
    if (fs.existsSync(p)) return p;
  }
  return null;
}
function topLevelNames(gameFolder) {
  try { return new Set(fs.readdirSync(gameFolder).map((n) => n.toLowerCase())); } catch { return new Set(); }
}

// files: paths relative to the mod's own root. Returns { kind, target, entries, skipped, matched }.
function makePlan(gameFolder, files, target = null) {
  const real = files.filter((f) => !DOC_FILE.test(f));
  const paks = findPaksDir(gameFolder);
  // Unreal .pak mod: only .pak-family files (plus readmes and pictures).
  const isPak = paks && real.some((f) => PAK_EXT.test(f)) && real.every((f) => PAK_EXT.test(f) || /\.(txt|jpe?g|png|webp|gif)$/i.test(f));
  if (isPak && target === null) {
    const base = path.relative(gameFolder, paks);
    const entries = [];
    const skipped = [];
    for (const f of files) {
      if (!PAK_EXT.test(f)) { skipped.push(f); continue; }
      const sub = /(^|[\\/])LogicMods[\\/]/i.test(f) ? 'LogicMods' : '~mods';
      entries.push({ src: f, dest: norm(path.join(base, sub, path.basename(f))) });
    }
    return { kind: 'pak', target: norm(path.join(base, '~mods')), entries, skipped, matched: true };
  }
  // Loose files: strip wrapper folders ("MyMod v2/MyMod/...") until the contents start, but
  // stop at a folder name the game also has (that's where the mod's structure begins).
  const game = topLevelNames(gameFolder);
  let strip = '';
  let rest = real.length ? real : files;
  for (;;) {
    const tops = new Set(rest.map((f) => f.split(/[\\/]/)[0]));
    const onlyDir = tops.size === 1 && rest.every((f) => /[\\/]/.test(f));
    const name = [...tops][0];
    if (!onlyDir || game.has(String(name).toLowerCase())) break;
    strip = strip ? path.join(strip, name) : name;
    rest = rest.map((f) => f.slice(name.length + 1));
  }
  const t = target === null ? '' : target;
  const entries = [];
  const skipped = [];
  for (const f of files) {
    const under = strip ? (f.toLowerCase().startsWith(strip.toLowerCase() + path.sep) ? f.slice(strip.length + 1) : null) : f;
    if (under === null) { skipped.push(f); continue; }
    if (DOC_FILE.test(under) && !/[\\/]/.test(under)) { skipped.push(f); continue; } // readmes at the top: keep them out of the game
    const dest = safeRel(t ? path.join(t, under) : under);
    if (!dest) { skipped.push(f); continue; }
    entries.push({ src: f, dest });
  }
  // "Matched": every top folder of the mod also exists in the game (e.g. bin\, Data\, natives\).
  const dirTops = [...new Set(entries.filter((e) => e.dest.includes('\\')).map((e) => e.dest.split('\\')[0].toLowerCase()))];
  const matched = !t && dirTops.length > 0 && dirTops.every((n) => game.has(n));
  return { kind: 'files', target: t, entries, skipped, matched };
}

// ---------- manager ----------
class Mods {
  constructor({ userData, getGame, save }) {
    this.root = path.join(userData, 'mods');
    this.getGame = getGame;
    this.save = save;
    this.pending = new Map(); // token -> prepared mod waiting for the user's OK
    this.busy = new Set();
  }
  dir(gid, ...p) { return path.join(this.root, gid, ...p); }
  ensure(g) { g.mods ||= []; g.modDeploy ||= {}; g.modBackup ||= {}; g.modDirs ||= []; return g; }

  // Unpack (or copy) a mod into staging and work out where it goes. Nothing touches the game yet.
  async prepare(gid, source) {
    const g = this.getGame(gid);
    if (!g || g.missing) throw new Error('This game isn’t installed.');
    let st;
    try { st = await fsp.stat(source); } catch { throw new Error('That file or folder can’t be read.'); }
    if (!st.isDirectory() && !ARCHIVE.test(source)) throw new Error('Drop a .zip, .7z or .rar file, or a folder.');
    if (st.isDirectory() && inside(g.folder, source + path.sep)) throw new Error('That folder is inside the game itself. Drop the mod’s own folder or archive.');
    const token = newId();
    const stage = this.dir(gid, '_staging', token);
    await fsp.rm(stage, { recursive: true, force: true });
    try {
      if (st.isDirectory()) await copyDir(source, stage);
      else await extract(source, stage);
      // Archives inside archives are common ("MyMod.zip" containing "MyMod.7z"): open one level.
      let files = await listFiles(stage);
      if (files.length === 1 && ARCHIVE.test(files[0])) {
        const inner = path.join(stage, files[0]);
        const out = path.join(stage, '_inner');
        await extract(inner, out);
        await fsp.rm(inner, { force: true });
        files = (await listFiles(stage));
      }
      // Paranoia: everything must be inside staging.
      if (!files.length) throw new Error('This mod is empty.');
      const name = path.basename(source).replace(ARCHIVE, '').replace(/[-_.](v?\d+(\.\d+)*)([-_]\d+)*$/i, '').replace(/[_]+/g, ' ').trim() || 'Mod';
      const plan = makePlan(g.folder, files);
      const p = { token, gid, stage, files, name, source: path.basename(source), plan };
      this.pending.set(token, p);
      return this.preview(p);
    } catch (e) {
      await fsp.rm(stage, { recursive: true, force: true }).catch(() => {});
      throw e;
    }
  }
  // Install into another folder of the game (relative path), instead of the suggestion.
  retarget(token, absFolder) {
    const p = this.pending.get(token);
    if (!p) throw new Error('This install was cancelled. Drop the mod again.');
    const g = this.getGame(p.gid);
    const rel = path.relative(g.folder, absFolder);
    if (rel && (rel.startsWith('..') || path.isAbsolute(rel))) throw new Error('Pick a folder inside the game folder.');
    p.plan = makePlan(g.folder, p.files, rel ? norm(rel) : '');
    return this.preview(p);
  }
  preview(p) {
    const g = this.ensure(this.getGame(p.gid));
    let replaces = 0;
    const others = new Map();
    const own = this.owners(g);
    for (const e of p.plan.entries) {
      const owner = own.get(key(e.dest));
      if (owner) others.set(owner.name, (others.get(owner.name) || 0) + 1);
      else if (fs.existsSync(path.join(g.folder, e.dest))) replaces++;
    }
    let size = 0;
    for (const e of p.plan.entries) size += statOf(path.join(p.stage, e.src))?.size || 0;
    return {
      token: p.token, name: p.name, source: p.source, kind: p.plan.kind, target: p.plan.target, matched: p.plan.matched,
      files: p.plan.entries.map((e) => e.dest), skipped: p.plan.skipped, size, replaces,
      conflicts: [...others].map(([name, count]) => ({ name, count })),
    };
  }
  async cancel(token) {
    const p = this.pending.get(token);
    this.pending.delete(token);
    if (p) await fsp.rm(p.stage, { recursive: true, force: true }).catch(() => {});
  }
  async install(token, name) {
    const p = this.pending.get(token);
    if (!p) throw new Error('This install was cancelled. Drop the mod again.');
    if (!p.plan.entries.length) throw new Error('Nothing to install: this mod has no files for the game.');
    const g = this.ensure(this.getGame(p.gid));
    this.pending.delete(token);
    const id = newId();
    const store = this.dir(p.gid, id);
    await fsp.mkdir(path.dirname(store), { recursive: true });
    await fsp.rename(p.stage, store);
    const files = p.plan.entries.map((e) => ({ src: e.src, dest: e.dest, size: statOf(path.join(store, e.src))?.size || 0 }));
    const mod = {
      id, name: String(name || p.name).trim().slice(0, 120) || p.name, source: p.source, kind: p.plan.kind, target: p.plan.target,
      files, size: files.reduce((a, f) => a + f.size, 0), addedAt: Date.now(), enabled: false, enabledAt: 0,
    };
    g.mods.push(mod);
    this.save();
    return this.setEnabled(p.gid, id, true);
  }

  // For every file: the enabled mod that owns it (the one turned on most recently).
  owners(g) {
    const map = new Map();
    for (const m of g.mods || []) {
      if (!m.enabled) continue;
      for (const f of m.files) { const k = key(f.dest); const cur = map.get(k); if (!cur || m.enabledAt > cur.enabledAt) map.set(k, m); }
    }
    return map;
  }
  async setEnabled(gid, modId, on) {
    const g = this.ensure(this.getGame(gid));
    const mod = g.mods.find((m) => m.id === modId);
    if (!mod) throw new Error('Mod not found.');
    if (mod.enabled === !!on) return { ok: true };
    mod.enabled = !!on;
    mod.enabledAt = on ? Date.now() : 0;
    const problems = await this.sync(g, mod.files.map((f) => f.dest));
    this.save();
    return { ok: true, problems };
  }
  async remove(gid, modId) {
    const g = this.ensure(this.getGame(gid));
    const mod = g.mods.find((m) => m.id === modId);
    if (!mod) return { ok: true };
    const r = mod.enabled ? await this.setEnabled(gid, modId, false) : { ok: true };
    g.mods = g.mods.filter((m) => m.id !== modId);
    await fsp.rm(this.dir(gid, modId), { recursive: true, force: true }).catch(() => {});
    this.save();
    return r;
  }
  async restoreVanilla(gid) {
    const g = this.ensure(this.getGame(gid));
    const dests = [];
    for (const m of g.mods) if (m.enabled) { m.enabled = false; m.enabledAt = 0; dests.push(...m.files.map((f) => f.dest)); }
    // Also anything still on record (e.g. from a mod removed while files were busy).
    dests.push(...Object.values(g.modDeploy).map((d) => d.dest));
    const problems = await this.sync(g, dests);
    this.save();
    return { ok: true, problems };
  }

  // Make the game folder match the enabled mods for these files.
  async sync(g, dests) {
    const problems = [];
    const seen = new Set();
    const own = this.owners(g);
    for (const dest of dests) {
      const k = key(dest);
      if (seen.has(k)) continue;
      seen.add(k);
      try { await this.syncOne(g, dest, k, own.get(k) || null); } catch (e) { problems.push(`${dest}: ${e.code || e.message}`); }
    }
    await this.cleanDirs(g);
    return problems;
  }
  async syncOne(g, dest, k, want) {
    const target = path.join(g.folder, dest);
    if (!inside(g.folder, target)) return;
    const cur = g.modDeploy[k];
    const now = statOf(target);
    const changedByOthers = cur && now && !sameStat(cur, now);
    if (want) {
      if (cur && cur.mod === want.id && !changedByOthers && now) return; // already in place
      if (now && (!cur || changedByOthers)) {
        // A file Nook didn't put there (the original, or a newer one from a game update): keep it safe.
        const backup = this.dir(g.id, '_backup', dest);
        await fsp.mkdir(path.dirname(backup), { recursive: true });
        await fsp.copyFile(target, backup);
        g.modBackup[k] = { dest, file: backup };
      }
      await this.mkdirs(g, path.dirname(target));
      const src = path.join(this.dir(g.id, want.id), want.files.find((f) => key(f.dest) === k).src);
      const tmp = target + '.nook-tmp';
      await fsp.copyFile(src, tmp);
      await fsp.rm(target, { force: true });
      await fsp.rename(tmp, target);
      g.modDeploy[k] = { dest, mod: want.id, ...statOf(target) };
      return;
    }
    // No enabled mod has this file any more.
    if (!cur) return;
    delete g.modDeploy[k];
    const b = g.modBackup[k];
    if (changedByOthers) {
      // Something else changed it since (e.g. a game update). Leave that version alone.
      if (b) { delete g.modBackup[k]; await fsp.rm(b.file, { force: true }).catch(() => {}); }
      return;
    }
    if (b) {
      await fsp.copyFile(b.file, target);
      delete g.modBackup[k];
      await fsp.rm(b.file, { force: true }).catch(() => {});
    } else if (now) {
      await fsp.rm(target, { force: true });
    }
  }
  // Remember folders Nook creates, so they can be removed again when they're empty.
  async mkdirs(g, dir) {
    const missing = [];
    let d = dir;
    while (inside(g.folder, d + path.sep) && !fs.existsSync(d)) { missing.push(d); d = path.dirname(d); }
    await fsp.mkdir(dir, { recursive: true });
    for (const m of missing) { const r = norm(path.relative(g.folder, m)); if (!g.modDirs.includes(r)) g.modDirs.push(r); }
  }
  async cleanDirs(g) {
    const dirs = [...g.modDirs].sort((a, b) => b.length - a.length);
    for (const r of dirs) {
      const full = path.join(g.folder, r);
      try {
        if (!fs.existsSync(full)) { g.modDirs = g.modDirs.filter((x) => x !== r); continue; }
        if (!fs.readdirSync(full).length) { fs.rmdirSync(full); g.modDirs = g.modDirs.filter((x) => x !== r); }
      } catch {}
    }
  }

  // What the UI needs: no file lists, just counts and who overrides whom.
  summary(g) {
    if (!g.mods?.length) return [];
    const own = this.owners(g);
    return g.mods.map((m) => {
      let lost = 0;
      const by = new Set();
      if (m.enabled) for (const f of m.files) { const w = own.get(key(f.dest)); if (w && w.id !== m.id) { lost++; by.add(w.name); } }
      return { id: m.id, name: m.name, kind: m.kind, target: m.target, enabled: m.enabled, count: m.files.length, size: m.size, addedAt: m.addedAt, overridden: lost, overriddenBy: [...by] };
    });
  }
  // Online anti-cheat (EasyAntiCheat, BattlEye): mods can get an account banned. Checked once per folder.
  antiCheat(folder) {
    this.acCache ||= new Map();
    if (this.acCache.has(folder)) return this.acCache.get(folder);
    let found = null;
    const visit = (dir, depth) => {
      if (found) return;
      let entries = [];
      try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
      for (const e of entries) {
        if (found) return;
        if (/^easyanticheat(_eos)?$|^easyanticheat.*\.exe$/i.test(e.name)) found = 'EasyAntiCheat';
        else if (/^battleye$|^beservice.*\.exe$/i.test(e.name)) found = 'BattlEye';
        else if (e.isDirectory() && depth < 3 && !/^(content|paks|movies|_redist)$/i.test(e.name)) visit(path.join(dir, e.name), depth + 1);
      }
    };
    visit(folder, 0);
    this.acCache.set(folder, found);
    return found;
  }
  async forgetGame(gid) { await fsp.rm(this.dir(gid), { recursive: true, force: true }).catch(() => {}); }
}

module.exports = { Mods, makePlan, findPaksDir, extract, safeRel };
