import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_PREFS, dueReminders, isQuiet, withDefaults, type DevicePrefs, type ReminderData } from '../lib/reminders';

const fx = JSON.parse(readFileSync('spec/fixtures/reminders.json', 'utf8'));

describe('reminders (shared cases, spec/fixtures/reminders.json)', () => {
  for (const c of fx.cases) {
    it(c.name, () => {
      const data: ReminderData = { ...fx.data, timer: c.timer, prefs: withDefaults(c.prefs) };
      const got = dueReminders(data, c.date, c.minutes, 0, c.window).map((r) => [r.key, r.title]);
      expect(got).toEqual(c.expect);
    });
  }
});

describe('reminders', () => {
  it('keeps a device’s other choices when one group is saved', () => {
    const p = withDefaults({ blocks: { lead: 15 } as DevicePrefs['blocks'] });
    expect(p.blocks).toEqual({ ...DEFAULT_PREFS.blocks, lead: 15 });
    expect(p.events).toEqual(DEFAULT_PREFS.events);
  });
  it('starts from the old synced choices', () => {
    const p = withDefaults(null, { focus: false, blocks: true, due: true, dueAt: '21:00', lead: 10 });
    expect([p.focus.on, p.blocks.lead, p.evening.at]).toEqual([false, 10, '21:00']);
  });
  it('quiet hours across midnight, and all weekend', () => {
    const p = withDefaults({ quiet: { on: true, from: '23:00', to: '07:00', weekends: false } });
    expect([isQuiet(p, '2027-01-15', 23 * 60 + 30), isQuiet(p, '2027-01-15', 6 * 60), isQuiet(p, '2027-01-15', 12 * 60)]).toEqual([true, true, false]);
    expect(isQuiet({ ...p, quiet: { ...p.quiet, weekends: true } }, '2027-01-16', 12 * 60)).toBe(true);
  });
  it('announces the end of a running pomodoro phase, not a paused one, even in quiet hours', () => {
    const start = '2027-01-15T15:00:00.000Z';
    const end = Date.parse(start) + 25 * 60000;
    const timer = { mode: 'pomodoro', phase: 'work', phaseStartedAt: start, elapsedBeforeMs: 0 };
    const base: ReminderData = { tasks: [], blocks: [], overrides: [], pomodoro: { work: 25, short: 5, long: 15 }, prefs: withDefaults({ focus: { on: false, lead: 0 }, quiet: { on: true, from: '00:00', to: '23:59', weekends: false } }) };
    expect(dueReminders({ ...base, timer }, '2027-01-15', 0, end - 30000, 1).map((r) => r.key)).toEqual([`timer:${start}`]);
    expect(dueReminders({ ...base, timer: { ...timer, pausedAt: start } }, '2027-01-15', 0, end - 30000, 1)).toEqual([]);
  });
  it('the push function uses the same code', () => {
    expect(readFileSync('supabase/functions/_shared/reminders.ts', 'utf8')).toBe(readFileSync('src/lib/reminders.ts', 'utf8'));
  });
});
