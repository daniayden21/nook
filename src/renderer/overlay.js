// Shows unlock toasts one at a time, each for a few seconds, with a soft chime.
const THEMES = {
  midnight: ['rgba(16,20,27,.94)', '#eef1f6', '#9aa3b5', '#6c95ff'],
  graphite: ['rgba(22,22,22,.95)', '#ededed', '#9a9a9a', '#3ddc97'],
  abyss: ['rgba(7,12,14,.95)', '#d5e5e8', '#7a9499', '#3fcfc6'],
  ember: ['rgba(24,17,15,.95)', '#f3e8e3', '#a9958d', '#ff7a45'],
  paper: ['rgba(255,255,255,.97)', '#1c1b19', '#6c675e', '#2f6fed'],
};
const queue = [];
let busy = false;

function esc(s) { return String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

function chime() {
  try {
    const ctx = new AudioContext();
    const now = ctx.currentTime;
    [[784, 0], [1175, 0.09]].forEach(([f, t]) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0, now + t);
      g.gain.linearRampToValueAtTime(0.12, now + t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + t + 0.6);
      o.connect(g).connect(ctx.destination); o.start(now + t); o.stop(now + t + 0.65);
    });
    setTimeout(() => ctx.close(), 1000);
  } catch {}
}

async function next() {
  if (busy || !queue.length) { if (!queue.length) window.overlay.done(); return; }
  busy = true;
  const t = queue.shift();
  const [bg, text, muted, accent] = THEMES[t.theme] || THEMES.midnight;
  const rare = t.percent != null && t.percent < 10;
  const el = document.createElement('div');
  el.className = 'toast' + (rare ? ' rare' : '');
  el.style.cssText = `--bg:${bg};--text:${text};--muted:${muted};${rare ? '' : `--accent:${accent};`}`;
  const label = t.kind === 'test' ? 'Pop-up preview' : rare ? `Rare achievement · ${t.percent}%` : 'Achievement unlocked';
  el.innerHTML = `
    ${t.icon ? `<img class="icon" src="${esc(t.icon)}" alt="">` : '<div class="icon blank">★</div>'}
    <div class="text">
      <div class="label">${esc(label)}</div>
      <div class="title">${esc(t.title)}</div>
      <div class="desc">${esc(t.desc || t.game || '')}</div>
    </div>
    <div class="shine"></div>`;
  document.body.append(el);
  if (t.sound !== false) chime();
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('in')));
  await new Promise((r) => setTimeout(r, t.duration || 5200));
  el.classList.add('out');
  await new Promise((r) => setTimeout(r, 400));
  el.remove();
  busy = false;
  next();
}

window.overlay.onToast((t) => { queue.push(t); next(); });
