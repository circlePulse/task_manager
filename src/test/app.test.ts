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
