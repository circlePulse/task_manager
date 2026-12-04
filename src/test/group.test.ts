import { describe, expect, it } from 'vitest';
import { groupTasks } from '../lib/group';
import type { Task } from '../data/types';
import { dueLabel } from '../lib/dates';

const T = (p: Partial<Task>): Task => ({ id: Math.random().toString(36), title: 'x', status: 'open', createdAt: '2027-01-10T09:00', order: 0, updatedAt: '', ...p });

describe('rail groups', () => {
  const today = '2027-01-15';
  it('sorts tasks by do day and due date', () => {
    const g = groupTasks([
      T({ id: 'a', doDate: today }),
      T({ id: 'b', dueAt: '2027-01-21' }),
      T({ id: 'c', dueAt: '2027-01-20' }),
      T({ id: 'd', doDate: '2027-01-17' }),
      T({ id: 'e' }),
      T({ id: 'f', doDate: '2027-01-12' }),
      T({ id: 'g', status: 'done', doDate: today, completedAt: '2027-01-15T09:00' }),
      T({ id: 'h', status: 'done', doDate: '2027-01-14', completedAt: '2027-01-14T09:00' }),
    ], today);
    expect(g.today.map((i) => i.task.id).sort()).toEqual(['a', 'f', 'g']);
    expect(g.today.find((i) => i.task.id === 'f')!.rolledFrom).toBe('2027-01-12');
    expect(g.needsDay.map((i) => i.task.id)).toEqual(['c', 'b']);
    expect(g.later.map((i) => i.task.id)).toEqual(['d']);
    expect(g.inbox.map((i) => i.task.id)).toEqual(['e']);
  });
  it('space filter hides other spaces', () => {
    const g = groupTasks([T({ id: 'a', spaceId: 'uci', doDate: today }), T({ id: 'b', spaceId: 'iok', doDate: today })], today, 'iok');
    expect(g.today.map((i) => i.task.id)).toEqual(['b']);
  });
  it('due labels match the mockups', () => {
    expect(dueLabel('2027-01-19T23:59', today)).toBe('Due Tue');
    expect(dueLabel('2027-01-20', today)).toBe('Due Wed · 5 days');
    expect(dueLabel('2027-01-18', today)).toBe('Due Mon');
    expect(dueLabel('2027-01-14', today)).toBe('Overdue 1 day');
  });
});
