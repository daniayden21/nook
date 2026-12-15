// Achievements: the list (from Steam or the game's own files) and unlock progress
// (from the achievement files games write on this PC), watched live while playing.
const fs = require('fs');
const path = require('path');
const os = require('os');

const APPDATA = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
const LOCALAPPDATA = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
const PUBLIC_DOCS = path.join(process.env.PUBLIC || 'C:\\Users\\Public', 'Documents');
const UA = { 'User-Agent': 'Nook-Launcher' };

// ---------- where unlock files live ----------
// Each entry: a file path for this appId, and the format it's written in.
function unlockFiles(appId, gameFolder) {
  const id = String(appId);
  const list = [
    { file: path.join(APPDATA, 'Goldberg SteamEmu Saves', id, 'achievements.json'), fmt: 'json' },
    { file: path.join(APPDATA, 'GSE Saves', id, 'achievements.json'), fmt: 'json' },
    { file: path.join(APPDATA, 'EMPRESS', id, 'remote', id, 'achievements.json'), fmt: 'json' },
    { file: path.join(APPDATA, 'EMPRESS', id, 'achievements.json'), fmt: 'json' },
    { file: path.join(PUBLIC_DOCS, 'Steam', 'CODEX', id, 'achievements.ini'), fmt: 'ini' },
    { file: path.join(APPDATA, 'Steam', 'CODEX', id, 'achievements.ini'), fmt: 'ini' },
    { file: path.join(PUBLIC_DOCS, 'Steam', 'RUNE', id, 'achievements.ini'), fmt: 'ini' },
    { file: path.join(PUBLIC_DOCS, 'OnlineFix', id, 'Stats', 'Achievements.ini'), fmt: 'ini' },
    { file: path.join(LOCALAPPDATA, 'anadius', 'LSX emu', id, 'achievements.ini'), fmt: 'ini' },
  ];
  // Portable saves kept next to the game.
  if (gameFolder) {
    for (const rel of ['steam_settings/saves', 'steam_settings/save', 'saves']) {
      list.push({ file: path.join(gameFolder, rel, id, 'achievements.json'), fmt: 'json' });
    }
  }
  return list;
}

const toSec = (v) => {
  const n = Number(v);
  if (!n || !isFinite(n)) return 0;
  return n > 1e12 ? Math.round(n / 1000) : Math.round(n); // ms → s
};

function parseJson(text) {
  const out = new Map();
  const data = JSON.parse(text);
  if (Array.isArray(data)) { // some write an array of { name, earned, earned_time }
    for (const a of data) if (a?.name && (a.earned || a.achieved)) out.set(a.name, toSec(a.earned_time || a.unlock_time) || 1);
    return out;
  }
  for (const [name, v] of Object.entries(data || {})) {
    if (v && typeof v === 'object' && (v.earned === true || v.earned === 1 || v.achieved === true || v.achieved === 1)) {
      out.set(name, toSec(v.earned_time ?? v.unlock_time ?? v.time) || 1);
    }
  }
  return out;
}

function parseIni(text) {
  const out = new Map();
  let section = null;
  let fields = {};
  const flush = () => {
    if (!section) return;
    const achieved = ['achieved', 'state', 'unlocked'].some((k) => /^(1|true)$/i.test(String(fields[k] ?? '').trim()));
    if (achieved) out.set(section, toSec(fields.unlocktime ?? fields.time ?? fields.timestamp) || 1);
  };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith(';') || line.startsWith('#')) continue;
    const s = line.match(/^\[(.+)\]$/);
    if (s) { flush(); section = /^(steamachievements|stats|achievements)$/i.test(s[1]) ? null : s[1]; fields = {}; continue; }
    const kv = line.match(/^([^=]+)=(.*)$/);
    if (kv && section) fields[kv[1].trim().toLowerCase()] = kv[2].trim();
  }
  flush();
  return out;
}

// All unlocks for a game, merged from every place that has them: Map apiName → unix seconds.
function readUnlocks(appId, gameFolder) {
  const merged = new Map();
  const sources = [];
  for (const { file, fmt } of unlockFiles(appId, gameFolder)) {
    let text;
    try { text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''); } catch { continue; }
    try {
      const m = fmt === 'json' ? parseJson(text) : parseIni(text);
      sources.push(file);
      for (const [k, t] of m) if (!merged.has(k) || (t && t < merged.get(k))) merged.set(k, t);
    } catch {}
  }
  return { unlocks: merged, sources };
}

// ---------- the achievement list ----------
function findLocalSchema(gameFolder) {
  const stack = [{ dir: gameFolder, depth: 0 }];
  while (stack.length) {
    const { dir, depth } = stack.pop();
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      if (!e.isDirectory()) continue;
      const full = path.join(dir, e.name);
      if (/^steam_settings$/i.test(e.name)) {
        const f = path.join(full, 'achievements.json');
        if (fs.existsSync(f)) return f;
      } else if (depth < 3 && !/^(_commonredist|redist|directx|engine)$/i.test(e.name)) {
        stack.push({ dir: full, depth: depth + 1 });
      }
    }
  }
  return null;
}

function localIcon(base, icon) {
  if (!icon) return null;
  if (/^https?:/i.test(icon)) return icon;
  const p = path.join(base, icon);
  return fs.existsSync(p) ? 'file:///' + p.replace(/\\/g, '/') : null;
}

async function fetchJson(url) {
  const r = await fetch(url, { headers: UA });
  if (!r.ok) throw new Error(`${r.status}`);
  return r.json();
}

// Steam's public achievement page carries the full list (internal name, title,
// description, hidden flag, icons) as embedded data. No account or key needed.
async function fromCommunityPage(appId) {
  const r = await fetch(`https://steamcommunity.com/stats/${appId}/achievements/?l=english`, { headers: { ...UA, 'Accept-Language': 'en' } });
  if (!r.ok) return null;
  const html = await r.text();
  const re = /\\"api_name\\":\\"(.*?)\\",\\"name\\":\\"(.*?)\\",\\"description\\":\\"(.*?)\\",\\"hidden\\":(true|false).*?\\"icon_achieved\\":\\"(.*?)\\",\\"icon_unachieved\\":\\"(.*?)\\"/g;
  const unescape = (s) => {
    try {
      const once = JSON.parse(`"${s}"`); // the data is a JSON string inside a JSON string
      try { return JSON.parse(`"${once.replace(/(?<!\\)"/g, '\\"')}"`); } catch { return once; }
    } catch { return s; }
  };
  const icon = (h) => (h ? `https://cdn.akamai.steamstatic.com/steamcommunity/public/images/apps/${appId}/${unescape(h)}` : null);
  const seen = new Set();
  const list = [];
  for (const m of html.matchAll(re)) {
    const name = unescape(m[1]);
    if (seen.has(name)) continue;
    seen.add(name);
    list.push({ name, title: unescape(m[2]) || name, desc: unescape(m[3]), hidden: m[4] === 'true', icon: icon(m[5]), iconGray: icon(m[6]) });
  }
  return list.length ? list : null;
}

// Returns { source, list: [{ name, title, desc, icon, iconGray, hidden, percent }] }
async function loadSchema(appId, gameFolder, apiKey) {
  let list = null;
  let source = null;

  try {
    list = await fromCommunityPage(appId);
    if (list) source = 'steam';
  } catch {}

  if (!list && apiKey) {
    try {
      const j = await fetchJson(`https://api.steampowered.com/ISteamUserStats/GetSchemaForGame/v2/?key=${encodeURIComponent(apiKey)}&appid=${appId}&l=english`);
      const a = j?.game?.availableGameStats?.achievements;
      if (a?.length) {
        source = 'steam';
        list = a.map((x) => ({ name: x.name, title: x.displayName || x.name, desc: x.description || '', icon: x.icon, iconGray: x.icongray, hidden: !!x.hidden }));
      }
    } catch {}
  }

  if (!list && gameFolder) {
    const file = findLocalSchema(gameFolder);
    if (file) {
      try {
        const base = path.dirname(file);
        const a = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
        if (Array.isArray(a) && a.length) {
          source = 'game';
          list = a.map((x) => ({
            name: x.name, title: x.displayName?.english || x.displayName || x.name,
            desc: x.description?.english || x.description || '',
            icon: localIcon(base, x.icon), iconGray: localIcon(base, x.icon_gray || x.icongray), hidden: String(x.hidden) === '1' || x.hidden === true,
          }));
        }
      } catch {}
    }
  }

  // Rarity for everything (no key needed); also the fallback list of names.
  let percents = [];
  try {
    const j = await fetchJson(`https://api.steampowered.com/ISteamUserStats/GetGlobalAchievementPercentagesForApp/v2/?gameid=${appId}`);
    percents = j?.achievementpercentages?.achievements || [];
  } catch {}
  const pct = new Map(percents.map((p) => [p.name, Number(p.percent)]));

  if (!list && percents.length) {
    source = 'names';
    const pretty = (n) => n.replace(/^(ACH|ACHIEVEMENT|NEW_ACHIEVEMENT)_?/i, '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ')
      .toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()).trim() || n;
    list = percents.map((p) => ({ name: p.name, title: pretty(p.name), desc: '', icon: null, iconGray: null, hidden: false }));
  }
  if (!list) return { source: 'none', list: [], fetchedAt: Date.now() };
  for (const a of list) a.percent = pct.has(a.name) ? Math.round(pct.get(a.name) * 10) / 10 : null;
  return { source, list, fetchedAt: Date.now() };
}

// ---------- live watching ----------
// Watches the unlock files' folders; calls onChange(appId) shortly after any write.
class Watcher {
  constructor(onChange) { this.onChange = onChange; this.watchers = new Map(); this.timers = new Map(); }
  watch(key, appId, gameFolder) {
    this.unwatch(key);
    const handles = [];
    const dirs = new Set(unlockFiles(appId, gameFolder).map((f) => path.dirname(f.file)));
    for (const dir of dirs) {
      if (!fs.existsSync(dir)) continue; // not created yet: the check below catches it
      try { handles.push(fs.watch(dir, () => this.bump(key))); } catch {}
    }
    // Safety net for folders created mid-game and writers that watchers miss.
    const t = setInterval(() => this.bump(key), 1500);
    handles.push({ close: () => clearInterval(t) });
    this.watchers.set(key, handles);
  }
  bump(key) {
    clearTimeout(this.timers.get(key));
    this.timers.set(key, setTimeout(() => this.onChange(key), 150));
  }
  unwatch(key) {
    for (const h of this.watchers.get(key) || []) { try { h.close(); } catch {} }
    this.watchers.delete(key);
    clearTimeout(this.timers.get(key));
  }
  closeAll() { for (const k of [...this.watchers.keys()]) this.unwatch(k); }
}

// Goldberg / GSE (gbe_fork) keeps its settings in a steam_settings folder next to
// steam_api(64).dll. It only saves unlocks for achievements listed in
// steam_settings/achievements.json; when that file is missing, the game's unlock calls
// are ignored. Write it from the Steam list (never overwrites an existing file).
function findSteamSettings(root, maxDepth = 7) {
  const out = [];
  const visit = (dir, depth) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (!e.isDirectory()) continue;
      const full = path.join(dir, e.name);
      if (/^steam_settings$/i.test(e.name)) out.push(full);
      else if (depth < maxDepth && !/^(_redist|redist|_commonredist|content|paks|movies|saved)$/i.test(e.name)) visit(full, depth + 1);
    }
  };
  visit(root, 0);
  return out;
}
function ensureEmuSchema(gameFolder, list) {
  const written = [];
  if (!gameFolder || !list?.length) return written;
  for (const dir of findSteamSettings(gameFolder)) {
    const file = path.join(dir, 'achievements.json');
    if (fs.existsSync(file)) continue;
    const data = list.filter((x) => /^[\x21-\x7e]+$/.test(String(x.name || ''))).map((x) => ({
      name: x.name,
      displayName: x.title || x.name,
      description: x.desc || '',
      hidden: x.hidden ? 1 : 0,
    }));
    try { fs.writeFileSync(file, JSON.stringify(data, null, 2)); written.push(file); } catch {}
  }
  return written;
}

// CODEX / RUNE (steam_emu.ini) start with an empty achievements.ini (Count=0) and only add a
// section when something unlocks. While the list is empty they answer "failed" for every
// achievement, and many Unreal games then never send an unlock at all. Filling the list with
// every achievement, all locked, fixes it. Only done while the game is closed: the emulator
// rewrites the file on exit. Existing sections (real unlocks) are always kept.
function emuDataDirs(gameFolder, appId, maxDepth = 7) {
  const dirs = new Set();
  const visit = (dir, depth) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isFile() && /^steam_emu\.ini$/i.test(e.name)) {
        let text = '';
        try { text = fs.readFileSync(full, 'utf8'); } catch { continue; }
        const id = Number(text.match(/^\s*AppId\s*=\s*(\d+)/im)?.[1]) || appId;
        if (String(id) !== String(appId)) continue;
        const m = text.match(/data is stored at\s+(.+)$/im);
        let d = m ? m[1].trim().replace(/%(\w+)%/g, (x, v) => process.env[v] ?? x) : null;
        if (!d || /%/.test(d)) d = path.join(PUBLIC_DOCS, 'Steam', /RUNE/.test(text) ? 'RUNE' : 'CODEX', String(id));
        dirs.add(path.normalize(d));
      } else if (e.isDirectory() && depth < maxDepth && !/^(_redist|redist|_commonredist|content|paks|movies|saved)$/i.test(e.name)) visit(full, depth + 1);
    }
  };
  visit(gameFolder, 0);
  return [...dirs];
}
function seedEmuIni(gameFolder, appId, list) {
  const written = [];
  if (!gameFolder || !appId || !list?.length) return written;
  for (const dir of emuDataDirs(gameFolder, appId)) {
    const file = path.join(dir, 'achievements.ini');
    let text = '';
    try { text = fs.readFileSync(file, 'utf8'); } catch {}
    // Keep every existing achievement section as it is.
    const sections = new Map();
    let cur = null;
    for (const raw of text.split(/\r?\n/)) {
      const s = raw.trim().match(/^\[(.+)\]$/);
      if (s) { cur = /^steamachievements$/i.test(s[1]) ? null : s[1]; if (cur && !sections.has(cur)) sections.set(cur, []); continue; }
      if (cur && raw.trim()) sections.get(cur).push(raw.trim());
    }
    // Only real Steam API names (letters, digits, _ . - etc.). Anything odd is left out.
    const names = [...new Set(list.map((x) => String(x.name || '').trim()).filter((n) => /^[\x21-\x7e]+$/.test(n) && !/[\[\]=;#]/.test(n)))];
    if (!names.length || names.every((n) => sections.has(n))) continue; // nothing to add
    for (const n of names) if (!sections.has(n)) sections.set(n, ['Achieved=0', 'CurProgress=0', 'MaxProgress=0', 'UnlockTime=0']);
    let out = '';
    for (const [n, lines] of sections) out += `[${n}]\r\n${lines.join('\r\n')}\r\n\r\n`;
    out += '[SteamAchievements]\r\n';
    [...sections.keys()].forEach((n, i) => { out += `${String(i).padStart(5, '0')}=${n}\r\n`; });
    out += `Count=${sections.size}\r\n`;
    try {
      fs.mkdirSync(dir, { recursive: true });
      // Keep the emulator's original file once, never overwritten by later runs.
      if (text && !fs.existsSync(file + '.nook-backup')) fs.writeFileSync(file + '.nook-backup', text);
      const tmp = file + '.nook-tmp';
      fs.writeFileSync(tmp, out);
      fs.renameSync(tmp, file); // all or nothing: never a half-written file
      written.push(file);
    } catch (e) { console.warn(`[ach] could not update ${file}: ${e.code || e.message}`); }
  }
  return written;
}

module.exports = { readUnlocks, loadSchema, unlockFiles, Watcher, parseIni, parseJson, ensureEmuSchema, findSteamSettings, seedEmuIni, emuDataDirs };
