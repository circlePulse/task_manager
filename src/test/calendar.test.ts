import { describe, expect, it } from 'vitest';
import { focusLeft } from '../ui/Calendar';
import { groupTasks } from '../lib/group';
import type { Task } from '../data/types';

describe('focus left while dragging', () => {
  const ranges = [{ start: '19:30', end: '21:00' }];
  const m = (hhmm: string) => +hhmm.slice(0, 2) * 60 + +hhmm.slice(3);
  it('counts the free focus time left in the stretch the block lands in', () => {
    // 7:30–9:00 focus; a block 7:30–8:30 exists; dropping 8:30–9:00 fills it.
    expect(focusLeft(ranges, [[m('19:30'), m('20:30')]], m('20:30'), m('21:00'))).toBe(0);
    expect(focusLeft(ranges, [], m('19:30'), m('20:30'))).toBe(30);
    // Overlapping blocks are not double-counted.
    expect(focusLeft(ranges, [[m('19:30'), m('20:00')], [m('19:45'), m('20:15')]], m('20:15'), m('20:30'))).toBe(30);
  });
  it('is null outside focus hours', () => {
    expect(focusLeft(ranges, [], m('15:00'), m('16:00'))).toBeNull();
  });
});

describe('finished tasks in Today', () => {
  const T = (p: Partial<Task>): Task => ({ id: 'x', title: 'x', status: 'open', createdAt: '', order: 0, updatedAt: '', doDate: '2027-01-15', ...p });
  it('sink below open tasks, most recently finished first', () => {
    const g = groupTasks([
      T({ id: 'done1', status: 'done', completedAt: '2027-01-15T09:00', order: -5 }),
      T({ id: 'open2', order: 2 }),
      T({ id: 'done2', status: 'done', completedAt: '2027-01-15T11:00', order: -9 }),
      T({ id: 'open1', order: 1 }),
    ], '2027-01-15');
    expect(g.today.map((i) => i.task.id)).toEqual(['open1', 'open2', 'done2', 'done1']);
  });
});
