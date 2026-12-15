// Renders the logo SVGs (build/mark.svg, build/logo.svg) to PNGs with Electron itself:
//   build/icon.png   512x512 app icon (installer, taskbar, shortcuts)
//   docs/icon.png    256x256 site favicon / header
//   docs/logo.png    1440x400 logo with the Nook wordmark (README, site)
//   docs/logo.svg    copy of the vector logo
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');
app.disableHardwareAcceleration();

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');

let win = null;
async function render(svg, w, h, scale = 1) {
  const html = `<html><body style="margin:0;background:transparent;overflow:hidden">${svg
    .replace(/width="\d+" height="\d+"/, `width="${w * scale}" height="${h * scale}"`)}</body></html>`;
  win = win || new BrowserWindow({ width: 1600, height: 600, show: false, transparent: true, frame: false,
    useContentSize: true, webPreferences: { offscreen: true } });
  const tmp = path.join(app.getPath('temp'), `nook-icon-${Date.now()}.html`);
  fs.writeFileSync(tmp, html);
  await win.loadFile(tmp);
  fs.unlinkSync(tmp);
  await new Promise((r) => setTimeout(r, 400));
  const img = await win.webContents.capturePage({ x: 0, y: 0, width: w * scale, height: h * scale });
  return img.resize({ width: w * scale, height: h * scale, quality: 'best' });
}

app.whenReady().then(async () => {
  const mark = read('build/mark.svg');
  const logo = read('build/logo.svg');
  const icon = await render(mark, 512, 512);
  fs.writeFileSync(path.join(root, 'build/icon.png'), icon.toPNG());
  fs.writeFileSync(path.join(root, 'docs/icon.png'), icon.resize({ width: 256, height: 256, quality: 'best' }).toPNG());
  fs.writeFileSync(path.join(root, 'docs/logo.png'), (await render(logo, 720, 200, 2)).toPNG());
  fs.writeFileSync(path.join(root, 'docs/logo.svg'), logo);
  console.log('wrote build/icon.png, docs/icon.png, docs/logo.png, docs/logo.svg');
  app.quit();
});
