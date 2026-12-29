// Browser check for every drag and click on the calendar's hours, in Day and Week view: moving,
// both edges, adding on empty time, tasks dragged in, selections (ui/Calendar.tsx, lib/edges.ts,
// ui/pointerDrag.ts).
// Start `VITE_SUPABASE_URL= VITE_SUPABASE_ANON_KEY= npx vite`, then `node scripts/calendar-drags.cjs`.
// OUT=<folder> saves pictures. ONLY=Day or ONLY=Week runs one view.
const { chromium } = require('playwright');
const out = process.env.OUT;
const DAY = '2027-01-15', NEXT = '2027-01-16';
let failed = 0;
(async () => {
  const b = await chromium.launch();
  const views = ['Day', 'Week'].filter((v) => !process.env.ONLY || process.env.ONLY === v);
  await Promise.all(views.map((v) => run(b, v)));
  await b.close();
  console.log(failed ? `${failed} failed` : 'all passed');
  process.exit(failed ? 1 : 0);
})();

async function run(browser, view) {
  const check = (c, m) => { console.log(`${c ? 'ok  ' : 'FAIL'} - ${view}: ${m}`); if (!c) failed++; };
  const p = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: process.env.DARK ? 'dark' : 'light' })).newPage();
  p.setDefaultTimeout(4000);
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(`${process.env.BASE ?? 'http://localhost:5173/'}?seed=sample&now=${DAY}T15:10`);
  await p.waitForSelector('.col .item');
  // A day of our own: back-to-back blocks, a quarter hour, odd minutes, an event, a repeating one.
  const seed = () => p.evaluate(async (day) => {
    const { store } = await import('/src/data/app.ts');
    for (const k of ['blocks', 'events', 'entries', 'tasks']) for (const x of store.all(k)) store.remove(k, x.id);
    const base = { createdAt: '2027-01-01T00:00:00Z', deletedAt: undefined }, spaceId = store.all('spaces')[0].id;
    const add = (id, title, s, e) => {
      store.write('tasks', id, { ...base, title, status: 'open', spaceId, order: 1, doDate: day, estimate: 60 });
      if (s) store.write('blocks', `b-${id}`, { ...base, taskId: id, start: `${day}T${s}`, end: `${day}T${e}` });
    };
    add('a', 'Alpha', '10:00', '11:00'); add('b', 'Beta', '11:00', '12:00'); add('c', 'Short', '13:00', '13:15');
    add('o', 'Odd', '14:02', '14:57'); add('d', 'Late', '16:00', '18:00'); add('n', 'Loose');
    // Waiting for a day, so Week view has its tray (it's hidden when empty, and the hours take its room).
    store.write('tasks', 'w', { ...base, title: 'Waiting', status: 'open', spaceId, order: 2, doDate: undefined });
    store.write('events', 'ev', { ...base, spaceId, kind: 'custom', title: 'Meet', start: `${day}T19:00`, end: `${day}T20:00`, moved: undefined });
    store.write('events', 'rep', { ...base, spaceId, kind: 'recurring', title: 'Gym', start: '2027-01-08T21:00', end: '2027-01-08T22:00', rrule: 'FREQ=WEEKLY;BYDAY=FR', moved: undefined });
  }, DAY);
  const reset = async () => {
    for (let i = 0; i < 3 && await p.locator('.scrim, [role="dialog"], .item.draft, .bcard').count(); i++) { await p.keyboard.press('Escape'); await p.waitForTimeout(60); }
    await seed(); await p.mouse.move(700, 20); await p.waitForTimeout(120);
  };
  const get = (id) => p.evaluate(async (k) => { const { store } = await import('/src/data/app.ts'); const x = k === 'ev' ? store.get('events', 'ev') : store.get('blocks', `b-${k}`); return `${x.start.slice(8, 16)}-${x.end.slice(8, 10) === x.start.slice(8, 10) ? '' : 'NEXT DAY '}${x.end.slice(11, 16)}`; }, id);
  const col = (d = DAY) => p.locator(`.col[data-date="${d}"]`);
  const box = async (t) => { const r = await col().locator('.item', { hasText: t }).first().boundingBox(); return { x: r.x + r.width / 2, top: r.y, bot: r.y + r.height, h: r.height }; };
  const lines = () => col().locator('.gridline').evaluateAll((e) => e.map((x) => x.getBoundingClientRect().top));
  const shot = async (n) => { if (out) await p.screenshot({ path: `${out}/${view}-${n}.png` }); };
  const drag = async (x, y, dx, dy, { hold } = {}) => {
    await p.mouse.move(x, y); await p.waitForTimeout(30); await p.mouse.down();
    if (dx || dy) await p.mouse.move(x + dx, y + dy, { steps: 6 });
    if (hold) { await p.waitForTimeout(60); await hold(); }
    await p.mouse.up(); await p.waitForTimeout(120);
  };
  const at = (x, y) => p.evaluate(([a, c]) => { const e = document.elementFromPoint(a, c); return e?.closest('.edge') ? e.dataset.edge : e?.closest('.btools') ? 'toolbar' : e?.closest('.item') ? 'item' : e?.closest('.col') ? 'empty' : 'other'; }, [x, y]);
  const toast = () => p.locator('.toast').innerText().catch(() => '');
  const draftTime = () => p.locator('.item.draft small').first().innerText({ timeout: 800 }).catch(() => '-');
  const pageOpen = () => p.locator('[role="dialog"], .task-page').count();

  await p.getByRole('button', { name: view, exact: true }).click();
  await reset();
  let g = await lines();
  const H = g[1] - g[0], yAt = (h) => g[0] + (h - 8) * H;
  check(Math.abs((await box('Alpha')).top - yAt(10)) < 2, `the hours are where expected (${H.toFixed(1)}px an hour)`);
  await shot('0');

  // ---- edges: how much there is to catch ----
  const sweep = async (t) => { const r = await box(t); let s = ''; for (let y = Math.round(r.top) - 8; y <= r.bot + 8; y++) s += { start: 's', end: 'e', item: 'm', empty: '.', toolbar: 'T', other: '?' }[await at(r.x, y)]; return s; };
  const alpha = await sweep('Beta'), short = await sweep('Short');
  check((alpha.match(/e/g) ?? []).length >= 12, `an hour's bottom edge is at least 12px to catch, past the block too (${alpha})`);
  check((short.match(/e/g) ?? []).length >= 9 && (short.match(/m/g) ?? []).length >= 6, `a quarter hour can still be caught in the middle (${short})`);
  const between = await sweep('Alpha');
  check(/e+s/.test(between), `back to back, the first one's end meets the next one's start (${between})`);

  { const a0 = await box('Alpha'); check(await at(a0.x, a0.bot + 2.5) === 'end', 'a hand that overshoots the first one\'s bottom edge a little still gets it'); }

  // ---- resizing ----
  for (const off of [-8, -4, 0, 3]) { const r = await box('Late'); await drag(r.x, r.bot + off, 0, H); check(await get('d') === '15T16:00-19:00', `the bottom edge pressed ${off}px from it goes an hour (${await get('d')})`); await reset(); }
  let r = await box('Late');
  await drag(r.x, r.top + 3, 0, -H); check(await get('d') === '15T15:00-18:00', `the top edge too (${await get('d')})`);
  check((await toast()).includes('Late is now 3:00–6:00 PM'), `with a message (${(await toast()).replace(/\n/g, ' ')})`);
  await p.locator('.toast').getByText('Undo').click(); await p.waitForTimeout(80);
  check(await get('d') === '15T16:00-18:00', 'and Undo'); await reset();
  r = await box('Alpha'); await drag(r.x, r.bot - 3, 0, H, { hold: async () => {
    const b2 = await box('Beta'); check(Math.abs(b2.x - r.x) < 1, 'the next block stays put while one is stretched over it');
    check((await p.locator('.edge-time').innerText()) === '12:00 · 2h', `the edge says its time (${await p.locator('.edge-time').innerText()})`); await shot('1-stretch');
  } });
  check(await get('a') === '15T10:00-12:00' && await get('b') === '15T11:00-12:00', 'and only the one pulled changes'); await reset();
  r = await box('Short'); await drag(r.x, r.bot - 2, 0, H / 2); check(await get('c') === '15T13:00-13:45', `a quarter hour stretches (${await get('c')})`); await reset();
  r = await box('Late'); await drag(r.x, r.bot - 3, 0, -4 * H); check(await get('d') === '15T16:00-16:15', 'it stops at 15 minutes'); await reset();
  r = await box('Late'); await drag(r.x, r.bot - 3, 0, H, { hold: () => p.keyboard.press('Escape') }); check(await get('d') === '15T16:00-18:00' && await pageOpen() === 0, 'Esc puts it back'); await reset();
  // A press on an edge that doesn't move is a click.
  for (const [t, id, was] of [['Late', 'd', '15T16:00-18:00'], ['Odd', 'o', '15T14:02-14:57'], ['Short', 'c', '15T13:00-13:15']]) {
    r = await box(t); await drag(r.x, r.bot - 4, 0, 1); check(await get(id) === was && await pageOpen() > 0, `a click on ${t}'s edge opens it and changes nothing (${await get(id)})`); await reset();
  }
  r = await box('Meet'); await drag(r.x, r.bot - 3, 0, H); check(await get('ev') === '15T19:00-21:00', `an event's end (${await get('ev')})`); await reset();
  r = await box('Meet'); await drag(r.x, r.top + 3, 0, -H); check(await get('ev') === '15T18:00-20:00', `an event's start (${await get('ev')})`); await reset();
  r = await box('Gym'); await drag(r.x, r.bot - 3, 0, -H / 2); // (up: near the bottom, where it is, the calendar scrolls and the time depends on how long that takes)
  check((await p.locator('[role="dialog"], [role="alertdialog"]').innerText().catch(() => '')).includes('Change Gym?'), 'a repeating event asks which');
  await p.getByRole('button', { name: 'Just this one' }).click(); await p.locator('.toast', { hasText: 'Gym' }).waitFor().catch(() => {});
  check((await toast()).includes('Gym is now 9:00–9:30 PM'), 'just this one'); await reset();

  // ---- the toolbar: at once, touching distance from its block, wholly in view, off the words ----
  // How far it is from the block, on whichever side; NaN when it's missing or cut off.
  const gapTo = async (t) => {
    const i = await col().locator('.item', { hasText: t }).first().boundingBox(), k = await p.locator('.btools-bar').boundingBox({ timeout: 800 }).catch(() => null);
    const v = await p.locator(view === 'Day' ? 'section.cal' : '.week-scroll').boundingBox();
    if (!k || k.x < v.x || k.y < v.y || k.x + k.width > v.x + v.width || k.y + k.height > v.y + v.height) return NaN;
    return +Math.max(i.y - k.y - k.height, k.y - i.y - i.height, i.x - k.x - k.width, k.x - i.x - i.width).toFixed(1);
  };
  const hidden = () => p.evaluate(() => {
    const k = document.querySelector('.btools-bar').getBoundingClientRect();
    return [...document.querySelectorAll('.col .item b, .col .item small')].filter((e) => { const g = document.createRange(); g.selectNodeContents(e); const x = g.getBoundingClientRect(), o = e.closest('.item').getBoundingClientRect(); return Math.min(x.right, o.right, k.right) - Math.max(x.left, k.left) > 1 && Math.min(x.bottom, o.bottom, k.bottom) - Math.max(x.top, k.top) > 1; }).map((e) => e.textContent);
  });
  const gaps = [], covered = [];
  for (const t of ['Beta', 'Short', 'Odd', 'Late']) { r = await box(t); await p.mouse.move(r.x, r.top + r.h / 2); await p.waitForTimeout(60); gaps.push(await gapTo(t)); covered.push(...await hidden()); if (t === 'Beta') await shot('2-toolbar'); await reset(); await p.waitForTimeout(300); }
  check(gaps.every((x) => Math.abs(x - 4) < 0.6), `hovering a block shows its toolbar at once, 4px from it (${gaps})`);
  check(covered.length === 0, `and it hides no titles or times (${covered})`);
  // Straight on up, before the toolbar catches the pointer: the block above gets its own.
  r = await box('Beta'); const a = await box('Alpha');
  await p.mouse.move(r.x, r.top + r.h / 2); await p.mouse.move(a.x, a.bot - 18); await p.waitForTimeout(60);
  check(Math.abs(await gapTo('Alpha') - 4) < 0.6 && await p.locator('.btools').count() === 1, 'sweeping up to the block above shows that one\'s toolbar, alone'); await reset(); await p.waitForTimeout(300);
  // The edge above can still be caught in the gap, without the toolbar moving out of the way.
  await p.mouse.move(r.x, r.top + r.h / 2); await p.waitForTimeout(420);
  for (const dx of [-30, 0, 30]) check(await at(a.x + dx, a.bot - 1) === 'end', `the edge above it can be caught (${await at(a.x + dx, a.bot - 1)})`);
  await p.mouse.move(r.x + 10, a.bot - 1, { steps: 8 }); await p.mouse.down(); await p.mouse.move(r.x + 10, a.bot - 1 - H / 2, { steps: 5 }); await p.mouse.up(); await p.waitForTimeout(100);
  check(await get('a') === '15T10:00-10:30', `and dragged, straight from the block below (${await get('a')})`); await reset();
  r = await box('Beta'); await p.mouse.move(r.x, r.top + r.h / 2); await p.waitForTimeout(420);
  const done = await p.locator('.btools button[aria-label="Done"]').boundingBox();
  await p.mouse.move(done.x + done.width / 2, done.y + done.height / 2, { steps: 10 }); await p.waitForTimeout(500);
  check(await at(done.x + done.width / 2, done.y + done.height / 2) === 'toolbar', 'its buttons can be reached'); await reset();

  // ---- moving ----
  for (const [t, id, to] of [['Late', 'd', '15T17:00-19:00'], ['Short', 'c', '15T14:00-14:15'], ['Meet', 'ev', '15T20:00-21:00']]) {
    r = await box(t); await drag(r.x - 20, r.top + r.h * 0.45, 0, H, { hold: () => shot(`3-move-${t}`) }); check(await get(id) === to, `${t} moves by its middle (${await get(id)})`);
    if (t === 'Late') { check((await toast()).includes('Moved Late to 5 PM'), 'with a message'); await p.locator('.toast').getByText('Undo').click(); await p.waitForTimeout(80); check(await get('d') === '15T16:00-18:00', 'and Undo'); }
    await reset();
  }
  // The preview keeps up: at every step, over other items too, it's where the pointer is (ui/liveDrag.ts).
  for (const [from, dy0] of [['Late', -1], ['Alpha', 1]]) {
    r = await box(from); const px = r.x - 20, py = r.top + r.h * 0.45, off = [];
    await p.mouse.move(px, py); await p.mouse.down();
    for (let i = 1; i <= 24; i++) {
      await p.mouse.move(px, py + dy0 * i * H / 6);
      await p.evaluate(() => new Promise((q) => requestAnimationFrame(() => requestAnimationFrame(q))));
      const k = await col().locator('.item.ghost').boundingBox({ timeout: 300 }).catch(() => null);
      off.push(k ? Math.abs(k.y - (r.top + dy0 * i * H / 6)) : NaN);
    }
    if (from === 'Late') { await p.keyboard.press('Escape'); await p.mouse.up(); await p.waitForTimeout(80); check(await get('d') === '15T16:00-18:00' && await p.locator('.item.ghost').count() === 0 && await pageOpen() === 0, 'Esc puts a moved block back'); }
    else await p.mouse.up();
    check(off.every((v) => v <= H / 8 + 2), `the preview keeps up with the pointer from ${from} (off by ${Math.max(...off).toFixed(1)}px at most, a quarter hour is ${(H / 4).toFixed(1)})`);
    await reset();
  }
  r = await box('Odd'); await p.keyboard.down('Alt'); await drag(r.x - 20, r.top + r.h * 0.45, 0, H); await p.keyboard.up('Alt'); check(await get('o') === '15T15:02-15:57', `with Alt an odd time keeps its minutes (${await get('o')})`); await reset();
  g = await lines(); const last = g[0] + (g.length - 1) * H; // the bottom of the hours
  r = await box('Late'); if (last < 850) { await drag(r.x - 20, r.top + 15, 0, last - r.top - 20); const [s1, e1] = (await get('d')).slice(3).split('-').map((t) => +t.slice(0, 2) * 60 + +t.slice(3)); check(s1 >= 21 * 60 && e1 - s1 >= 119, `dropped at the end of the day it keeps its length (${await get('d')})`); await reset(); }
  // What moves redraws itself, not the day around it (ui/moving.tsx): the other items are left alone.
  const drawn = () => p.evaluate((d) => {
    const c = document.querySelector(`.col[data-date="${d}"]`), key = Object.keys(c).find((k) => k.startsWith('__reactProps'));
    const last = window.__col; window.__col = c[key]; return last === c[key]; // (new props: the column was drawn again)
  }, DAY);
  g = await lines(); r = await col().boundingBox(); const gx = r.x + r.width - 8, gy = yAt(8.1);
  await p.mouse.move(gx, gy); await p.waitForTimeout(450); await drawn(); // (after the usual-time blocks are looked for)
  await p.mouse.move(gx, gy + H, { steps: 8 }); await p.waitForTimeout(60);
  check(await p.locator('.slot-hint').count() === 1 && await drawn(), 'the slot under the pointer redraws alone');
  await p.mouse.down(); await p.mouse.move(gx, gy + H * 1.3, { steps: 3 }); await p.waitForTimeout(60); await drawn();
  await p.mouse.move(gx, gy + H * 1.7, { steps: 8 }); await p.waitForTimeout(60);
  check(await p.locator('.span-ghost').count() === 1 && await drawn(), 'so does a new time being dragged out'); await p.keyboard.press('Escape'); await p.mouse.up(); await reset();
  r = await box('Late'); await p.mouse.move(r.x, r.bot - 3); await p.mouse.down(); await p.mouse.move(r.x, r.bot + H / 4, { steps: 3 }); await p.waitForTimeout(60); await drawn();
  await p.mouse.move(r.x, r.bot + H, { steps: 8 }); await p.waitForTimeout(60);
  check(await p.locator('.edge-time').innerText() === '7:00 · 3h' && (await box('Late')).h > r.h + H * 0.9 && await drawn(), 'and an edge being pulled, with its item'); await p.keyboard.press('Escape'); await p.mouse.up(); await reset();
  // Three selected, pulled toward midnight: none runs into the next day.
  for (const t of ['Late', 'Meet', 'Beta']) { r = await box(t); await p.keyboard.down('Shift'); await p.mouse.click(r.x - 20, r.top + r.h * 0.45); await p.keyboard.up('Shift'); }
  check(await p.locator('.item.picked').count() === 3, '⇧-click selects');
  r = await box('Beta'); await drag(r.x - 20, r.top + r.h * 0.45, 0, 6 * H, { hold: async () => { check(await col().locator('.item.ghost').count() === 3, 'an outline shows where each one lands'); await shot('4-group'); } });
  check(await get('ev') === '15T23:00-23:59' && await get('d') === '15T20:00-22:00' && await get('b') === '15T15:00-16:00', `a selection stops together at midnight (${await get('b')}, ${await get('d')}, ${await get('ev')})`); await reset();
  if (view === 'Week') {
    const w = (await col(NEXT).boundingBox()).x - (await col().boundingBox()).x;
    r = await box('Late'); await drag(r.x, r.top + r.h * 0.45, w, H, { hold: () => shot('5-next-day') }); check(await get('d') === '16T17:00-19:00', `a block goes to the next day (${await get('d')})`);
    await p.locator('.toast').getByText('Undo').click(); await p.waitForTimeout(80);
    check(await get('d') === '15T16:00-18:00' && await p.evaluate(async () => (await import('/src/data/app.ts')).store.get('tasks', 'd').doDate) === DAY, 'Undo brings its task\'s day back too'); await reset();
  }
  if (view === 'Week') { // Needs a day: dragging out the last task hides the tray, and the hours grow into its room.
    const tray = p.locator('.tray'), room = () => p.locator('.week-scroll').evaluate((e) => e.clientHeight), before = await room(), trayH = (await tray.boundingBox()).height;
    await p.locator('.tray-item', { hasText: 'Waiting' }).dragTo(p.locator('.week-head.today')); await p.waitForTimeout(120);
    check(await p.evaluate(async () => (await import('/src/data/app.ts')).store.get('tasks', 'w').doDate) === DAY, 'a task dragged from Needs a day onto a day is planned');
    check(await tray.count() === 0 && Math.abs(await room() - before - trayH) <= 1, `and with nothing left there, the tray is gone (hours ${before} to ${await room()}px)`); await shot('5-no-tray');
    await reset();
    check(await tray.count() === 1 && await room() === before, 'it comes back when a task waits');
  }
  // A multi-day task keeps its bar on a day it also has a time block.
  await p.evaluate(async ([day, next]) => {
    const { store } = await import('/src/data/app.ts');
    store.write('tasks', 'm', { createdAt: '2027-01-01T00:00:00Z', title: 'Paper', status: 'open', spaceId: store.all('spaces')[0].id, order: 1, doDate: day, doEnd: next });
    store.write('blocks', 'b-m', { createdAt: '2027-01-01T00:00:00Z', taskId: 'm', start: `${day}T08:00`, end: `${day}T09:00` });
  }, [DAY, NEXT]);
  await p.waitForTimeout(120);
  const bars = await p.locator(view === 'Day' ? '.dh-span' : '.span-chip', { hasText: 'Paper' }).count();
  check(bars === 1 && await col().locator('.item', { hasText: 'Paper' }).count() === 1, `a multi-day task with a time block keeps its bar (${bars})`);
  await reset();
  // A task without a time, dragged in from above the hours.
  const chip = p.locator(view === 'Day' ? '.dh-chip' : '.day-chip', { hasText: 'Loose' }).first();
  const c0 = await chip.boundingBox(); r = await box('Beta');
  await drag(c0.x + 20, c0.y + 8, r.x - c0.x - 20, yAt(12.25) - c0.y - 8);
  check(await col().locator('.item.block', { hasText: 'Loose' }).count() === 1, 'a task from above the hours lands on them'); await reset();

  // ---- clicks ----
  r = await box('Late'); await p.mouse.click(r.x, r.top + r.h / 2); await p.waitForTimeout(150); check(await pageOpen() > 0, 'a click opens a block'); await reset();
  r = await box('Meet'); await p.mouse.click(r.x, r.top + r.h / 2); await p.waitForTimeout(150); check((await p.locator('body').innerText()).includes('Meet'), 'a click opens an event'); await reset();
  for (const dy of [0.5, 1]) { r = await box('Late'); await p.mouse.click(r.x, r.top + r.h * dy - (dy === 1 ? 3 : 0), { button: 'right' }); await p.waitForTimeout(120); check(await p.locator('.bcard').count() === 1, `a right-click ${dy === 1 ? 'on its edge' : ''} opens its card`); await reset(); }

  // ---- empty time ----
  r = await box('Late'); const cx = r.x;
  await p.mouse.click(cx, yAt(8.5) + 2); await p.waitForTimeout(120); check(/^8:30/.test(await p.locator('.item.draft').getAttribute('class').then(() => p.locator('.add-card input').first().inputValue()).catch(() => '')) || await p.locator('.item.draft').count() === 1, 'a click on empty time starts a draft'); await reset();
  // Right after a block: the quarter hour under it still starts something new.
  await drag(cx, yAt(12) + H / 4 - 2, 0, H * 0.75); check(await p.locator('.item.draft').count() === 1 && await get('b') === '15T11:00-12:00', 'a drag from just after a block adds, and leaves the block alone'); await shot('6-draft');
  // The draft's edges, from either side of the line.
  for (const off of [-4, 4]) {
    const d0 = await p.locator('.item.draft').boundingBox(); await drag(d0.x + d0.width / 2, d0.y + d0.height + off, 0, H);
    const d1 = await p.locator('.item.draft').boundingBox(); check(Math.abs(d1.height - d0.height - H) < 1.5 && Math.abs(d1.y - d0.y) < 1, `the draft's bottom edge pressed ${off}px from it goes an hour`);
  }
  { const d0 = await p.locator('.item.draft').boundingBox(); await drag(d0.x + d0.width / 2, d0.y + d0.height, 0, H, { hold: () => p.keyboard.press('Escape') });
    const d1 = await p.locator('.item.draft').boundingBox(); check(!!d1 && Math.abs(d1.height - d0.height) < 1, 'Esc puts the draft\'s edge back and keeps the draft'); }
  await reset();
  await drag(cx, yAt(8) + 2, 0, H * 1.5, { hold: async () => {
    const t = (await p.locator('.span-ghost').innerText()).replace(/\n/g, ' ');
    check(/8:00–9:30/.test(t) && /1h 30m/.test(t), `the range shows its times and length (${t})`);
    check(await p.locator('.span-ghost b, .span-ghost small').evaluateAll((e) => e.every((x) => x.scrollWidth <= x.clientWidth)), 'none of it cut off');
    check(await p.evaluate(() => String(getSelection()) === ''), 'and no text is selected'); await shot('7-range');
  } }); await reset();
  await drag(cx, yAt(12.5) + 2, 0, 9, { hold: async () => check(await p.locator('.span-ghost b').evaluate((x) => x.scrollWidth <= x.clientWidth), `a short range fits too (${await p.locator('.span-ghost b').innerText()})`) }); await reset();
  await drag(cx, yAt(8) + 2, 0, H, { hold: () => p.keyboard.press('Escape') }); check(await p.locator('.item.draft, .span-ghost').count() === 0, 'Esc drops a range being dragged'); await reset();

  // ---- zoomed in: a drag scrolls at the bottom ----
  for (let i = 0; i < 6; i++) await p.getByRole('button', { name: 'Zoom in' }).click();
  await p.waitForTimeout(150);
  const scroller = p.locator(view === 'Day' ? 'section.cal' : '.week-scroll');
  await scroller.evaluate((el, d) => { const it = [...el.querySelectorAll(`.col[data-date="${d}"] .item`)].find((x) => x.textContent.includes('Late')); el.scrollTop += it.getBoundingClientRect().bottom - el.getBoundingClientRect().bottom + 120; }, DAY);
  await p.waitForTimeout(80);
  const sb = await scroller.boundingBox(), top0 = await scroller.evaluate((el) => el.scrollTop);
  r = await box('Late'); await shot('8-zoomed');
  // Blocks passing under a still pointer while it scrolls show no toolbar; the one it rests on does.
  await p.mouse.move(r.x, sb.y + sb.height / 2); await p.waitForTimeout(500);
  await p.evaluate(() => { window.seenTools = new Set(); window.watchTools = setInterval(() => { const e = document.querySelector('.btools'); if (e) window.seenTools.add(`${e.style.top} ${e.style.left}${e.style.right}`); }, 5); });
  for (let i = 0; i < 12; i++) { await p.mouse.wheel(0, -40); await p.waitForTimeout(30); }
  await p.waitForTimeout(500);
  const seen = await p.evaluate(() => { clearInterval(window.watchTools); return window.seenTools.size; });
  check(seen <= 2, `scrolling past blocks doesn't flash toolbars (${seen})`);
  await scroller.evaluate((el, t) => { el.scrollTop = t; }, top0); await p.mouse.move(700, 20); await p.waitForTimeout(400); r = await box('Late');
  await p.mouse.move(r.x, r.bot - 4); await p.mouse.down(); await p.mouse.move(r.x, sb.y + sb.height - 6, { steps: 6 }); await p.waitForTimeout(500); await p.mouse.up(); await p.waitForTimeout(120);
  const top1 = await scroller.evaluate((el) => el.scrollTop), end = (await get('d')).slice(-5);
  check(top1 > top0 + 40 && end > '19:00', `it scrolled ${Math.round(top1 - top0)}px and the block ends at ${end}`);
  check(errors.length === 0, `no errors${errors.length ? `: ${errors.join(' | ')}` : ''}`);
}
