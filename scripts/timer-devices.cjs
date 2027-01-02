// The timer on two devices sharing one account, where one catches up late (spec/SYNC_PROTOCOL.md §6).
// Real time (pomodoros of half a minute, about a minute and a half in all), the real app twice, a made-up account.
//   VITE_SUPABASE_URL=http://localhost:8444 VITE_SUPABASE_ANON_KEY=x npx vite --port 5180
//   node scripts/timer-devices.cjs
// LATE=<url>: the late device runs another version of the app. OUT=<folder> saves pictures.
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const cloud = require('./fake-cloud.cjs').start({ port: Number(process.env.CLOUD ?? 8444) });
const BASE = process.env.BASE ?? 'http://localhost:5180/', LATE = process.env.LATE ?? BASE, OUT = process.env.OUT;
const WORK = 30;   // seconds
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
  const server = await chromium.launchServer(), b = await chromium.connect(server.wsEndpoint());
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

async function scenario(name, run) {
  const email = `${name.replace(/\W+/g, '-')}@example.com`, lines = [];
  const check = (ok, what, got) => { if (!ok) failed++; lines.push(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : `: ${JSON.stringify(got)}`}`); };
  seedFor(email);
  const late = await device('late', email, LATE), other = await device('other', email, BASE);
  const state = () => { const rows = cloud.records(email); return { timer: rows.find((r) => r.kind === 'timer')?.data ?? {}, entries: rows.filter((r) => r.kind === 'entries' && !r.data.deletedAt).map((r) => ({ id: r.id, ...r.data })).sort((a, b) => a.start.localeCompare(b.start)) }; };
  /** Both apps and the account agree. */
  const agree = async (when) => {
    const s = state(), a = await late.read(), b = await other.read(), pick = (t) => [t.mode, t.phase ?? null, t.round ?? null, t.entryId ?? null, t.pausedAt ?? null];
    check([a, b].every((d) => JSON.stringify(pick(d.timer)) === JSON.stringify(pick(s.timer)) && d.entries.length === s.entries.length && d.entries.every((e) => (e.end ?? null) === (s.entries.find((x) => x.id === e.id)?.end ?? null))), `${when}: both devices show the same`, [pick(a.timer), pick(b.timer), pick(s.timer)]);
  };
  try { await run({ late, other, check, state, agree, t0: Date.now() }); } catch (e) { check(false, 'ran to the end', e.message.split('\n')[0]); }
  check(!late.errors.length && !other.errors.length, 'no errors in either app', [...late.errors, ...other.errors]);
  await late.end(); await other.end();
  console.log([name, ...lines].join('\n'));
}
const secs = (a, b) => (new Date(b) - new Date(a)) / 1000;
/** A pomodoro started on the late device and seen on the other. */
const begin = async ({ late, other, check }) => { await late.start('Riyad'); await wait(2500); const s = Date.now() - 2500; check(/focusing/i.test(await other.label()), 'started on one device, it shows on the other', await other.label()); return (ms) => wait(Math.max(0, s + ms - Date.now())); };

/** The bug of Dec 31: the next round was started elsewhere before the late device ended the first. */
const nextRound = (leave, back, tag) => async (c) => {
  const { late, other, check, state, agree } = c, until = await begin(c);
  await leave(late);
  await until(WORK * 1000 + 2500);
  check(/break/i.test(await other.label()), 'the pomodoro ends on the other device', await other.label());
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
  const all = { 'next round, late one closed': nextRound(...closed, 'closed'), 'next round, late one asleep': nextRound(...asleep, 'asleep'), 'paused meanwhile': during('pause', 'paused'), 'stopped meanwhile': during('stop', 'stopped'), 'both started offline': bothOffline, 'both open': bothOpen };
  // Three at a time: a computer busier than that makes the apps late by itself.
  const todo = Object.entries(all).filter(([n]) => !process.env.ONLY || n.includes(process.env.ONLY));
  await Promise.all(Array.from({ length: 3 }, async () => { for (let t; (t = todo.shift());) await scenario(...t); }));
  cloud.close();
  console.log(failed ? `${failed} failed` : 'all passed'); process.exit(failed ? 1 : 0);
})();
