// Moving one occurrence of a repeating event: it leaves its old slot and shows at the new time.
import { describe, expect, it } from 'vitest';
import { expandEvents } from '../lib/recur';
import type { CalEvent } from '../data/types';

const gym = (over: Partial<CalEvent> = {}): CalEvent => ({
  id: 'gym', spaceId: 's', kind: 'recurring', title: 'Gym', start: '2027-01-04T07:00', end: '2027-01-04T08:00',
  rrule: 'FREQ=WEEKLY;BYDAY=MO,WE', createdAt: '', updatedAt: '', ...over,
} as CalEvent);

describe('moved event occurrences', () => {
  it('shows a moved occurrence at its new time and day, and not at its old one', () => {
    const ev = gym({ moved: { '2027-01-06': { start: '2027-01-07T18:00', end: '2027-01-07T19:00' } } });
    const occ = expandEvents([ev], '2027-01-04', '2027-01-10').map((o) => [o.date, o.start.slice(11), o.orig ?? '']);
    expect(occ).toEqual([['2027-01-04', '07:00', ''], ['2027-01-07', '18:00', '2027-01-06']]);
  });
  it('a moved occurrence skipped (by either date) is gone', () => {
    const moved = { '2027-01-06': { start: '2027-01-07T18:00', end: '2027-01-07T19:00' } };
    expect(expandEvents([gym({ moved, exdates: ['2027-01-06'] })], '2027-01-04', '2027-01-10')).toHaveLength(1);
    expect(expandEvents([gym({ moved, exdates: ['2027-01-07'] })], '2027-01-04', '2027-01-10')).toHaveLength(1);
  });
  it('a moved occurrence shows when only its new day is in the range', () => {
    const ev = gym({ moved: { '2027-01-06': { start: '2027-01-12T09:00', end: '2027-01-12T10:00' } } });
    expect(expandEvents([ev], '2027-01-12', '2027-01-12').map((o) => o.start)).toEqual(['2027-01-12T09:00']);
  });
});
