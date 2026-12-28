import { describe, expect, it } from 'vitest';
import { groupTasks, spansOn } from '../lib/group';
import { moveSpan, spanDay } from '../lib/span';
import type { Task } from '../data/types';

const task = (p: Partial<Task>): Task => ({ id: 'a', title: 'A', status: 'open', createdAt: '2027-01-01T00:00', order: 0, updatedAt: '', ...p });

describe('multi-day tasks', () => {
  const t = task({ doDate: '2027-01-14', doEnd: '2027-01-17' });
  it('numbers the days', () => {
    expect(spanDay(t, '2027-01-15')).toEqual({ n: 2, of: 4 });
    expect(spanDay(t, '2027-01-18')).toBeUndefined();
    expect(spanDay(task({ doDate: '2027-01-15' }), '2027-01-15')).toBeUndefined();
  });
  it('stays in Today without rolling over until the last day passes', () => {
    expect(groupTasks([t], '2027-01-15').today[0].rolledFrom).toBeUndefined();
    expect(groupTasks([t], '2027-01-19').today[0].rolledFrom).toBe('2027-01-17');
  });
  it("is a bar above every one of its days, in the order they start, and no other day's", () => {
    const later = task({ id: 'b', doDate: '2027-01-15', doEnd: '2027-01-16', spaceId: 's' });
    const others = [task({ id: 'c', doDate: '2027-01-15' }), task({ id: 'd', status: 'done', doDate: '2027-01-14', doEnd: '2027-01-17' })];
    const on = (day: string, space?: string) => spansOn([later, ...others, t], day, space).map((x) => x.id);
    expect(on('2027-01-13')).toEqual([]);
    expect(on('2027-01-14')).toEqual(['a']);
    expect(on('2027-01-15')).toEqual(['a', 'b']);
    expect(on('2027-01-17')).toEqual(['a']);
    expect(on('2027-01-15', 's')).toEqual(['b']);
  });
  it('moves as a whole', () => {
    expect(moveSpan(t, '2027-01-20')).toEqual({ doDate: '2027-01-20', doEnd: '2027-01-23' });
    expect(moveSpan(t, undefined)).toEqual({ doDate: undefined, doEnd: undefined });
  });
  it("under way, moves only the days still ahead", () => {
    // 14th to 17th, on the 15th: pushed a day, the 14th stays and it ends on the 18th.
    expect(moveSpan(t, "2027-01-16", "2027-01-15")).toEqual({ doDate: "2027-01-14", doEnd: "2027-01-18" });
    // Before it starts, the whole range moves.
    expect(moveSpan(t, "2027-01-20", "2027-01-10")).toEqual({ doDate: "2027-01-20", doEnd: "2027-01-23" });
  });
});
