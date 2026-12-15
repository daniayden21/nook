// In-app updates: checks a feed online, downloads only the changed blocks in the
// background, and installs on restart. Library data (playtime etc.) lives in the
// user data folder and is never touched by an update.
const { app } = require('electron');
const { autoUpdater } = require('electron-updater');
const pkg = require('../package.json');

let status = { state: 'idle', version: null, percent: 0, error: null, checkedAt: null };
let notify = () => {};

// Where updates are published. Set "nookUpdateUrl" in package.json when building,
// or NOOK_UPDATE_URL for testing. Empty means updates are not set up yet.
const feedUrl = () => process.env.NOOK_UPDATE_URL || pkg.nookUpdateUrl || '';

function set(patch) {
  status = { ...status, ...patch };
  notify(status);
}

function init(onChange) {
  notify = onChange;
  if (!feedUrl()) { set({ state: 'not-configured' }); return; }
  if (!app.isPackaged) { set({ state: 'dev' }); return; }

  // "github:owner/repo" = GitHub Releases (per-release files, so only changed blocks download);
  // anything else is a plain web folder holding latest.yml + the installer.
  const gh = feedUrl().match(/^github:([^/]+)\/(.+)$/);
  autoUpdater.setFeedURL(gh ? { provider: 'github', owner: gh[1], repo: gh[2] } : { provider: 'generic', url: feedUrl() });
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.logger = null;

  autoUpdater.on('checking-for-update', () => set({ state: 'checking', error: null }));
  autoUpdater.on('update-not-available', () => set({ state: 'up-to-date', checkedAt: Date.now() }));
  autoUpdater.on('update-available', (i) => set({ state: 'downloading', version: i.version, percent: 0, checkedAt: Date.now() }));
  autoUpdater.on('download-progress', (p) => set({ state: 'downloading', percent: Math.round(p.percent || 0) }));
  autoUpdater.on('update-downloaded', (i) => {
    set({ state: 'ready', version: i.version, percent: 100 });
    if (process.env.NOOK_TEST_AUTOINSTALL) setTimeout(install, 1500); // test hook
  });
  autoUpdater.on('error', (e) => set({ state: 'error', error: String(e?.message || e).split('\n')[0].slice(0, 200) }));

  setTimeout(check, 4000);
  setInterval(check, 6 * 60 * 60 * 1000); // and every 6 hours while open
}

function check() {
  if (!feedUrl()) return set({ state: 'not-configured' });
  if (!app.isPackaged) return set({ state: 'dev' });
  if (status.state === 'downloading' || status.state === 'ready') return;
  autoUpdater.checkForUpdates().catch((e) => set({ state: 'error', error: String(e?.message || e).split('\n')[0] }));
}

function install() {
  if (status.state === 'ready') autoUpdater.quitAndInstall(true, true); // silent install, then reopen Nook
}

module.exports = { init, check, install, get: () => status };
