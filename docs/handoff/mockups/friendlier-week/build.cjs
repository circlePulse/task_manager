// Exploration only (Omar, Dec 28 2026: "I love the UI right now; I'm just exploring"): a friendlier desktop Week view.
// Writes one self-contained page, friendlier-week.html. ?look=a (everything on screen) or b (streamlined), &theme=light|dark, &color=green|warm|plum|marigold|rose.
// Fonts: Nunito (SIL OFL) from @fontsource-variable/nunito, folder given as FONTS=<dir of woff2 files>.
// `FONTS=... node build.cjs`, then `node shoot.cjs` for the pictures.
const fs = require('fs'), path = require('path');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const L = require('lucide-react');
const ico = (n, size = 16, more = {}) => renderToStaticMarkup(React.createElement(L[n], { size, strokeWidth: 2.1, 'aria-hidden': true, ...more }));
const font = (f) => fs.readFileSync(path.join(process.env.FONTS, f)).toString('base64');

// ---- the made-up week (same as ../calendar-menus/base.cjs) ----
const DAYS = [['Mon', 11], ['Tue', 12], ['Wed', 13], ['Thu', 14], ['Fri', 15], ['Sat', 16], ['Sun', 17]];
const TODAY = 2, H0 = 8, H1 = 24, NOW = 11 + 20 / 60;
const FOCUS = [[[15, 17.5], [19.5, 21.5]], [[16, 18], [20, 21.5]], [[15, 17.5], [19.5, 21.5]], [[16, 18], [20, 21.5]], [[14, 16.5], [19.5, 21]], [[11.5, 13.5]], [[19, 21]]];
const TOTALS = ['4h 30m', '3h 30m', '4h 30m', '3h 30m', '4h', '2h', '2h'];
// kind: class (fixed), task (a time block), event (one-off), flex (repeating event)
const I = (kind, sp, title, s, e, time, more = {}) => ({ kind, sp, title, s, e, time, ...more });
const lec = I('class', 'uci', 'ICS 33 lecture', 10, 10 + 5 / 6, '10:00–10:50');
const wr = I('class', 'uci', 'Writing 39B', 9.5, 10 + 5 / 6, '9:30–10:50');
const lab = I('class', 'uci', 'ICS 33 lab', 14, 15 + 5 / 6, '2:00–3:50');
const ITEMS = [
  [lec, I('task', 'uci', 'Research paper', 13, 15, '1:00–3:00', { done: 1 }), I('event', 'me', 'Gym', 17.75, 18.75, '5:45–6:45')],
  [wr, I('task', 'iok', 'Grammar exercises', 11.5, 13, '11:30–1:00', { done: 1 }), lab, I('class', 'iok', 'Naḥw, Year 2', 18.25, 19.75, '6:15–7:45')],
  [I('task', 'uci', 'Read pages 40–62', 8.5, 9.75, '8:30–9:45', { done: 1 }), lec, I('task', 'uci', 'Problem set 2', 13, 14.5, '1:00–2:30'), I('event', 'me', 'Dentist', 15, 16, '3:00–4:00'),
    I('task', 'me', 'Groceries', 17, 17.75, '5:00–5:45'), I('event', 'me', 'Gym', 17.75, 18.75, '', { half: 0 }), I('flex', 'uci', 'Study group', 18.5, 19.5, '', { half: 1 })],
  [wr, I('task', 'uci', 'Lab 2 write-up', 11.5, 13, '11:30–1:00'), lab, I('class', 'iok', 'Fiqh, Year 2', 18.25, 19.75, '6:15–7:45')],
  [lec, I('flex', 'me', "Jumu'ah", 12.5, 13.5, '12:30–1:30'), I('task', 'uci', 'Project 1: tests', 14.5, 16, '2:30–4:00')],
  [I('class', 'iok', 'Ḥadīth, Year 2', 9, 11, '9:00–11:00'), I('task', 'me', 'Clean the kitchen', 13, 14, '1:00–2:00')],
  [I('event', 'me', 'Family lunch', 13, 15, '1:00–3:00')],
];
// lane, first and last column, first day's number, of, days ticked
const SPANS = [
  { t: 'Memorize lesson 6', sp: 'iok', a: 0, b: 3, n: 2, of: 5, done: 2, cut: 1 },
  { t: 'Research paper', sp: 'uci', a: 0, b: 5, n: 1, of: 6, done: 1 },
  { t: 'Midterm review', sp: 'uci', a: 2, b: 4, n: 1, of: 3, done: 0 },
];
const ANY = [[], [], [['Email lab partner', 'uci'], ['Print lecture slides', 'uci'], ['Renew library books', 'me'], ['Vocabulary cards', 'iok']], [['Order printer ink', 'me'], ['Quiz 2 corrections', 'uci']], [['Call the bike shop', 'me'], ['Outline chapter 4', 'iok']], [['Laundry', 'me']], []];
const DUE = { 2: 'Problem set 2', 4: 'Peer review form' };
// title, space, class or space name, due, details, streamlined detail on the right
const CAL = [['Problem set 2', 'uci', 'ICS 33', 'Due today, 11:59 PM', '1:00–2:30 PM · ~1h 30m', '1 PM', 1], ['Groceries', 'me', 'Personal', '', '5 PM', '5 PM']];
const TOD = [
  ['Research paper', 'uci', 'Writing 39B', 'Due Mon, 5 days', 'Day 3 of 6 · 1 done · 1 missed · ~10h', 'Due Mon', 1],
  ['Midterm review', 'uci', 'ICS 33', '', 'Day 1 of 3 · ~6h', '1 of 3'],
  ['Memorize lesson 6', 'iok', 'Naḥw, Year 2', '', 'Day 4 of 5 · 3 done · ~2h 30m', '4 of 5'],
  ['Email lab partner', 'uci', 'UCI', '', 'Anytime · ~15m', '15m'],
  ['Print lecture slides', 'uci', 'ICS 33', '', 'Anytime · ~15m', '15m'],
  ['Renew library books', 'me', 'Personal', '', 'Anytime · ~15m', '15m'],
  ['Vocabulary cards', 'iok', 'Naḥw, Year 2', '', 'Anytime · ~45m', '45m'],
];

// ---- pieces ----
const dot = (sp) => `<i class="dot ${sp}"></i>`;
const btn = (cls, html, more = '') => `<button type="button" class="${cls}" ${more}>${html}</button>`;
const pop = (id, cls, label, menu, title = '') => `<span class="pop" id="${id}">${btn(cls, label, `aria-haspopup="menu" title="${title}"`)}<div class="menu">${menu}</div></span>`;
const mi = (icon, label, r = '', on = 0) => `<button type="button" class="mi${on ? ' on' : ''}">${icon}<span>${label}</span>${r ? `<small>${r}</small>` : ''}</button>`;
const tools = `<span class="ttools">${btn('', ico('Play', 14), 'aria-label="Start timer"')}${btn('', ico('Timer', 14), 'aria-label="Start a pomodoro"')}${btn('', ico('ArrowRight', 14), 'aria-label="Tomorrow"')}${btn('', ico('Ellipsis', 14), 'aria-label="More"')}</span>`;
const ck = (sp, done) => `<span class="check ${sp}${done ? ' on' : ''}" role="checkbox" aria-checked="${!!done}">${done ? ico('Check', 12, { strokeWidth: 3.2 }) : ''}</span>`;
const rowA = ([t, sp, cls, due, det], done) => `<div class="task${done ? ' done' : ''}">${ck(sp, done)}<div class="tb"><div class="tt">${t}</div><div class="tm">${dot(sp)}<span>${cls}</span>${due ? `<span class="due">${due}</span>` : ''}</div>${det ? `<div class="tm">${det}</div>` : ''}</div>${tools}</div>`;
// Short ones share a line, as in the app.
const rowA1 = ([t, sp, cls, due, det], done) => (due || det.length > 24 ? rowA([t, sp, cls, due, det], done) : `<div class="task${done ? ' done' : ''}">${ck(sp, done)}<div class="tb"><div class="tt">${t}</div><div class="tm">${dot(sp)}<span>${cls}</span>${det ? `<span>${det}</span>` : ''}</div></div>${tools}</div>`);
const rowB = ([t, sp, cls, due, det, r, late]) => `<div class="task">${ck(sp)}<div class="tb"><div class="tl"><div class="tt">${t}</div><span class="tr${late && /^Due/.test(r) ? ' due' : ''}">${late && !/^Due/.test(r) ? `<i class="due">${ico('Flag', 12)}</i> ` : ''}${r}</span></div><div class="tmore"><div class="tm">${dot(sp)}<span>${cls}</span>${due ? `<span class="due">${due}</span>` : ''}</div><div class="tm">${det}</div>${tools}</div></div></div>`;
const grp = (t, r = '', open = 1) => `<button type="button" class="grp${open ? '' : ' shut'}">${ico('ChevronDown', 14)}<b>${t}</b><small>${r}</small></button>`;
const LEFT = [['ListChecks', 'Tasks'], ['Flag', 'Deadlines'], ['BookOpen', 'Classes'], ['CircleCheck', 'Done']];
const RIGHT = [['Timer', 'Timer'], ['Clock', 'Up next'], ['ChartColumn', 'Today'], ['Activity', 'Time log'], ['CalendarRange', 'This week']];
const bar = (list, on, foot = '') => `<nav class="bar">${list.map(([i, l], n) => btn(n === on ? 'on' : '', `<span class="bi">${ico(i, 18)}${n === on ? '<em>9</em>' : ''}</span>${l}`)).join('')}<span class="grow"></span>${foot}</nav>`;
const ring = `<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><circle cx="7" cy="7" r="5" fill="none" stroke="currentColor" stroke-opacity=".25" stroke-width="2.6"/><circle cx="7" cy="7" r="5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-dasharray="3.2 32" transform="rotate(-90 7 7)"/></svg>`;

function calendar(look, HH) {
  const b = look === 'b', y = (h) => (h - H0) * HH;
  const lanes = SPANS.map((s, i) => `<div class="span ${s.sp}${s.cut ? ' cut' : ''}" style="grid-column:${s.a + 2}/${s.b + 3};grid-row:${i + 1}" title="${s.t}: day ${s.n + TODAY - s.a} of ${s.of}">${
    b ? `<span class="s1"><span class="sn">${s.t}</span></span>`
      : Array.from({ length: s.b - s.a + 1 }, (_, k) => `<span class="s1">${k < s.done ? ico('Check', 12, { strokeWidth: 3 }) : ''}${k ? `<span class="sc">${s.n + k} of ${s.of}</span>` : `<span class="sn">${s.t}</span>${s.t.length > 13 ? '' : `<span class="sc">${s.n}/${s.of}</span>`}`}</span>`).join('')}</div>`).join('');
  const under = DAYS.map((_, d) => {
    const from = SPANS.reduce((m, s, i) => (d >= s.a && d <= s.b ? i + 1 : m), 0);
    const any = ANY[d], due = DUE[d];
    const chips = any.map(([t, sp]) => `<span class="chip ${sp}"><i class="pin"></i><span>${t}</span></span>`).join('');
    const flag = due ? `<span class="flag">${b ? ico('Flag', 12) : ''}<span>${b ? '' : 'Due: '}${due}</span></span>` : '';
    const list = !any.length ? '' : b ? `<details class="any"><summary><span class="dots">${any.map(([, sp]) => dot(sp)).join('')}</span>${any.length} anytime</summary><div>${chips}</div></details>` : `<span class="cap">Anytime · ${any.length}</span>${chips}`;
    return `<div class="under" style="grid-column:${d + 2};grid-row:${from + 1}/6">${list}${flag}</div>`;
  }).join('');
  const heads = DAYS.map(([n, num], d) => `<div class="head${d === TODAY ? ' today' : ''}" style="grid-column:${d + 2}"><span>${n}</span><b>${num}</b>${b ? `<div class="totals">Focus <b>${TOTALS[d]}</b> · Tracked <b>—</b></div>` : ''}</div>`).join('');
  const cols = DAYS.map((_, d) => `<div class="col${d === TODAY ? ' today' : ''}" style="grid-column:${d + 2}">${
    FOCUS[d].map(([s, e]) => `<i class="focus" style="top:${y(s)}px;height:${(e - s) * HH}px"></i>`).join('')}${
    ITEMS[d].map((x) => { const h = (x.e - x.s) * HH - 2; return `<div class="item ${x.kind} ${x.sp}${x.done ? ' done' : ''}${h < 24 ? ' tiny' : ''}${x.half === undefined ? '' : ` half h${x.half}`}" style="top:${y(x.s) + 1}px;height:${h}px">${x.kind === 'task' ? '<i class="pin"></i>' : ''}<div><div class="it">${x.done ? ico('Check', 12, { strokeWidth: 3 }) : ''}<span>${x.title}</span></div>${x.time && h >= (b ? 40 : 33) ? `<div class="im">${x.time}</div>` : ''}</div></div>`; }).join('')}${
    d === TODAY ? `<i class="now" style="top:${y(NOW)}px"></i>${b ? '' : `<span class="flagline" style="top:${y(23.98)}px">${ico('Flag', 11)} 11:59 Problem set 2</span>`}` : ''}</div>`).join('');
  const hours = Array.from({ length: H1 - H0 + 1 }, (_, i) => { const h = H0 + i; return `<span style="top:${i * HH}px">${h % 12 || 12} ${h < 12 || h === 24 ? 'AM' : 'PM'}</span>`; }).join('');
  const zoom = `<div class="zoom">${btn('', ico('Minus', 13), 'aria-label="Zoom out"')}${btn('fit', 'Fit')}${btn('', ico('Plus', 13), 'aria-label="Zoom in"')}</div>`;
  const needs = [['Peer review form', 'Fri 15'], ['Scholarship form', 'Thu 21']].map(([t, d]) => `<span class="need">${dot('uci')}${t}<span class="due">${d}</span></span>`).join('');
  return `<section class="sheet">
    <div class="grid heads">${b ? '' : `<div class="zc">${zoom}</div>`}${heads}</div>
    <div class="grid strip">${lanes}${under}</div>
    <div class="grid body" style="height:${(H1 - H0) * HH + 16}px;--hh:${HH}px"><div class="hours">${hours}${b ? zoom : ''}</div>${cols}</div>
    ${b ? `<details class="tray-b"><summary>${ico('CalendarPlus', 15)} 2 need a day</summary><div>${needs}</div></details>`
      : `<div class="grid foot">${DAYS.map((_, d) => `<div style="grid-column:${d + 2}">Focus <b>${TOTALS[d]}</b><br>Tracked <b>—</b></div>`).join('')}</div>
    <div class="tray"><b>Needs a day</b><span class="muted">drag onto a day or a time</span>${needs}</div>`}
  </section>`;
}

const logo = `<span class="logo">${ico('Calendar', 17, { strokeWidth: 2.3 })}</span>`;
const seg = `<div class="seg">${['Day', 'Week', 'Month', 'Year'].map((v) => btn(v === 'Week' ? 'on' : '', v)).join('')}</div>`;
const add = (k) => `<div class="add">${ico('Plus', 17)}<span>Add a task…</span>${k ? '<kbd>N</kbd>' : ''}</div>`;
const A = `<div class="app a">
  <header class="top">${logo}<b class="name">Planner</b>${btn('quiet', `All spaces ${ico('ChevronDown', 14)}`)}<h1>${btn('date', 'Jan 11 – 17')}</h1>
    <div class="nav">${btn('', ico('ChevronLeft', 17), 'aria-label="Previous week"')}${btn('td', 'Today')}${btn('', ico('ChevronRight', 17), 'aria-label="Next week"')}</div>
    <span class="grow"></span><div class="search">${ico('Search', 15)}<span>Search…</span><kbd>⌘K</kbd></div>${seg}${btn('pill', `${ico('Repeat', 15)} My week`)}</header>
  ${bar(LEFT, 0, btn('', `<span class="bi">${ico('CircleQuestionMark', 18)}</span>Help`) + btn('', `<span class="bi">${ico('Settings', 18)}</span>Settings`))}
  <aside class="panel"><div class="ph"><h2>Tasks</h2><span class="left">${ring} 9 left</span></div>
    <div class="filters">${btn('on', 'All')}${btn('', dot('uci') + 'UCI')}${btn('', dot('iok') + 'Institute')}${btn('', dot('me') + 'Personal')}</div>${add(1)}
    <div class="list">${grp('On the calendar', 'by time')}${CAL.map((t) => rowA1(t)).join('')}${grp('Today')}${TOD.map((t) => rowA1(t)).join('')}${grp('Done', 'today')}${rowA1(['Read pages 40–62', 'uci', 'Writing 39B', '', ''], 1)}</div></aside>
  ${calendar('a', 24.6)}
  ${bar(RIGHT, -1)}
</div>`;
const B = `<div class="app b">
  <header class="top">${pop('m-logo', 'logo-btn', logo, mi(ico('Repeat'), 'My week', 'R') + mi(ico('CircleQuestionMark'), 'Help', '?') + mi(ico('Settings'), 'Settings', '⌘,'), 'My week, Help and Settings')}<h1>${btn('date', 'January 11 – 17')}</h1>
    <div class="nav">${btn('', ico('ChevronLeft', 18), 'aria-label="Previous week"')}${btn('', ico('ChevronRight', 18), 'aria-label="Next week"')}</div>
    <span class="grow"></span>${btn('round', ico('Search', 17), 'aria-label="Search" title="Search (⌘K)"')}
    ${pop('m-view', 'pill', `Week ${ico('ChevronDown', 14)}`, mi('', 'Day', '1') + mi('', 'Week', '2', 1) + mi('', 'Month', '3') + mi('', 'Year', '4'), 'Day, Week, Month or Year')}
    ${pop('m-now', 'pill', `${ico('Timer', 16)} Timer`, RIGHT.map(([i, l]) => mi(ico(i), l === 'Today' ? 'Today so far' : l)).join(''), 'Timer, Up next, Today so far, Time log and This week')}</header>
  <aside class="panel"><div class="ph">${pop('m-panel', 'ptitle', `Tasks ${ico('ChevronDown', 16)}`, LEFT.map(([i, l], n) => mi(ico(i), l, n ? '' : '9', !n)).join(''), 'Tasks, Deadlines, Classes or Done')}<span class="left">9 left</span><span class="grow"></span>
    ${pop('m-space', 'round sm', ico('ListFilter', 16), mi('', 'All spaces', '', 1) + mi(dot('uci'), 'UCI') + mi(dot('iok'), 'Institute') + mi(dot('me'), 'Personal'), 'Choose which space to show')}</div>${add(0)}
    <div class="list">${grp('On the calendar')}${CAL.map(rowB).join('')}${grp('Today')}${TOD.map(rowB).join('')}<div class="folds">${grp('Done', '1', 0)}${grp('Coming up', '8', 0)}${grp('Inbox', '2', 0)}</div></div></aside>
  ${calendar('b', 36.2)}
</div>`;

const css = fs.readFileSync(path.join(__dirname, 'friendlier-week.css'), 'utf8');
const uni = { latin: 'U+0000-00FF,U+0131,U+0152-0153,U+2000-206F,U+20AC,U+2122,U+2212', 'latin-ext': 'U+0100-02BA,U+1E00-1E9F', vietnamese: 'U+0102-0103,U+0300-0301,U+0323,U+1EA0-1EF9' };
fs.writeFileSync(path.join(process.env.OUT || __dirname, 'friendlier-week.html'), `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Planner: a friendlier week</title><style>
${Object.entries(uni).map(([k, r]) => `@font-face{font-family:Nunito;font-weight:200 1000;src:url(data:font/woff2;base64,${font(`nunito-${k}-wght-normal.woff2`)}) format('woff2');unicode-range:${r}}`).join('\n')}
${css}</style></head><body>${A}${B}
<dialog id="keys" aria-labelledby="keys-h"><h2 id="keys-h">Mockup keys</h2><dl>
${[['C', 'Next color', 'color'], ['L', 'Light or dark', 'theme'], ['S', 'Friendlier or streamlined', 'look'], ['?', 'Show or hide this list', ''], ['Esc', 'Close', '']].map(([k, t, v]) => `<div><dt><kbd>${k}</kbd></dt><dd>${t}${v ? `<small data-now="${v}"></small>` : ''}</dd></div>`).join('')}
</dl></dialog>
<script>
const q = new URLSearchParams(location.search), r = document.documentElement;
r.dataset.look = q.get('look') || 'a'; r.dataset.theme = q.get('theme') || 'light';
const COLORS = ['green', 'warm', 'plum', 'marigold', 'rose']; r.dataset.color = q.get('color') || 'green';
document.addEventListener('click', (e) => {
  const p = e.target.closest('.pop'), inMenu = e.target.closest('.menu');
  document.querySelectorAll('.pop.open').forEach((x) => { if (x !== p || inMenu) x.classList.remove('open'); });
  if (p && !inMenu) p.classList.toggle('open');
});
// c: next color. l: light or dark. s: everything on screen or streamlined. ?: the list of keys (Help opens it too).
const keys = document.getElementById('keys');
const NAMES = { a: 'Friendlier', b: 'Streamlined', light: 'Light', dark: 'Dark', green: 'A. Green', warm: 'B. Green, warm', plum: 'C. Plum', marigold: 'D. Marigold', rose: 'E. Rose' };
const showNow = () => keys.querySelectorAll('[data-now]').forEach((x) => { x.textContent = NAMES[r.dataset[x.dataset.now]]; });
const toggleKeys = () => { showNow(); if (keys.open) keys.close(); else keys.showModal(); };
document.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k === '?') { e.preventDefault(); toggleKeys(); }
  else if (k === 'l') r.dataset.theme = r.dataset.theme === 'dark' ? 'light' : 'dark';
  else if (k === 'c') r.dataset.color = COLORS[(COLORS.indexOf(r.dataset.color) + 1) % COLORS.length];
  else if (k === 's') r.dataset.look = r.dataset.look === 'b' ? 'a' : 'b';
  showNow();
});
document.addEventListener('click', (e) => {
  if (e.target === keys) keys.close();
  else if (['Help', 'Help?'].includes(e.target.closest('button')?.textContent.trim())) toggleKeys();
});
</script></body></html>`);
