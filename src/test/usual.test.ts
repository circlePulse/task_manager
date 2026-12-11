import 'fake-indexeddb/auto';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { store } from '../data/app';
import { ensureUsualBlocks, setUsual, usualId } from '../data/usual';

// spec/SCHEDULE.md decision 3: a repeating task's usual time gives each of its days a block.
describe('usual time', () => {
  afterAll(() => vi.useRealTimers());
  const mine = () => store.all('blocks').filter((b) => b.taskId === 'gym').map((b) => `${b.start.slice(5)}-${b.end.slice(11)}`).sort();

  it('makes a block on each of its days ahead, once', async () => {
    vi.useFakeTimers({ now: new Date('2027-01-18T08:00:00'), toFake: ['Date'] }); // a Monday
    await store.init();
    store.write('tasks', 'gym', { title: 'Gym', status: 'open', createdAt: 'x', order: 0, doDate: '2027-01-04', recurrence: 'FREQ=WEEKLY;BYDAY=MO,TH', estimate: 60 });
    setUsual('gym', '16:30');
    expect(mine().slice(0, 3)).toEqual(['01-18T16:30-17:30', '01-21T16:30-17:30', '01-25T16:30-17:30']);
    expect(mine().length).toBe(6); // three weeks
    ensureUsualBlocks();
    expect(mine().length).toBe(6);
    // Made with the oldest stamp: a change anywhere else wins.
    expect(store.peek('blocks', usualId('gym', '2027-01-18'))).toBeTruthy();
  });

  it('a day moved by hand or deleted stays so; changing the time moves the others', () => {
    store.write('blocks', usualId('gym', '2027-01-21'), { start: '2027-01-21T07:00', end: '2027-01-21T08:00' });
    store.remove('blocks', usualId('gym', '2027-01-25'));
    ensureUsualBlocks();
    const undo = setUsual('gym', '18:00', 45);
    expect(mine().slice(0, 3)).toEqual(['01-18T18:00-18:45', '01-21T07:00-08:00', '01-28T18:00-18:45']);
    expect(store.get('tasks', 'gym')).toMatchObject({ usualAt: '18:00', estimate: 45 });
    undo();
    expect(mine()[0]).toBe('01-18T16:30-17:30');
    expect(store.get('tasks', 'gym')?.usualAt).toBe('16:30');
  });

  it('clearing it removes the untouched blocks; a day off its rule loses its block', () => {
    store.write('tasks', 'gym', { recurrence: 'FREQ=WEEKLY;BYDAY=MO' });
    ensureUsualBlocks();
    expect(mine().some((x) => x.startsWith('01-28'))).toBe(false);
    setUsual('gym', undefined);
    expect(mine()).toEqual(['01-21T07:00-08:00']);
  });
});
