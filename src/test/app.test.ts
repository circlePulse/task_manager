import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { skipOccurrence, store } from '../data/app';

describe('repeating tasks', () => {
  it('skip marks its next day skipped (not done, not missed); the series stays put; undo', async () => {
    await store.init();
    store.write('tasks', 'wr', { title: 'Weekly review', status: 'open', createdAt: 'x', order: 0, doDate: '2027-01-17', recurrence: 'FREQ=WEEKLY;BYDAY=SU' });
    const r = skipOccurrence('wr', '2027-01-17')!;
    expect([r.skipped, r.next]).toEqual(['2027-01-17', '2027-01-24']);
    expect(store.get('tasks', 'wr')).toMatchObject({ doDate: '2027-01-17', status: 'open', skipDays: ['2027-01-17'] });
    r.undo();
    expect(store.get('tasks', 'wr')?.skipDays).toBeUndefined();
  });
  it('does nothing for a task that does not repeat', () => {
    store.write('tasks', 'once', { title: 'Once', status: 'open', createdAt: 'x', order: 0, doDate: '2027-01-17' });
    expect(skipOccurrence('once')).toBeUndefined();
  });
});

describe('lookups by task', () => {
  it('group blocks by task and refresh when data changes', async () => {
    const { byTask } = await import('../data/app');
    store.write('blocks', 'b1', { taskId: 'wr', start: '2027-01-24T19:00', end: '2027-01-24T20:00' });
    expect(byTask('blocks').get('wr')?.map((b) => b.id)).toEqual(['b1']);
    store.write('blocks', 'b2', { taskId: 'wr', start: '2027-01-25T19:00', end: '2027-01-25T20:00' });
    expect(byTask('blocks').get('wr')?.length).toBe(2);
    store.remove('blocks', 'b1');
    expect(byTask('blocks').get('wr')?.map((b) => b.id)).toEqual(['b2']);
  });
});

describe('subtasks and multi-day tasks', () => {
  it('a subtask takes its parent space; completing the parent completes it, undo reopens it', async () => {
    const { addTask, setDone, subtasksOf, deleteTask } = await import('../data/app');
    store.write('tasks', 'p', { title: 'Essay', status: 'open', createdAt: 'x', order: 0, spaceId: 'uci', courseId: 'wr' });
    const a = addTask({ title: 'Outline' }, 'p');
    const b = addTask({ title: 'Sources' }, 'p');
    expect(subtasksOf('p').map((t) => t.id)).toEqual([a, b]);
    expect(store.get('tasks', a)).toMatchObject({ parentId: 'p', spaceId: 'uci', courseId: 'wr' });
    setDone(b, true);
    setDone('p', true);
    expect(store.get('tasks', a)?.status).toBe('done');
    setDone('p', false);
    expect(store.get('tasks', a)?.status).toBe('open');
    expect(store.get('tasks', b)?.status).toBe('done'); // it was done before, so it stays done
    expect(deleteTask('p').sort()).toEqual(['p', a, b].sort());
  });
  it('moving the first day of a multi-day task moves the range', async () => {
    const { updateTask } = await import('../data/app');
    store.write('tasks', 'm', { title: 'Study', status: 'open', createdAt: 'x', order: 0, doDate: '2027-01-14', doEnd: '2027-01-16' });
    updateTask('m', { doDate: '2027-01-20' });
    expect(store.get('tasks', 'm')).toMatchObject({ doDate: '2027-01-20', doEnd: '2027-01-22' });
    updateTask('m', { doDate: undefined });
    expect(store.get('tasks', 'm')?.doEnd).toBeUndefined();
  });
});

describe('moving the do day', () => {
  it('takes the blocks on that day along, but not blocks on other days', async () => {
    const { updateTask } = await import('../data/app');
    store.write('tasks', 'mv', { title: 'Move me', status: 'open', createdAt: 'x', order: 0, doDate: '2027-01-15' });
    store.write('blocks', 'on', { taskId: 'mv', start: '2027-01-15T19:30', end: '2027-01-15T20:30' });
    store.write('blocks', 'off', { taskId: 'mv', start: '2027-01-18T09:00', end: '2027-01-18T10:00' });
    updateTask('mv', { doDate: '2027-01-16' });
    expect(store.get('blocks', 'on')).toMatchObject({ start: '2027-01-16T19:30', end: '2027-01-16T20:30' });
    expect(store.get('blocks', 'off')?.start).toBe('2027-01-18T09:00');
    updateTask('mv', { doDate: '2027-01-20' }, { keepBlocks: true });
    expect(store.get('blocks', 'on')?.start).toBe('2027-01-16T19:30');
  });
});

describe('terms', () => {
  it('plans a term: a copied class is separate, a continued one spans both and skips the break', async () => {
    const { createTerm, syncCourseMeetings, activeCourses } = await import('../data/terms');
    const { expandEvents } = await import('../lib/recur');
    store.write('terms', 's1', { spaceId: 'sem', name: 'Year 2 · Semester 1', start: '2026-08-31', end: '2027-01-22' });
    store.write('courses', 'nahw', { spaceId: 'sem', name: 'Nahw', alias: 'nahw', termIds: ['s1'] });
    store.write('courses', 'riyad', { spaceId: 'sem', name: 'Riyad', alias: 'ri', termIds: ['s1'] });
    for (const c of ['nahw', 'riyad']) store.write('events', `${c}-m`, { spaceId: 'sem', courseId: c, kind: 'class', title: c, start: '2026-08-31T08:00', end: '2026-08-31T10:00', rrule: 'FREQ=WEEKLY;BYDAY=MO' });
    syncCourseMeetings('nahw'); syncCourseMeetings('riyad');
    const s2 = createTerm('sem', 'Year 2 · Semester 2', '2027-02-01', '2027-06-18', [{ courseId: 'nahw', mode: 'copy' }, { courseId: 'riyad', mode: 'continue' }]);
    const copies = store.all('courses').filter((c) => c.alias === 'nahw');
    expect(copies.map((c) => c.termIds)).toEqual(expect.arrayContaining([['s1'], [s2]]));
    const copy = copies.find((c) => c.termIds?.includes(s2))!;
    store.write('courses', copy.id, { name: 'Sarf' });
    expect(store.get('courses', 'nahw')?.name).toBe('Nahw');
    expect(store.get('courses', 'riyad')?.termIds).toEqual(['s1', s2]);
    const riyad = store.all('events').filter((e) => e.courseId === 'riyad');
    expect(expandEvents(riyad, '2027-01-18', '2027-02-08').map((o) => o.date)).toEqual(['2027-01-18', '2027-02-01', '2027-02-08']);
    const nahw = store.all('events').filter((e) => e.courseId === 'nahw');
    expect(expandEvents(nahw, '2027-01-18', '2027-02-08').map((o) => o.date)).toEqual(['2027-01-18']);
    // Quick add: in semester 2, "nahw" means the copy.
    expect(activeCourses(store.all('courses'), '2027-02-10').find((c) => c.alias === 'nahw')?.id).toBe(copy.id);
  });
});

describe('repeating tasks come back', () => {
  it('ticking a day: that day is done with its parts, the series stays put; the next day follows; undo', async () => {
    const { tickOn, addTask } = await import('../data/app');
    const { ymd, addDays } = await import('../lib/dates');
    const today = ymd(new Date());
    store.write('tasks', 'wo', { title: 'Workout', status: 'open', createdAt: 'x', order: 0, doDate: today, repeatAfter: 3, doc: { type: 'doc', content: [] } });
    const a = addTask({ title: 'Pushups' }, 'wo');
    const b = addTask({ title: 'Pullups' }, 'wo');
    tickOn(a, today);
    const r = tickOn('wo', today)!;
    expect(r.next).toBe(addDays(today, 3));
    expect(store.get('tasks', 'wo')).toMatchObject({ status: 'open', doDate: today, doneDays: [today], doc: { type: 'doc', content: [] } });
    expect([store.get('tasks', a)?.doneDays, store.get('tasks', b)?.doneDays]).toEqual([[today], [today]]);
    r.undo();
    expect(store.get('tasks', 'wo')?.doneDays).toBeUndefined();
    // Only what the tick did is undone: Pushups was ticked on its own.
    expect([store.get('tasks', a)?.doneDays, store.get('tasks', b)?.doneDays]).toEqual([[today], undefined]);
  });

});

describe('the day model in the store', () => {
  it('moving one day of a series: only that day moves; moving it again keeps its original day; undo', async () => {
    const { moveOccurrence } = await import('../data/app');
    store.write('tasks', 'mv', { title: 'Review', status: 'open', createdAt: 'x', order: 0, doDate: '2027-01-06', recurrence: 'FREQ=WEEKLY;BYDAY=WE' });
    const undo = moveOccurrence('mv', '2027-01-13', '2027-01-14')!;
    moveOccurrence('mv', '2027-01-14', '2027-01-15');
    expect(store.get('tasks', 'mv')).toMatchObject({ doDate: '2027-01-06', movedDays: { '2027-01-13': '2027-01-15' } });
    moveOccurrence('mv', '2027-01-15', '2027-01-13');
    expect(store.get('tasks', 'mv')?.movedDays).toBeUndefined();
    undo();
  });
  it('older data: a part of a repeating task ticked for good becomes ticked on its day', async () => {
    const { normalizeDays } = await import('../data/app');
    store.write('tasks', 'qr', { title: 'Quran', status: 'open', createdAt: 'x', order: 0, doDate: '2027-01-01', recurrence: 'FREQ=DAILY' });
    store.write('tasks', 'jz', { title: 'Juz', status: 'done', completedAt: '2027-01-12T08:00', createdAt: 'x', order: 0, parentId: 'qr' });
    normalizeDays();
    expect(store.get('tasks', 'jz')).toMatchObject({ status: 'open', doneDays: ['2027-01-12'] });
    expect(store.get('tasks', 'jz')?.completedAt).toBeUndefined();
  });
  it("a block never moves a repeating task's day; a one-off task's only block does", async () => {
    const { moveBlock } = await import('../data/app');
    store.write('tasks', 'rp', { title: 'Gym', status: 'open', createdAt: 'x', order: 0, doDate: '2027-01-04', recurrence: 'FREQ=DAILY' });
    store.write('blocks', 'brp', { taskId: 'rp', start: '2027-01-13T09:00', end: '2027-01-13T10:00' });
    moveBlock('brp', '2027-01-20T09:00', '2027-01-20T10:00');
    expect(store.get('tasks', 'rp')?.doDate).toBe('2027-01-04');
    store.write('tasks', 'on', { title: 'Once', status: 'open', createdAt: 'x', order: 0, doDate: '2027-01-13' });
    store.write('blocks', 'bon', { taskId: 'on', start: '2027-01-13T09:00', end: '2027-01-13T10:00' });
    moveBlock('bon', '2027-01-20T09:00', '2027-01-20T10:00');
    expect(store.get('tasks', 'on')?.doDate).toBe('2027-01-20');
  });
});

describe('moving (spec/RULES.md §9)', () => {
  it("a repeating task's moved day takes that day's blocks with it, its parts' too; undo puts them back", async () => {
    const { moveOccurrence } = await import('../data/app');
    store.write('tasks', 'wk', { title: 'Workout', status: 'open', createdAt: 'x', order: 0, doDate: '2027-02-01', recurrence: 'FREQ=DAILY' });
    store.write('tasks', 'pu', { title: 'Pull-ups', status: 'open', createdAt: 'x', order: 0, parentId: 'wk' });
    store.write('blocks', 'bwk', { taskId: 'wk', start: '2027-02-03T17:00', end: '2027-02-03T18:00' });
    store.write('blocks', 'bpu', { taskId: 'pu', start: '2027-02-03T06:30', end: '2027-02-03T06:45' });
    store.write('blocks', 'bpu2', { taskId: 'pu', start: '2027-02-04T06:30', end: '2027-02-04T06:45' });
    const undo = moveOccurrence('wk', '2027-02-03', '2027-02-05')!;
    expect(store.get('blocks', 'bwk')).toMatchObject({ start: '2027-02-05T17:00', end: '2027-02-05T18:00' });
    expect(store.get('blocks', 'bpu')?.start).toBe('2027-02-05T06:30');
    expect(store.get('blocks', 'bpu2')?.start).toBe('2027-02-04T06:30');
    undo();
    expect(store.get('blocks', 'bwk')?.start).toBe('2027-02-03T17:00');
    expect(store.get('blocks', 'bpu')?.start).toBe('2027-02-03T06:30');
  });
  it("moving a one-day task moves its parts' blocks on that day too", async () => {
    const { updateTask } = await import('../data/app');
    store.write('tasks', 'lab', { title: 'Lab', status: 'open', createdAt: 'x', order: 0, doDate: '2027-02-10' });
    store.write('tasks', 'data', { title: 'Data', status: 'open', createdAt: 'x', order: 0, parentId: 'lab' });
    store.write('blocks', 'bd', { taskId: 'data', start: '2027-02-10T10:00', end: '2027-02-10T11:00' });
    updateTask('lab', { doDate: '2027-02-12' });
    expect(store.get('blocks', 'bd')?.start).toBe('2027-02-12T10:00');
  });
  it("a multi-day task's block dropped outside its range moves only the block", async () => {
    const { moveBlock } = await import('../data/app');
    store.write('tasks', 'ess', { title: 'Essay', status: 'open', createdAt: 'x', order: 0, doDate: '2027-02-15', doEnd: '2027-02-17' });
    store.write('blocks', 'be', { taskId: 'ess', start: '2027-02-16T09:00', end: '2027-02-16T10:00' });
    moveBlock('be', '2027-02-20T09:00', '2027-02-20T10:00');
    expect(store.get('tasks', 'ess')).toMatchObject({ doDate: '2027-02-15', doEnd: '2027-02-17' });
  });
});

describe("a repeating task's subtasks (spec/RULES.md §4)", () => {
  it('a day given to a new one becomes that weekday', async () => {
    const { addTask } = await import('../data/app');
    store.write('tasks', 'qu', { title: 'Quran', status: 'open', createdAt: 'x', order: 0, doDate: '2027-01-01', recurrence: 'FREQ=DAILY' });
    const k = addTask({ title: 'Kahf', doDate: '2027-01-15' }, 'qu'); // a Friday
    expect(store.get('tasks', k)).toMatchObject({ parentId: 'qu', partWeekdays: [5] });
    expect(store.get('tasks', k)?.doDate).toBeUndefined();
  });
  it('a time with no day blocks today and keeps it on all the days', async () => {
    const { addTask } = await import('../data/app');
    store.write('tasks', 'st', { title: 'Morning', status: 'open', createdAt: 'x', order: 0, doDate: '2027-01-01', recurrence: 'FREQ=DAILY' });
    const k = addTask({ title: 'Stretch', doDate: '2027-01-15', assumedToday: true, block: { start: '2027-01-15T15:00', end: '2027-01-15T16:00' } }, 'st');
    expect(store.get('tasks', k)?.partWeekdays).toBeUndefined();
    expect(store.get('tasks', k)?.doDate).toBeUndefined();
    expect(store.all('blocks').filter((b) => b.taskId === k)).toHaveLength(1);
  });
  it('older data: one with a date of its own becomes that weekday', async () => {
    const { normalizeDays } = await import('../data/app');
    store.write('tasks', 'old', { title: 'Mulk', status: 'open', createdAt: 'x', order: 0, parentId: 'qu', doDate: '2027-01-17' }); // a Sunday
    normalizeDays();
    expect(store.get('tasks', 'old')).toMatchObject({ partWeekdays: [0] });
    expect(store.get('tasks', 'old')?.doDate).toBeUndefined();
  });
});
