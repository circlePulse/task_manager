import 'fake-indexeddb/auto';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { atLeastQuarter, blockLength, roundUpQuarter, store } from '../data/app';

// spec/RULES.md §13: calendar time in quarter hours.
describe('quarter hours', () => {
  afterAll(() => vi.useRealTimers());
  it('rounds lengths the app works out up to 15, never under 15', () => {
    expect([roundUpQuarter(6), roundUpQuarter(15), roundUpQuarter(126), roundUpQuarter(60)]).toEqual([15, 15, 135, 60]);
    expect(atLeastQuarter(92, 117)).toBe(117); // 1:32–1:57 kept
    expect(atLeastQuarter(92, 100)).toBe(107);
  });
  it("a repeating parent's block is what's left of it on the day it's dropped on", async () => {
    vi.useFakeTimers({ now: new Date('2027-01-18T20:00:00'), toFake: ['Date'] });
    await store.init();
    store.write('tasks', 'anki', { title: 'Anki', status: 'open', createdAt: 'x', order: 0, doDate: '2027-01-01', recurrence: 'FREQ=DAILY' });
    store.write('tasks', 'a1', { title: 'Cards', status: 'open', createdAt: 'x', order: 1, parentId: 'anki', estimate: 96 });
    store.write('tasks', 'a2', { title: 'Review', status: 'open', createdAt: 'x', order: 2, parentId: 'anki', estimate: 30, doneDays: ['2027-01-18'] });
    store.write('tasks', 'a1', { doneDays: ['2027-01-18'] });
    expect(blockLength('anki', '2027-01-18')).toBe(15); // nothing left today: the shortest, not 1 h
    expect(blockLength('anki', '2027-01-19')).toBe(135); // 2h 06m tomorrow → 2h 15m
  });
});
