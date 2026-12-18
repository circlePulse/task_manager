import { describe, expect, it } from 'vitest';
import { groupTasks, splitScheduled, unscheduledOn } from '../lib/group';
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
  it('repeating tasks wait in Routines, and show on days ahead only if set to', () => {
    const quran = T({ id: 'q', doDate: '2027-01-16', recurrence: 'FREQ=DAILY' });
    const workout = T({ id: 'w', doDate: '2027-01-16', repeatAfter: 3 });
    const g = groupTasks([quran, workout], today);
    expect(g.later.map((i) => i.task.id)).toEqual([]);
    // Both wait in the folded Routines list, to plan ahead from.
    expect(g.everyDay.map((i) => i.task.id).sort()).toEqual(['q', 'w']);
    // Ahead of today: only a repeat set to Show on days ahead.
    expect(unscheduledOn([quran, workout], new Map(), '2027-01-16', today).map((t) => t.id)).toEqual([]);
    expect(unscheduledOn([quran, { ...workout, showAhead: true }], new Map(), '2027-01-16', today).map((t) => t.id)).toEqual(['w']);
    // On its day it shows as usual.
    expect(groupTasks([quran], '2027-01-16').today.map((i) => i.task.id)).toEqual(['q']);
    expect(unscheduledOn([quran], new Map(), '2027-01-16', '2027-01-16').map((t) => t.id)).toEqual(['q']);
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

describe('scheduled tasks', () => {
  const T = (id: string, p: Partial<Task> = {}): Task => ({ id, title: id, status: 'open', createdAt: '2027-01-01T00:00', order: 0, updatedAt: '', ...p });
  const today = '2027-01-15';
  const blocks = new Map([['a', [{ start: '2027-01-15T19:00' }]], ['b', [{ start: '2027-01-15T09:00' }, { start: '2027-01-16T09:00' }]], ['c', [{ start: '2027-01-16T10:00' }]]]);
  it('moves tasks with a block today out of Today, earliest first', () => {
    const items = [T('a', { doDate: today }), T('b', { doDate: today }), T('c', { doDate: today }), T('d', { doDate: today, status: 'done' })].map((task) => ({ task }));
    const s = splitScheduled(items, blocks, today);
    expect(s.today.map((i) => i.task.id)).toEqual(['c', 'd']);
    expect(s.scheduled.map((i) => i.task.id)).toEqual(['b', 'a']);
  });
  it('the top of a day in the week shows its unblocked one-day tasks, plus rolled-over ones on today; a block on a later day plans it', () => {
    const tasks = [T('a', { doDate: today }), T('c', { doDate: today }), T('old', { doDate: '2027-01-12' }), T('sat', { doDate: '2027-01-16' }), T('multi', { doDate: today, doEnd: '2027-01-17' })];
    expect(unscheduledOn(tasks, blocks, today, today).map((t) => t.id)).toEqual(['old']);
    expect(unscheduledOn(tasks, blocks, '2027-01-16', today).map((t) => t.id)).toEqual(['sat']);
  });
});

describe('the strip above the calendar reads the day\'s list (spec/RULES.md §10)', () => {
  const T = (p: Partial<Task>) => ({ status: 'open', createdAt: '', updatedAt: '', order: 0, title: p.id, ...p }) as Task;
  const today = '2027-01-13';
  const tasks = [
    T({ id: 'call', doDate: today }),
    T({ id: 'lab', doDate: today }), T({ id: 'p1', parentId: 'lab' }),
    T({ id: 'paper', doDate: today, doEnd: '2027-01-15' }),
    T({ id: 'units', parentId: 'paper', doDate: today }),
    T({ id: 'anki', doDate: '2027-01-01', recurrence: 'FREQ=DAILY' }),
    T({ id: 'quran', doDate: '2027-01-01', recurrence: 'FREQ=DAILY', showAhead: true }),
  ];
  const blocks = new Map([['p1', [{ start: `${today}T10:00` }]]]);
  const ids = (xs: Task[]) => xs.map((t) => t.id).sort();
  it('today: what\'s in the day\'s list; not covered tasks, not multi-day ones (bars)', () => {
    // lab is covered (its part is blocked); paper is a bar; units has its own day.
    expect(ids(unscheduledOn(tasks, blocks, today, today))).toEqual(['anki', 'call', 'quran', 'units']);
  });
  it('a later day: repeats only with Show on days ahead', () => {
    expect(ids(unscheduledOn(tasks, blocks, '2027-01-14', today))).toEqual(['quran']);
  });
});
