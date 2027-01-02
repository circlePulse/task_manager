// node seed.cjs base | timer <seconds ago it began> | records | wait <title>
const http = require('http'), MAIL = 'a@example.com', [, , what, arg] = process.argv;
const call = (path, body) => new Promise((ok, no) => { const r = http.request({ host: 'localhost', port: 8444, path, method: body ? 'POST' : 'GET' }, (s) => { let d = ''; s.on('data', (x) => (d += x)); s.on('end', () => ok(JSON.parse(d))); }); r.on('error', no); r.end(body && JSON.stringify(body)); });
const rec = (kind, id, data) => { const at = new Date().toISOString(); return { kind, id, data, clock: Object.fromEntries(Object.keys(data).map((k) => [k, at])) }; };
const day = (n) => { const d = new Date(Date.now() + n * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const put = (items) => call(`/_put?email=${MAIL}`, { items });
const task = (id, title, doDate, order) => rec('tasks', id, { title, status: 'open', createdAt: `${day(0)}T08:00`, order, spaceId: 'sp1', doDate });
(async () => {
  if (what === 'base') await put([rec('spaces', 'sp1', { name: 'Personal', color: '#5CD6C0', order: 0 }),
    rec('settings', 'singleton', { setupDone: true, pomodoro: { work: 1, short: 1, long: 1, longEvery: 4, sound: true } }),
    task('t1', 'Read chapter 3', day(0), 0), task('t2', 'Laundry', day(0), 1), task('t3', 'Pack the bag', day(1), 2)]);
  if (what === 'timer') await put([rec('timer', 'singleton', { mode: 'pomodoro', taskId: 't1', courseId: null, spaceId: null, phase: 'work', round: 1, phaseStartedAt: new Date(Date.now() - Number(arg) * 1000).toISOString(), pausedAt: null, elapsedBeforeMs: 0, entryId: null })]);
  if (what === 'stop') await put([rec('timer', 'singleton', { mode: 'idle', taskId: null, phase: null, phaseStartedAt: null, pausedAt: null, elapsedBeforeMs: null, entryId: null, round: null })]);
  if (what === 'records') console.log((await call(`/_records?email=${MAIL}`)).filter((r) => r.kind === (arg || 'tasks')).map((r) => JSON.stringify(r.data)).join('\n'));
})();
