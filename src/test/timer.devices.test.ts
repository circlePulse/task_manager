// The timer on two devices, when one of them catches up late (spec/SYNC_PROTOCOL.md §6).
import 'fake-indexeddb/auto';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { getTimer, store } from '../data/app';
import { SINGLETON } from '../data/types';
import { advanceTimer, closeLostEntries, pauseTimer, startTimer, stopTimer } from '../data/timer';
import type { Data, WireRecord } from '../data/merge';

// Each test has a day of its own: stamps only ever go forward on a device.
let day = 10;
const on = (time: string) => `2027-01-${day}T${time}`;
const at = (time: string) => new Date(on(time));
const row = (kind: WireRecord['kind'], id: string, data: Data, time: string): WireRecord => {
  const ts = at(time).toISOString();
  return { kind, id, data, clock: Object.fromEntries(Object.keys(data).map((k) => [k, ts])), seq: 1 };
};
/** What another device did, arriving now. */
async function arrive(rows: WireRecord[]) {
  store.attach({ push: async (items) => items, pull: async () => rows, subscribe: () => () => {} });
  await store.sync();
  store.detach();
}
const entry = (id: string) => store.get('entries', id);

describe('the timer on two devices', () => {
  beforeAll(() => store.init());
  beforeEach(async () => {
    day++;
    vi.useFakeTimers({ toFake: ['Date'], now: at('07:04:06') });
    await store.wipe();
    store.write('settings', SINGLETON, { pomodoro: { work: 45, short: 5, long: 15, longEvery: 4, sound: false } } as never);
    store.write('tasks', 'r', { title: 'Riyad', status: 'open', createdAt: 'x', order: 0 });
  });
  afterEach(() => { vi.useRealTimers(); });

  /** The other device ended the first pomodoro on time and started the next one at 7:49:55. */
  const nextRound = (first: string) => [
    row('entries', first, { end: on('07:49:06'), completesPomodoro: true }, '07:49:06'),
    row('entries', 'second', { taskId: 'r', start: on('07:49:55'), source: 'pomodoro' }, '07:49:55'),
    row('timer', SINGLETON, { phase: 'work', round: 2, phaseStartedAt: at('07:49:55').toISOString(), pausedAt: null, elapsedBeforeMs: 0, entryId: 'second' }, '07:49:56'),
  ];

  it('a device that ends a pomodoro late does not undo the next one, started elsewhere', async () => {
    startTimer('r');
    const first = getTimer().entryId!;
    vi.setSystemTime(at('07:55:37'));
    expect(advanceTimer()).toBe('work');
    expect(advanceTimer()).toBe('break');
    expect(advanceTimer()).toBe(null);
    await arrive(nextRound(first));
    expect(getTimer()).toMatchObject({ mode: 'pomodoro', phase: 'work', round: 2, entryId: 'second' });
    expect(getTimer().pausedAt).toBeUndefined();
    closeLostEntries();
    expect(entry('second')!.end).toBeUndefined();
    vi.setSystemTime(at('08:00:00'));
    stopTimer();
    expect(entry('second')!.end).toBe(on('08:00:00'));
  });

  it('nor a pause or a stop made elsewhere before the pomodoro ran out', async () => {
    startTimer('r');
    const first = getTimer().entryId!;
    vi.setSystemTime(at('07:55:37'));
    advanceTimer();
    await arrive([
      row('entries', first, { end: on('07:30:00') }, '07:30:00'),
      row('timer', SINGLETON, { mode: 'idle', taskId: null, phase: null, round: null, phaseStartedAt: null, pausedAt: null, elapsedBeforeMs: null, entryId: null }, '07:30:00'),
    ]);
    expect(getTimer().mode).toBe('idle');
    expect(entry(first)!.end).toBe(on('07:30:00'));
  });

  it('a press settles every field, so a late device changes none of them', async () => {
    startTimer('r');
    const first = getTimer().entryId!;
    vi.setSystemTime(at('07:30:00'));
    pauseTimer();
    await arrive([
      row('timer', SINGLETON, { phase: 'short', phaseStartedAt: at('07:49:06').toISOString(), elapsedBeforeMs: 0, entryId: null }, '07:04:07'),
      row('entries', first, { end: on('07:49:06'), completesPomodoro: true }, '07:04:07'),
    ]);
    expect(getTimer()).toMatchObject({ phase: 'work', round: 1, elapsedBeforeMs: 1554000, pausedAt: at('07:30:00').toISOString() });
    expect(entry(first)).toMatchObject({ end: on('07:30:00') });
    expect(entry(first)!.completesPomodoro).toBeUndefined();
  });

  const idleAt = (time: string) => row('timer', SINGLETON, { mode: 'idle', entryId: null }, time);
  const run = (id: string, start: string, source: string, end?: string) =>
    row('entries', id, { taskId: 'r', start: on(start), source, ...(end ? { end: on(end) } : {}) }, start);

  it('an entry the timer lost ends where the timer next ran', async () => {
    vi.setSystemTime(at('20:30:00'));
    await arrive([run('lost', '07:49:55', 'pomodoro'), run('tick', '08:00:00', 'manual', '08:05:00'), run('next', '08:11:21', 'pomodoro', '08:13:07'), idleAt('10:06:10')]);
    closeLostEntries();
    expect(entry('lost')!.end).toBe(on('08:11:21'));
  });

  it('or after one pomodoro; a plain timer, when the timer last changed', async () => {
    vi.setSystemTime(at('20:30:00'));
    await arrive([run('plain', '09:00:00', 'timer'), idleAt('10:06:10')]);
    closeLostEntries();
    expect(entry('plain')!.end).toBe(on('10:06:10'));
    store.remove('entries', 'plain');
    await arrive([run('pomo', '09:00:00', 'pomodoro'), idleAt('10:06:10')]);
    closeLostEntries();
    expect(entry('pomo')!.end).toBe(on('09:45:00'));
  });

  it('its real end, arriving later, wins', async () => {
    vi.setSystemTime(at('20:30:00'));
    await arrive([run('lost', '09:00:00', 'timer'), idleAt('10:06:10')]);
    closeLostEntries();
    await arrive([row('entries', 'lost', { end: on('09:10:00') }, '09:10:00')]);
    expect(entry('lost')!.end).toBe(on('09:10:00'));
  });

  it('the running entry, and one newer than what is known of the timer, are left alone', async () => {
    vi.setSystemTime(at('10:00:00'));
    await arrive([idleAt('09:00:00'), run('elsewhere', '09:59:00', 'timer')]);
    closeLostEntries();
    expect(entry('elsewhere')!.end).toBeUndefined();
    store.remove('entries', 'elsewhere');
    startTimer('r', 'stopwatch');
    closeLostEntries();
    expect(entry(getTimer().entryId!)!.end).toBeUndefined();
    pauseTimer();
  });
});
