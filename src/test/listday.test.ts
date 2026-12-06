// The task lists follow the calendar's day: its list's heading, and stepping weeks in week view.
import { describe, expect, it } from 'vitest';
import { dayListTitle, stepWeek } from '../lib/dates';
import { groupTasks } from '../lib/group';
import type { Task } from '../data/types';

describe('the list day', () => {
  const today = '2027-01-13'; // a Wednesday
  it('names the list by day', () => {
    expect(dayListTitle(today, today)).toBe('Today');
    expect(dayListTitle('2027-01-14', today)).toBe('Tomorrow');
    expect(dayListTitle('2027-01-15', today)).toBe('Friday');
    expect(dayListTitle('2027-01-11', today)).toBe('Not done');
  });
  it('steps weeks keeping the weekday, and lands on today in its week', () => {
    expect(stepWeek('2027-01-14', 1, today, 1)).toBe('2027-01-21');
    expect(stepWeek('2027-01-21', -1, today, 1)).toBe(today);
    expect(stepWeek('2027-01-06', 1, today, 0)).toBe(today);
  });
  it('lists another day: what is on it, and nothing rolled in', () => {
    const t = (id: string, doDate: string): Task => ({ id, title: id, status: 'open', doDate, order: 0, createdAt: '', updatedAt: '' } as Task);
    const tasks = [t('old', '2027-01-10'), t('fri', '2027-01-15')];
    expect(groupTasks(tasks, '2027-01-15', undefined, new Map(), today).today.map((i) => i.task.id)).toEqual(['fri']);
    expect(groupTasks(tasks, today).today.map((i) => i.task.id)).toEqual(['old']);
  });
});

describe('a day gone by', () => {
  it('parts ticked that day, with their blocks ticked, are done that day, not still on the calendar', async () => {
    const { dayLists } = await import('../lib/occur');
    const base = { status: 'open', order: 0, createdAt: '', updatedAt: '' };
    const paper = { ...base, id: 'paper', title: 'Final Paper', doDate: '2027-01-08', doEnd: '2027-01-14', doneDays: ['2027-01-12'] } as unknown as Task;
    const part = { ...base, id: 'outline', title: 'Outline', parentId: 'paper', doneDays: ['2027-01-12'] } as unknown as Task;
    const blocks = new Map([['outline', [{ start: '2027-01-12T16:30', doneAt: '2027-01-12T17:30' }]]]);
    const L = dayLists([paper, part], blocks, '2027-01-12', '2027-01-13');
    expect(L.calendar).toEqual([]);
    expect(L.done.map((i) => i.task.id)).toEqual(['paper']);
  });
});
