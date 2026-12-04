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
