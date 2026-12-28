// Shared by the calendar menu mockups and scripts/calendar-menus.cjs: the real app, in dark mode, with a crowded made-up week.
// Start `VITE_SUPABASE_URL= VITE_SUPABASE_ANON_KEY= npx vite` first.
const { chromium } = require('playwright');
const NOW = '2027-01-13T11:20'; // a Wednesday

async function openApp(browser, view, { width = 1440, height = 900, toasts = false } = {}) {
  const p = await (await browser.newContext({ viewport: { width, height }, colorScheme: 'dark', deviceScaleFactor: 2 })).newPage();
  await p.goto(`${process.env.BASE ?? 'http://localhost:5173/'}?seed=sample&now=${NOW}`);
  await p.waitForSelector('.col .item');
  await p.evaluate(async () => {
    const { store } = await import('/src/data/app.ts');
    for (const k of ['blocks', 'entries', 'tasks']) for (const x of store.all(k)) store.remove(k, x.id);
    store.write('timer', store.all('timer')[0]?.id ?? 'singleton', { mode: 'idle', taskId: undefined, entryId: undefined });
    const base = { createdAt: '2027-01-01T00:00:00Z', deletedAt: undefined };
    const d = (n) => `2027-01-${n}`;
    let order = 0;
    const task = (id, title, spaceId, doDate, more = {}) => store.write('tasks', id, { ...base, title, status: 'open', spaceId, order: order++, doDate, ...more });
    const block = (taskId, day, s, e, done) => store.write('blocks', `b-${taskId}-${day}-${s}`, { ...base, taskId, start: `${d(day)}T${s}`, end: `${d(day)}T${e}`, doneAt: done ? `${d(day)}T${e}` : undefined });
    // Several days
    task('paper', 'Research paper', 'uci', d(11), { courseId: 'wr39b', doEnd: d(16), estimate: 600, doneDays: [d(11)], dueAt: d(18) });
    task('midterm', 'Midterm review', 'uci', d(13), { courseId: 'ics33', doEnd: d(15), estimate: 360 });
    task('memorize', 'Memorize lesson 6', 'iok', d(10), { courseId: 'nahw', doEnd: d(14), estimate: 150, doneDays: [d(10), d(11), d(12)] });
    // No time yet
    task('email', 'Email lab partner', 'uci', d(13), { estimate: 15 });
    task('slides', 'Print lecture slides', 'uci', d(13), { courseId: 'ics33', estimate: 15 });
    task('books', 'Renew library books', 'me', d(13), { estimate: 15 });
    task('vocab', 'Vocabulary cards', 'iok', d(13), { courseId: 'nahw', estimate: 45 });
    task('ink', 'Order printer ink', 'me', d(14), { estimate: 15 });
    task('quiz', 'Quiz 2 corrections', 'uci', d(14), { courseId: 'ics33', estimate: 45 });
    task('call', 'Call the bike shop', 'me', d(15), { estimate: 15 });
    task('outline', 'Outline chapter 4', 'iok', d(15), { courseId: 'fiqh', estimate: 60 });
    task('laundry', 'Laundry', 'me', d(16), { estimate: 60 });
    // Due
    task('pset', 'Problem set 2', 'uci', d(13), { courseId: 'ics33', dueAt: `${d(13)}T23:59`, estimate: 90 });
    task('draft', 'Peer review form', 'uci', undefined, { courseId: 'wr39b', dueAt: d(15) });
    task('late', 'Scholarship form', 'uci', undefined, { dueAt: d(21) });
    // On the calendar
    block('pset', 13, '13:00', '14:30');
    task('read', 'Read pages 40–62', 'uci', d(13), { courseId: 'wr39b', status: 'done', completedAt: `${d(13)}T09:45` }); block('read', 13, '08:30', '09:45', true);
    task('groc', 'Groceries', 'me', d(13)); block('groc', 13, '17:00', '17:45');
    block('paper', 11, '13:00', '15:00', true);
    task('lab', 'Lab 2 write-up', 'uci', d(14), { courseId: 'ics33' }); block('lab', 14, '11:30', '13:00');
    task('ex', 'Grammar exercises', 'iok', d(12), { status: 'done', completedAt: `${d(12)}T13:00`, courseId: 'nahw' }); block('ex', 12, '11:30', '13:00', true);
    task('proj', 'Project 1: tests', 'uci', d(15), { courseId: 'ics33' }); block('proj', 15, '14:30', '16:00');
    task('clean', 'Clean the kitchen', 'me', d(16)); block('clean', 16, '13:00', '14:00');
    task('plan', 'Plan the week', 'me', d(10), { status: 'done', completedAt: `${d(10)}T20:00` }); block('plan', 10, '19:00', '20:00', true);
    // Events: one-off and repeating
    store.write('events', 'dentist', { ...base, spaceId: 'me', kind: 'custom', title: 'Dentist', location: 'Suite 210', start: `${d(13)}T15:00`, end: `${d(13)}T16:00` });
    store.write('events', 'group', { ...base, spaceId: 'uci', kind: 'recurring', title: 'Study group', location: 'Library, room 3', start: '2027-01-06T18:30', end: '2027-01-06T19:30', rrule: 'FREQ=WEEKLY;BYDAY=WE' });
  });
  await p.getByRole('button', { name: view, exact: true }).click();
  await p.waitForTimeout(500);
  if (!toasts) await p.addStyleTag({ content: '.toast,.toasts{display:none!important}' });
  return p;
}
module.exports = { chromium, openApp };
