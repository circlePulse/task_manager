import 'fake-indexeddb/auto';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { getSettings, getTimer, store, targetOf } from '../data/app';
import { advanceTimer, chime, pauseTimer, resumeTimer, startTimer, stopTimer } from '../data/timer';

const live = () => store.all('entries');

describe('timer targets', () => {
  beforeAll(async () => {
    await store.init();
    store.write('spaces', 'uci', { name: 'UCI', color: '#2f6fd6', order: 0 });
    store.write('courses', 'ics', { name: 'ICS 33', alias: 'ics33', spaceId: 'uci' });
    store.write('tasks', 'p1', { title: 'Project 1', status: 'open', createdAt: 'x', order: 0, courseId: 'ics', spaceId: 'uci' });
  });
  afterEach(() => {
    stopTimer();
    for (const e of live()) store.remove('entries', e.id);
    vi.useRealTimers();
  });

  it('a free timer saves no time entry, through pause, resume and stop', () => {
    startTimer(undefined, 'stopwatch');
    expect(getTimer()).toMatchObject({ mode: 'stopwatch' });
    expect(getTimer().entryId).toBeUndefined();
    pauseTimer(); resumeTimer(); stopTimer();
    expect(live()).toEqual([]);
    expect(targetOf({}).label).toBeUndefined();
  });

  it('a pomodoro on a class logs entries on the class, with no task', () => {
    vi.useFakeTimers({ now: new Date('2027-01-15T10:00:00') });
    startTimer({ courseId: 'ics' });
    expect(getTimer()).toMatchObject({ mode: 'pomodoro', courseId: 'ics' });
    expect(getTimer().taskId).toBeUndefined();
    vi.setSystemTime(new Date('2027-01-15T10:26:00'));
    expect(advanceTimer()).toBe('work');
    const [e] = live();
    expect(e).toMatchObject({ courseId: 'ics', source: 'pomodoro', completesPomodoro: true, start: '2027-01-15T10:00:00', end: '2027-01-15T10:25:00' });
    expect(e.taskId).toBeUndefined();
    expect(e.spaceId).toBeUndefined();
    expect(targetOf(e).label).toBe('ICS 33');
  });

  it('a space target logs on the space; a task wins over a class', () => {
    startTimer({ spaceId: 'uci' }, 'stopwatch');
    expect(live()[0]).toMatchObject({ spaceId: 'uci', source: 'timer' });
    expect(targetOf(getTimer()).label).toBe('UCI');
    startTimer({ taskId: 'p1', courseId: 'ics' });
    expect(getTimer()).toMatchObject({ taskId: 'p1' });
    expect(getTimer().courseId).toBeUndefined();
    const onTask = live().find((x) => x.taskId === 'p1');
    expect(onTask?.courseId).toBeUndefined();
    expect(targetOf(getTimer()).label).toBe('Project 1');
  });

  it('stopping clears the class and space from the timer', () => {
    startTimer({ courseId: 'ics' });
    stopTimer();
    expect(getTimer()).toMatchObject({ mode: 'idle' });
    expect(getTimer().courseId).toBeUndefined();
    expect(getTimer().spaceId).toBeUndefined();
  });

  it('in the Mac app the app plays the sound, told which phase ended, and not with the sound off', () => {
    const heard: string[] = [], made = vi.fn();
    vi.stubGlobal('window', { plannerApp: { phaseEnded: (at: string) => heard.push(at) }, AudioContext: made });
    chime('2027-01-15T18:00:00.000Z');
    store.write('settings', 'singleton', { pomodoro: { ...getSettings().pomodoro, sound: false } });
    chime('2027-01-15T18:25:00.000Z');
    store.write('settings', 'singleton', { pomodoro: { ...getSettings().pomodoro, sound: true } });
    vi.unstubAllGlobals();
    expect(heard).toEqual(['2027-01-15T18:00:00.000Z']);
    expect(made).not.toHaveBeenCalled();
  });
});
