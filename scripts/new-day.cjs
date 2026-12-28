// Browser check for a new day coming while the app stays open (ui/newDay.ts): left on today, every
// view is on the new today when you come back; another day stays; nothing moves while it's in use.
// Start `VITE_SUPABASE_URL= VITE_SUPABASE_ANON_KEY= npx vite`, then `node scripts/new-day.cjs`.
// OUT=<folder> saves pictures.
const { chromium } = require('playwright');
const OUT = process.env.OUT, BASE = process.env.BASE ?? 'http://localhost:5173/';
let failed = 0;
const check = (c, m) => { console.log(`${c ? 'ok  ' : 'FAIL'} - ${m}`); if (!c) failed++; };
(async () => {
  const b = await chromium.launch();
  /** The app open at a time, in a view. The page's clock is ours. */
  const open = async (at, view, size = { width: 1440, height: 900 }) => {
    const p = await (await b.newContext({ viewport: size, colorScheme: 'dark' })).newPage();
    p.errors = []; p.on('pageerror', (e) => p.errors.push(e.message));
    await p.clock.install({ time: new Date(at) });
    await p.goto(`${BASE}?seed=sample`);
    await p.waitForSelector('.col .item, .phone, nav');
    if (view) { await p.getByRole('button', { name: view, exact: true }).click(); }
    await p.waitForTimeout(300);
    return p;
  };
  const ui = (p) => p.evaluate(async () => { const { getUI } = await import('/src/ui/state.ts'); const { date, monthAt, yearAt, view } = getUI(); return { date, monthAt, yearAt, view }; });
  const hide = (p, hidden) => p.evaluate((h) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => h }); document.dispatchEvent(new Event('visibilitychange')); }, hidden);
  /** The window closed (nothing runs), then opened at another time. */
  const away = async (p, until) => { await hide(p, true); await p.clock.setSystemTime(new Date(until)); await hide(p, false); await p.waitForTimeout(400); };
  const shot = (p, n) => OUT && p.screenshot({ path: `${OUT}/${n}.png` });
  const done = async (p, m) => { check(!p.errors.length, `${m}: no errors ${p.errors.join(' | ')}`); await p.context().close(); };

  // Sunday night to Monday: another week too.
  for (const view of ['Day', 'Week', 'Month', 'Year']) {
    const p = await open('2027-01-31T22:00', view);
    check((await ui(p)).date === '2027-01-31', `${view}: opens on today`);
    await shot(p, `${view}-1-night`);
    await away(p, '2027-02-01T09:00');
    const s = await ui(p);
    check(s.date === '2027-02-01', `${view}: left on today, back the next morning on the new today (${s.date})`);
    if (view === 'Month') check(s.monthAt === '2027-02', `Month: and on the new month (${s.monthAt})`);
    if (view !== 'Year') check(await p.locator('.nav-today').getAttribute('aria-current') === 'true', `${view}: Today is green`);
    await shot(p, `${view}-2-morning`);
    await away(p, '2027-02-04T09:00');
    check((await ui(p)).date === '2027-02-04', `${view}: and again, three days later`);
    await done(p, view);
  }

  for (const view of ['Day', 'Week']) {
    const p = await open('2027-01-20T22:00', view);
    await p.getByRole('button', { name: `Next ${view.toLowerCase()}` }).click();
    const other = (await ui(p)).date;
    await away(p, '2027-01-21T09:00');
    check(view === 'Day' ? other === '2027-01-21' : (await ui(p)).date === other, `${view}: left on another day, it stays there`);
    await done(p, `${view}, another day`);
  }

  { // Tomorrow, picked today, is today the next day: from then on it's followed.
    const p = await open('2027-01-20T22:00', 'Day');
    await p.getByRole('button', { name: 'Next day' }).click();
    await away(p, '2027-01-21T09:00'); await away(p, '2027-01-22T09:00');
    check((await ui(p)).date === '2027-01-22', 'Tomorrow picked, then looked at on its day: followed from there');
    await done(p, 'tomorrow');
  }

  { // Month scrolled somewhere else stays there; its day in focus is still the new today.
    const p = await open('2027-01-20T22:00', 'Month');
    for (let i = 0; i < 2; i++) { await p.getByRole('button', { name: 'Next month' }).click(); await p.waitForTimeout(1200); }
    const was = await ui(p);
    await away(p, '2027-01-21T09:00');
    const s = await ui(p);
    check(was.monthAt === '2027-03' && s.monthAt === '2027-03' && s.date === '2027-01-21', `Month: scrolled to March, it stays on March (${s.monthAt}, ${s.date})`);
    await done(p, 'Month elsewhere');
  }

  { // In use at midnight.
    const p = await open('2027-01-20T23:59', 'Week');
    const use = async (min) => { for (let i = 0; i < min * 2; i++) { await p.mouse.move(700 + (i % 2) * 20, 500); await p.clock.runFor(30000); } };
    await use(6);
    check((await ui(p)).date === '2027-01-20', 'In use past midnight: nothing moves');
    await p.clock.runFor(180000);
    check((await ui(p)).date === '2027-01-21', 'Then left alone for three minutes: the new today');
    await p.getByRole('button', { name: 'Day', exact: true }).click();
    await p.getByRole('button', { name: 'Previous day' }).click();
    await p.clock.runFor(600000);
    await away(p, '2027-01-21T00:30');
    check((await ui(p)).date === '2027-01-20', 'Yesterday, gone back to on purpose, stays');
    await done(p, 'midnight');
  }

  { // The laptop slept with the window up: no event says so, the first move of the pointer does.
    const p = await open('2027-01-20T22:00', 'Week');
    await p.clock.setSystemTime(new Date('2027-01-21T09:00'));
    await p.mouse.move(600, 400); await p.waitForTimeout(300);
    check((await ui(p)).date === '2027-01-21', 'Awake after a night asleep: the new today at the first move');
    await done(p, 'sleep');
  }

  { // A draft on the calendar keeps its day, then the next return moves on.
    const p = await open('2027-01-20T22:00', 'Day');
    await p.evaluate(async () => { const { openDraft, patchDraft } = await import('/src/ui/AddDraft.tsx'); openDraft('2027-01-20', 1200); patchDraft({ text: 'Half typed' }); });
    await away(p, '2027-01-21T09:00');
    check((await ui(p)).date === '2027-01-20', 'A draft half typed: its day stays');
    await p.evaluate(async () => { const { closeDraft } = await import('/src/ui/AddDraft.tsx'); closeDraft(); });
    await away(p, '2027-01-21T09:05');
    check((await ui(p)).date === '2027-01-21', 'The draft gone: the new today');
    await done(p, 'draft');
  }

  { // The phone's web app.
    const p = await open('2027-01-31T22:00', undefined, { width: 390, height: 844 });
    await p.getByRole('button', { name: 'Week', exact: true }).last().click();
    await away(p, '2027-02-01T09:00');
    check((await ui(p)).date === '2027-02-01', 'Phone, Week: the new today');
    await shot(p, 'phone-week');
    await done(p, 'phone');
  }

  await b.close();
  console.log(failed ? `${failed} failed` : 'all passed');
  process.exit(failed ? 1 : 0);
})();
