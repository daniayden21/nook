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
  n = n.replace(JUNK_WORDS, ' ').replace(/\s-\s.*$/, ' ').replace(/-/g, ' ');
  return n.replace(/\s+/g, ' ').trim() || folder;
}

// Walk a folder (a few levels deep) and collect .exe files and a steam_appid.txt if present.
function walk(root, maxDepth = 3) {
  const exes = [];
  let appId = null;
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
      } else if (!appId && /^steam_appid\.txt$/i.test(e.name)) {
        try { const v = fs.readFileSync(full, 'utf8').trim(); if (/^\d+$/.test(v)) appId = Number(v); } catch {}
      }
    }
  };
  visit(root, 0);
  return { exes, appId };
}

function pickExe(exes, gameName) {
  const target = norm(gameName);
  let best = null;
  for (const x of exes) {
    const base = norm(x.name.replace(/\.exe$/i, '').replace(/-win64-shipping|-win32-shipping/i, ''));
    let sim = 0;
    if (base && target && (base.includes(target) || target.includes(base))) sim = 1;
    const score = sim * 40 - x.depth * 8 + Math.log2(1 + x.size / 1e5) * 3 + (/shipping/i.test(x.name) ? 6 : 0);
    if (!best || score > best.score) best = { ...x, score };
  }
  return best ? best.path : null;
}

// Look at every library folder: each sub-folder is one game.
function scanFolders(folders, existing) {
  const games = { ...existing };
  const seen = new Set();
  for (const lib of folders) {
    let entries = [];
    try { entries = fs.readdirSync(lib, { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      if (!e.isDirectory()) continue;
      const folder = path.join(lib, e.name);
      const id = idFor(folder);
      seen.add(id);
      const prev = games[id];
      const { exes, appId } = walk(folder);
      if (!exes.length && !prev) continue; // not a game folder
      const name = prev?.name || cleanName(e.name);
      games[id] = {
        id,
        platform: prev?.platform || 'pc',
        folder,
        library: lib,
        folderName: e.name,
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
    }
  }
  for (const id of Object.keys(games)) if (!seen.has(id)) games[id].missing = true;
  return games;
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

module.exports = { scanFolders, resolveMeta, searchStore, fetchDetails, cleanName, walk, pickExe };
