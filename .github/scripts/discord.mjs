// Posts Nook news to Discord through a channel webhook.
//
//   node discord.mjs release <tag>          -> new version, with its release notes
//   node discord.mjs issue  <event.json>    -> issue opened / closed / reopened
//
// The webhook URL comes from the DISCORD_WEBHOOK environment variable (a GitHub secret).
// Without it the script does nothing, so builds never fail because Discord isn't set up.
import fs from 'node:fs';

const hook = process.env.DISCORD_WEBHOOK;
const repo = process.env.GITHUB_REPOSITORY || 'daniayden21/nook';
if (!hook) { console.log('No Discord webhook set; skipping.'); process.exit(0); }

const PURPLE = 0xa98bff, AMBER = 0xf5a524, GREEN = 0x3fe0a0, GREY = 0x8e87a6;
const cut = (s, n) => { s = String(s || '').trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; };
// Discord has no headings in embeds: turn "## Title" into bold lines, drop "(#12)" refs.
const md = (s) => String(s || '').replace(/^#{1,6}\s+(.*)$/gm, '**$1**').replace(/\r/g, '');

async function post(body) {
  const res = await fetch(hook, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'Nook', allowed_mentions: { parse: [] }, ...body }) });
  if (!res.ok) { console.error(`Discord answered ${res.status}: ${await res.text()}`); process.exit(1); }
  console.log('Posted to Discord.');
}

const [kind, arg] = process.argv.slice(2);

if (kind === 'release') {
  const tag = arg;
  const v = tag.replace(/^v/, '');
  let notes = '';
  try { notes = fs.readFileSync(`src/release-notes/${tag}.md`, 'utf8').replace(/^#{1,6}\s+Nook [\d.]+\s*\n/, ''); } catch {}
  await post({
    embeds: [{
      title: `Nook ${v} is out`,
      url: `https://github.com/${repo}/releases/tag/${tag}`,
      description: cut(md(notes) || 'A new version is ready.', 3500) + `\n\n**[Download](https://github.com/${repo}/releases/download/${tag}/Nook-Setup-${v}.exe)** · or restart Nook to update.`,
      color: PURPLE,
      timestamp: new Date().toISOString(),
    }],
  });
} else if (kind === 'issue') {
  const ev = JSON.parse(fs.readFileSync(arg, 'utf8'));
  const i = ev.issue;
  if (!i || i.pull_request) process.exit(0);
  const labels = (i.labels || []).map((l) => l.name);
  const isBug = labels.some((l) => /bug/i.test(l)) || /\bbug\b/i.test(i.title);
  const what = isBug ? 'Bug' : labels.some((l) => /enhancement|feature|idea/i.test(l)) ? 'Idea' : 'Issue';
  let title, color, description;
  if (ev.action === 'opened') {
    title = `New ${what.toLowerCase()}: #${i.number} ${i.title}`;
    color = isBug ? AMBER : PURPLE;
    // Bug reports from the template have "### Heading" sections: keep them readable but short.
    description = cut(md(i.body), 700);
  } else if (ev.action === 'closed') {
    const fixed = i.state_reason !== 'not_planned';
    title = `${fixed ? (isBug ? 'Fixed' : 'Done') : 'Closed'}: #${i.number} ${i.title}`;
    color = fixed ? GREEN : GREY;
    description = fixed ? 'The fix ships in the next update.' : 'Closed without changes.';
  } else if (ev.action === 'reopened') {
    title = `Reopened: #${i.number} ${i.title}`;
    color = AMBER;
  } else process.exit(0);
  await post({
    embeds: [{
      title: cut(title, 250), url: i.html_url, description, color,
      author: { name: i.user?.login || 'someone', icon_url: i.user?.avatar_url },
      footer: labels.length ? { text: labels.join(' · ') } : undefined,
      timestamp: new Date().toISOString(),
    }],
  });
} else {
  console.error('usage: discord.mjs release <tag> | issue <event.json>');
  process.exit(2);
}
