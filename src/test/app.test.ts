import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { skipOccurrence, store } from '../data/app';

describe('repeating tasks', () => {
  it('skip moves a weekly task to its next date without completing it', async () => {
    await store.init();
    store.write('tasks', 'wr', { title: 'Weekly review', status: 'open', createdAt: 'x', order: 0, doDate: '2027-01-17', recurrence: 'FREQ=WEEKLY;BYDAY=SU' });
    expect(skipOccurrence('wr')).toBe('2027-01-24');
    expect(store.get('tasks', 'wr')).toMatchObject({ doDate: '2027-01-24', status: 'open' });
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
  it('done: logs today, moves to the next date, reopens subtasks, keeps notes; undo restores', async () => {
    const { setDone, addTask, subtasksOf } = await import('../data/app');
    const { ymd, addDays } = await import('../lib/dates');
    const today = ymd(new Date());
    store.write('tasks', 'wo', { title: 'Workout', status: 'open', createdAt: 'x', order: 0, doDate: today, repeatAfter: 3, doc: { type: 'doc', content: [] } });
    const a = addTask({ title: 'Pushups' }, 'wo');
    addTask({ title: 'Pullups' }, 'wo');
    setDone(a, true);
    const next = setDone('wo', true);
    expect(next).toBe(addDays(today, 3));
    expect(store.get('tasks', 'wo')).toMatchObject({ status: 'open', doDate: addDays(today, 3), completions: [today], doc: { type: 'doc', content: [] } });
    expect(subtasksOf('wo').map((k) => k.status)).toEqual(['open', 'open']);
    setDone('wo', false);
    expect(store.get('tasks', 'wo')?.doDate).toBe(today);
    expect(store.get('tasks', 'wo')?.completions).toBeUndefined();
    expect(subtasksOf('wo').map((k) => k.status)).toEqual(['done', 'open']);
  });
});
