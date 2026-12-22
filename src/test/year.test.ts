import { describe, expect, it } from 'vitest';
import type { Task, Term, TimeEntry } from '../data/types';
import { barsOf, duesIn, type MonthData } from '../lib/month';
import { aboutWeek, hourTicks, monthThings, placeMarks, trackedWeeks, weeksIn } from '../lib/year';

const task = (id: string, o: Partial<Task>): Task => ({ id, title: id, status: 'open', spaceId: 'uni', order: 0, createdAt: '', updatedAt: '', ...o }) as Task;
const term = (id: string, o: Partial<Term>): Term => ({ id, name: id, spaceId: 'uni', start: '2027-01-04', end: '2027-03-19', updatedAt: '', ...o }) as Term;
const data = (o: Partial<MonthData>): MonthData => ({ tasks: [], blocks: new Map(), events: [], terms: [], overrides: [], ...o });
const entry = (id: string, start: string, end: string | undefined, spaceId?: string): TimeEntry => ({ id, start, end, spaceId, source: 'timer', updatedAt: '' }) as TimeEntry;

describe('names in Rows and Timeline', () => {
  it('puts a name on its bar when it fits, else after it', () => {
    expect(placeMarks([{ x: 0, w: 100, text: 60, holds: true }, { x: 300, w: 20, text: 60, holds: true }], { lanes: 1, right: 1000 }))
      .toEqual([{ lane: 0, label: 'in' }, { lane: 0, label: 'after' }]);
  });
  it('puts it before the mark when the edge would cut it off', () => {
    expect(placeMarks([{ x: 960, w: 12, text: 80 }], { lanes: 1, right: 1000 })).toEqual([{ lane: 0, label: 'before' }]);
  });
  it('moves to the next line instead of overlapping, and leaves out what fits on none', () => {
    const m = { x: 100, w: 12, text: 80 };
    expect(placeMarks([m, m, m, { ...m, x: 300 }], { lanes: 2, right: 1000 })).toEqual([{ lane: 0, label: 'after' }, { lane: 1, label: 'after' }, undefined, { lane: 0, label: 'after' }]);
  });
  it('counts a name before its mark as taking that room', () => {
    const [a, b] = placeMarks([{ x: 960, w: 12, text: 80 }, { x: 880, w: 12, text: 10 }], { lanes: 2, right: 1000 });
    expect([a!.lane, b!.lane]).toEqual([0, 1]);
  });
});

describe('a month in Rows', () => {
  const d = data({
    tasks: [task('Trip', { doDate: '2026-12-26', doEnd: '2027-01-03' }), task('Passport', { dueAt: '2027-01-12' }), task('Quiz', { dueAt: '2027-02-01T10:00' }), task('Old', { dueAt: '2027-01-13', status: 'done' })],
    terms: [term('Winter', {}), term('Year-long', { start: '2026-09-01', end: '2027-06-01' })],
  });
  it('names bars (cut to the month), terms that start, then due dates', () => {
    const things = monthThings(barsOf(d), d.terms, duesIn(d.tasks, '2026-08-01', '2027-07-31'), '2027-01');
    expect(things.map((t) => [t.kind, t.title, t.from, t.to])).toEqual([
      ['bar', 'Trip', '2027-01-01', '2027-01-03'], ['start', 'Winter starts', '2027-01-04', '2027-01-04'], ['due', 'Passport', '2027-01-12', '2027-01-12'],
    ]);
  });
});

describe('weeks in Timeline', () => {
  it('covers the whole range, from the week its first day is in', () => {
    const w = weeksIn('2026-08-01', '2027-07-31', 1);
    expect([w[0], w[1], w[w.length - 1], w.length]).toEqual(['2026-07-27', '2026-08-03', '2027-07-26', 53]);
    expect(weeksIn('2026-08-01', '2027-07-31', 0)[0]).toBe('2026-07-26');
  });
  it('says what a week holds', () => {
    const d = data({
      tasks: [task('Midterm', { dueAt: '2027-02-11T09:00' }), task('Applications', { doDate: '2027-01-18', doEnd: '2027-01-29' })],
      terms: [term('Winter', { finals: '2027-03-13' })],
      overrides: [{ id: 'r', label: 'Ramadan', from: '2027-02-08', to: '2027-03-09', ranges: {}, updatedAt: '' }] as MonthData['overrides'],
    });
    const say = (w: string) => aboutWeek(d, w).map((r) => `${r.title}: ${r.note}`);
    expect(say('2027-02-08')).toEqual(['Midterm: Thu', 'Ramadan: starts Mon', 'Winter: week 6 of 11']);
    expect(say('2027-01-25')).toEqual(['Applications: ends Fri', 'Winter: week 4 of 11']);
    expect(say('2027-02-15')).toEqual(['Ramadan: all week', 'Winter: week 7 of 11']);
    expect(say('2027-03-15')).toEqual(['Winter: finals']);
    expect(say('2027-04-05')).toEqual([]);
  });
});

describe('tracked hours by week', () => {
  const weeks = weeksIn('2026-12-14', '2026-12-27', 1), at = new Date('2026-12-22T10:00');
  const entries = [
    entry('a', '2026-12-14T09:00', '2026-12-14T11:00', 'uni'), entry('b', '2026-12-20T23:00', '2026-12-21T01:00', 'me'),
    entry('c', '2026-12-22T09:30', undefined, 'uni'), entry('d', '2026-12-13T09:00', '2026-12-13T10:00', 'uni'), entry('e', '2026-12-15T09:00', '2026-12-15T09:30'),
  ];
  const H = 3600000, sum = (f?: string) => trackedWeeks(entries, (e) => e.spaceId, weeks, ['uni', 'me'], at, f).map((w) => [w.start, w.ms / H, w.parts.map((p) => [p.spaceId, p.ms / H])]);
  it('adds up each space, in the spaces’ order, by the day it started', () => {
    expect(sum()).toEqual([['2026-12-14', 4.5, [['uni', 2], ['me', 2], [undefined, 0.5]]], ['2026-12-21', 0.5, [['uni', 0.5]]]]);
  });
  it('keeps to one space when filtered', () => { expect(sum('me')).toEqual([['2026-12-14', 2, [['me', 2]]], ['2026-12-21', 0, []]]); });
  it('marks round hours up to the top', () => {
    expect([hourTicks(0.4), hourTicks(3.2), hourTicks(18), hourTicks(37), hourTicks(90)]).toEqual([[1], [1, 2, 3, 4], [5, 10, 15, 20], [10, 20, 30, 40], [25, 50, 75, 100]]);
  });
});
