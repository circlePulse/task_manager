import { describe, expect, it } from 'vitest';
import { isPart, partsOn, scheduledParts } from '../lib/group';
import type { Task } from '../data/types';

const T = (id: string, x: Partial<Task> = {}): Task => ({ id, title: id, status: 'open', createdAt: '', order: 0, updatedAt: '', ...x });
const today = '2027-01-16'; // a Saturday
const parent = T('rev', { doDate: today, recurrence: 'FREQ=DAILY' });
const kids = [T('j1', { parentId: 'rev', order: 1 }), T('j2', { parentId: 'rev', order: 2 }), T('kahf', { parentId: 'rev', order: 3, partWeekdays: [5] }), T('dated', { parentId: 'rev', doDate: today })];

describe('parts', () => {
  it('a subtask with dates of its own is not a part', () => {
    expect(isPart(kids[0])).toBe(true);
    expect(isPart(kids[3])).toBe(false);
  });
  it("lists the parent's parts for the day: Kahf only on Fridays", () => {
    expect(partsOn(parent, kids, today).map((k) => k.id)).toEqual(['j1', 'j2']);
    expect(partsOn(parent, kids, '2027-01-15').map((k) => k.id)).toEqual(['j1', 'j2', 'kahf']);
  });
  it('a part blocked today, with its parent in Today, goes to Scheduled at its time', () => {
    const blocks = new Map([['j2', [{ start: `${today}T14:00` }]], ['j1', [{ start: '2027-01-15T09:00' }]]]);
    const s = scheduledParts([parent, ...kids], new Set(['rev']), blocks, today);
    expect(s.map((x) => [x.item.task.id, x.at])).toEqual([['j2', `${today}T14:00`]]);
    // Not when the parent isn't in today's lists, nor once the part is done.
    expect(scheduledParts([parent, ...kids], new Set(), blocks, today)).toEqual([]);
    expect(scheduledParts([parent, { ...kids[1], status: 'done' }], new Set(['rev']), blocks, today)).toEqual([]);
  });
});
