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
