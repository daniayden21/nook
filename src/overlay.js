// In-game unlock pop-up: a small transparent, click-through, always-on-top window
// that never takes focus from the game. Works over windowed and borderless games.
const { BrowserWindow, screen } = require('electron');
const path = require('path');

const W = 380, H = 104, MARGIN = 24;
let win = null;
let ready = null;

function position(where) {
  const area = screen.getPrimaryDisplay().workArea;
  const x = where.endsWith('left') ? area.x + MARGIN : area.x + area.width - W - MARGIN;
  const y = where.startsWith('top') ? area.y + MARGIN : area.y + area.height - H - MARGIN;
  return { x: Math.round(x), y: Math.round(y) };
}

function ensure() {
  if (win && !win.isDestroyed()) return ready;
  win = new BrowserWindow({
    width: W, height: H, show: false, frame: false, transparent: true, resizable: false, movable: false,
    focusable: false, skipTaskbar: true, alwaysOnTop: true, hasShadow: false, fullscreenable: false,
    backgroundColor: '#00000000',
    webPreferences: { contextIsolation: true, sandbox: true, preload: path.join(__dirname, 'overlay-preload.js') },
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setIgnoreMouseEvents(true);
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  ready = win.loadFile(path.join(__dirname, 'renderer', 'overlay.html'));
  win.on('closed', () => { win = null; });
  return ready;
}

// toast: { title, desc, icon, game, percent, theme, sound, position, kind }
async function show(toast) {
  await ensure();
  const { x, y } = position(toast.position || 'bottom-right');
  win.setBounds({ x, y, width: W, height: H });
  win.webContents.send('toast', toast);
  if (!win.isVisible()) win.showInactive();
  win.setAlwaysOnTop(true, 'screen-saver'); // re-assert above the game
  if (process.env.NOOK_OVERLAY_SHOT) { // test hook
    setTimeout(async () => {
      const img = await win.webContents.capturePage();
      require('fs').writeFileSync(process.env.NOOK_OVERLAY_SHOT, img.toPNG());
      console.log('OVERLAY_SHOT', Date.now());
    }, 1200);
  }
}

function hide() { if (win && !win.isDestroyed()) win.hide(); }
function destroy() { if (win && !win.isDestroyed()) win.destroy(); win = null; }

module.exports = { show, hide, destroy, size: { W, H } };
