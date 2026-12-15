// Library: finding games in folders, picking their .exe, and fetching store info.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const SKIP_EXE = /(unins|setup|install|redist|vc_?redist|dxsetup|dxweb|directx|crash|report|helper|dotnet|prereq|easyanticheat|battleye|cefprocess|updater|patcher|physx|oalinst|touchup|notification|uploader|benchmark|server)/i;
const SKIP_DIR = /^(_commonredist|redist|redistributables|directx|__installer|support|prereqs?|vcredist|dotnet|_redist|installers?|tools?)$/i;
const JUNK_WORDS = /\b(gog|codex|plaza|skidrow|empress|tenoke|rune|elamigos|fitgirl|dodi|repack|razor1911|cpy|hoodlum|reloaded|flt|darksiders|tinyiso|goldberg|steamrip|multi\d+|portable|x64|x86|win64|win32)\b/gi;

const idFor = (folder) => crypto.createHash('sha1').update(folder.toLowerCase()).digest('hex').slice(0, 12);
const norm = (s) => (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

function cleanName(folder) {
  let n = folder.replace(/\[.*?\]|\(.*?\)|\{.*?\}/g, ' ');
  n = n.replace(/(^|[\s._-])(v|ver|version)[\s.]?\d[\w.]*/gi, ' ').replace(/\bbuild[\s._]?\d+\b/gi, ' ').replace(/\b\d+(\.\d+){1,}\b/g, ' ');
  n = n.replace(/[._]/g, ' ');
  n = n.replace(JUNK_WORDS, ' ').replace(/\s+-\s+/g, ' - ');
  // Keep subtitles ("STAR WARS - Galactic Racer") but drop dashes left dangling by removed junk.
  n = n.replace(/(\s-\s*)+$/g, ' ').replace(/^(\s*-\s)+/g, ' ').replace(/(\s-\s*){2,}/g, ' - ');
  return n.replace(/\s+/g, ' ').trim() || folder;
}

// Files that hold a game's Steam App ID: steam_appid.txt, and the configs of the
// common Steam emulators (CODEX/RUNE steam_emu.ini, ColdClient, CreamAPI, OnlineFix, TENOKE...).
const ID_FILES = /^(steam_appid\.txt|steam_emu\.ini|coldclientloader\.ini|cream_api\.ini|onlinefix\.ini|tenoke\.ini|ds\.ini|cpy\.ini|valve\.ini|steamconfig\.ini)$/i;
function readAppId(file) {
  let text;
  try { text = fs.readFileSync(file, 'utf8').slice(0, 20000); } catch { return null; }
  if (/\.txt$/i.test(file)) { const v = text.trim(); return /^\d{3,9}$/.test(v) ? Number(v) : null; }
  const m = text.match(/^\s*(?:RealAppId|AppId|app_id|appid|id)\s*=\s*(\d{3,9})\s*$/im);
  return m ? Number(m[1]) : null;
}

// Walk a folder (a few levels deep) and collect .exe files and the game's App ID if a file names it.
function walk(root, maxDepth = 3) {
  const exes = [];
  let appId = null, idDepth = 99;
  const apiDirs = new Set(); // folders with steam_api(64).dll: the real game exe usually sits there
  const visit = (dir, depth) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (depth < maxDepth && !SKIP_DIR.test(e.name)) visit(full, depth + 1);
      } else if (/\.exe$/i.test(e.name) && !SKIP_EXE.test(e.name)) {
        let size = 0;
        try { size = fs.statSync(full).size; } catch {}
        exes.push({ path: full, name: e.name, depth, size });
      } else if (/^steam_api(64)?\.dll$/i.test(e.name)) {
        apiDirs.add(dir);
      } else if (depth < idDepth && ID_FILES.test(e.name)) {
        const v = readAppId(full);
        if (v) { appId = v; idDepth = depth; }
      }
    }
  };
  visit(root, 0);
  for (const x of exes) x.api = apiDirs.has(path.dirname(x.path));
  return { exes, appId };
}

// A folder that holds several games (e.g. "GTA - The Trilogy" with III, Vice City and
// San Andreas inside): two or more sub-folders that each have their own exe and their
// own, different App ID. Returns those sub-folders, or null for a normal game folder.
function collectionParts(folder) {
  let entries;
  try { entries = fs.readdirSync(folder, { withFileTypes: true }); } catch { return null; }
  const parts = [];
  for (const e of entries) {
    if (!e.isDirectory() || SKIP_DIR.test(e.name)) continue;
    const sub = path.join(folder, e.name);
    const w = walk(sub, 4);
    if (w.exes.length && w.appId) parts.push({ folder: sub, name: e.name, ...w });
  }
  return parts.length >= 2 && new Set(parts.map((p) => p.appId)).size === parts.length ? parts : null;
}

function pickExe(exes, gameName) {
  const target = norm(gameName);
  let best = null;
  for (const x of exes) {
    const base = norm(x.name.replace(/\.exe$/i, '').replace(/-win64-shipping|-win32-shipping/i, ''));
    let sim = 0;
    if (base && target && (base.includes(target) || target.includes(base))) sim = 1;
    const score = sim * 40 - x.depth * 8 + Math.log2(1 + x.size / 1e5) * 3 + (/shipping/i.test(x.name) ? 6 : 0) + (x.api ? 30 : 0);
    if (!best || score > best.score) best = { ...x, score };
  }
  return best ? best.path : null;
}

// Look at every library folder: each sub-folder is one game (or a few, for collections).
// Games that are no longer on disk stay in the library as "not installed" with their
// playtime and achievements; when they show up again they get all of it back.
function scanFolders(folders, existing) {
  const games = { ...existing };
  const seen = new Set();
  const add = (lib, folder, folderName, found, collection = null) => {
    const id = idFor(folder);
    seen.add(id);
    const prev = games[id];
    const { exes, appId } = found;
    if (!exes.length && !prev) return; // not a game folder
    const name = prev && prev.name !== cleanNameOld(folderName) ? prev.name : cleanName(folderName);
    games[id] = {
      ...(prev || {}),
      id,
      platform: prev?.platform || 'pc',
      folder,
      library: lib,
      folderName,
      collection,
      name,
      exe: prev?.exeLocked && prev.exe && fs.existsSync(prev.exe) ? prev.exe : pickExe(exes, name),
      exeLocked: prev?.exeLocked || false,
      exeCount: exes.length,
      appId: prev?.appIdLocked ? prev.appId : (appId || prev?.appId || null),
      appIdLocked: prev?.appIdLocked || false,
      meta: prev?.meta || null,
      metaStatus: prev?.metaStatus || 'pending',
      play: prev?.play || { total: 0, sessions: [], last: null },
      missing: false,
    };
    if (!prev) adoptMissing(games, id);
    return id;
  };
  for (const lib of folders) {
    let entries = [];
    try { entries = fs.readdirSync(lib, { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      if (!e.isDirectory()) continue;
      const folder = path.join(lib, e.name);
      const parts = collectionParts(folder);
      if (parts) {
        const whole = games[idFor(folder)];
        const ids = parts.map((p) => add(lib, p.folder, p.name, p, e.name));
        // This folder used to be one game: hand its history to the part that was being played.
        if (whole) {
          const heir = ids.find((pid) => whole.exe && whole.exe.startsWith(games[pid].folder + path.sep)) || ids[0];
          const h = games[heir];
          if (!h.play?.total && whole.play?.total) h.play = whole.play;
          if (whole.launchArgs && !h.launchArgs) h.launchArgs = whole.launchArgs;
          delete games[whole.id];
        }
        continue;
      }
      add(lib, folder, e.name, walk(folder));
    }
  }
  for (const id of Object.keys(games)) if (!seen.has(id) && games[id]) games[id].missing = true;
  return games;
}

// The name rule before 0.5.3 cut everything after " - ". Used to spot names that were
// never renamed by hand, so they can get their full title back.
function cleanNameOld(folder) {
  let n = folder.replace(/\[.*?\]|\(.*?\)|\{.*?\}/g, ' ');
  n = n.replace(/(^|[\s._-])(v|ver|version)[\s.]?\d[\w.]*/gi, ' ').replace(/\bbuild[\s._]?\d+\b/gi, ' ').replace(/\b\d+(\.\d+){1,}\b/g, ' ');
  n = n.replace(/[._]/g, ' ');
  n = n.replace(JUNK_WORDS, ' ').replace(/\s-\s.*$/, ' ').replace(/-/g, ' ');
  return n.replace(/\s+/g, ' ').trim() || folder;
}

// A game that just appeared may be one that was uninstalled before: same Steam app, or
// the same name. If so, it takes over that game's playtime, achievements and settings.
function adoptMissing(games, id) {
  const g = games[id];
  if (!g) return null;
  const key = (x) => norm(x.meta?.name || x.name);
  const old = Object.values(games).find((o) => o.id !== id && o.missing && o.platform === g.platform &&
    ((g.appId && o.appId && o.appId === g.appId) || (!g.appId || !o.appId) && key(o) && key(o) === key(g)));
  if (!old) return null;
  g.play = mergePlay(old.play, g.play);
  if (old.ach) {
    g.ach = g.ach || old.ach;
    if (g.ach !== old.ach) g.ach.unlocked = { ...(old.ach.unlocked || {}), ...(g.ach.unlocked || {}) };
  }
  if (!g.appId && old.appId) { g.appId = old.appId; g.appIdLocked = old.appIdLocked; }
  if (!g.meta && old.meta) { g.meta = old.meta; g.metaStatus = old.metaStatus; }
  if (old.launchArgs && !g.launchArgs) g.launchArgs = old.launchArgs;
  if (old.name !== cleanNameOld(old.folderName || '') && old.name !== cleanName(old.folderName || '')) g.name = old.name; // keep a hand-picked name
  delete games[old.id];
  return old.id;
}
function mergePlay(a, b) {
  a = a || { total: 0, sessions: [], last: null };
  b = b || { total: 0, sessions: [], last: null };
  return { total: (a.total || 0) + (b.total || 0), sessions: [...(a.sessions || []), ...(b.sessions || [])], last: Math.max(a.last || 0, b.last || 0) || null };
}

// ---------- Steam store info (official public store endpoints) ----------
const UA = { 'User-Agent': 'Nook-Launcher/0.1' };

async function searchStore(term) {
  const url = `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(term)}&l=english&cc=US`;
  const res = await fetch(url, { headers: UA });
  if (!res.ok) throw new Error(`search ${res.status}`);
  const j = await res.json();
  const items = j.items || [];
  const exact = items.find((i) => norm(i.name) === norm(term));
  return (exact || items[0])?.id || null;
}

async function fetchDetails(appId) {
  const url = `https://store.steampowered.com/api/appdetails?appids=${appId}&l=english`;
  const res = await fetch(url, { headers: UA });
  if (!res.ok) throw new Error(`details ${res.status}`);
  const j = await res.json();
  const d = j?.[appId]?.data;
  if (!j?.[appId]?.success || !d) return null;
  return {
    appId: Number(appId),
    name: d.name,
    short: d.short_description || '',
    about: d.about_the_game || d.detailed_description || '',
    header: d.header_image || null,
    background: d.background_raw || d.background || null,
    developers: d.developers || [],
    publishers: d.publishers || [],
    release: d.release_date?.date || '',
    genres: (d.genres || []).map((g) => g.description),
    metacritic: d.metacritic?.score || null,
    achievements: d.achievements ? { total: d.achievements.total || 0, highlighted: (d.achievements.highlighted || []).map((a) => ({ name: a.name, icon: a.path })) } : { total: 0, highlighted: [] },
    screenshots: (d.screenshots || []).slice(0, 8).map((s) => ({ thumb: s.path_thumbnail, full: s.path_full })),
    fetchedAt: Date.now(),
  };
}

// A Steam package / bundle ID (e.g. "The Trilogy") is not a game: list the games in it.
async function fetchPackage(id) {
  const res = await fetch(`https://store.steampowered.com/api/packagedetails?packageids=${id}&cc=US&l=english`, { headers: UA });
  if (!res.ok) return null;
  const d = (await res.json())?.[id];
  if (!d?.success || !d.data?.apps?.length) return null;
  return { name: d.data.name, apps: d.data.apps.map((a) => ({ id: a.id, name: a.name })) };
}
// Best match for a game name among a package's games (by shared words).
function bestApp(apps, name) {
  const words = (x) => new Set(x.toLowerCase().replace(/grand theft auto/g, 'gta').split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !['the', 'of', 'and', 'edition', 'definitive', 'de'].includes(w)));
  const want = words(name);
  let best = null;
  for (const a of apps) {
    const have = words(a.name);
    const hits = [...want].filter((w) => have.has(w)).length;
    const score = hits / Math.max(1, have.size);
    if (hits && (!best || score > best.score)) best = { ...a, score };
  }
  return best && best.score >= 0.75 ? best : null;
}

// Exact artwork addresses (newer games keep their art under hashed paths).
async function fetchAssets(appId) {
  const input = { ids: [{ appid: Number(appId) }], context: { language: 'english', country_code: 'US' }, data_request: { include_assets: true } };
  const url = `https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=${encodeURIComponent(JSON.stringify(input))}`;
  const res = await fetch(url, { headers: UA });
  if (!res.ok) return null;
  const a = (await res.json())?.response?.store_items?.[0]?.assets;
  if (!a?.asset_url_format) return null;
  const make = (file) => (file ? `https://shared.akamai.steamstatic.com/store_item_assets/${a.asset_url_format.replace('${FILENAME}', file)}` : null);
  return {
    cover: make(a.library_capsule_2x || a.library_capsule),
    hero: make(a.library_hero_2x || a.library_hero),
    header: make(a.header),
    capsule: make(a.main_capsule),
  };
}

async function resolveMeta(game) {
  let appId = game.appId;
  if (!appId) appId = await searchStore(game.name);
  if (!appId) return { appId: null, meta: null };
  const meta = await fetchDetails(appId);
  if (meta) meta.assets = await fetchAssets(appId).catch(() => null);
  return { appId, meta };
}

module.exports = { scanFolders, resolveMeta, searchStore, fetchDetails, cleanName, walk, pickExe, adoptMissing, collectionParts, readAppId, fetchPackage, bestApp };
