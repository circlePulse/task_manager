import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_NOTIFY, dueReminders, type ReminderData } from '../lib/reminders';

const base = (p: Partial<ReminderData> = {}): ReminderData => ({
  tasks: [], blocks: [], overrides: [], pomodoro: { work: 25, short: 5, long: 15 }, notify: DEFAULT_NOTIFY,
  focus: { 0: [], 1: [], 2: [], 3: [], 4: [], 5: [{ start: '09:00', end: '11:00' }, { start: '11:00', end: '12:00' }], 6: [] },
  ...p,
});
const m = (hm: string) => +hm.slice(0, 2) * 60 + +hm.slice(3);
// 2027-01-15 is a Friday.
const FRI = '2027-01-15';

describe('dueReminders', () => {
  it('warns before focus hours, merging back-to-back ranges', () => {
    const r = dueReminders(base(), FRI, m('08:55'), 0, 1);
    expect(r.map((x) => x.key)).toEqual([`focus:${FRI}:09:00`]);
    expect(r[0].body).toContain('9:00 AM–12:00 PM');
    expect(dueReminders(base(), FRI, m('10:55'), 0, 1)).toEqual([]);
  });
  it('uses a date override instead of the week', () => {
    const data = base({ overrides: [{ from: FRI, to: FRI, ranges: { 5: [{ start: '13:00', end: '14:00' }] } as never }] });
    expect(dueReminders(data, FRI, m('08:55'), 0, 1)).toEqual([]);
    expect(dueReminders(data, FRI, m('12:55'), 0, 1)).toHaveLength(1);
  });
  it('warns before blocks of open tasks only', () => {
    const data = base({
      notify: { ...DEFAULT_NOTIFY, focus: false, lead: 10 },
      tasks: [{ id: 'a', title: 'Essay', status: 'open' }, { id: 'b', title: 'Done thing', status: 'done' }],
      blocks: [{ id: 'x', taskId: 'a', start: `${FRI}T15:00`, end: `${FRI}T16:00` }, { id: 'y', taskId: 'b', start: `${FRI}T15:00`, end: `${FRI}T16:00` }],
    });
    const r = dueReminders(data, FRI, m('14:45'), 0, 15);
    expect(r).toEqual([{ key: `block:x:${FRI}T15:00`, title: 'In 10 minutes: Essay', body: '3:00 PM–4:00 PM', url: '/?task=a' }]);
  });
  it('sums up what is due tomorrow at the chosen time', () => {
    const data = base({ tasks: [
      { id: 'a', title: 'PS 3', status: 'open', dueAt: '2027-01-16T23:59' },
      { id: 'b', title: 'Reading', status: 'open', dueAt: '2027-01-16' },
      { id: 'c', title: 'Old', status: 'done', dueAt: '2027-01-16' },
    ] });
    const r = dueReminders(data, FRI, m('20:00'), 0, 1);
    expect(r).toEqual([{ key: `due:${FRI}`, title: 'Due tomorrow: 2 tasks', body: 'PS 3 · Reading' }]);
    expect(dueReminders({ ...data, notify: { ...DEFAULT_NOTIFY, due: false } }, FRI, m('20:00'), 0, 1)).toEqual([]);
  });
  it('announces the end of a running pomodoro phase, not a paused one', () => {
    const start = '2027-01-15T15:00:00.000Z';
    const end = Date.parse(start) + 25 * 60000;
    const timer = { mode: 'pomodoro', phase: 'work', phaseStartedAt: start, elapsedBeforeMs: 0 };
    expect(dueReminders(base({ timer, notify: { ...DEFAULT_NOTIFY, focus: false } }), FRI, 0, end - 30000, 1).map((r) => r.key)).toEqual([`timer:${start}`]);
    expect(dueReminders(base({ timer: { ...timer, pausedAt: start }, notify: { ...DEFAULT_NOTIFY, focus: false } }), FRI, 0, end - 30000, 1)).toEqual([]);
  });
  it('the push function uses the same code', () => {
    expect(readFileSync('supabase/functions/_shared/reminders.ts', 'utf8')).toBe(readFileSync('src/lib/reminders.ts', 'utf8'));
  });
});
