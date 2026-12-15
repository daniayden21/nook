// Game settings: find a game's own settings files (and Unity registry settings),
// read every setting, and write changes back without touching anything else in the file.
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { execFile } = require('child_process');

const HOME = os.homedir();
const APPDATA = process.env.APPDATA || path.join(HOME, 'AppData', 'Roaming');
const LOCALAPPDATA = process.env.LOCALAPPDATA || path.join(HOME, 'AppData', 'Local');
const LOCALLOW = process.env.NOOK_LOCALLOW || path.join(HOME, 'AppData', 'LocalLow');
const MAX_SIZE = 512 * 1024;
const MAX_FILES = 25;

const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');

// ---------- finding files ----------
const ALWAYS_EXT = new Set(['.ini', '.cfg', '.conf', '.config', '.settings', '.prefs']);
const MAYBE_EXT = new Set(['.json', '.xml', '.txt', '.vdf']);
const NAME_OK = /(setting|config|option|pref|graphic|video|display|render|screen|quality|user|engine|game|machine|system)/i;
const NAME_STRICT = /(setting|config|option|pref|graphic|video|display|screen|quality)/i;
const NAME_BAD = /(log|crash|dump|save|achiev|steam_?(emu|api|interfaces|appid|settings)|codex|rune|onlinefix|cream|empress|goldberg|smartsteam|emu\b|license|eula|readme|credit|manifest|unins|locali[sz]|language|^lang|font|shader|cache|runtimeconfig|\.deps\.|scriptingassemblies|runtimeinitialize|changelog|redist|telemetry|analytics|^base|^default|steamworks|^boot\.config$|\.nook-)/i;
const SKIP_DIR = /^(logs?|crash(es|dumps|reports)?|savegames?|saves?|cache|webcache|shadercache|pipelinecaches|screenshots|mods?|_commonredist|redist|directx|engine|steam_settings|__installer|\.git|binaries|content|paks|movies|videos|music|sound|audio|data|streamingassets|managed|mono|monobleedingedge|plugins|gpucache|code cache|cef.*)$/i;
const GENERIC_DIRS = new Set(['steam', 'microsoft', 'nvidia', 'nvidiacorporation', 'amd', 'intel', 'google', 'mozilla', 'packages', 'temp', 'programs', 'unity', 'unrealengine', 'epicgameslauncher', 'crashdumps', 'd3dscache', 'mygames', 'savedgames', 'documents', 'downloads', 'electron', 'nook', 'discord', 'spotify', 'comms', 'connecteddevicesplatform', 'publisher', 'games', 'game', 'config', 'settings']);

function matchName(dirName, names) {
  const n = norm(dirName);
  if (n.length < 2 || GENERIC_DIRS.has(n)) return false;
  return names.some((c) => {
    const nc = norm(c);
    if (nc.length < 2) return false;
    if (n === nc) return true;
    if (nc.length >= 4 && n.includes(nc)) return true; // "Hollow Knight Silksong" folder contains the name
    if (n.length >= 6 && nc.includes(n) && n.length >= nc.length * 0.6) return true; // "Witcher3" vs "The Witcher 3"
    return false;
  });
}

function subdirs(dir) {
  try { return fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => path.join(dir, e.name)); } catch { return []; }
}

function acceptFile(name, strict) {
  const ext = path.extname(name).toLowerCase();
  if (NAME_BAD.test(name)) return false;
  if (ALWAYS_EXT.has(ext)) return strict ? NAME_STRICT.test(name) || ext === '.ini' && NAME_OK.test(name) : true;
  if (MAYBE_EXT.has(ext)) return (strict ? NAME_STRICT : NAME_OK).test(name);
  return false;
}

function walkFiles(dir, depth, strict, out) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (depth > 0 && !SKIP_DIR.test(e.name) && !/_Data$/i.test(e.name)) walkFiles(full, depth - 1, strict, out);
    } else if (acceptFile(e.name, strict)) {
      try { const st = fs.statSync(full); if (st.size > 0 && st.size <= MAX_SIZE) out.push(full); } catch {}
    }
  }
}

// Unity games keep company/product in <Exe>_Data/app.info; Unreal games have <Project>/Binaries/Win64.
function engineInfo(folder) {
  const info = { unity: null, unreal: null };
  const look = (dir, depth) => {
    for (const d of subdirs(dir)) {
      const base = path.basename(d);
      if (!info.unity && /_Data$/i.test(base)) {
        try {
          const [company, product] = fs.readFileSync(path.join(d, 'app.info'), 'utf8').split(/\r?\n/).map((s) => s.trim());
          if (company && product) info.unity = { company, product };
        } catch {}
      }
      if (!info.unreal && !/^engine$/i.test(base) && fs.existsSync(path.join(d, 'Binaries', 'Win64'))) info.unreal = { project: base };
      if (depth > 0 && !SKIP_DIR.test(base)) look(d, depth - 1);
    }
  };
  look(folder, 1);
  return info;
}

function discover(game, documents) {
  const eng = engineInfo(game.folder);
  const exeBase = game.exe ? path.basename(game.exe, path.extname(game.exe)).replace(/[-_ ](win)?(64|32|x64|shipping|dx1[12]|vulkan)$/i, '') : null;
  const names = [game.meta?.name, game.name, exeBase, eng.unity?.product, eng.unreal?.project].filter((s) => s && norm(s).length >= 2);
  const companies = [...(game.meta?.developers || []), ...(game.meta?.publishers || []), eng.unity?.company].filter(Boolean);
  const roots = [path.join(documents, 'My Games'), documents, path.join(HOME, 'Saved Games'), LOCALAPPDATA, APPDATA, LOCALLOW];

  const dirs = new Set();
  for (const root of roots) {
    for (const d of subdirs(root)) {
      const base = path.basename(d);
      if (matchName(base, names)) dirs.add(d);
      else if (companies.length && matchName(base, companies)) for (const e of subdirs(d)) if (matchName(path.basename(e), names)) dirs.add(e);
    }
  }

  const files = [];
  for (const d of dirs) walkFiles(d, 4, false, files);
  walkFiles(game.folder, 3, true, files);
  for (const extra of game.configExtra || []) if (fs.existsSync(extra)) files.push(extra);

  const score = (f) => {
    const n = path.basename(f).toLowerCase();
    let s = 0;
    if (/gameusersettings|graphics|video|display|screen/.test(n)) s += 30;
    if (/setting|option|config|pref/.test(n)) s += 20;
    if (!f.toLowerCase().startsWith(game.folder.toLowerCase())) s += 10; // user folders hold the live settings
    return s;
  };
  const uniq = [...new Map(files.map((f) => [f.toLowerCase(), f])).values()];
  uniq.sort((a, b) => score(b) - score(a) || a.localeCompare(b));
  return { files: uniq.slice(0, MAX_FILES), unity: eng.unity, unreal: eng.unreal };
}

function displayPath(p, game, documents) {
  const rel = (base, label) => (p.toLowerCase().startsWith(base.toLowerCase() + path.sep) ? label + p.slice(base.length) : null);
  return rel(game.folder, 'Game folder') || rel(documents, 'Documents') || rel(LOCALLOW, 'AppData\\LocalLow') || rel(LOCALAPPDATA, 'AppData\\Local')
    || rel(APPDATA, 'AppData\\Roaming') || rel(HOME, '~') || p;
}

// ---------- reading text with its encoding ----------
function readText(file) {
  const buf = fs.readFileSync(file);
  if (buf[0] === 0xff && buf[1] === 0xfe) return { text: buf.slice(2).toString('utf16le'), enc: 'utf16le', bom: true };
  if (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) return { text: buf.slice(3).toString('utf8'), enc: 'utf8', bom: true };
  return { text: buf.toString('utf8'), enc: 'utf8', bom: false };
}
function writeText(file, text, { enc, bom }) {
  const body = Buffer.from(text, enc);
  const pre = !bom ? Buffer.alloc(0) : enc === 'utf16le' ? Buffer.from([0xff, 0xfe]) : Buffer.from([0xef, 0xbb, 0xbf]);
  fs.writeFileSync(file, Buffer.concat([pre, body]));
}

// ---------- parsers: each setting knows where its value sits in the text ----------
// entry: { ref, section, key, value, start, end, kind }  (start/end = offsets of the raw value)
const xmlUnesc = (s) => s.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const xmlEsc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const COMMANDS = /^(bind|unbind|unbindall|exec|alias|echo|say|connect|toggle|incrementvar)$/i;

function parseLines(text) {
  const out = [];
  const counts = {};
  let section = '';
  let offset = 0;
  const add = (key, raw, valueStart) => {
    let value = raw, start = valueStart, end = valueStart + raw.length;
    const q = raw.match(/^"(.*)"$/s);
    if (q) { value = q[1]; start += 1; end -= 1; }
    const k = section + '\u0001' + key;
    const n = (counts[k] = (counts[k] ?? -1) + 1);
    out.push({ ref: `L\u0001${section}\u0001${key}\u0001${n}`, section, key, value, start, end, kind: 'text' });
  };
  for (const line of text.split('\n')) {
    const lineStart = offset;
    offset += line.length + 1;
    const l = line.replace(/\r$/, '');
    const t = l.trim();
    if (!t || /^(;|#|\/\/)/.test(t)) continue;
    const s = t.match(/^\[(.+)\]$/);
    if (s) { section = s[1]; continue; }
    if (/[{}]/.test(t) && !t.includes('=')) continue;
    const eq = l.indexOf('=');
    if (eq > 0) {
      const key = l.slice(0, eq).trim();
      if (!key || /[<>{}]/.test(key) || key.includes('"')) continue;
      const rest = l.slice(eq + 1);
      const lead = rest.match(/^\s*/)[0];
      let raw = rest.slice(lead.length).replace(/\s+$/, '');
      if (/^("[^"]*"|-?[\d.]+|true|false);$/i.test(raw)) raw = raw.slice(0, -1); // C-style "x = 1;"
      add(key, raw, lineStart + eq + 1 + lead.length);
      continue;
    }
    let m = l.match(/^(\s*"([^"]+)"\s+")([^"]*)"/); // "setting.x" "1"   (Source engine)
    if (m) {
      const n = out.length; add(m[2], m[3], lineStart + m[1].length);
      out[n].start = lineStart + m[1].length; out[n].end = out[n].start + m[3].length; // already unquoted
      continue;
    }
    m = l.match(/^(\s*(?:seta?\s+)?)([A-Za-z_][\w.\-]*)(\s+)("[^"]*"|-?\d+(?:\.\d+)?|true|false|on|off|yes|no)\s*(?:\/\/.*)?$/i); // seta r_mode "3"
    if (m && !COMMANDS.test(m[2])) add(m[2], m[4], lineStart + m[1].length + m[2].length + m[3].length);
  }
  return out;
}

function parseXml(text) {
  const out = [];
  const tagRe = /<([A-Za-z_][\w.:-]*)((?:\s+[\w.:-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g;
  const attrRe = /([\w.:-]+)(\s*=\s*)("([^"]*)"|'([^']*)')/g;
  const stack = [];
  let i = 0;
  let m;
  while ((m = tagRe.exec(text))) {
    const [whole, tag, attrs, selfClose] = m;
    // Track closing tags between matches so we know the parent element.
    const between = text.slice(i, m.index);
    for (const c of between.matchAll(/<\/([\w.:-]+)>/g)) { const at = stack.lastIndexOf(c[1]); if (at >= 0) stack.length = at; }
    i = m.index + whole.length;
    const idx = out.length ? out[out.length - 1].tagIdx + 1 : 0;
    const parent = stack[stack.length - 1];
    const attrBase = m.index + 1 + tag.length;
    const list = [...attrs.matchAll(attrRe)];
    const named = list.find((a) => /^(name|key|id)$/i.test(a[1]));
    const valued = list.find((a) => /^value$/i.test(a[1]));
    for (const a of list) {
      if (named && a === named && valued) continue;
      const v = a[4] ?? a[5];
      const start = attrBase + a.index + a[1].length + a[2].length + 1;
      const key = named && valued && a === valued ? (named[4] ?? named[5]) : a[1];
      const section = named && valued ? parent || tag : [parent, tag].filter(Boolean).join(' › ');
      out.push({ ref: `X\u0001${idx}\u0001${a[1]}`, tagIdx: idx, section, key, value: xmlUnesc(v), start, end: start + v.length, kind: 'xml' });
    }
    if (!list.length) out.push({ ref: null, tagIdx: idx }); // keeps tag numbering stable
    if (!selfClose) {
      const close = text.indexOf('<', i);
      const inner = close >= 0 ? text.slice(i, close) : '';
      if (close >= 0 && text.startsWith(`</${tag}>`, close) && inner.trim() && inner.length < 300) {
        const lead = inner.match(/^\s*/)[0].length;
        const v = inner.trim();
        out.push({ ref: `T\u0001${idx}`, tagIdx: idx, section: parent || '', key: tag, value: xmlUnesc(v), start: i + lead, end: i + lead + v.length, kind: 'xml' });
      } else stack.push(tag);
    }
  }
  return out.filter((e) => e.ref);
}

function parseJson(text) {
  const data = JSON.parse(text);
  const out = [];
  const walk = (v, p) => {
    if (out.length > 3000) return;
    if (v && typeof v === 'object') { for (const [k, x] of Object.entries(v)) walk(x, [...p, k]); return; }
    if (['string', 'number', 'boolean'].includes(typeof v) && p.length) {
      if (typeof v === 'string' && v.length > 200) return;
      out.push({ ref: 'J\u0001' + JSON.stringify(p), section: p.length > 1 ? p.slice(0, -1).join(' › ') : '', key: p[p.length - 1], value: String(v), jsonType: typeof v, kind: 'json' });
    }
  };
  walk(data, []);
  return out;
}

function formatOf(file, text) {
  const t = text.replace(/^\s+/, '');
  if (t.startsWith('<')) return 'xml';
  if ((t.startsWith('{') || t.startsWith('[')) && !/^\[[^\]\n]*\]\s*\r?\n\s*[^\s{["]/.test(t)) {
    try { JSON.parse(text); return 'json'; } catch {}
  }
  return 'lines';
}

function parseText(file, text) {
  const fmt = formatOf(file, text);
  const entries = fmt === 'xml' ? parseXml(text) : fmt === 'json' ? parseJson(text) : parseLines(text);
  return { fmt, entries };
}

// ---------- Unity registry settings ----------
function regQuery(key) {
  return new Promise((resolve) => {
    execFile('reg', ['query', key], { windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, (err, out) => resolve(err ? null : out));
  });
}
function regAdd(key, name, type, data) {
  return new Promise((resolve, reject) => {
    execFile('reg', ['add', key, '/v', name, '/t', type, '/d', data, '/f'], { windowsHide: true }, (err, _o, se) => (err ? reject(new Error(se || err.message)) : resolve()));
  });
}
const qwordToDouble = (hex) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(hex)); return b.readDoubleLE(0); };
const doubleToQword = (d) => { const b = Buffer.alloc(8); b.writeDoubleLE(d); return b.readBigUInt64LE(0).toString(); };

async function readRegistry(key) {
  const out = await regQuery(key);
  if (!out) return null;
  const entries = [];
  for (const line of out.split(/\r?\n/)) {
    const m = line.match(/^ {4}(.+?) {4}(REG_\w+) {4}?(.*)$/);
    if (!m) continue;
    const [, name, type, raw] = m;
    if (/^unity\.|^UnitySelectMonitor/i.test(name)) continue;
    let value;
    let regType = type;
    if (type === 'REG_DWORD') value = String(Number.parseInt(raw, 16) | 0);
    else if (type === 'REG_QWORD') { const d = qwordToDouble(raw); value = String(Math.round(d * 1e6) / 1e6); }
    else if (type === 'REG_BINARY') {
      const s = Buffer.from(raw, 'hex').toString('utf8').replace(/\0+$/, '');
      if (!s || s.length > 200 || /[\x00-\x08\x0e-\x1f]/.test(s)) continue;
      value = s;
    } else if (type === 'REG_SZ') value = raw;
    else continue;
    entries.push({ ref: `R\u0001${name}`, section: '', key: name.replace(/_h\d+$/, ''), value, regName: name, regType, kind: 'reg' });
  }
  return entries;
}

// ---------- public: read everything for a game ----------
async function read(game, documents) {
  const found = discover(game, documents);
  const files = [];
  if (found.unity) {
    const key = `HKCU\\Software\\${found.unity.company}\\${found.unity.product}`;
    const entries = await readRegistry(key);
    if (entries?.length) files.push({ id: 'reg:' + key, path: key, display: 'Windows registry (Unity settings)', fmt: 'registry', engine: 'unity', settings: entries.map(strip) });
  }
  for (const f of found.files) {
    try {
      const { text } = readText(f);
      const { fmt, entries } = parseText(f, text);
      if (!entries.length) continue;
      const st = fs.statSync(f);
      let readOnly = false;
      try { fs.accessSync(f, fs.constants.W_OK); } catch { readOnly = true; }
      const engine = /gameusersettings\.ini$|\\saved\\config\\/i.test(f) || found.unreal ? 'unreal' : found.unity ? 'unity' : null;
      files.push({ id: 'file:' + f, path: f, display: displayPath(f, game, documents), fmt, engine, mtime: st.mtimeMs, readOnly, settings: entries.slice(0, 2000).map(strip) });
    } catch {}
  }
  return { files, engine: found.unreal ? 'Unreal Engine' : found.unity ? 'Unity' : null };
}
const strip = (e) => ({ ref: e.ref, section: e.section, key: e.key, value: e.value });

// ---------- public: write changes ----------
function backupDir(userData) { const d = path.join(userData, 'config-backups'); fs.mkdirSync(d, { recursive: true }); return d; }
const hashOf = (s) => crypto.createHash('sha1').update(s.toLowerCase()).digest('hex').slice(0, 16);

function applyText(text, fmt, edits) {
  if (fmt === 'json') {
    const data = JSON.parse(text);
    const types = new Map(parseJson(text).map((e) => [e.ref, e.jsonType]));
    for (const { ref, value } of edits) {
      const p = JSON.parse(ref.slice(2));
      let o = data;
      for (const k of p.slice(0, -1)) o = o?.[k];
      if (!o || !types.has(ref)) throw new Error('A setting moved since it was read. Reload and try again.');
      const t = types.get(ref);
      o[p[p.length - 1]] = t === 'number' ? Number(value) : t === 'boolean' ? /^true$/i.test(value) : String(value);
    }
    const indent = text.match(/^[{[]\s*\r?\n([ \t]+)/)?.[1] ?? 2;
    const eol = text.includes('\r\n') ? '\r\n' : '\n';
    return JSON.stringify(data, null, indent).replace(/\n/g, eol) + (/\r?\n$/.test(text) ? eol : '');
  }
  const entries = new Map((fmt === 'xml' ? parseXml(text) : parseLines(text)).map((e) => [e.ref, e]));
  const list = edits.map(({ ref, value }) => {
    const e = entries.get(ref);
    if (!e) throw new Error('A setting moved since it was read. Reload and try again.');
    let v = String(value);
    if (fmt === 'xml') v = xmlEsc(v);
    else if (/[\r\n]/.test(v)) throw new Error('Values can’t contain line breaks.');
    return { start: e.start, end: e.end, v };
  }).sort((a, b) => b.start - a.start);
  let out = text;
  for (const { start, end, v } of list) out = out.slice(0, start) + v + out.slice(end);
  return out;
}

// Keep Unreal's "last confirmed" copies in step, or the game resets the change on start.
function withCompanions(file, edits) {
  const extra = [];
  const { entries } = parseText(file.path, readText(file.path).text);
  for (const ed of edits) {
    const e = entries.find((x) => x.ref === ed.ref);
    if (!e || file.fmt !== 'lines') continue;
    for (const name of [`LastUserConfirmed${e.key}`, `LastConfirmed${e.key}`, e.key === 'FullscreenMode' ? 'PreferredFullscreenMode' : null]) {
      const c = name && entries.find((x) => x.section === e.section && x.key === name);
      if (c && !edits.some((x) => x.ref === c.ref)) extra.push({ ref: c.ref, value: ed.value });
    }
  }
  return [...edits, ...extra];
}

async function save({ file, edits, userData, mtime }) {
  if (file.fmt === 'registry') {
    const current = new Map((await readRegistry(file.path) || []).map((e) => [e.ref, e]));
    const bfile = path.join(backupDir(userData), hashOf(file.path) + '.json');
    if (!fs.existsSync(bfile)) {
      fs.writeFileSync(bfile, JSON.stringify({ key: file.path, values: [...current.values()].map((e) => ({ name: e.regName, type: e.regType, value: e.value })) }));
    }
    for (const { ref, value } of edits) {
      const e = current.get(ref);
      if (!e) throw new Error('A setting moved since it was read. Reload and try again.');
      await regWrite(file.path, e.regName, e.regType, value);
    }
    return;
  }
  const st = fs.statSync(file.path);
  if (mtime && Math.abs(st.mtimeMs - mtime) > 1) throw new Error('The game changed this file since Nook read it. Reload and try again.');
  const src = readText(file.path);
  const next = applyText(src.text, file.fmt, file.engine === 'unreal' ? withCompanions(file, edits) : edits);
  const bfile = path.join(backupDir(userData), hashOf(file.path) + path.extname(file.path) + '.bak');
  if (!fs.existsSync(bfile)) fs.copyFileSync(file.path, bfile);
  const idx = path.join(backupDir(userData), 'index.json');
  let index = {};
  try { index = JSON.parse(fs.readFileSync(idx, 'utf8')); } catch {}
  index[file.path] = bfile;
  fs.writeFileSync(idx, JSON.stringify(index, null, 1));
  try { writeText(file.path, next, src); } catch (e) {
    if (e.code === 'EPERM' || e.code === 'EACCES') throw new Error('This file is read-only or protected, so it can’t be changed.');
    throw e;
  }
}

async function regWrite(key, name, type, value) {
  if (type === 'REG_DWORD') {
    const n = Math.round(Number(value));
    if (!Number.isFinite(n)) throw new Error(`“${value}” isn’t a number.`);
    return regAdd(key, name, 'REG_DWORD', String(n >>> 0));
  }
  if (type === 'REG_QWORD') {
    const d = Number(value);
    if (!Number.isFinite(d)) throw new Error(`“${value}” isn’t a number.`);
    return regAdd(key, name, 'REG_QWORD', doubleToQword(d));
  }
  if (type === 'REG_BINARY') return regAdd(key, name, 'REG_BINARY', Buffer.from(String(value) + '\0', 'utf8').toString('hex'));
  return regAdd(key, name, 'REG_SZ', String(value));
}

function hasBackup(file, userData) {
  const d = path.join(userData, 'config-backups');
  if (file.fmt === 'registry') return fs.existsSync(path.join(d, hashOf(file.path) + '.json'));
  return fs.existsSync(path.join(d, hashOf(file.path) + path.extname(file.path) + '.bak'));
}

async function restore(file, userData) {
  const d = path.join(userData, 'config-backups');
  if (file.fmt === 'registry') {
    const b = path.join(d, hashOf(file.path) + '.json');
    const { values } = JSON.parse(fs.readFileSync(b, 'utf8'));
    for (const v of values) await regWrite(file.path, v.name, v.type, v.value);
    fs.unlinkSync(b);
    return;
  }
  const b = path.join(d, hashOf(file.path) + path.extname(file.path) + '.bak');
  fs.copyFileSync(b, file.path);
  fs.unlinkSync(b);
}

module.exports = { read, save, restore, hasBackup, parseLines, parseXml, parseJson, applyText, matchName, discover };
