import { describe, expect, it } from 'vitest';
import { defaultTerm, nextName, rangesFor, suggestNext, termState, weekOf } from '../lib/terms';
import { expandEvents } from '../lib/recur';

describe('term names', () => {
  it('follows quarters and semesters', () => {
    expect(nextName('Fall 2026', 'quarter')).toBe('Winter 2027');
    expect(nextName('Winter 2027', 'quarter')).toBe('Spring 2027');
    expect(nextName('Spring 2027', 'quarter')).toBe('Fall 2027');
    expect(nextName('Fall 2026', 'semester')).toBe('Spring 2027');
    expect(nextName('Spring 2027', 'semester')).toBe('Fall 2027');
  });
  it('counts semesters within years, and plain numbers', () => {
    expect(nextName('Year 2 · Semester 1', 'semester')).toBe('Year 2 · Semester 2');
    expect(nextName('Year 2 · Semester 2', 'semester')).toBe('Year 3 · Semester 1');
    expect(nextName('Semester 3', 'semester')).toBe('Semester 4');
    expect(nextName('Term 3', 'custom')).toBe('Term 4');
    expect(nextName('Intensive', 'custom')).toBe('Intensive (next)');
  });
});

describe('suggesting the next term', () => {
  it('copies the last term’s length and the break before it', () => {
    const terms = [{ name: 'Fall 2026', start: '2026-09-24', end: '2026-12-11' }, { name: 'Winter 2027', start: '2027-01-05', end: '2027-03-19' }];
    expect(suggestNext(terms, 'quarter', '2027-02-01')).toEqual({ name: 'Spring 2027', start: '2027-04-13', end: '2027-06-25' });
  });
  it('skips summer: a Fall term after Spring starts in the fall', () => {
    const terms = [{ name: 'Winter 2027', start: '2027-01-05', end: '2027-03-19' }, { name: 'Spring 2027', start: '2027-03-29', end: '2027-06-10' }];
    expect(suggestNext(terms, 'quarter', '2027-04-01')).toEqual({ name: 'Fall 2027', start: '2027-09-20', end: '2027-12-02' });
  });
  it('after a year, the same slot starts on its date a year on', () => {
    const terms = [{ name: 'Year 2 · Semester 1', start: '2026-08-31', end: '2027-01-22' }, { name: 'Year 2 · Semester 2', start: '2027-02-01', end: '2027-06-25' }];
    expect(suggestNext(terms, 'semester', '2027-06-01')).toEqual({ name: 'Year 3 · Semester 1', start: '2027-08-31', end: '2028-01-22' });
  });
  it('with one term, a ten-day break', () => {
    expect(suggestNext([{ name: 'Year 2 · Semester 1', start: '2026-08-31', end: '2027-01-22' }], 'semester', '2026-12-01'))
      .toEqual({ name: 'Year 2 · Semester 2', start: '2027-02-01', end: '2027-06-25' });
  });
  it('with none, starts next Monday for the usual length', () => {
    expect(suggestNext([], 'quarter', '2027-01-15')).toEqual({ name: 'Winter 2027', start: '2027-01-18', end: '2027-04-02' });
    expect(suggestNext([], 'custom', '2027-01-15', 6).end).toBe('2027-02-26');
  });
});

describe('where a term stands', () => {
  const w = { name: 'Winter 2027', start: '2027-01-05', end: '2027-03-19' };
  it('state, week and which to show first', () => {
    expect([termState(w, '2027-01-04'), termState(w, '2027-02-15'), termState(w, '2027-03-20')]).toEqual(['next', 'now', 'past']);
    expect(weekOf(w, '2027-02-15')).toEqual({ n: 6, of: 11 });
    const s = { name: 'Spring 2027', start: '2027-03-30', end: '2027-06-11' };
    expect(defaultTerm([s, w], '2027-02-15')).toBe(w);
    expect(defaultTerm([s, w], '2027-03-25')).toBe(s);
  });
});

describe('a year-long class', () => {
  it('meets only inside its terms, skipping the break', () => {
    const within = rangesFor([{ start: '2027-02-01', end: '2027-06-18' }, { start: '2026-08-31', end: '2027-01-22' }]);
    expect(within).toEqual([{ from: '2026-08-31', to: '2027-01-22' }, { from: '2027-02-01', to: '2027-06-18' }]);
    const ev = { id: 'e', updatedAt: '', spaceId: 's', kind: 'class' as const, title: 'Riyad', start: '2026-08-31T08:00', end: '2026-08-31T10:00', rrule: 'FREQ=WEEKLY;BYDAY=MO;UNTIL=20270618T235959Z', within };
    const dates = expandEvents([ev], '2027-01-15', '2027-02-10').map((o) => o.date);
    expect(dates).toEqual(['2027-01-18', '2027-02-01', '2027-02-08']);
  });
});
