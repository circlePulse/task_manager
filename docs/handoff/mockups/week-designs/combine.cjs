// Exploration only (Omar, Dec 28 2026): the three Week designs in one page.
// Writes week-designs.html (one file) and week-designs/ (index.html, soft.html, joined.html: the same page, for publishing as an artifact).
// 1. FONTS=<nunito files> OUT=<dir> node ../friendlier-week/build.cjs  2. FONTS=<winky-sans files> OUT=<dir> node ../new-look-week/build.cjs  3. OUT=<dir> node combine.cjs
// Each page keeps its own styles and keys inside a frame. This page only decides which one shows, and keeps light or dark the same in both.
const fs = require('fs'), path = require('path');
const DIR = process.env.OUT || __dirname, read = (f) => fs.readFileSync(path.join(DIR, f), 'utf8');
const swap = (s, a, b) => { if (s.split(a).length !== 2) throw new Error(`expected once: ${a}`); return s.replace(a, () => b); };

// Runs inside each page: S and J are answered by the outer page, everything else by the page itself.
const inner = `<script>{
const root = document.documentElement, list = document.getElementById('keys'), say = (m) => parent.postMessage(m, '*');
addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (e.metaKey || e.ctrlKey || e.altKey || (k !== 's' && k !== 'j')) return;
  e.stopImmediatePropagation();
  const open = list.open; list.close(); say({ go: k, open });
}, true);
new MutationObserver(() => say({ theme: root.dataset.theme })).observe(root, { attributeFilter: ['data-theme'] });
addEventListener('message', ({ source, data }) => {
  if (source !== parent) return;
  if (data.key) document.dispatchEvent(new KeyboardEvent('keydown', { key: data.key, bubbles: true, cancelable: true }));
  if (data.theme && data.theme !== root.dataset.theme) root.dataset.theme = data.theme;
  if (data.look) root.dataset.look = data.look;
  if (data.back) document.getElementById('back').textContent = data.back;
  if (typeof showNow === 'function') showNow();
  if (data.open && !list.open) list.showModal();
});
}</script></body>`;

let soft = swap(read('friendlier-week.html'), '</body>', inner);
soft = swap(soft, '<dd>Friendlier or streamlined<small', '<dd>Next of the three designs<small');
soft = swap(soft, '<div><dt><kbd>S</kbd></dt>', '<div><dt><kbd>J</kbd></dt><dd>Joined, the new design</dd></div><div><dt><kbd>S</kbd></dt>');
let joined = swap(read('new-look-week.html'), '</body>', inner);
joined = swap(joined, '<p><b>?</b>', '<p><b>J</b><span>Back to <span id="back">Friendlier</span></span></p><p><b>S</b>Next of the three designs</p><p><b>?</b>');

const text = (s) => JSON.stringify(s).replace(/</g, '\\u003c');
const page = (load) => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Planner week designs</title>
<meta name="claude:search" content="Three mockups of a planner's desktop week view in one page: Friendlier, Streamlined and Joined. Press J or S to change design, L for light or dark, C for color, ? for all keys. On a touch screen, a bar at the bottom does the same. Sample data only: a calendar, a task list and deadlines.">
<meta name="viewport" content="width=device-width">
<style>
*{box-sizing:border-box}html,body{margin:0;height:100%;overflow:hidden}body{display:flex;flex-direction:column;background:#f7e2e0}body.dark{background:#1f1428}
#view{flex:1;min-height:0;overflow:auto}#size{position:relative;overflow:hidden}
iframe{position:absolute;left:0;top:0;border:0;visibility:hidden;transform-origin:0 0}iframe.on{visibility:visible}
nav{display:none;flex:none;justify-content:center;padding:4px;background:#fff;color:#2c1636}.dark nav{background:#2c2036;color:#fbeadd}
nav button{flex:0 1 auto;min-height:44px;padding:0 9px;border:0;border-radius:10px;background:none;color:inherit;font:600 14px system-ui,sans-serif}nav .on{background:#2c1636;color:#fff}.dark nav .on{background:#fbeadd;color:#2c1636}nav button:disabled{opacity:.35}
@media(pointer:coarse){nav{display:flex}}
</style></head><body>
<div id="view"><div id="size"><iframe id="soft" title="Friendlier and Streamlined"></iframe><iframe id="joined" title="Joined"></iframe></div></div>
<nav aria-label="Designs"><button data-look="a">Friendlier</button><button data-look="b">Streamlined</button><button data-look="joined">Joined</button><button data-key="l">Dark</button><button data-key="c">Color</button></nav>
<script>
const LOOKS = { a: 'Friendlier', b: 'Streamlined', joined: 'Joined' }, ORDER = Object.keys(LOOKS);
const $ = (id) => document.getElementById(id), soft = $('soft'), joined = $('joined'), view = $('view');
let look = 'a', before = 'a', theme = 'light';
const send = (f, m) => f.contentWindow.postMessage(m, '*'), frame = () => (look === 'joined' ? joined : soft);
function paint() {
  document.body.classList.toggle('dark', theme === 'dark');
  document.querySelectorAll('nav [data-look]').forEach((b) => b.classList.toggle('on', b.dataset.look === look));
  document.querySelector('[data-key=l]').textContent = theme === 'dark' ? 'Light' : 'Dark';
  document.querySelector('[data-key=c]').disabled = look === 'joined';
}
function show(next, open) {
  if (next === 'joined' && look !== 'joined') before = look;
  look = next;
  send(frame(), look === 'joined' ? { open, back: LOOKS[before] } : { open, look });
  soft.classList.toggle('on', frame() === soft); joined.classList.toggle('on', frame() === joined);
  document.title = 'Planner: ' + LOOKS[look];
  paint(); frame().contentWindow.focus();
}
// These are desktop screens. In a smaller window they keep their 1440 by 900 shape, fill the window and scroll.
function fit() {
  const W = view.clientWidth, H = view.clientHeight, small = W < 1240, k = small ? Math.max(W / 1440, H / 900) : 1, w = small ? 1440 : W, h = small ? 900 : H;
  $('size').style.cssText = 'width:' + w * k + 'px;height:' + h * k + 'px';
  for (const f of [soft, joined]) f.style.cssText = 'width:' + w + 'px;height:' + h + 'px;transform:' + (small ? 'scale(' + k + ')' : 'none');
}
addEventListener('message', ({ source, data }) => {
  if (source !== soft.contentWindow && source !== joined.contentWindow) return;
  if (data.theme && data.theme !== theme) { theme = data.theme; send(soft, { theme }); send(joined, { theme }); paint(); }
  if (data.go === 's') show(ORDER[(ORDER.indexOf(look) + 1) % 3], data.open);
  if (data.go === 'j') show(look === 'joined' ? before : 'joined', data.open);
});
// a key pressed before the page inside has been clicked
addEventListener('keydown', (e) => { if (!e.metaKey && !e.ctrlKey && !e.altKey && e.target === document.body) send(frame(), { key: e.key }); });
document.querySelector('nav').addEventListener('click', ({ target: { dataset: d } }) => { if (d.look) show(d.look); else if (d.key) send(frame(), { key: d.key }); });
addEventListener('resize', fit); fit(); paint();
soft.onload = () => { send(soft, { theme }); if (look !== 'joined') show(look); };
joined.onload = () => { send(joined, { theme }); if (look === 'joined') show(look); };
${load}
</script></body></html>`;
fs.writeFileSync(path.join(DIR, 'week-designs.html'), page(`soft.srcdoc = ${text(soft)};\njoined.srcdoc = ${text(joined)};`));
fs.mkdirSync(path.join(DIR, 'week-designs'), { recursive: true });
for (const [f, html] of [['index', page("soft.src = 'soft.html';\njoined.src = 'joined.html';")], ['soft', soft], ['joined', joined]]) fs.writeFileSync(path.join(DIR, 'week-designs', `${f}.html`), html);
