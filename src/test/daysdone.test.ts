import { describe, expect, test } from 'vitest';
import { doneOnDay, missedDays, spanDays, spanProgress } from '../lib/span';
import { finishedOn } from '../lib/group';
import type { Task } from '../data/types';

const task = (p: Partial<Task>): Task => ({ id: 't', title: 'Final paper', status: 'open', createdAt: '2026-12-01T09:00', order: 0, ...p } as Task);

describe('multi-day tasks: done for a day', () => {
  const t = task({ doDate: '2026-12-03', doEnd: '2026-12-08', daysDone: ['2026-12-04'] });
  test('its days', () => {
    expect(spanDays(t)).toEqual(['2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08']);
    expect(spanDays(task({ doDate: '2026-12-03' }))).toEqual(['2026-12-03']);
  });
  test('a day marked done; the task stays open', () => {
    expect(doneOnDay(t, '2026-12-04')).toBe(true);
    expect(doneOnDay(t, '2026-12-05')).toBe(false);
    expect(finishedOn(t, '2026-12-04')).toBe(true);
    expect(finishedOn(t, '2026-12-05')).toBe(false);
    expect(t.status).toBe('open');
  });
  test('a past day not marked done is missed', () => {
    expect(missedDays(t, '2026-12-04')).toEqual(['2026-12-03']);
    expect(missedDays(t, '2026-12-06')).toEqual(['2026-12-03', '2026-12-05']);
    expect(spanProgress(t, '2026-12-06')).toEqual({ done: 1, missed: 2, of: 6 });
  });
  test('a one-day task has no days to tick', () => {
    const one = task({ doDate: '2026-12-04', daysDone: ['2026-12-04'] });
    expect(doneOnDay(one, '2026-12-04')).toBe(false);
    expect(missedDays(one, '2026-12-10')).toEqual([]);
  });
});
