// The timer on two devices sharing one account, where one catches up late (spec/SYNC_PROTOCOL.md §6).
// Real time (pomodoros of half a minute, about a minute and a half in all), the real app twice, a made-up account.
//   VITE_SUPABASE_URL=http://localhost:8444 VITE_SUPABASE_ANON_KEY=x npx vite --port 5180
//   node scripts/timer-devices.cjs
// With the iPhone in the simulator as one of the two: IPHONE=1 CERT=cert.pem KEY=key.pem, and
// ios/UITests/DevicesTests.swift running (it says how). About 15 minutes, in pomodoros of two minutes.
// ENGINE=1: with no browser at hand, the web app's own store, sync and timer code run in Node instead
// (no Vite needed; one scenario at a time): the iPhone's partner, or the late one of two.
// CHROME=<path>: the browser to use, where Playwright has none of its own. ONLY=<part of a name>.
// LATE=<url>: the late device runs another version of the app. OUT=<folder> saves pictures.
const { execSync } = require('child_process');
const PHONE = !!process.env.IPHONE, ENGINE = !!process.env.ENGINE;
const cloud = require('./fake-cloud.cjs').start({ port: Number(process.env.CLOUD ?? 8444), cert: process.env.CERT, key: process.env.KEY });
const BASE = process.env.BASE ?? 'http://localhost:5180/', LATE = process.env.LATE ?? BASE, OUT = process.env.OUT;
const WORK = PHONE ? 120 : 30;   // seconds (the iPhone keeps whole minutes, and can be slow to open)
let failed = 0;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const iso = (ago = 0) => new Date(Date.now() - ago).toISOString();

const seedFor = (email) => {
  const row = (kind, id, data) => ({ kind, id, data, clock: Object.fromEntries(Object.keys(data).map((k) => [k, iso(86400000)])) });
  cloud.put(email, [
    row('settings', 'singleton', { setupDone: true, pomodoro: { work: WORK / 60, short: 1, long: 1, longEvery: 4, sound: false } }),
    row('spaces', 'sp', { name: 'Institute', color: '#E6BF5C', order: 0 }),
    row('tasks', 'riyad', { title: 'Riyad', spaceId: 'sp', status: 'open', createdAt: '2026-01-01T09:00', order: 0 }),
    row('tasks', 'anki', { title: 'Anki', spaceId: 'sp', status: 'open', createdAt: '2026-01-01T09:00', order: 1 }),
  ]);
};
const procs = (pid) => { const kids = (p) => { try { return execSync(`pgrep -P ${p}`).toString().trim().split('\n').flatMap((k) => [k, ...kids(k)]); } catch { return []; } }; return [String(pid), ...kids(pid)]; };

/** One device: a browser of its own, signed in to the account. */
async function device(name, email, base) {
  const { chromium } = require('playwright');
  const server = await chromium.launchServer({ executablePath: process.env.CHROME }), b = await chromium.connect(server.wsEndpoint());
  const ctx = await b.newContext({ viewport: { width: 1280, height: 860 }, colorScheme: 'dark' });
  const errors = [];
  let p;
  const open = async () => { p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(base); };
  await open();
  await p.locator('input[type=email]').first().fill(email); await p.locator('input[type=password]').first().fill('made-up'); await p.keyboard.press('Enter');
  await p.getByText('Riyad', { exact: true }).first().waitFor({ timeout: 20000 });
  await p.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
  const read = () => p.evaluate(async () => { const { store, getTimer } = await import('/src/data/app.ts'); return { timer: getTimer(), entries: store.all('entries') }; });
  return {
    name, ctx, read, errors,
    page: () => p,
    /** ▶ or the stopwatch on a task, as a person does: hover it, press it. */
    start: async (task, kind = 'Start a pomodoro') => { const row = p.locator('[role=button], button, li').filter({ has: p.getByRole('button', { name: `${kind}: ${task}` }) }).last(); await row.hover(); await p.getByRole('button', { name: `${kind}: ${task}` }).click(); },
    press: (label) => p.locator('.timer-body').getByRole('button', { name: label }).click(),
    label: () => p.locator('.timer-body .timer-meta').innerText({ timeout: 2000 }).catch(() => 'no timer'),
    shut: () => p.close(), open,
    sleep: () => execSync(`kill -STOP ${procs(server.process().pid).join(' ')}`), wake: () => execSync(`kill -CONT ${procs(server.process().pid).reverse().join(' ')}`),
    shot: (n) => OUT && p.screenshot({ path: `${OUT}/${n}.png` }),
    end: async () => { await b.close(); await server.close(); },
  };
}

/** The web app without its screens (ENGINE=1): the same store, sync and timer code, ticked as TimerTicker does. */
let code;
async function engine(email) {
  if (!code) {
    process.env.VITE_SUPABASE_URL = 'http://localhost:8444'; process.env.VITE_SUPABASE_ANON_KEY = 'x';
    await import('fake-indexeddb/auto');
    const vite = await (await import('vite')).createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true }, ssr: { noExternal: ['rrule'] }, resolve: { alias: { rrule: require.resolve('rrule/dist/esm/index.js') } } });
    const load = (f) => vite.ssrLoadModule(`/src/data/${f}.ts`);
    code = { ...(await load('app')), ...(await load('timer')), ...(await load('supabase')) };
    await code.store.init();
  }
  const { store, supabase, supabaseRemote, getTimer, startTimer, pauseTimer, resumeTimer, stopTimer, skipBreak, advanceTimer, closeLostEntries } = code;
  await store.wipe();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password: 'made-up' });
  if (error) throw error;
  let ticker;
  const tick = () => { for (let i = 0; i < 4 && advanceTimer(); i++); closeLostEntries(); };
  // Back after a while: the first tick comes before the first sync, as when the app is opened.
  const open = async () => { tick(); ticker = setInterval(tick, 1000); store.attach(supabaseRemote(supabase, data.user.id)); await store.sync(); };
  const shut = async () => { clearInterval(ticker); store.detach(); };
  await open();
  return {
    name: 'web', errors: [], open, shut, shot: async () => {}, end: shut,
    read: async () => ({ timer: getTimer(), entries: store.all('entries') }),
    start: async (title, kind) => startTimer(store.all('tasks').find((t) => t.title === title).id, kind === 'Start timer' ? 'stopwatch' : 'pomodoro'),
    press: async (label) => ({ 'Skip break': skipBreak, Pause: pauseTimer, Resume: resumeTimer, 'Stop the timer': stopTimer })[label](),
    label: async () => { const t = getTimer(); return t.mode === 'idle' ? 'no timer' : t.pausedAt ? 'Paused' : t.phase === 'work' || t.mode === 'stopwatch' ? 'Focusing' : 'Break'; },
  };
}

/** The iPhone app in the simulator, worked by DevicesTests.swift. `away`: how it's put aside. */
const phone = (away) => ({
  name: 'iPhone', errors: [], read: async () => null,
  press: (label) => cloud.ask(`tap:${label === 'Stop the timer' ? 'Stop' : label}`),
  label: () => cloud.ask('label'), shut: () => cloud.ask(away),
  // Back on a slow connection: its own tick (every 5 s) comes before the news, or it wouldn't be late.
  open: async () => { cloud.slow(9000); await cloud.ask('open'); await wait(12000); cloud.slow(0); await wait(6000); },
  shot: (n) => cloud.ask(`shot:${n}`), end: async () => {},
});

async function scenario(name, run, { iphone, away = 'quit' } = {}) {
  const email = iphone ? 'iphone@example.com' : `${name.replace(/\W+/g, '-')}@example.com`, lines = [];
  const check = (ok, what, got) => { if (!ok) failed++; lines.push(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : `: ${JSON.stringify(got)}`}`); };
  if (iphone) {   // One account for all: what the last one left is cleared.
    const put = (kind, id, data) => cloud.put(email, [{ kind, id, data, clock: Object.fromEntries(Object.keys(data).map((k) => [k, iso()])) }]);
    for (const r of cloud.records(email)) if (r.kind === 'entries') put('entries', r.id, { deletedAt: iso() });
    put('timer', 'singleton', { mode: 'idle', taskId: null, courseId: null, spaceId: null, phase: null, round: null, phaseStartedAt: null, pausedAt: null, elapsedBeforeMs: null, entryId: null });
    await cloud.ask('open');
  }
  seedFor(email);
  const web = ENGINE && iphone ? await engine(email) : await device('web', email, iphone === 'other' ? LATE : BASE), late = iphone === 'late' ? phone(away) : iphone ? web : ENGINE ? await engine(email) : await device('late', email, LATE), other = iphone === 'other' ? phone(away) : web;
  const state = () => { const rows = cloud.records(email); return { timer: rows.find((r) => r.kind === 'timer')?.data ?? {}, entries: rows.filter((r) => r.kind === 'entries' && !r.data.deletedAt).map((r) => ({ id: r.id, ...r.data })).sort((a, b) => a.start.localeCompare(b.start)) }; };
  /** Both apps and the account agree. */
  const agree = async (when) => {
    const s = state(), a = await late.read(), b = await other.read(), pick = (t) => [t.mode, t.phase ?? null, t.round ?? null, t.entryId ?? null, t.pausedAt ?? null];
    check([a, b].every((d) => !d || JSON.stringify(pick(d.timer)) === JSON.stringify(pick(s.timer)) && d.entries.length === s.entries.length && d.entries.every((e) => (e.end ?? null) === (s.entries.find((x) => x.id === e.id)?.end ?? null))), `${when}: both devices show the same`, [a && pick(a.timer), b && pick(b.timer), pick(s.timer)]);
  };
  try { await run({ late, other, web, check, state, agree }); } catch (e) { check(false, 'ran to the end', e.message.split('\n')[0]); }
  check(!late.errors.length && !other.errors.length, 'no errors in either app', [...late.errors, ...other.errors]);
  await late.end(); await other.end();
  console.log([name, ...lines].join('\n'));
}
const secs = (a, b) => (new Date(b) - new Date(a)) / 1000;
/** A pomodoro started on the late device and seen on the other. */
const begin = async ({ late, other, web, check }) => { await (PHONE ? web : late).start('Riyad'); await wait(2500); const s = Date.now() - 2500, seen = await (web === other ? late : other).label(); check(/focusing/i.test(seen), 'started on one device, it shows on the other', seen); return (ms) => wait(Math.max(0, s + ms - Date.now())); };

/** The bug of Dec 31: the next round was started elsewhere before the late device ended the first. */
const nextRound = (leave, back, tag) => async (c) => {
  const { late, other, check, state, agree } = c, until = await begin(c);
  await leave(late);
  await until(WORK * 1000 + 2500);
  let seen = await other.label();
  for (let i = 0; i < 5 && !/break/i.test(seen); i++) { await wait(1500); seen = await other.label(); }   // (The iPhone looks every 5 s.)
  check(/break/i.test(seen), 'the pomodoro ends on the other device', seen);
  await other.press('Skip break'); await wait(1500);
  const second = state().timer.entryId;
  await until(WORK * 1000 + 9000); await back(late); await wait(6000);
  await late.shot(`${tag}-late`); await other.shot(`${tag}-other`);
  const s = state();
  check(s.timer.mode === 'pomodoro' && s.timer.phase === 'work' && s.timer.round === 2 && s.timer.entryId === second && !s.timer.pausedAt, 'the next round still runs after the late one is back', s.timer);
  check(/focusing/i.test(await late.label()) && /focusing/i.test(await other.label()), 'and both screens say so', [await late.label(), await other.label()]);
  check(s.entries.length === 2 && s.entries[0].completesPomodoro && secs(s.entries[0].start, s.entries[0].end) === WORK, 'the first round is logged once, a full pomodoro', s.entries);
  await agree('running');
  await late.press('Stop the timer').catch(() => {}); await wait(2000);
  const open = state().entries.filter((e) => !e.end);
  check(!open.length, 'stopped: no entry keeps counting', open);
  await agree('stopped');
};
const closed = [(d) => d.shut(), (d) => d.open()], asleep = [(d) => d.sleep(), (d) => d.wake()];

/** Paused or stopped elsewhere before the pomodoro ran out. */
const during = (what, tag) => async (c) => {
  const { late, other, check, state, agree } = c, until = await begin(c);
  await late.shut();
  await until(12000); await other.press(what === 'pause' ? 'Pause' : 'Stop the timer'); await wait(1500);
  const was = state();
  await until(WORK * 1000 + 6000); await late.open(); await wait(6000); await late.shot(`${tag}-late`);
  const s = state();
  check(JSON.stringify(s.timer) === JSON.stringify(was.timer), `the ${what} stands after the late one is back`, [was.timer, s.timer]);
  check(JSON.stringify(s.entries) === JSON.stringify(was.entries), 'and so does the logged time', [was.entries, s.entries]);
  await agree('after');
};

/** Both start a timer with no connection: one timer wins, and the other's time doesn't count on. */
const bothOffline = async (c) => {
  const { late, other, check, state, agree } = c;
  await late.ctx.setOffline(true); await other.ctx.setOffline(true);
  await late.start('Riyad', 'Start timer'); await wait(6000); await other.start('Anki', 'Start timer'); await wait(3000);
  await late.ctx.setOffline(false); await wait(3000); await other.ctx.setOffline(false); await wait(8000);
  const s = state(), [a, b] = s.entries;
  check(s.timer.taskId === 'anki' && s.timer.entryId === b?.id && !b.end, 'the timer started last runs', s.timer);
  check(a?.taskId === 'riyad' && a.end === b?.start, "the other's time ends where it began", s.entries);
  await agree('back online');
  await late.press('Stop the timer'); await wait(2000);
  check(state().entries.every((e) => e.end), 'stopped: no entry keeps counting', state().entries);
};
/** Both open all along: each ends the phase itself, with the same result. */
const bothOpen = async (c) => {
  const { check, state, agree } = c, until = await begin(c);
  await until(WORK * 1000 + 6000);
  const s = state();
  check(s.timer.phase === 'short' && s.entries.length === 1 && secs(s.entries[0].start, s.entries[0].end) === WORK, 'one pomodoro, then the break', s);
  await agree('on the break');
};

(async () => {
  const all = PHONE ? {
    'iPhone closed, next round on the web': [nextRound(...closed, 'iphone-closed'), { iphone: 'late' }],
    'iPhone in the background, next round on the web': [nextRound(...closed, 'iphone-background'), { iphone: 'late', away: 'home' }],
    'web closed, next round on the iPhone': [nextRound(...closed, 'web-closed'), { iphone: 'other' }],
    'web closed, paused on the iPhone': [during('pause', 'iphone-paused'), { iphone: 'other' }],
    'iPhone in the background, stopped on the web': [during('stop', 'web-stopped'), { iphone: 'late', away: 'home' }],
  } : {
    'next round, late one closed': [nextRound(...closed, 'closed')], 'next round, late one asleep': [nextRound(...asleep, 'asleep')],
    'paused meanwhile': [during('pause', 'paused')], 'stopped meanwhile': [during('stop', 'stopped')], 'both started offline': [bothOffline], 'both open': [bothOpen],
  };
  // Three at a time: a computer busier than that makes the apps late by itself.
  const todo = Object.entries(all).filter(([n]) => !process.env.ONLY || n.includes(process.env.ONLY));
  await Promise.all(Array.from({ length: PHONE || ENGINE ? 1 : 3 }, async () => { for (let t; (t = todo.shift());) await scenario(t[0], ...t[1]); }));
  if (PHONE) await cloud.ask('done');
  await wait(500);
  cloud.close();
  console.log(failed ? `${failed} failed` : 'all passed'); process.exit(failed ? 1 : 0);
})();
