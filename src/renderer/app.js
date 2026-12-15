/* Nook renderer: plain JS, no framework. */
const api = window.nook;
let S = { settings: { folders: [], theme: 'midnight' }, games: [] };
let filter = '';

const THEMES = [
  { id: 'midnight', name: 'Midnight', sw: ['#0e1116', '#1d2430', '#6c95ff'] },
  { id: 'graphite', name: 'Graphite', sw: ['#121212', '#232323', '#3ddc97'] },
  { id: 'abyss', name: 'Abyss', sw: ['#060a0c', '#112026', '#3fcfc6'] },
  { id: 'ember', name: 'Ember', sw: ['#140f0e', '#281e1b', '#ff7a45'] },
  { id: 'paper', name: 'Paper', sw: ['#f3f1ec', '#ffffff', '#2f6fed'] },
];

// ---------- helpers ----------
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const CDN1 = 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/';
const CDN2 = 'https://cdn.akamai.steamstatic.com/steam/apps/';
const uniq = (a) => [...new Set(a.filter(Boolean))];
const coverSrcs = (g) => (g.appId ? uniq([g.meta?.assets?.cover, `${CDN1}${g.appId}/library_600x900.jpg`, `${CDN2}${g.appId}/library_600x900.jpg`]) : []);
const heroSrcs = (g) => (g.appId ? uniq([g.meta?.assets?.hero, `${CDN1}${g.appId}/library_hero.jpg`, `${CDN2}${g.appId}/library_hero.jpg`, g.meta?.background, g.meta?.header]) : []);
const headerSrcs = (g) => (g.appId ? uniq([g.meta?.assets?.header, g.meta?.header, `${CDN2}${g.appId}/header.jpg`]) : []);

// Artwork placeholder for games without art (e.g. not on Steam): a tinted tile with initials.
function hue(s) { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; }
function initials(s) { return String(s).split(/\s+/).filter((w) => /^[a-z0-9]/i.test(w)).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?'; }
function placeholder(label, small = false) {
  const h = hue(label);
  return `<div class="cover-blank${small ? ' small' : ''}" style="--h:${h}"><b>${esc(initials(label))}</b>${small ? '' : `<span>${esc(label)}</span>`}</div>`;
}
// <img> that walks through fallback URLs; when all fail it becomes the placeholder tile.
function img(srcs, cls = '', label = '', small = false) {
  if (!srcs.length) return cls === 'hero-bg' ? '' : placeholder(label, small);
  return `<img class="${cls}" src="${esc(srcs[0])}" data-alt="${esc(srcs.slice(1).join('|'))}" data-label="${esc(label)}" data-small="${small ? 1 : ''}" alt="" loading="lazy" draggable="false">`;
}
document.addEventListener('error', (e) => {
  const el = e.target;
  if (el.tagName !== 'IMG' || el.dataset.alt === undefined) return;
  const rest = el.dataset.alt ? el.dataset.alt.split('|') : [];
  if (rest.length) { el.dataset.alt = rest.slice(1).join('|'); el.src = rest[0]; return; }
  if (el.classList.contains('hero-bg')) { el.remove(); return; }
  el.outerHTML = placeholder(el.dataset.label || '', !!el.dataset.small);
}, true);

function fmtTime(sec) {
  if (!sec || sec < 1) return '0m';
  if (sec < 60) return '<1m';
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60);
  return h ? `${h}h ${m}m` : `${m}m`;
}
// Total playtime including the session running right now.
const sessionSec = (g) => (g.running && g.playingSince ? Math.max(0, (Date.now() - g.playingSince) / 1000) : 0);
const liveTotal = (g) => (g.play?.total || 0) + sessionSec(g);
function fmtAgo(ts) {
  if (!ts) return 'Never';
  const d = (Date.now() - ts) / 1000;
  if (d < 90) return 'Just now';
  if (d < 3600) return `${Math.round(d / 60)} min ago`;
  if (d < 86400) return `${Math.round(d / 3600)} h ago`;
  if (d < 86400 * 30) return `${Math.round(d / 86400)} days ago`;
  return new Date(ts).toLocaleDateString();
}
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 3200);
}
function sanitize(html) {
  const doc = new DOMParser().parseFromString(html || '', 'text/html');
  const ok = new Set(['P', 'BR', 'B', 'STRONG', 'I', 'EM', 'U', 'UL', 'OL', 'LI', 'H1', 'H2', 'H3', 'IMG', 'SPAN', 'DIV']);
  for (const el of [...doc.body.querySelectorAll('*')].reverse()) {
    if (/^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED|VIDEO|FORM|INPUT|LINK|META)$/.test(el.tagName)) { el.remove(); continue; }
    if (!ok.has(el.tagName)) { el.replaceWith(...el.childNodes); continue; }
    for (const a of [...el.attributes]) {
      if (!(el.tagName === 'IMG' && a.name === 'src' && /^https:\/\//.test(a.value))) el.removeAttribute(a.name);
    }
    if (el.tagName === 'H1' || el.tagName === 'H3') { const h = doc.createElement('h2'); h.append(...el.childNodes); el.replaceWith(h); }
  }
  return doc.body.innerHTML;
}
// Achievement list merged with unlock state.
function achData(g) {
  const a = g.ach || {};
  const unlocked = a.unlocked || {};
  const list = (a.list?.list || []).map((x) => ({ ...x, at: unlocked[x.name] || 0 }));
  const total = list.length || g.meta?.achievements?.total || 0;
  const got = list.length ? list.filter((x) => x.at).length : Object.keys(unlocked).length;
  return { list, total, got, pct: total ? Math.round((got / total) * 100) : 0, source: a.list?.source, tracked: (a.sources || []).length > 0 };
}
let achFilter = 'all';
const sorted = () => [...S.games].sort((a, b) => (a.meta?.name || a.name).localeCompare(b.meta?.name || b.name));
const title = (g) => g.meta?.name || g.name;
const byId = (id) => S.games.find((g) => g.id === id);

// ---------- routing ----------
function route() {
  const h = location.hash.slice(1) || 'library';
  if (h === 'game:first') { const g = sorted()[0]; if (g) { location.hash = `game/${g.id}`; return; } }
  const [name, id, tab] = h.split('/');
  if (tab !== 'performance') perf.stale = true;
  document.querySelectorAll('.nav-item').forEach((b) => b.classList.toggle('active', b.dataset.route === name));
  const view = $('#view');
  const keep = view.dataset.page === h ? view.scrollTop : 0;
  // Don't lose what someone is typing when the page refreshes in the background.
  const typing = document.activeElement?.id && view.contains(document.activeElement)
    ? { id: document.activeElement.id, value: document.activeElement.value } : null;
  if (name === 'game' && byId(id)) view.innerHTML = gamePage(byId(id), tab);
  else if (name === 'settings') view.innerHTML = settingsPage();
  else view.innerHTML = libraryPage();
  view.dataset.page = h;
  view.scrollTop = keep;
  if (typing) { const el = document.getElementById(typing.id); if (el) { el.value = typing.value; el.focus(); } }
  renderList();
}
window.addEventListener('hashchange', route);

// ---------- sidebar ----------
function renderList() {
  const u = S.update || {};
  $('#update-banner').innerHTML = u.state === 'ready'
    ? `<div class="update-banner"><div><b>Update ready</b><div class="muted">Version ${esc(u.version)}</div></div><button class="btn primary" data-act="installUpdate">Restart</button></div>`
    : u.state === 'downloading' ? `<div class="update-banner"><div class="muted">Downloading update… ${u.percent || 0}%</div></div>` : '';
  const cur = location.hash.startsWith('#game/') ? location.hash.slice(6).split('/')[0] : null;
  const games = sorted().filter((g) => title(g).toLowerCase().includes(filter));
  $('#game-list').innerHTML = games.map((g) => `
    <button class="list-item ${g.id === cur ? 'active' : ''}" data-go="game/${g.id}">
      <div class="thumb">${img(coverSrcs(g), '', title(g), true)}</div>
      <span>${esc(title(g))}</span>${g.running ? '<i class="dot" title="Running"></i>' : ''}
    </button>`).join('') || `<div class="muted" style="padding:8px">${S.games.length ? 'No matches' : 'No games yet'}</div>`;
}
$('#search').addEventListener('input', (e) => { filter = e.target.value.toLowerCase(); renderList(); });

// ---------- pages ----------
function libraryPage() {
  if (!S.games.length) {
    return `<div class="page"><div class="empty">
      <div class="brand-mark" style="width:44px;height:44px;margin:0 auto;border-radius:12px"></div>
      <h1 style="margin-top:18px">Your library is empty</h1>
      <p>Choose the folder where your games are installed. Every sub-folder is treated as one game, and Nook fills in the cover art, description and details automatically.</p>
      <button class="btn primary" data-act="addFolder">Add a games folder</button>
    </div></div>`;
  }
  const total = S.games.reduce((t, g) => t + liveTotal(g), 0);
  const recent = [...S.games].filter((g) => g.play?.last).sort((a, b) => b.play.last - a.play.last).slice(0, 6);
  const loading = S.games.filter((g) => g.metaStatus === 'loading' || g.metaStatus === 'pending').length;
  return `<div class="page">
    <div class="page-head">
      <div><h1>Library</h1><div class="sub">${S.games.length} games · ${fmtTime(total)} played${loading ? ` · <span class="spinner"></span>fetching info for ${loading}` : ''}</div></div>
      <button class="btn" data-act="rescan">Rescan</button>
    </div>
    ${recent.length ? `<div class="section"><h2>Recently played</h2><div class="row">${recent.map((g) => `
      <button class="wide-card" data-go="game/${g.id}"><div class="wide-art">${img(headerSrcs(g), '', title(g))}</div>
        <div><div class="card-title" style="margin:0">${esc(title(g))}</div><div class="card-meta">${g.running ? 'Playing now' : fmtAgo(g.play.last)} · ${fmtTime(liveTotal(g))}</div></div>
      </button>`).join('')}</div></div>` : ''}
    <div class="section"><h2>All games</h2><div class="grid">${sorted().map(card).join('')}</div></div>
  </div>`;
}
function card(g) {
  return `<button class="card" data-go="game/${g.id}">
    <div class="cover">${img(coverSrcs(g), '', title(g))}${g.running ? '<span class="badge">PLAYING</span>' : ''}</div>
    <div class="card-title">${esc(title(g))}</div>
    <div class="card-meta">${liveTotal(g) ? fmtTime(liveTotal(g)) : g.metaStatus === 'loading' ? 'Fetching info…' : 'Not played yet'}</div>
  </button>`;
}

function gamePage(g, tab) {
  const m = g.meta || {};
  const sessions = g.play?.sessions || [];
  const avg = sessions.length ? g.play.total / sessions.length : 0;
  const A = achData(g);
  const year = (m.release || '').match(/\d{4}/)?.[0];
  const status = {
    loading: '<span class="spinner"></span>Fetching store info…',
    pending: '<span class="spinner"></span>Waiting to fetch store info…',
    notfound: 'No store match found. Use “Fix match” to search by name or App ID.',
    error: `Couldn’t reach the store (${esc(g.metaError || 'offline?')}). <button class="btn" data-act="refetch" data-id="${g.id}">Retry</button>`,
  }[g.metaStatus];
  return `
  <div class="hero">
    ${heroSrcs(g).length ? img(heroSrcs(g), 'hero-bg', '') : ''}
    <div class="hero-inner">
      <div class="hero-cover">${img(coverSrcs(g), '', title(g))}</div>
      <div class="hero-text">
        <h1>${esc(title(g))}</h1>
        <div class="sub">${esc([m.developers?.[0], year].filter(Boolean).join(' · ') || g.folderName)}</div>
        <div class="hero-actions">
          ${g.running ? '<button class="btn play running">● Playing</button>' : `<button class="btn primary play" data-act="launch" data-id="${g.id}">Play</button>`}
          <button class="btn ghost" data-act="openFolder" data-id="${g.id}">Open folder</button>
          <button class="btn ghost" data-act="fix" data-id="${g.id}">Fix match</button>
        </div>
      </div>
    </div>
  </div>
  <div class="game-tabs">
    <button class="${tab !== 'performance' ? 'on' : ''}" data-go="game/${g.id}">Overview</button>
    <button class="${tab === 'performance' ? 'on' : ''}" data-go="game/${g.id}/performance">Performance</button>
  </div>
  ${tab === 'performance' ? perfPage(g) : `<div class="page" style="padding-top:22px">
    ${status ? `<div class="panel muted">${status}</div>` : ''}
    <div class="stats">
      <div class="stat"><div class="stat-label">Playtime</div><div class="stat-value">${fmtTime(liveTotal(g))}</div><div class="stat-note">${g.running ? `This session: ${fmtTime(sessionSec(g))}` : 'Tracked by Nook'}</div></div>
      <div class="stat"><div class="stat-label">Last played</div><div class="stat-value">${g.running ? 'Now' : fmtAgo(g.play?.last)}</div><div class="stat-note">${g.play?.last ? new Date(g.play.last).toLocaleString() : '—'}</div></div>
      <div class="stat"><div class="stat-label">Sessions</div><div class="stat-value">${sessions.length}</div><div class="stat-note">${sessions.length ? `avg ${fmtTime(avg)}` : '—'}</div></div>
      <div class="stat"><div class="stat-label">Achievements</div><div class="stat-value">${A.total ? `${A.got} / ${A.total}` : '—'}</div>
        <div class="bar"><i style="width:${A.pct}%"></i></div><div class="stat-note">${!A.total ? 'None listed' : A.tracked ? `${A.pct}% complete` : 'No progress found yet'}</div></div>
    </div>
    <div class="cols">
      <div>
        ${achSection(g, A)}
        ${m.screenshots?.length ? `<h2>Screenshots</h2><div class="shots">${m.screenshots.map((s) => `<img src="${esc(s.thumb)}" data-full="${esc(s.full)}" alt="" loading="lazy">`).join('')}</div>` : ''}
        ${m.about ? `<h2>About this game</h2><div class="about">${sanitize(m.about)}</div>` : ''}
      </div>
      <div>
        <div class="panel"><h2>Details</h2><dl class="kv">
          ${m.developers?.length ? `<dt>Developer</dt><dd>${esc(m.developers.join(', '))}</dd>` : ''}
          ${m.publishers?.length ? `<dt>Publisher</dt><dd>${esc(m.publishers.join(', '))}</dd>` : ''}
          ${m.release ? `<dt>Released</dt><dd>${esc(m.release)}</dd>` : ''}
          ${m.metacritic ? `<dt>Metacritic</dt><dd>${m.metacritic}</dd>` : ''}
          <dt>Steam App</dt><dd>${g.appId || '—'}</dd>
        </dl>
        ${m.genres?.length ? `<div class="chips" style="margin-top:12px">${m.genres.map((x) => `<span class="chip">${esc(x)}</span>`).join('')}</div>` : ''}
        </div>
        <div class="panel"><h2>On this PC</h2><dl class="kv">
          <dt>Platform</dt><dd>${g.platform === 'pc' || !g.platform ? 'PC' : esc(g.platform)}</dd>
          <dt>Folder</dt><dd class="mono">${esc(g.folder)}</dd>
          <dt>Launches</dt><dd class="mono">${esc(g.exe ? g.exe.slice(g.folder.length + 1) : 'No .exe found')}</dd>
        </dl><button class="btn" style="margin-top:12px" data-act="pickExe" data-id="${g.id}">Change executable</button></div>
      </div>
    </div>
  </div>`}`;
}

// ---------- Performance tab: the game's own settings ----------
let perf = { id: null, loading: false, data: null, pending: {}, q: '', saving: false };
const RES_W = /^(resolution.?size.?x|resolution.?width|res.?x|resx|screen.?width|width|screenmanager resolution width|resolutionx|screenwidth|window.?width|displaywidth)$/i;
const RES_H = /^(resolution.?size.?y|resolution.?height|res.?y|resy|screen.?height|height|screenmanager resolution height|resolutiony|screenheight|window.?height|displayheight)$/i;
const QUICK_RE = /(fullscreen|windowed|borderless|window.?mode|display.?mode|v.?sync|frame.?rate|fps|quality|preset|texture|shadow|anti.?alias|motion.?blur|field.?of.?view|^fov|brightness|gamma|ambient.?occlusion|ssao|bloom|depth.?of.?field|draw.?distance|view.?distance|anisotrop|hdr|dlss|fsr|upscal|sharpen|ray.?trac|reflection|foliage|effects|post.?process|refresh|screen.?percentage|render.?scale|resolution.?scale)/i;
const SKIP_QUICK = /^(last|desired|preferred|lastuserconfirmed|lastconfirmed|version|audio|sound|music|voice)/i;
const NICE = { busevsync: 'V-Sync', vsync: 'V-Sync', fullscreenmode: 'Window mode', screenmanagerfullscreenmode: 'Window mode', frameratelimit: 'Frame rate limit (0 = unlimited)',
  unitygraphicsquality: 'Graphics quality level', sgresolutionquality: 'Render resolution (%)', fov: 'Field of view', maxfps: 'Max FPS', settingmatvsync: 'V-Sync', settingfullscreen: 'Fullscreen' };
const BOOLISH = /(^b[A-Z])|enable|^use|^is[A-Z_]|v.?sync|fullscreen$|^windowed$|borderless|motion.?blur|bloom|ssao|ambient.?occlusion|hdr|depth.?of.?field|^dof|subtitle|invert|^show|^allow|^disable|lens.?flare|chromatic|grain|vignette|ray.?trac/;
const SG_LEVELS = ['Low', 'Medium', 'High', 'Epic', 'Cinematic'];

function prettyKey(k) {
  const n = NICE[String(k).toLowerCase().replace(/[^a-z0-9]/g, '')];
  if (n) return n;
  return String(k).replace(/^sg\./, '').replace(/^r\./, '').replace(/^b(?=[A-Z])/, '').replace(/^m_/, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2').replace(/[_.]+/g, ' ').trim()
    .replace(/^./, (c) => c.toUpperCase());
}
// Choose a control that fits the setting.
function controlFor(f, s) {
  const v = s.value;
  if (/^(true|false)$/i.test(v)) {
    const style = v === v.toUpperCase() ? 'U' : v[0] === v[0].toUpperCase() ? 'C' : 'L';
    const fmt = (b) => { const w = b ? 'true' : 'false'; return style === 'U' ? w.toUpperCase() : style === 'C' ? w[0].toUpperCase() + w.slice(1) : w; };
    return { type: 'bool', on: fmt(true), off: fmt(false) };
  }
  if (/^[01]$/.test(v) && BOOLISH.test(s.key) && !/mode/i.test(s.key)) return { type: 'bool', on: '1', off: '0' };
  if (/^\d$/.test(v) && /fullscreen.?mode|window.?mode|display.?mode/i.test(s.key)) {
    const opts = f.engine === 'unity' || /screenmanager/i.test(s.key)
      ? ['Exclusive fullscreen', 'Borderless fullscreen', 'Maximized window', 'Windowed']
      : f.engine === 'unreal' ? ['Fullscreen', 'Borderless window', 'Windowed'] : null;
    if (opts) return { type: 'select', options: opts.map((l, i) => [String(i), l]) };
  }
  if (/^sg\./i.test(s.key) && !/resolutionquality/i.test(s.key) && /^[0-4]$/.test(v)) return { type: 'select', options: SG_LEVELS.map((l, i) => [String(i), l]) };
  if (/^-?\d+(\.\d+)?$/.test(v)) return { type: 'number', dec: (v.split('.')[1] || '').length };
  return { type: 'text' };
}
const pkey = (fi, ri) => `${fi}:${ri}`;
const curVal = (fi, ri) => perf.pending[pkey(fi, ri)] ?? perf.data.files[fi].settings[ri].value;

function control(fi, ri, scope) {
  const f = perf.data.files[fi];
  const s = f.settings[ri];
  const c = controlFor(f, s);
  const v = curVal(fi, ri);
  const attrs = `id="pf-${scope}-${fi}-${ri}" data-pf="${fi}" data-pr="${ri}"`;
  if (c.type === 'bool') return `<label class="switch"><input type="checkbox" ${attrs} data-on="${esc(c.on)}" data-off="${esc(c.off)}" ${v === c.on ? 'checked' : ''}><i></i></label>`;
  if (c.type === 'select') {
    const opts = c.options.some(([x]) => x === v) ? c.options : [[v, v], ...c.options];
    return `<select class="field slim" ${attrs}>${opts.map(([x, l]) => `<option value="${esc(x)}" ${x === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  }
  if (c.type === 'number') return `<input class="field slim num" type="number" step="${c.dec ? 1 / 10 ** Math.min(c.dec, 3) : 1}" ${attrs} data-dec="${c.dec}" value="${esc(v)}">`;
  return `<input class="field slim" type="text" spellcheck="false" ${attrs} value="${esc(v)}">`;
}
const rowHtml = (fi, ri, label, sub, scope = 'a') => `<div class="set-row ${perf.pending[pkey(fi, ri)] !== undefined ? 'changed' : ''}">
  <div class="set-label"><div>${esc(label)}</div>${sub ? `<div class="set-key">${esc(sub)}</div>` : ''}</div>${control(fi, ri, scope)}</div>`;

function resolutionRows() {
  const out = [];
  perf.data.files.forEach((f, fi) => {
    const w = f.settings.findIndex((s) => RES_W.test(s.key) && /^\d+$/.test(s.value));
    if (w < 0) return;
    const h = f.settings.findIndex((s) => RES_H.test(s.key) && s.section === f.settings[w].section && /^\d+$/.test(s.value));
    if (h < 0) return;
    out.push({ fi, w, h });
  });
  return out;
}
function resolutionHtml({ fi, w, h }) {
  const cur = `${curVal(fi, w)}x${curVal(fi, h)}`;
  const nw = Math.round(screen.width * devicePixelRatio), nh = Math.round(screen.height * devicePixelRatio);
  const list = ['1280x720', '1366x768', '1600x900', '1920x1080', '2560x1080', '2560x1440', '3440x1440', '3840x2160']
    .filter((r) => { const [a, b] = r.split('x').map(Number); return a <= nw && b <= nh; });
  const opts = [...new Set([cur, `${nw}x${nh}`, ...list])].sort((a, b) => Number(b.split('x')[0]) - Number(a.split('x')[0]) || Number(b.split('x')[1]) - Number(a.split('x')[1]));
  const changed = perf.pending[pkey(fi, w)] !== undefined || perf.pending[pkey(fi, h)] !== undefined;
  return `<div class="set-row ${changed ? 'changed' : ''}"><div class="set-label"><div>Resolution</div><div class="set-key">${esc(perf.data.files[fi].settings[w].key)} × ${esc(perf.data.files[fi].settings[h].key)}</div></div>
    <select class="field slim" id="pf-res-${fi}" data-res="${fi}:${w}:${h}">${opts.map((r) => `<option value="${r}" ${r === cur ? 'selected' : ''}>${r.replace('x', ' × ')}${r === `${nw}x${nh}` ? ' (your screen)' : ''}</option>`).join('')}</select></div>`;
}

function quickHtml() {
  const res = resolutionRows();
  const used = new Set(res.flatMap(({ fi, w, h }) => [pkey(fi, w), pkey(fi, h)]));
  const seen = new Set();
  const rows = [];
  perf.data.files.forEach((f, fi) => f.settings.forEach((s, ri) => {
    if (rows.length >= 24 || used.has(pkey(fi, ri)) || SKIP_QUICK.test(s.key) || !QUICK_RE.test(s.key) || s.value.length > 40) return;
    const id = s.key.toLowerCase();
    if (seen.has(id)) return;
    seen.add(id);
    rows.push(rowHtml(fi, ri, prettyKey(s.key), perf.data.files.length > 1 ? `${s.key} · ${f.display.split('\\').pop()}` : s.key, 'q'));
  }));
  if (!res.length && !rows.length) return '';
  return `<div class="section"><h2>Quick settings</h2><div class="panel set-list">${res.slice(0, 1).map(resolutionHtml).join('')}${rows.join('')}</div></div>`;
}

function allHtml() {
  const q = perf.q.trim().toLowerCase();
  return perf.data.files.map((f, fi) => {
    const items = f.settings.map((s, ri) => ({ s, ri })).filter(({ s }) => !q || `${s.section} ${s.key} ${s.value}`.toLowerCase().includes(q));
    const shown = items.slice(0, 300);
    let lastSec = null;
    const body = shown.map(({ s, ri }) => {
      const head = s.section && s.section !== lastSec ? `<div class="set-section">${esc(s.section)}</div>` : '';
      lastSec = s.section;
      return head + rowHtml(fi, ri, s.key, '');
    }).join('');
    return `<details class="panel cfg-file" ${q || perf.data.files.length === 1 || fi === 0 ? 'open' : ''}>
      <summary><div><div class="cfg-name">${esc(f.display)}</div><div class="muted" style="font-size:12px">${f.settings.length} settings${f.readOnly ? ' · read-only file' : ''}${f.hasBackup ? ' · changed by Nook' : ''}</div></div>
        <span class="cfg-actions">${f.fmt !== 'registry' ? `<button class="btn slim" data-act="cfgShow" data-f="${fi}">Show file</button>` : ''}${f.hasBackup ? `<button class="btn slim" data-act="cfgRestore" data-f="${fi}">Restore original</button>` : ''}</span></summary>
      ${body || '<div class="muted" style="padding:8px 0">No matches.</div>'}
      ${items.length > shown.length ? `<div class="muted" style="padding:8px 0">Showing ${shown.length} of ${items.length}. Search to find the rest.</div>` : ''}
    </details>`;
  }).join('');
}

function barHtml(g) {
  const n = Object.keys(perf.pending).length;
  if (!n) return '';
  return `<div class="save-bar"><span>${n} unsaved change${n === 1 ? '' : 's'}${g.running ? ' · close the game to save' : ''}</span>
    <span style="display:flex;gap:8px"><button class="btn" data-act="cfgDiscard">Discard</button>
    <button class="btn primary" data-act="cfgSave" data-id="${g.id}" ${g.running || perf.saving ? 'disabled' : ''}>${perf.saving ? 'Saving…' : 'Save changes'}</button></span></div>`;
}

function loadPerf(id) {
  perf = { id, loading: true, data: null, pending: {}, q: '', saving: false };
  api.readConfig(id).then((r) => { if (perf.id === id) { perf.data = r; perf.loading = false; route(); } });
}

function perfPage(g) {
  // Fresh read each time the tab is opened (the game may have changed its files), unless edits are waiting.
  if (perf.id !== g.id || (perf.stale && !Object.keys(perf.pending).length)) loadPerf(g.id);
  perf.stale = false;
  const args = `<div class="section"><h2>Launch options</h2><div class="panel">
    <div class="muted" style="font-size:13px;margin-bottom:10px">Extra options Nook adds when it starts the game, like <code>-windowed</code> or <code>-dx11</code>. They only work if the game supports them.</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><input id="perf-args" class="field" spellcheck="false" placeholder="No launch options" value="${esc(g.launchArgs || '')}">
    <button class="btn" data-act="saveArgs" data-id="${g.id}">Save</button></div></div></div>`;
  let body;
  if (perf.loading || !perf.data) body = '<div class="panel muted"><span class="spinner"></span>Looking for this game’s settings files…</div>';
  else if (!perf.data.ok) body = `<div class="panel muted">${esc(perf.data.error || 'Could not read settings.')}</div>`;
  else if (!perf.data.files.length) {
    body = `<div class="panel"><div style="font-weight:600">No settings file found</div>
      <div class="muted" style="font-size:13px;margin:6px 0 12px">Some games only create one after you start them once and change a setting in their own menu. You can also point Nook at the file yourself.</div>
      <div style="display:flex;gap:8px"><button class="btn" data-act="cfgAdd" data-id="${g.id}">Choose a settings file</button><button class="btn" data-act="cfgReload" data-id="${g.id}">Check again</button></div></div>`;
  } else {
    body = `${quickHtml()}
      <div class="section"><div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:12px;flex-wrap:wrap">
        <h2 style="margin:0">All settings</h2>
        <div style="display:flex;gap:8px;flex-wrap:wrap"><input id="perf-q" class="field slim" style="min-width:240px" placeholder="Search settings" value="${esc(perf.q)}">
        <button class="btn" data-act="cfgAdd" data-id="${g.id}">Add a file</button><button class="btn" data-act="cfgReload" data-id="${g.id}">Reload</button></div></div>
        <div id="perf-all">${allHtml()}</div></div>`;
  }
  const intro = perf.data?.files?.length ? `<div class="muted" style="font-size:13px;margin-bottom:18px">Settings are read from the game’s own files${perf.data.engine ? ` (${esc(perf.data.engine)})` : ''}. Change them here before you play. Nook keeps a copy of the original the first time it changes a file, so you can always go back.</div>` : '';
  return `<div class="page" style="padding-top:22px">
    ${g.running ? '<div class="panel warn">The game is running. Close it before saving: games often rewrite their settings when they exit.</div>' : ''}
    ${intro}${body}${args}
    <div id="perf-bar">${barHtml(g)}</div>
  </div>`;
}

function setPending(fi, ri, value) {
  const k = pkey(fi, ri);
  if (value === perf.data.files[fi].settings[ri].value) delete perf.pending[k];
  else perf.pending[k] = value;
}
function refreshPerfBits() {
  const g = byId(perf.id);
  if (!g) return;
  $('#perf-bar') && ($('#perf-bar').innerHTML = barHtml(g));
  document.querySelectorAll('.set-row').forEach((row) => {
    const el = row.querySelector('[data-pf],[data-res]');
    if (!el) return;
    if (el.dataset.res) { const [fi, w, h] = el.dataset.res.split(':'); row.classList.toggle('changed', perf.pending[pkey(fi, w)] !== undefined || perf.pending[pkey(fi, h)] !== undefined); }
    else row.classList.toggle('changed', perf.pending[pkey(el.dataset.pf, el.dataset.pr)] !== undefined);
  });
}
function onPerfInput(el, final) {
  if (el.id === 'perf-q') { perf.q = el.value; $('#perf-all').innerHTML = allHtml(); return; }
  if (el.dataset.res) {
    const [fi, w, h] = el.dataset.res.split(':').map(Number);
    const [a, b] = el.value.split('x');
    setPending(fi, w, a); setPending(fi, h, b);
    syncTwins(fi, w, a); syncTwins(fi, h, b);
  } else if (el.dataset.pf !== undefined) {
    const fi = Number(el.dataset.pf), ri = Number(el.dataset.pr);
    let v = el.type === 'checkbox' ? (el.checked ? el.dataset.on : el.dataset.off) : el.value;
    if (el.dataset.dec !== undefined && final && v !== '' && Number.isFinite(Number(v))) {
      v = Number(el.dataset.dec) ? Number(v).toFixed(Number(el.dataset.dec)) : String(Math.round(Number(v)));
      el.value = v;
    }
    setPending(fi, ri, v);
    syncTwins(fi, ri, v, el);
  } else return;
  refreshPerfBits();
}
// The same setting can be shown twice (Quick settings and All settings): keep both in step.
function syncTwins(fi, ri, v, except) {
  document.querySelectorAll(`[data-pf="${fi}"][data-pr="${ri}"]`).forEach((x) => {
    if (x === except) return;
    if (x.type === 'checkbox') x.checked = v === x.dataset.on; else x.value = v;
  });
}
async function savePerf(id) {
  const byFile = {};
  for (const [k, v] of Object.entries(perf.pending)) {
    const [fi, ri] = k.split(':').map(Number);
    (byFile[fi] = byFile[fi] || []).push({ ref: perf.data.files[fi].settings[ri].ref, value: v });
  }
  perf.saving = true; refreshPerfBits();
  const files = perf.data.files;
  let result = null;
  for (const [fi, edits] of Object.entries(byFile)) {
    const r = await api.saveConfig(id, files[fi].id, edits);
    if (!r.ok) { perf.saving = false; refreshPerfBits(); toast(r.error || 'Could not save'); if (result) { perf.data = result; perf.pending = {}; route(); } return; }
    result = r;
  }
  perf = { ...perf, data: result, pending: {}, saving: false };
  route();
  toast('Saved. The game will use these settings next time it starts.');
}

function achSection(g, A) {
  if (!A.total) return '';
  if (!A.list.length) {
    return `<div class="section"><h2>Achievements</h2><div class="panel muted">${A.total} achievements. <span class="spinner"></span>Loading the list…</div></div>`;
  }
  const items = A.list
    .slice()
    .sort((a, b) => (b.at ? 1 : 0) - (a.at ? 1 : 0) || (b.at || 0) - (a.at || 0) || (b.percent ?? -1) - (a.percent ?? -1))
    .filter((x) => achFilter === 'all' || (achFilter === 'got' ? x.at : !x.at));
  const note = {
    steam: '',
    game: 'Names and icons from the game files.',
    names: 'Add a Steam Web API key in Settings for full names, descriptions and icons.',
  }[A.source] || '';
  return `<div class="section">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:12px;flex-wrap:wrap">
      <h2 style="margin:0">Achievements <span class="muted" style="font-weight:400">${A.got} of ${A.total}</span></h2>
      <div class="seg">
        ${[['all', 'All'], ['got', 'Unlocked'], ['locked', 'Locked']].map(([k, l]) => `<button class="${achFilter === k ? 'on' : ''}" data-act="achFilter" data-f="${k}">${l}</button>`).join('')}
        <button data-act="refreshAch" data-id="${g.id}" title="Check again">↻</button>
      </div>
    </div>
    ${!A.tracked ? `<div class="panel muted" style="font-size:13px">No achievement progress found for this game yet. Unlocks appear here automatically once the game saves them.</div>` : ''}
    ${note ? `<div class="muted" style="font-size:12px;margin:-4px 0 10px">${note}</div>` : ''}
    <div class="ach-list">${items.map((x) => {
      const secret = x.hidden && !x.at;
      const icon = x.at ? x.icon : (x.iconGray || x.icon);
      return `<div class="ach ${x.at ? 'got' : ''}">
        ${icon && !secret ? `<img src="${esc(icon)}" alt="" loading="lazy">` : `<div class="ach-blank">${secret ? '?' : '★'}</div>`}
        <div class="ach-text"><div class="ach-title">${esc(secret ? 'Hidden achievement' : x.title)}</div>
          <div class="ach-desc">${esc(secret ? 'Keep playing to reveal it.' : x.desc || '')}</div></div>
        <div class="ach-meta">${x.at ? (x.at > 1 ? new Date(x.at * 1000).toLocaleDateString() : 'Unlocked') : ''}${x.percent != null ? `<div>${x.percent}% of players</div>` : ''}</div>
      </div>`;
    }).join('') || '<div class="muted">Nothing here.</div>'}</div>
  </div>`;
}

function settingsPage() {
  return `<div class="page">
    <div class="page-head"><div><h1>Settings</h1></div></div>
    <div class="section"><h2>Game folders</h2>
      <p class="muted" style="margin-top:-6px">Each sub-folder of these folders is one game. New games show up automatically when you rescan.</p>
      ${S.settings.folders.map((f) => `<div class="folder"><span class="mono">${esc(f)}</span><button class="btn" data-act="removeFolder" data-folder="${esc(f)}">Remove</button></div>`).join('') || '<p class="muted">No folders yet.</p>'}
      <div style="display:flex;gap:8px;margin-top:12px"><button class="btn primary" data-act="addFolder">Add folder</button><button class="btn" data-act="rescan">Rescan now</button></div>
    </div>
    <div class="section"><h2>Theme</h2><div class="themes">
      ${THEMES.map((t) => `<button class="theme ${S.settings.theme === t.id ? 'active' : ''}" data-act="theme" data-theme-id="${t.id}">
        <div class="swatch">${t.sw.map((c) => `<i style="background:${c}"></i>`).join('')}</div><div>${t.name}</div></button>`).join('')}
    </div></div>
    <div class="section"><h2>Achievements</h2>
      <div class="panel">
        <div style="font-weight:600">Steam Web API key <span class="muted" style="font-weight:400">(optional)</span></div>
        <div class="muted" style="font-size:13px;margin:4px 0 10px">Usually not needed: Nook gets achievement lists from Steam's public pages. A key is a backup for games where that doesn't work. It's free: sign in at
          <a href="#" data-act="openKeyPage">steamcommunity.com/dev/apikey</a>, enter any domain name, and paste the key here. It's stored only on this PC.</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <input id="api-key" class="field" type="password" autocomplete="off" spellcheck="false" placeholder="${S.settings.hasSteamApiKey ? 'Key saved. Paste a new one to replace it.' : 'Paste your key'}">
          <button class="btn" data-act="saveKey">Save</button>
          ${S.settings.hasSteamApiKey ? '<button class="btn" data-act="clearKey">Remove</button>' : ''}
        </div>
      </div>
      <div class="panel">
        <div style="font-weight:600;margin-bottom:10px">In-game pop-up</div>
        <label class="check"><input type="checkbox" data-act="ovEnabled" ${S.settings.overlay?.enabled !== false ? 'checked' : ''}> Show a pop-up when I unlock an achievement</label>
        <label class="check"><input type="checkbox" data-act="ovSound" ${S.settings.overlay?.sound !== false ? 'checked' : ''}> Play a sound</label>
        <div style="display:flex;gap:8px;align-items:center;margin-top:10px;flex-wrap:wrap">
          <span class="muted">Position</span>
          <select class="field" data-act="ovPos" style="flex:none;width:auto">
            ${[['bottom-right', 'Bottom right'], ['bottom-left', 'Bottom left'], ['top-right', 'Top right'], ['top-left', 'Top left']].map(([v, l]) => `<option value="${v}" ${S.settings.overlay?.position === v ? 'selected' : ''}>${l}</option>`).join('')}
          </select>
          <button class="btn" data-act="testOverlay">Show a test pop-up</button>
        </div>
        <div class="muted" style="font-size:12px;margin-top:10px">Shows over games in windowed or borderless mode. In exclusive fullscreen the game covers it, but the unlock is still recorded.</div>
      </div>
    </div>
    <div class="section"><h2>Emulation <span class="chip" style="margin-left:6px;font-weight:400">Coming soon</span></h2>
      <p class="muted" style="margin-top:-6px">Set up where your emulators and game files are. Scanning and launching these platforms comes in a later version.</p>
      <div class="emu-grid">${(S.platforms || []).map(emuCard).join('')}</div>
    </div>
    <div class="section"><h2>Updates</h2>
      <div class="panel" style="display:flex;justify-content:space-between;align-items:center;gap:16px;flex-wrap:wrap">
        <div><div style="font-weight:600">Nook ${esc(S.version || '')}</div><div class="muted" style="margin-top:4px">${updateText()}</div>
          ${S.update?.state === 'downloading' ? `<div class="bar" style="width:260px"><i style="width:${S.update.percent || 0}%"></i></div>` : ''}</div>
        ${S.update?.state === 'ready'
          ? '<button class="btn primary" data-act="installUpdate">Restart to update</button>'
          : `<button class="btn" data-act="checkUpdates" ${['checking', 'downloading', 'not-configured', 'dev'].includes(S.update?.state) ? 'disabled' : ''}>Check for updates</button>`}
      </div>
    </div>
    <div class="section"><h2>About</h2><p class="muted">Nook ${esc(S.version || '')} ·Game info and artwork come from the public Steam store. Playtime is measured by Nook while a game's process is running.</p></div>
  </div>`;
}

function updateText() {
  const u = S.update || {};
  return {
    idle: 'Updates are checked automatically.',
    checking: '<span class="spinner"></span>Checking for updates…',
    'up-to-date': `You're on the latest version.${u.checkedAt ? ` Checked ${fmtAgo(u.checkedAt).toLowerCase()}.` : ''}`,
    downloading: `Downloading version ${esc(u.version || '')}… ${u.percent || 0}%`,
    ready: `Version ${esc(u.version || '')} is ready. It installs when you restart Nook.`,
    error: `Couldn't check for updates: ${esc(u.error || 'unknown error')}`,
    'not-configured': 'Online updates are not set up in this build yet.',
    dev: 'Updates are off while running from source.',
  }[u.state] || '';
}

function emuCard(p) {
  const c = p.config || {};
  const placeholder = p.status === 'placeholder';
  const file = (s) => (s ? s.split(/[\\/]/).pop() : '');
  return `<div class="panel emu">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
      <h2 style="margin:0">${esc(p.name)}</h2>
      <span class="chip">${placeholder ? 'No emulator yet' : 'Planned'}</span>
    </div>
    <div class="muted" style="margin:8px 0 12px;font-size:13px">${placeholder
      ? 'There is no usable emulator for this console yet. Nook keeps a slot ready for when one exists.'
      : `Works with: ${esc(p.emulators.join(', '))}<br>Game files: ${esc(p.extensions.join(' ') || 'folders')}${p.id === 'ps3' ? ' or game folders' : ''}`}</div>
    ${placeholder ? '' : `<dl class="kv">
      <dt>Emulator</dt><dd class="mono">${c.emulatorExe ? esc(file(c.emulatorExe)) : '<span class="muted">Not set</span>'}</dd>
      <dt>Game folders</dt><dd class="mono">${c.romFolders?.length ? c.romFolders.map((f) => esc(f)).join('<br>') : '<span class="muted">None</span>'}</dd>
    </dl>
    <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">
      <button class="btn" data-act="setEmulator" data-platform="${p.id}">${c.emulatorExe ? 'Change' : 'Choose'} emulator</button>
      <button class="btn" data-act="addRomFolder" data-platform="${p.id}">Add game folder</button>
      ${c.emulatorExe || c.romFolders?.length ? `<button class="btn" data-act="clearEmulation" data-platform="${p.id}">Clear</button>` : ''}
    </div>`}
  </div>`;
}

function fixModal(g) {
  $('#modal-root').innerHTML = `<div class="modal-back" data-act="closeModal"><div class="modal">
    <h2>Fix match for “${esc(g.folderName)}”</h2>
    <div class="muted">Type the game's name, its Steam App ID, or paste its Steam store link.</div>
    <input id="match-input" value="${esc(title(g))}" autofocus>
    <div class="modal-actions">
      <button class="btn" data-act="closeModal">Cancel</button>
      <button class="btn primary" data-act="applyMatch" data-id="${g.id}">Search & apply</button>
    </div></div></div>`;
  $('#match-input').select();
}

// ---------- actions ----------
document.addEventListener('click', async (e) => {
  const go = e.target.closest('[data-go]');
  if (go) { location.hash = go.dataset.go; return; }
  const nav = e.target.closest('[data-route]');
  if (nav) { location.hash = nav.dataset.route; return; }
  const shot = e.target.closest('img[data-full]');
  if (shot) { $('#modal-root').innerHTML = `<div class="modal-back" data-act="closeModal"><img class="lightbox" src="${esc(shot.dataset.full)}"></div>`; return; }
  const a = e.target.closest('[data-act]');
  if (!a) return;
  const id = a.dataset.id;
  switch (a.dataset.act) {
    case 'addFolder': apply(await api.addFolder()); break;
    case 'removeFolder': apply(await api.removeFolder(a.dataset.folder)); break;
    case 'rescan': apply(await api.rescan()); toast('Library rescanned'); break;
    case 'refetch': apply(await api.refetch(id)); break;
    case 'theme': apply(await api.setTheme(a.dataset.themeId)); break;
    case 'openFolder': api.openFolder(id); break;
    case 'pickExe': apply(await api.pickExe(id)); break;
    case 'fix': fixModal(byId(id)); break;
    case 'achFilter': achFilter = a.dataset.f; route(); break;
    case 'cfgSave': savePerf(id); break;
    case 'cfgDiscard': perf.pending = {}; route(); break;
    case 'cfgReload': loadPerf(id); route(); break;
    case 'cfgAdd': { const r = await api.addConfigFile(id); perf = { ...perf, data: r, loading: false }; route(); break; }
    case 'cfgShow': e.preventDefault(); api.showConfigFile(perf.id, perf.data.files[a.dataset.f].id); break;
    case 'cfgRestore': {
      e.preventDefault();
      const f = perf.data.files[a.dataset.f];
      if (!confirm(`Put back the original ${f.display.split('\\').pop()}? Changes made with Nook to this file will be undone.`)) break;
      const r = await api.restoreConfig(perf.id, f.id);
      if (!r.ok) { toast(r.error || 'Could not restore'); break; }
      perf = { ...perf, data: r, pending: {} }; route(); toast('Original settings restored'); break;
    }
    case 'saveArgs': apply(await api.setLaunchArgs(id, $('#perf-args').value)); toast('Launch options saved'); break;
    case 'refreshAch': apply(await api.refreshAch(id)); toast('Checked for new unlocks'); break;
    case 'saveKey': {
      const v = $('#api-key').value.trim();
      if (!v) { toast('Paste a key first'); break; }
      apply(await api.setApiKey(v)); toast('Key saved. Loading full achievement lists…'); break;
    }
    case 'clearKey': apply(await api.setApiKey('')); toast('Key removed'); break;
    case 'openKeyPage': e.preventDefault(); window.open('https://steamcommunity.com/dev/apikey'); break;
    case 'testOverlay': api.testOverlay(); break;
    case 'checkUpdates': apply(await api.checkUpdates()); break;
    case 'installUpdate': a.disabled = true; a.textContent = 'Restarting…'; api.installUpdate(); break;
    case 'setEmulator': apply(await api.setEmulator(a.dataset.platform)); break;
    case 'addRomFolder': apply(await api.addRomFolder(a.dataset.platform)); break;
    case 'clearEmulation': apply(await api.clearEmulation(a.dataset.platform)); break;
    case 'closeModal': if (e.target === a || a.tagName === 'BUTTON') $('#modal-root').innerHTML = ''; break;
    case 'applyMatch': {
      const r = await api.setMatch(id, $('#match-input').value);
      if (r.ok) { $('#modal-root').innerHTML = ''; toast('Fetching new info…'); } else toast(r.error || 'No match found');
      break;
    }
    case 'launch': {
      a.disabled = true; a.textContent = 'Starting…';
      const r = await api.launch(id);
      if (!r.ok) { toast(r.error || 'Could not start the game'); a.disabled = false; a.textContent = 'Play'; }
      break;
    }
  }
});
document.addEventListener('input', (e) => { if (perf.data) onPerfInput(e.target, false); });
document.addEventListener('change', async (e) => {
  if (perf.data && (e.target.dataset?.pf !== undefined || e.target.dataset?.res)) { onPerfInput(e.target, true); return; }
  const act = e.target.dataset?.act;
  if (act === 'ovEnabled') apply(await api.setOverlay({ enabled: e.target.checked }));
  if (act === 'ovSound') apply(await api.setOverlay({ sound: e.target.checked }));
  if (act === 'ovPos') apply(await api.setOverlay({ position: e.target.value }));
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') $('#modal-root').innerHTML = '';
  if (e.key === 'Enter' && e.target.id === 'match-input') $('[data-act="applyMatch"]').click();
});

function apply(state) {
  if (!state) return;
  S = state;
  document.documentElement.dataset.theme = S.settings.theme || 'midnight';
  if ($('#modal-root').innerHTML && !$('#match-input') && !$('.lightbox')) $('#modal-root').innerHTML = '';
  // On the Performance tab, don't rebuild the page under someone who is editing.
  if (onPerfTab() && document.activeElement && $('#view').contains(document.activeElement) && /INPUT|SELECT/.test(document.activeElement.tagName)) { renderList(); refreshPerfBits(); return; }
  route();
}
const onPerfTab = () => /^#game\/[^/]+\/performance$/.test(location.hash);
api.onState(apply);
api.getState().then(apply);
// Keep the live playtime ticking while a game runs.
setInterval(() => { if (S.games.some((g) => g.running) && !onPerfTab()) route(); }, 15000);
