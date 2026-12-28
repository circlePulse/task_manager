// Draws the calendar menu mockups (right-click on classes and events, hover and right-click on the
// strip above the calendar, dragging a multi-day bar down) over the real app, to PNG.
// `node docs/handoff/mockups/calendar-menus/draw.cjs`; OUT=<folder>, ONLY=1,2,3,4 for some of them.
const { chromium, openApp } = require('./base.cjs');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const L = require('lucide-react');
const OUT = process.env.OUT ?? __dirname;
const only = (n) => !process.env.ONLY || process.env.ONLY.split(',').includes(String(n));

const ico = (name, size = 13, more = {}) => renderToStaticMarkup(React.createElement(L[name], { size, strokeWidth: 2.25, ...more }));
const UCI = '#2f6fd6', IOK = '#13897c', ME = '#6b7470';

// ---- pieces, in the app's own classes ----
const row = (icon, text, { small, kbd, danger, more, on } = {}) =>
  `<button type="button" class="${danger ? 'danger' : ''}${on ? ' mk-on' : ''}">${ico(icon)} ${text}${small || more ? `<small>${small ?? ''}${more ? ' ›' : ''}</small>` : ''}${kbd ? `<kbd>${kbd}</kbd>` : ''}</button>`;
const sep = '<i class="mk-sep"></i>';
const START = `<button class="btn small primary">${ico('Play', 13, { fill: 'currentColor' })} Start</button><button class="btn small icon-only">${ico('Timer', 14)}</button>`;
const DONE = (t = 'Done') => `<button class="btn small">${ico('Check')} ${t}</button>`;
const card = ({ dot, title, lines, acts, list, keys }) => `
  <div class="bcard mk-card">
    <div class="bcard-h"><i class="dot" style="background:${dot}"></i><b>${title}</b></div>
    ${lines.map((l) => `<div class="bcard-m">${l}</div>`).join('')}
    ${acts ? `<div class="bcard-acts">${acts}</div>` : ''}
    <div class="bcard-list">${list.join('')}</div>
    ${keys ? `<p class="bcard-keys">${keys}</p>` : ''}
  </div>`;
const plain = (list) => `<div class="bcard mk-card mk-plain"><div class="bcard-list">${list.join('')}</div></div>`;
const cBlue = '#6ea8ff', cTeal = '#5bdcc4', cGrey = '#a3aca8';

const CLASS = {
  A: card({
    dot: cBlue, title: 'ICS 33 lab',
    lines: ['ICS 33 · Thu 2:00–3:50 PM', 'Every Tue, Thu · until Mar 19'], acts: START,
    list: [row('SkipForward', 'Skip this meeting', { small: 'just Thu 14' }), row('Clock', 'Change this time…', { small: 'just Thu 14' }), row('Plus', 'Add a task for ICS 33…'),
      row('Bell', 'Reminder', { small: '10 min before', more: true }), row('Pencil', 'Edit class…', { small: 'times, place' })],
    keys: 'While hovering: <kbd>S</kbd> start · <kbd>P</kbd> pomodoro',
  }),
  B: plain([row('Play', 'Start timer', { kbd: 'S' }), row('Timer', 'Start a pomodoro', { kbd: 'P' }), sep, row('SkipForward', 'Skip Thu 14'), row('Clock', 'Change this time…'), sep,
    row('Plus', 'Add a task…'), row('Bell', 'Reminder', { more: true }), row('Pencil', 'Edit class…')]),
};
const REPEAT = {
  A: card({
    dot: cBlue, title: 'Study group', lines: ['UCI · 6:30–7:30 PM · Library, room 3', 'Every Wed'],
    list: [row('SkipForward', 'Skip this one', { small: 'just Wed 13' }), row('Clock', 'Change this time…', { small: 'just Wed 13' }), row('Bell', 'Reminder', { small: '15 min before', more: true }),
      row('SquareCheckBig', 'Make it a task'), row('Pencil', 'Edit event…', { small: 'every Wed' }), row('Trash2', 'Delete all…', { danger: true, small: 'asks first' })],
  }),
  B: plain([row('SkipForward', 'Skip Wed 13'), row('Clock', 'Change this time…'), sep, row('Bell', 'Reminder', { more: true }), row('SquareCheckBig', 'Make it a task'), row('Pencil', 'Edit event…'), sep, row('Trash2', 'Delete all…', { danger: true })]),
};
const ONEOFF = {
  A: card({
    dot: cGrey, title: 'Dentist', lines: ['Personal · 3:00–4:00 PM · Suite 210', 'Does not repeat'],
    list: [row('ArrowRight', 'Move to tomorrow, same time'), row('Copy', 'Duplicate', { small: 'right after it' }), row('Bell', 'Reminder', { small: '1h before', more: true }),
      row('SquareCheckBig', 'Make it a task'), row('Pencil', 'Edit event…'), row('Trash2', 'Delete', { danger: true, kbd: '⌫' })],
  }),
  B: plain([row('ArrowRight', 'Move to tomorrow'), row('Copy', 'Duplicate'), sep, row('Bell', 'Reminder', { more: true }), row('SquareCheckBig', 'Make it a task'), row('Pencil', 'Edit event…'), sep, row('Trash2', 'Delete', { danger: true, kbd: '⌫' })]),
};
const due = (t) => `<span class="due">${t}</span>`;
const BAR = card({
  dot: cBlue, title: 'Research paper', lines: ['Writing 39B · Mon 11 – Sat 16 · Day 3 of 6', `Tracked 2h · 8h left · ${due('Due Mon')}`],
  acts: START + DONE('Done for today'),
  list: [row('CalendarDays', 'Block time today', { small: '7:30–9:30 PM' }), row('CalendarRange', 'Block each day left…', { small: '4 days, 2h each' }), sep, row('Check', 'Finish task'),
    row('ArrowRight', 'Push back a day'), row('CalendarRange', 'Change its days…', { small: 'Mon–Sat' }), row('ArrowUpRight', 'Open task'), row('Trash2', 'Delete task', { danger: true, kbd: '⌫' })],
});
const CHIP = card({
  dot: cTeal, title: 'Vocabulary cards', lines: ['Naḥw, Year 2 · Today · 45m', 'Nothing tracked yet'], acts: START + DONE(),
  list: [row('CalendarDays', 'Block time today', { small: '4:00–4:45 PM' }), sep, row('ArrowRight', 'Move to tomorrow'), row('CalendarRange', 'Pick a day…'), row('Inbox', 'Remove its day', { small: 'to Inbox' }),
    row('ArrowUpRight', 'Open task'), row('Trash2', 'Delete task', { danger: true, kbd: '⌫' })],
});
const DUE = card({
  dot: cBlue, title: 'Peer review form', lines: ['Writing 39B · No day yet', due('Due Fri')], acts: START + DONE(),
  list: [row('CalendarDays', 'Block time today', { small: '4:00–5:00 PM' }), sep, row('CalendarRange', 'Do today'), row('CalendarRange', 'Pick a day to do it…'), row('Flag', 'Change due date…', { small: 'Fri 15' }),
    row('ArrowUpRight', 'Open task'), row('Trash2', 'Delete task', { danger: true, kbd: '⌫' })],
});

const CSS = `
  .mk-card { z-index: 90; } .mk-card { width: 270px; } .mk-card button { white-space: nowrap; } .mk-card svg { flex: none; } .mk-card .bcard-list { gap: 0; }
  .mk-sep { display:block; height:1px; background:var(--line); margin:4px 0; }
  .mk-plain { width: 208px; padding: 5px; } .mk-plain .bcard-list { border: 0; padding: 0; } .mk-plain .bcard-list button { padding: 5px 7px; }
  .mk-on { background: var(--raised) !important; }
  .mk-cur { position: fixed; z-index: 99; width: 20px; height: 24px; filter: drop-shadow(0 1px 2px rgba(0,0,0,.6)); }
  .mk-tools { position: fixed; z-index: 80; display: inline-flex; align-items: center; gap: 0; }
  .mk-tools button, .mk-open button { display: inline-grid; place-items: center; border: 0; background: none; color: var(--ink); padding: 0; width: 24px; height: 20px; border-radius: 4px; }
  .mk-tools .go, .mk-open .go { color: var(--accent-ink); } .mk-tools .hot, .mk-open .hot { background: rgba(255,255,255,.13); }
  .mk-open { position: fixed; z-index: 80; display: inline-flex; align-items: center; gap: 6px; border-radius: 5px; padding: 0 4px 0 10px; font: 500 12px var(--font); white-space: nowrap; box-shadow: 0 6px 18px rgba(0,0,0,.55); border: 1px solid var(--line-strong); }
  .mk-open small { font: 11px var(--mono); color: var(--muted); } .mk-open .t { display: inline-flex; margin-left: 4px; }
  .mk-tip { position: fixed; z-index: 95; background: var(--ink); color: var(--bg); font: 500 11px var(--font); padding: 3px 7px; border-radius: 5px; white-space: nowrap; }
  .mk-ring { outline: 1.5px solid var(--accent); outline-offset: 1px; }
  .mk-drag { position: fixed; z-index: 98; opacity: .92; border-radius: 4px; border-left: 3px solid ${cBlue}; background: #22314d; color: #dbe7ff; font: 500 11.5px var(--font); padding: 3px 10px; white-space: nowrap; box-shadow: 0 8px 20px rgba(0,0,0,.5); }
  .mk-toast { position: fixed; z-index: 97; background: var(--bg); color: var(--ink); overflow: hidden; border: 1px solid var(--line-strong); border-radius: 8px; padding: 8px 8px 8px 14px; font-size: 13.5px; display: flex; gap: 10px; align-items: center; box-shadow: var(--shadow-window); white-space: nowrap; transform: translateX(-50%); }
  .mk-toast small { display: block; color: var(--muted); font-size: 12.5px; } .mk-toast button { background: none; border: 0; color: var(--accent-ink); font-weight: 500; font-size: 13.5px; padding: 4px 8px; }
  .mk-toast button.main { border: 1px solid var(--accent-border); border-radius: 6px; } .mk-toast i { position: absolute; left: 0; bottom: 0; height: 3px; width: 82%; background: var(--accent); }
  .item.ghost.mk-shift { border-color: #e3b341; background: color-mix(in srgb, #e3b341 9%, var(--card)); } .item.ghost.mk-shift small { color: #e3b341; }
  .item.ghost b, .item.ghost small { display: block; white-space: nowrap; }`;
const CURSOR = '<svg viewBox="0 0 20 24" width="20" height="24"><path d="M3 2v17l4.6-4.3 2.9 6.6 2.9-1.3-2.9-6.4H17z" fill="#111" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>';

const put = (p, html, x, y) => p.evaluate(([h, l, t]) => {
  const d = document.createElement('div'); d.innerHTML = h.trim(); const e = d.firstElementChild; e.classList.add('mk'); e.style.left = `${l}px`; e.style.top = `${t}px`; document.body.append(e);
  const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height };
}, [html, x, y]);
const cursor = (p, x, y) => put(p, `<span class="mk-cur">${CURSOR}</span>`, x - 3, y - 2);
const clear = (p) => p.evaluate(() => { document.querySelectorAll('.mk').forEach((e) => e.remove()); document.querySelectorAll('.mk-ring').forEach((e) => e.classList.remove('mk-ring')); document.querySelectorAll('[data-mk-hide]').forEach((e) => { e.style.visibility = ''; }); });
const shot = async (p, x, y, width, height) => (await p.screenshot({ clip: { x, y, width, height } })).toString('base64');

async function sheet(browser, name, width, html) {
  const p = await (await browser.newContext({ viewport: { width, height: 400 }, deviceScaleFactor: 2 })).newPage();
  await p.setContent(`<style>
    body { margin: 0; background: #0b0b0b; color: #ededed; font: 14px/1.45 Inter, system-ui, sans-serif; padding: 28px 30px 32px; }
    h1 { font-size: 21px; margin: 0 0 4px; } .lead { color: #a1a1a1; margin: 0 0 20px; }
    h2 { font-size: 16px; margin: 0 0 3px; display: flex; gap: 9px; align-items: center; } h2 i { font: 700 13px Inter, sans-serif; background: #3ecf8e; color: #06281a; border-radius: 5px; padding: 1px 8px; }
    h2 em { font: 500 12px Inter, sans-serif; color: #3ecf8e; border: 1px solid rgba(62,207,142,.4); border-radius: 99px; padding: 0 8px; }
    section { margin-bottom: 26px; } section:last-child { margin: 0; } section > p { color: #a1a1a1; margin: 0 0 10px; }
    .g { display: flex; gap: 14px; align-items: flex-start; } figure { margin: 0; } figure img { display: block; border: 1px solid #2e2e2e; border-radius: 9px; }
    figcaption { color: #c9c9c9; font-size: 13px; margin: 0 0 6px; }
  </style>${html}`);
  await p.waitForTimeout(100);
  await p.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
  await p.context().close();
  console.log(name);
}
const fig = (cap, b64, w) => `<figure><figcaption>${cap}</figcaption><img src="data:image/png;base64,${b64}" width="${w}"></figure>`;

/** Week view with the side panels closed, so all seven days show. */
async function week(browser) {
  const p = await openApp(browser, 'Week', { width: 1500, height: 960 });
  for (const n of ['Tasks', 'Timer', 'Today so far', 'Stats']) { const b = p.locator(`.pbar button[aria-label="${n}"][aria-pressed="true"]`); if (await b.count()) await b.click(); }
  await p.mouse.move(5, 955); await p.waitForTimeout(400); await p.addStyleTag({ content: CSS });
  return p;
}
const boxOf = async (loc) => { const r = await loc.boundingBox(); return { x: r.x, y: r.y, w: r.width, h: r.height }; };
const item = (p, day, t) => p.locator(`.col[data-date="2027-01-${day}"] .item`, { hasText: t }).first();
const ring = (loc) => loc.evaluate((e) => e.classList.add('mk-ring'));

async function one(browser) {
  const p = await week(browser);
  const crops = { A: [], B: [] };
  for (const o of ['A', 'B']) for (const [day, t, m] of [[14, 'ICS 33 lab', CLASS], [13, 'Study group', REPEAT], [13, 'Dentist', ONEOFF]]) {
    const el = item(p, day, t), r = await boxOf(el);
    await ring(el);
    const cx = r.x + r.w * 0.55, cy = r.y + r.h / 2;
    const h = await put(p, m[o], 0, 0).then(async (q) => { await clear(p); await ring(el); return q.h; });
    const top = Math.min(cy + 4, 940 - h);
    await put(p, m[o], cx + 12, top); await cursor(p, cx, cy);
    crops[o].push(await shot(p, r.x - 60, Math.min(top - 60, r.y - 30), 460, o === 'A' ? 392 : 330));
    await clear(p);
  }
  const caps = ['A class', 'An event that repeats', 'A one-off event'];
  await sheet(browser, '1-class-and-event-menu', 1470, `<h1>1. Right-click a class or an event</h1><p class="lead">Left click still opens the details window, as now.</p>
    <section><h2><i>A</i> A card, like the one time blocks have <em>recommended</em></h2><p>Says what it is first, then the actions, with what each one touches in grey.</p><div class="g">${crops.A.map((c, i) => fig(caps[i], c, 460)).join('')}</div></section>
    <section><h2><i>B</i> A plain, short menu</h2><p>Smaller and quicker to scan, but it doesn’t match the card on time blocks.</p><div class="g">${crops.B.map((c, i) => fig(caps[i], c, 460)).join('')}</div></section>`);
  await p.context().close();
}

const I = { play: ico('Play', 13, { fill: 'currentColor' }), pomo: ico('Timer', 14), check: ico('Check', 14), next: ico('ArrowRight', 14) };
const tools = (hot, wk) => `<button class="go">${I.play}</button>${wk ? '' : `<button class="go">${I.pomo}</button>`}<button class="${hot === 'check' ? 'hot' : ''}">${I.check}</button><button>${I.next}</button><button>⋯</button>`;
const float = `<div class="btools-bar mk-float" style="position:fixed;z-index:80">${['play', 'pomo', 'check', 'next'].map((k) => `<button class="${k === 'play' || k === 'pomo' ? 'go' : k === 'check' ? 'hot' : ''}"${k === 'check' ? ' style="background:var(--raised)"' : ''}>${I[k]}</button>`).join('')}<span class="sep"></span><button>⋯</button></div>`;

async function two(browser) {
  const w = await week(browser);
  const d = await openApp(browser, 'Day', { width: 1440, height: 900 });
  await d.addStyleTag({ content: CSS }); await d.mouse.move(5, 895);
  const out = { A: [], B: [] };
  const open = (html, bg, more = '') => `<div class="mk-open" style="background:${bg};${more}">${html}</div>`;
  const bar = await boxOf(d.locator('.dh-span', { hasText: 'Research' })), chip = await boxOf(d.locator('.dh-chip', { hasText: 'Email' }));
  const day = () => shot(d, 412, 52, 706, 214);
  const wb = await boxOf(w.locator('.week-head').nth(3).locator('.span-chip', { hasText: '3/6' })), wc = await boxOf(w.locator('.day-chip', { hasText: 'Renew' }));
  const wk = () => shot(w, wb.x - 170, 52, 560, 300);
  const over = async (p) => { const h = await boxOf(p.locator('.mk .hot')); await cursor(p, h.x + h.w * 0.6, h.y + h.h * 0.6); };
  // A: the item opens out in place
  await put(d, `<div class="mk-tools">${tools('check')}</div>`, bar.x + bar.w - 128, bar.y + 1); await put(d, '<span class="mk-tip">Done for today</span>', bar.x + bar.w - 120, bar.y - 24); await over(d);
  out.A.push(await day()); await clear(d);
  await put(d, open(`Email lab partner<span class="t">${tools('check')}</span>`, '#262626', `height:${chip.h}px;box-shadow:inset 2.5px 0 0 ${cBlue},0 6px 18px rgba(0,0,0,.55)`), chip.x, chip.y);
  await over(d); out.A.push(await day()); await clear(d);
  await put(w, open(`Research paper <small>3 of 6</small><span class="t">${tools('check', true)}</span>`, '#1d2a44', `height:${wb.h + 2}px;color:#cfe0ff;font-size:11.5px`), wb.x, wb.y - 1);
  await over(w); out.A.push(await wk()); await clear(w);
  await put(w, open(`Renew library books<span class="t">${tools('check', true)}</span>`, '#262626', `height:${wc.h}px;font-size:11.5px;box-shadow:inset 2.5px 0 0 ${cGrey},0 6px 18px rgba(0,0,0,.55)`), wc.x, wc.y);
  await over(w); out.A.push(await wk()); await clear(w);
  // B: the blocks' floating toolbar
  const fl = async (p, r, f) => { const q = await put(p, float, 0, 0); await clear(p); await put(p, float, Math.max(r.x, r.x + r.w - q.w), r.y - q.h - 4); await over(p); out.B.push(await f()); await clear(p); };
  await fl(d, bar, day); await fl(d, chip, day); await fl(w, wb, wk); await fl(w, wc, wk);
  const g = (a) => `<div class="g">${fig('Day view: a multi-day bar', a[0], 706)}${fig('Day view: a task with no time', a[1], 706)}</div><div class="g" style="margin-top:12px">${fig('Week view: a multi-day bar', a[2], 560)}${fig('Week view: a task with no time', a[3], 560)}</div>`;
  await sheet(browser, '2-strip-hover', 1488, `<h1>2. Hover something in the strip above the calendar</h1><p class="lead">Start, pomodoro (Day view), done, tomorrow, and ⋯ for the full menu. On a multi-day bar, ✓ means done for today.</p>
    <section><h2><i>A</i> The item opens out in place <em>recommended</em></h2><p>Its own row only: nothing above or below is covered. In Week view it also shows the whole name.</p>${g(out.A)}</section>
    <section><h2><i>B</i> The floating toolbar time blocks have</h2><p>Same look as blocks, but the strip is packed tight, so it lies over the item above.</p>${g(out.B)}</section>`);

  // 3: the right-click cards
  const c3 = [];
  for (const [loc, m] of [[w.locator('.week-head').nth(3).locator('.span-chip', { hasText: '3/6' }), BAR], [w.locator('.day-chip', { hasText: 'Vocabulary' }), CHIP], [w.locator('.due-chip', { hasText: 'Peer' }), DUE]]) {
    const r = await boxOf(loc); await ring(loc);
    await put(w, m, r.x + r.w * 0.6 + 10, r.y + 14); await cursor(w, r.x + r.w * 0.6, r.y + 8);
    c3.push(await shot(w, r.x - 40, Math.max(52, r.y - 60), 460, 440)); await clear(w);
  }
  await sheet(browser, '3-strip-right-click', 1470, `<h1>3. Right-click something in the strip</h1><p class="lead">The card tasks already have in the Tasks list, plus “Block time”, which offers the next free time that fits. Drawn in style A; it follows whichever style you pick in 1.</p>
    <div class="g">${[['A multi-day bar', 0], ['A task with no time', 1], ['Something due', 2]].map(([t, i]) => fig(t, c3[i], 460)).join('')}</div>`);
  await w.context().close(); await d.context().close();
}

async function four(browser) {
  const make = async () => { const p = await week(browser); const g = await p.locator('.col[data-date="2027-01-13"] .gridline').evaluateAll((e) => e.map((x) => x.getBoundingClientRect().top)); return { p, H: g[1] - g[0] }; };
  const ghost = (p, H, day, s, e, title, small, cls = '') => p.evaluate(([dd, a, z, h, t, sm, c]) => {
    const col = document.querySelector(`.col[data-date="2027-01-${dd}"]`), first = col.querySelector('.gridline').offsetTop;
    const d = document.createElement('div'); d.className = `item block ghost mk ${c}`; d.style.cssText = `top:${first + (a - 8) * h}px;height:${(z - a) * h - 2}px;left:2px;right:2px`; d.innerHTML = `<b>${t}</b><small>${sm}</small>`; col.append(d);
  }, [day, s, e, H, title, small, cls]);
  const crop = async (p) => { const a = await boxOf(p.locator('.week-head').nth(3)); const z = await boxOf(p.locator('.week-head').nth(6)); return shot(p, a.x - 8, 52, z.x + z.w - a.x + 14, 868); };
  const width = async (p) => { const a = await boxOf(p.locator('.week-head').nth(3)); const z = await boxOf(p.locator('.week-head').nth(6)); return z.x + z.w - a.x + 14; };
  const toast = (t, s, btns) => `<div class="mk-toast"><span>${t}<small>${s}</small></span>${btns}<i></i></div>`;
  const blocks = (p, list) => p.evaluate(async (l) => { const { store } = await import('/src/data/app.ts'); l.forEach(([d, s, e]) => store.write('blocks', `mk-${d}`, { createdAt: '2027-01-01T00:00:00Z', taskId: 'paper', start: `2027-01-${d}T${s}`, end: `2027-01-${d}T${e}` })); }, list).then(() => p.waitForTimeout(300));
  const held = async (p, day) => { const c = await boxOf(p.locator(`.col[data-date="2027-01-${day}"]`)); const f = await p.locator(`.col[data-date="2027-01-${day}"] .gridline`).first().evaluate((e) => e.getBoundingClientRect().top); return { x: c.x + 34, f }; };
  const shots = {};
  await Promise.all([
    (async () => { const { p, H } = await make(); await ghost(p, H, 14, 16, 18, '4:00–6:00', '2h of 8h left'); const h = await held(p, 14); const y = h.f + 8.9 * H; await put(p, '<div class="mk-drag">Research paper</div>', h.x + 12, y + 8); await cursor(p, h.x + 6, y + 4); shots.w = await width(p); shots.a1 = await crop(p); await p.context().close(); })(),
    (async () => { const { p } = await make(); await blocks(p, [[14, '16:00', '18:00']]); const a = await boxOf(p.locator('.week-head').nth(3)); await put(p, toast('Blocked Research paper, Thu 4:00–6:00 PM', '6h still to place on Wed, Fri and Sat', '<button class="main">Block those too</button><button>Undo</button>'), a.x + (await width(p)) / 2 - 8, 846); shots.a2 = await crop(p); await p.context().close(); })(),
    (async () => { const { p, H } = await make(); await ghost(p, H, 13, 19.5, 21.5, '7:30–9:30', '4:00 is busy', 'mk-shift'); for (const d of [14, 15, 16]) await ghost(p, H, d, 16, 18, '4:00–6:00', '2h'); const h = await held(p, 14); const y = h.f + 8.9 * H; await put(p, '<div class="mk-drag">Research paper · 4 days</div>', h.x + 12, y + 8); await cursor(p, h.x + 6, y + 4); shots.b1 = await crop(p); await p.context().close(); })(),
    (async () => { const { p } = await make(); await blocks(p, [[13, '19:30', '21:30'], [14, '16:00', '18:00'], [15, '16:00', '18:00'], [16, '16:00', '18:00']]); const a = await boxOf(p.locator('.week-head').nth(3)); await put(p, toast('Blocked Research paper on 4 days', 'Wed 7:30 PM, Thu–Sat 4:00 PM · 8h in all', '<button class="main">Only Thu</button><button>Undo</button>'), a.x + (await width(p)) / 2 - 8, 846); shots.b2 = await crop(p); await p.context().close(); })(),
  ]);
  const W = Math.round(shots.w);
  const lead = 'The paper has 8h left over 4 days, so each block is 2h.';
  await sheet(browser, '4-drag-A-one-day', W * 2 + 78, `<h1>4. Drag a multi-day bar down to block it out</h1><p class="lead">${lead}</p><section><h2><i>A</i> The day you drop it on, then offer the rest <em>recommended</em></h2><p>One press fills the other days too, each at the same time or the nearest free one.</p><div class="g">${fig('While dragging', shots.a1, W)}${fig('After dropping', shots.a2, W)}</div></section>`);
  await sheet(browser, '4-drag-B-every-day', W * 2 + 78, `<h1>4. Drag a multi-day bar down to block it out</h1><p class="lead">${lead}</p><section><h2><i>B</i> Every day left, at once</h2><p>All four days light up as you drag. A day that’s busy then takes its nearest free time instead (yellow).</p><div class="g">${fig('While dragging', shots.b1, W)}${fig('After dropping', shots.b2, W)}</div></section>`);
}

(async () => {
  const b = await chromium.launch();
  await Promise.all([only(1) && one(b), only(2) && two(b), only(4) && four(b)].filter(Boolean));
  await b.close();
})();
