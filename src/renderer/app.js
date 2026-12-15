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
  if (!sec) return '0m';
  const h = Math.floor(sec / 3600), m = Math.round((sec % 3600) / 60);
  return h ? `${h}h ${m}m` : `${Math.max(1, m)}m`;
}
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
  const [name, id] = h.split('/');
  document.querySelectorAll('.nav-item').forEach((b) => b.classList.toggle('active', b.dataset.route === name));
  const view = $('#view');
  const keep = view.dataset.page === h ? view.scrollTop : 0;
  // Don't lose what someone is typing when the page refreshes in the background.
  const typing = document.activeElement?.id && view.contains(document.activeElement)
    ? { id: document.activeElement.id, value: document.activeElement.value } : null;
  if (name === 'game' && byId(id)) view.innerHTML = gamePage(byId(id));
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
  const cur = location.hash.startsWith('#game/') ? location.hash.slice(6) : null;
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
  const total = S.games.reduce((t, g) => t + (g.play?.total || 0), 0);
  const recent = [...S.games].filter((g) => g.play?.last).sort((a, b) => b.play.last - a.play.last).slice(0, 6);
  const loading = S.games.filter((g) => g.metaStatus === 'loading' || g.metaStatus === 'pending').length;
  return `<div class="page">
    <div class="page-head">
      <div><h1>Library</h1><div class="sub">${S.games.length} games · ${fmtTime(total)} played${loading ? ` · <span class="spinner"></span>fetching info for ${loading}` : ''}</div></div>
      <button class="btn" data-act="rescan">Rescan</button>
    </div>
    ${recent.length ? `<div class="section"><h2>Recently played</h2><div class="row">${recent.map((g) => `
      <button class="wide-card" data-go="game/${g.id}"><div class="wide-art">${img(headerSrcs(g), '', title(g))}</div>
        <div><div class="card-title" style="margin:0">${esc(title(g))}</div><div class="card-meta">${fmtAgo(g.play.last)} · ${fmtTime(g.play.total)}</div></div>
      </button>`).join('')}</div></div>` : ''}
    <div class="section"><h2>All games</h2><div class="grid">${sorted().map(card).join('')}</div></div>
  </div>`;
}
function card(g) {
  return `<button class="card" data-go="game/${g.id}">
    <div class="cover">${img(coverSrcs(g), '', title(g))}${g.running ? '<span class="badge">PLAYING</span>' : ''}</div>
    <div class="card-title">${esc(title(g))}</div>
    <div class="card-meta">${g.play?.total ? fmtTime(g.play.total) : g.metaStatus === 'loading' ? 'Fetching info…' : 'Not played yet'}</div>
  </button>`;
}

function gamePage(g) {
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
  <div class="page" style="padding-top:22px">
    ${status ? `<div class="panel muted">${status}</div>` : ''}
    <div class="stats">
      <div class="stat"><div class="stat-label">Playtime</div><div class="stat-value">${fmtTime(g.play?.total)}</div><div class="stat-note">${g.running ? 'Session in progress' : 'Tracked by Nook'}</div></div>
      <div class="stat"><div class="stat-label">Last played</div><div class="stat-value">${fmtAgo(g.play?.last)}</div><div class="stat-note">${g.play?.last ? new Date(g.play.last).toLocaleString() : '—'}</div></div>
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
  </div>`;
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
document.addEventListener('change', async (e) => {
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
  route();
}
api.onState(apply);
api.getState().then(apply);
setInterval(() => { if (S.games.some((g) => g.running)) route(); }, 30000);
