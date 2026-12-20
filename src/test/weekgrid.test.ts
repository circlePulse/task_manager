import { describe, expect, it } from 'vitest';
import { weeklyOverlays } from '../ui/RoutineView';
import type { CalEvent } from '../data/types';

const ev = (id: string, start: string, rrule?: string, extra: Partial<CalEvent> = {}): CalEvent =>
  ({ id, spaceId: 's', kind: 'recurring', title: id, start: `${start}T10:00`, end: `${start}T11:00`, rrule, createdAt: '', updatedAt: '', ...extra }) as CalEvent;

describe('My week: "Every week" is the week as it is now', () => {
  const today = '2026-12-20';
  const events = [
    ev('gym', '2026-11-02', 'FREQ=WEEKLY;BYDAY=MO,WE'),
    ev('spring class', '2027-03-30', 'FREQ=WEEKLY;BYDAY=TU,TH;UNTIL=20270612T235959Z', { courseId: 'c1', kind: 'class' }),
    ev('fall class', '2026-09-24', 'FREQ=WEEKLY;BYDAY=MO;UNTIL=20261211T235959Z', { courseId: 'c2', kind: 'class' }),
    ev('starts tuesday', '2026-12-22', 'FREQ=WEEKLY;BYDAY=TU'),
    ev('one-off', '2026-12-21'),
  ];
  const shown = new Set(weeklyOverlays(events, today).map((o) => o.ev.id));
  it('shows what runs this week', () => { expect(shown.has('gym')).toBe(true); expect(shown.has('starts tuesday')).toBe(true); });
  it("leaves out a class whose term hasn't started, one that's over, and one-off events", () => {
    expect(shown.has('spring class')).toBe(false);
    expect(shown.has('fall class')).toBe(false);
    expect(shown.has('one-off')).toBe(false);
  });
});
