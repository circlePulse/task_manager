import { describe, expect, it } from 'vitest';
import { anchorRule, buildRule, describeRepeat, firstOccurrence, nextOccurrence, readRepeat, ruleParts, shortRepeat } from '../lib/repeat';

describe('repeat schedules', () => {
  it('describes them', () => {
    expect(describeRepeat({ recurrence: 'FREQ=DAILY' })).toBe('Every day');
    expect(describeRepeat({ recurrence: 'FREQ=DAILY;INTERVAL=3' })).toBe('Every 3 days');
    expect(describeRepeat({ recurrence: 'FREQ=WEEKLY;BYDAY=MO,WE,FR' })).toBe('Every Mon, Wed, Fri');
    expect(describeRepeat({ recurrence: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR' })).toBe('Every weekday');
    expect(describeRepeat({ recurrence: 'FREQ=WEEKLY;INTERVAL=2;BYDAY=TU' })).toBe('Every 2 weeks on Tuesday');
    expect(describeRepeat({ recurrence: 'FREQ=MONTHLY;BYMONTHDAY=15' })).toBe('Monthly on the 15th');
    expect(describeRepeat({ repeatAfter: 3 })).toBe('3 days after it’s done');
    expect(shortRepeat({ recurrence: 'FREQ=WEEKLY;BYDAY=MO,WE,FR' })).toBe('Mon, Wed, Fri');
    expect(shortRepeat({ repeatAfter: 3 })).toBe('3 days after done');
  });
  it('round-trips the parts', () => {
    const p = ruleParts('FREQ=WEEKLY;INTERVAL=2;BYDAY=FR,MO')!;
    expect(p).toEqual({ freq: 'WEEKLY', interval: 2, days: [1, 5], monthDay: undefined });
    expect(buildRule(p)).toBe('FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,FR');
  });
});

describe('the next date', () => {
  it('fixed: the next calendar date after the do day and the day done', () => {
    // Every 3 days from Tue Jan 12; done on time → Fri Jan 15; done late on Thu Jan 14 → still Fri.
    expect(nextOccurrence({ doDate: '2027-01-12', recurrence: 'FREQ=DAILY;INTERVAL=3' }, '2027-01-12')).toBe('2027-01-15');
    expect(nextOccurrence({ doDate: '2027-01-12', recurrence: 'FREQ=DAILY;INTERVAL=3' }, '2027-01-14')).toBe('2027-01-15');
    // Mon/Wed/Fri, Monday's done on Tuesday → Wednesday.
    expect(nextOccurrence({ doDate: '2027-01-11', recurrence: 'FREQ=WEEKLY;BYDAY=MO,WE,FR' }, '2027-01-12')).toBe('2027-01-13');
    // Daily, done early (do day tomorrow) → the day after the do day.
    expect(nextOccurrence({ doDate: '2027-01-16', recurrence: 'FREQ=DAILY' }, '2027-01-15')).toBe('2027-01-17');
  });
  it('after done: counted from the day it was done', () => {
    expect(nextOccurrence({ doDate: '2027-01-12', repeatAfter: 3 }, '2027-01-14')).toBe('2027-01-17');
  });
  it('first date of a new schedule', () => {
    expect(firstOccurrence('FREQ=WEEKLY;BYDAY=MO,WE,FR', undefined, '2027-01-16')).toBe('2027-01-18');
    expect(firstOccurrence('FREQ=DAILY;INTERVAL=3', undefined, '2027-01-16')).toBe('2027-01-16');
    expect(firstOccurrence('FREQ=MONTHLY;BYMONTHDAY=1', undefined, '2027-01-16')).toBe('2027-02-01');
  });
});

describe('quick add words', () => {
  const r = (s: string) => readRepeat(s.split(' '), 0);
  it('reads them', () => {
    expect(r('every day')).toEqual({ rule: 'FREQ=DAILY', used: 2 });
    expect(r('weekly review')).toBeNull();
    expect(r('every 3 days')).toEqual({ rule: 'FREQ=DAILY;INTERVAL=3', used: 3 });
    expect(r('every other week')).toEqual({ rule: 'FREQ=WEEKLY;INTERVAL=2', used: 3 });
    expect(r('every mon wed fri')).toEqual({ rule: 'FREQ=WEEKLY;BYDAY=MO,WE,FR', used: 4 });
    expect(r('every tue and thu pages')).toEqual({ rule: 'FREQ=WEEKLY;BYDAY=TU,TH', used: 4 });
    expect(r('every weekday')).toEqual({ rule: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', used: 2 });
    expect(r('every time')).toBeNull();
    expect(anchorRule('FREQ=WEEKLY', '2027-01-19')).toBe('FREQ=WEEKLY;BYDAY=TU');
    expect(anchorRule('FREQ=MONTHLY', '2027-01-19')).toBe('FREQ=MONTHLY;BYMONTHDAY=19');
  });
});
