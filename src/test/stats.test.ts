import { describe, expect, it } from 'vitest';
import { totalsByClass, weeklyTotals } from '../lib/stats';
import type { TimeEntry } from '../data/types';
import { localDTs } from '../lib/dates';

const E = (id: string, taskId: string, start: string, mins: number): TimeEntry => ({
  // End times are local, as the app stores them (not UTC).
  id, taskId, start, end: localDTs(new Date(Date.parse(start) + mins * 60000)), source: 'timer', updatedAt: '',
});
const at = new Date('2027-01-15T15:00:00');
const entries = [E('1', 'p1', '2027-01-15T14:00:00', 50), E('2', 'nahw', '2027-01-12T18:00:00', 30), E('3', 'p1', '2027-01-05T10:00:00', 60), E('4', 'free', '2027-01-14T09:00:00', 20)];

describe('stats', () => {
  it('totals tracked time per week, oldest first', () => {
    const w = weeklyTotals(entries, '2027-01-11', 3, at);
    expect(w.map((x) => [x.start, x.ms / 60000])).toEqual([['2026-12-28', 0], ['2027-01-04', 60], ['2027-01-11', 100]]);
  });
  it('totals by class, falling back to the space', () => {
    const tasks = [
      { id: 'p1', courseId: 'ics', spaceId: 'uci' }, { id: 'nahw', courseId: 'nahw', spaceId: 'iok' }, { id: 'free', spaceId: 'me' },
    ].map((t) => ({ ...t, title: t.id, status: 'open', createdAt: '', order: 0, updatedAt: '' })) as never;
    const courses = [{ id: 'ics', name: 'ICS 33', spaceId: 'uci', alias: 'ics33', updatedAt: '' }, { id: 'nahw', name: 'Naḥw', spaceId: 'iok', alias: 'nahw', updatedAt: '' }];
    const spaces = [{ id: 'uci', name: 'UCI', color: '#2f6fd6', order: 0, updatedAt: '' }, { id: 'me', name: 'Personal', color: '#6b7470', order: 2, updatedAt: '' }];
    const r = totalsByClass(entries, tasks, courses, spaces, '2027-01-11', '2027-01-17', at);
    expect(r.map((x) => [x.label, x.ms / 60000])).toEqual([['ICS 33', 50], ['Naḥw', 30], ['Personal (no class)', 20]]);
    // Time on a class or a space with no task, from the Timer section.
    const loose: TimeEntry[] = [
      { id: '5', courseId: 'nahw', start: '2027-01-13T08:00:00', end: '2027-01-13T08:40:00', source: 'pomodoro', updatedAt: '' },
      { id: '6', spaceId: 'uci', start: '2027-01-13T09:00:00', end: '2027-01-13T09:15:00', source: 'timer', updatedAt: '' },
    ];
    const r2 = totalsByClass([...entries, ...loose], tasks, courses, spaces, '2027-01-11', '2027-01-17', at);
    expect(r2.map((x) => [x.label, x.ms / 60000])).toEqual([['Naḥw', 70], ['ICS 33', 50], ['Personal (no class)', 20], ['UCI (no class)', 15]]);
  });
});
