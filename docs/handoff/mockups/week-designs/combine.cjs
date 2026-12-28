// Exploration only (Omar, Dec 28 2026): the three Week designs in one page, week-designs.html.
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
fs.writeFileSync(path.join(DIR, 'week-designs.html'), `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Planner: three week designs</title>
<style>html,body{margin:0;height:100%;overflow:hidden}iframe{position:absolute;inset:0;width:100%;height:100%;border:0;visibility:hidden}iframe.on{visibility:visible}</style></head><body>
<iframe id="soft" title="Friendlier and Streamlined"></iframe><iframe id="joined" title="Joined"></iframe>
<script>
const LOOKS = { a: 'Friendlier', b: 'Streamlined', joined: 'Joined' }, ORDER = Object.keys(LOOKS);
const soft = document.getElementById('soft'), joined = document.getElementById('joined');
let look = 'a', before = 'a', theme = 'light';
const send = (f, m) => f.contentWindow.postMessage(m, '*'), frame = () => (look === 'joined' ? joined : soft);
function show(next, open) {
  if (next === 'joined' && look !== 'joined') before = look;
  look = next;
  send(frame(), look === 'joined' ? { open, back: LOOKS[before] } : { open, look });
  soft.classList.toggle('on', frame() === soft); joined.classList.toggle('on', frame() === joined);
  document.title = 'Planner: ' + LOOKS[look];
  frame().contentWindow.focus();
}
addEventListener('message', ({ source, data }) => {
  if (source !== soft.contentWindow && source !== joined.contentWindow) return;
  if (data.theme && data.theme !== theme) { theme = data.theme; send(soft, { theme }); send(joined, { theme }); }
  if (data.go === 's') show(ORDER[(ORDER.indexOf(look) + 1) % 3], data.open);
  if (data.go === 'j') show(look === 'joined' ? before : 'joined', data.open);
});
// a key pressed before the page inside has been clicked
addEventListener('keydown', (e) => { if (!e.metaKey && !e.ctrlKey && !e.altKey) send(frame(), { key: e.key }); });
soft.onload = () => show('a');
soft.srcdoc = ${text(soft)};
joined.srcdoc = ${text(joined)};
</script></body></html>`);
