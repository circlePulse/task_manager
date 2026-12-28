// Changing part of an event's schedule on the laptop keeps the rest of how it repeats.
import { describe, expect, it } from 'vitest';
import { editRule, expandEvents } from '../lib/recur';
import type { CalEvent } from '../data/types';

describe('editing an event\'s rule', () => {
  it('a new time or start leaves the rule alone', () => {
    for (const r of ['FREQ=DAILY', 'FREQ=DAILY;INTERVAL=3', 'FREQ=MONTHLY;BYMONTHDAY=5', 'FREQ=WEEKLY', 'FREQ=WEEKLY;INTERVAL=2;BYDAY=TU']) expect(editRule(r, {})).toBe(r);
    expect(editRule(undefined, {})).toBeUndefined();
  });
  it('new weekdays keep "every 2 weeks" and the end date', () => {
    expect(editRule('FREQ=WEEKLY;INTERVAL=2;BYDAY=TU;UNTIL=20270301T235959Z', { days: [2, 4] })).toBe('FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,TH;UNTIL=20270301T235959Z');
    expect(editRule('FREQ=DAILY;INTERVAL=3', { days: [1] })).toBe('FREQ=WEEKLY;BYDAY=MO');
    expect(editRule('FREQ=DAILY', { days: [] })).toBeUndefined();
  });
  it('an end date is set, changed and taken off', () => {
    expect(editRule('FREQ=DAILY', { until: '2027-02-01' })).toBe('FREQ=DAILY;UNTIL=20270201T235959Z');
    expect(editRule('FREQ=DAILY;UNTIL=20270201T235959Z', { until: '2027-03-01' })).toBe('FREQ=DAILY;UNTIL=20270301T235959Z');
    expect(editRule('FREQ=DAILY;UNTIL=20270201T235959Z', { until: null })).toBe('FREQ=DAILY');
  });
  it('shows what the iPhone makes: every few days, every 2 weeks, monthly, with its last day', () => {
    const dates = (rrule: string, start: string) => expandEvents([{ id: 'e', spaceId: 's', kind: 'recurring', title: 'E', start: `${start}T10:00`, end: `${start}T11:00`, rrule, createdAt: '', updatedAt: '' } as CalEvent], '2027-01-01', '2027-02-10').map((o) => o.date.slice(5));
    expect(dates('FREQ=DAILY;INTERVAL=3;UNTIL=20270110T235959Z', '2027-01-04')).toEqual(['01-04', '01-07', '01-10']);
    expect(dates('FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,TH', '2027-01-05')).toEqual(['01-05', '01-07', '01-19', '01-21', '02-02', '02-04']);
    expect(dates('FREQ=MONTHLY;BYMONTHDAY=5', '2027-01-05')).toEqual(['01-05', '02-05']);
  });
});
