import 'fake-indexeddb/auto';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { store } from '../data/app';
import { addEventFromParsed, eventToTask, routineBlocker, taskToRoutine } from '../data/convert';
import { parseQuickAdd } from '../lib/parse';

// spec/SCHEDULE.md decisions 4 and 7.
describe('events and tasks, both ways', () => {
  afterAll(() => vi.useRealTimers());
  const ctx = { today: '2027-01-18', courses: [], spaces: [], defaultBlockMinutes: 60 };

  it('"@" makes an event; it repeats, a routine', async () => {
    vi.useFakeTimers({ now: new Date('2027-01-18T08:00:00'), toFake: ['Date'] }); // Monday
    await store.init();
    store.write('spaces', 'sp', { name: 'Personal', color: '#888', order: 0 } as never);
    const one = parseQuickAdd('@ dentist thu 2pm', ctx);
    expect(one).toMatchObject({ event: true, title: 'Dentist' });
    expect(parseQuickAdd('dentist thu 2pm', ctx).event).toBeUndefined();
    const e1 = store.get('events', addEventFromParsed(one)!.id)!;
    expect(e1).toMatchObject({ kind: 'custom', start: '2027-01-21T14:00', end: '2027-01-21T15:00', spaceId: 'sp' });
    const r = parseQuickAdd('@jiu-jitsu every tue thu 6:30-8:30pm', ctx);
    const e2 = store.get('events', addEventFromParsed(r)!.id)!;
    expect(e2).toMatchObject({ kind: 'recurring', title: 'Jiu-jitsu', start: '2027-01-19T18:30', end: '2027-01-19T20:30' });
    expect(e2.rrule).toMatch(/BYDAY=TU,TH/);
  });

  it('a routine becomes a repeating task with that usual time, and back', () => {
    const ev = store.all('events').find((e) => e.title === 'Jiu-jitsu')!;
    const r = eventToTask(ev);
    const t = store.get('tasks', r.id)!;
    expect(t).toMatchObject({ title: 'Jiu-jitsu', usualAt: '18:30', estimate: 120, doDate: '2027-01-19', spaceId: 'sp' });
    expect(store.get('events', ev.id)).toBeUndefined();
    expect(store.all('blocks').filter((b) => b.taskId === t.id).length).toBeGreaterThan(3);
    const back = taskToRoutine(t)!;
    expect(store.get('tasks', t.id)).toBeUndefined();
    expect(store.all('blocks').filter((b) => b.taskId === t.id)).toEqual([]);
    expect(store.get('events', back.id)).toMatchObject({ start: '2027-01-19T18:30', end: '2027-01-19T20:30' });
    back.undo();
    expect(store.get('tasks', t.id)).toBeTruthy();
    r.undo();
  });

  it('a one-off event becomes a task with a block; tasks counted from done stay tasks', () => {
    const ev = store.all('events').find((e) => e.title === 'Dentist')!;
    const id = eventToTask(ev).id;
    expect(store.all('blocks').filter((b) => b.taskId === id).map((b) => b.start)).toEqual(['2027-01-21T14:00']);
    store.write('tasks', 'x', { title: 'Water plants', status: 'open', createdAt: 'x', order: 0, doDate: '2027-01-18', repeatAfter: 3 });
    expect(routineBlocker(store.get('tasks', 'x')!)).toBeTruthy();
  });
});
