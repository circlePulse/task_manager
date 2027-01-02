// Pomodoro and stopwatch. The timer is a synced record, so a timer started on the
// laptop is running on the phone too. Phase changes are computed from timestamps,
// so any device that notices a phase ended writes the same values.
import { getSettings, getTimer, newId, now, store } from './app';
import { SINGLETON, type TimerState } from './types';
import { latest } from './merge';
import { localDTs } from '../lib/dates';

const write = (patch: Partial<TimerState>, opts?: { at?: string }) => store.write('timer', SINGLETON, patch, opts);

/**
 * What a press changes, written with every other field of the timer as it stands. Each field keeps
 * its own stamp, so a field left out could still be changed by a device that catches up late: a
 * pause, say, would end up on the break that device went on to.
 */
const press = (t: TimerState, patch: Partial<TimerState>) => write({
  mode: t.mode, taskId: t.taskId, courseId: t.courseId, spaceId: t.spaceId, phase: t.phase, round: t.round,
  phaseStartedAt: t.phaseStartedAt, pausedAt: t.pausedAt, elapsedBeforeMs: t.elapsedBeforeMs, entryId: t.entryId, ...patch,
});

/** The stamp right after another one. */
const justAfter = (stamp: string) => new Date(new Date(stamp).getTime() + 1).toISOString();

export function phaseLengthMs(t: TimerState): number {
  const p = getSettings().pomodoro;
  const min = t.phase === 'short' ? p.short : t.phase === 'long' ? p.long : p.work;
  return min * 60000;
}

export function elapsedMs(t: TimerState, at = now()): number {
  if (t.mode === 'idle') return 0;
  const before = t.elapsedBeforeMs ?? 0;
  if (t.pausedAt || !t.phaseStartedAt) return before;
  return before + Math.max(0, at.getTime() - new Date(t.phaseStartedAt).getTime());
}

export const isRunning = (t: TimerState) => t.mode !== 'idle' && !t.pausedAt;

/** What a timer's time counts toward: a task, else a class, else a space. All empty: not tracked. */
export interface TimerTarget { taskId?: string; courseId?: string; spaceId?: string }

const isTracked = (t: TimerTarget) => !!(t.taskId || t.courseId || t.spaceId);
const targetOf = (t: TimerState): TimerTarget => ({ taskId: t.taskId, courseId: t.courseId, spaceId: t.spaceId });

/** Opens a time entry for the target, or none when the timer isn't tracked. */
function openEntry(target: TimerTarget, source: 'pomodoro' | 'timer', at: Date): string | undefined {
  if (!isTracked(target)) return undefined;
  const id = newId();
  const { taskId, courseId, spaceId } = target;
  // A task carries its own class; only task-less time names the class or space itself.
  const on = taskId ? { taskId } : courseId ? { courseId } : { spaceId };
  store.write('entries', id, { ...on, start: localDTs(at), source });
  return id;
}
function closeEntry(id: string | undefined, at: Date, extra: { completesPomodoro?: boolean } = {}, opts?: { at?: string }) {
  if (!id) return;
  const e = store.get('entries', id);
  // (Not a finished pomodoro: said outright, or a device that catches up late could make it one.)
  if (e && !e.end) store.write('entries', id, { end: localDTs(at), completesPomodoro: undefined, ...extra }, opts);
}

/**
 * Starts a timer. `target` is a task id (as from ▶ on a task) or a class or space; nothing
 * means a free timer whose time isn't saved anywhere.
 */
export function startTimer(target: string | TimerTarget | undefined, mode: 'pomodoro' | 'stopwatch' = 'pomodoro') {
  const tg: TimerTarget = typeof target === 'string' ? { taskId: target } : target ?? {};
  const taskId = tg.taskId, courseId = taskId ? undefined : tg.courseId, spaceId = taskId || courseId ? undefined : tg.spaceId;
  const t = getTimer();
  const at = now();
  if (t.mode !== 'idle') closeEntry(t.entryId, at);
  const sameSet = t.mode === 'pomodoro' && mode === 'pomodoro' && t.taskId === taskId && t.courseId === courseId && t.spaceId === spaceId;
  write({
    mode, taskId, courseId, spaceId,
    phase: 'work',
    round: sameSet ? t.round ?? 1 : 1,
    phaseStartedAt: at.toISOString(),
    pausedAt: undefined,
    elapsedBeforeMs: 0,
    entryId: openEntry({ taskId, courseId, spaceId }, mode === 'pomodoro' ? 'pomodoro' : 'timer', at),
  });
}

export function pauseTimer() {
  const t = getTimer();
  if (!isRunning(t)) return;
  const at = now();
  closeEntry(t.entryId, at);
  press(t, { pausedAt: at.toISOString(), elapsedBeforeMs: elapsedMs(t, at), entryId: undefined });
}

export function resumeTimer() {
  const t = getTimer();
  if (t.mode === 'idle' || !t.pausedAt) return;
  const at = now();
  const working = t.mode === 'stopwatch' || t.phase === 'work';
  press(t, {
    pausedAt: undefined,
    phaseStartedAt: at.toISOString(),
    entryId: working ? openEntry(targetOf(t), t.mode === 'pomodoro' ? 'pomodoro' : 'timer', at) : undefined,
  });
}

export function stopTimer() {
  const t = getTimer();
  if (t.mode === 'idle') return;
  closeEntry(t.entryId, now());
  write({ mode: 'idle', taskId: undefined, courseId: undefined, spaceId: undefined, phase: undefined, round: undefined, phaseStartedAt: undefined, pausedAt: undefined, elapsedBeforeMs: undefined, entryId: undefined });
}

/** Skip the current break and start the next work phase now. */
export function skipBreak() {
  const t = getTimer();
  if (t.mode !== 'pomodoro' || t.phase === 'work') return;
  const at = now();
  press(t, { phase: 'work', round: nextRound(t), phaseStartedAt: at.toISOString(), pausedAt: undefined, elapsedBeforeMs: 0, entryId: openEntry(targetOf(t), 'pomodoro', at) });
}

function nextRound(t: TimerState) {
  return t.phase === 'long' ? 1 : (t.round ?? 1) + 1;
}

/**
 * Advance a pomodoro whose phase has run out. Returns the phase that ended, if any.
 *
 * A device may notice this late (a laptop opened an hour later), before it has heard what was done
 * on another one meanwhile. So the change is stamped right after the timer's last change that this
 * device knows of, not with the current time: anything pressed since, anywhere, wins over it.
 */
export function advanceTimer(): 'work' | 'break' | null {
  const t = getTimer();
  if (t.mode !== 'pomodoro' || !isRunning(t) || !t.phaseStartedAt) return null;
  const len = phaseLengthMs(t);
  if (elapsedMs(t) < len) return null;
  const endAt = new Date(new Date(t.phaseStartedAt).getTime() + (len - (t.elapsedBeforeMs ?? 0)));
  const p = getSettings().pomodoro;
  const known = latest(store.clockOf('timer', SINGLETON));
  const opts = known ? { at: justAfter(known) } : undefined;
  if (t.phase === 'work') {
    closeEntry(t.entryId, endAt, { completesPomodoro: true }, opts);
    const long = (t.round ?? 1) % Math.max(1, p.longEvery) === 0;
    write({ phase: long ? 'long' : 'short', phaseStartedAt: endAt.toISOString(), elapsedBeforeMs: 0, entryId: undefined }, opts);
    return 'work';
  }
  // Break over: wait for the user to start the next round.
  write({ phase: 'work', round: nextRound(t), phaseStartedAt: endAt.toISOString(), pausedAt: endAt.toISOString(), elapsedBeforeMs: 0, entryId: undefined }, opts);
  return 'break';
}

/**
 * Ends time entries left running that the timer no longer names: two devices changed the timer
 * before hearing from each other, and only one change could win. Without an end they'd count
 * forever. Such an entry ends when the timer next ran, or last changed, or after a full pomodoro,
 * whichever came first. An entry newer than what this device knows of the timer is left alone
 * (the timer's own record may still be on its way), and the stamp is the oldest that fits, so a
 * real end from another device wins.
 */
export function closeLostEntries() {
  const open = store.all('entries').filter((e) => !e.end && e.source !== 'manual');
  if (!open.length) return;
  const { entryId } = getTimer();
  const changed = store.clockOf('timer', SINGLETON).entryId;
  if (!changed) return;
  for (const e of open) {
    const clock = store.clockOf('entries', e.id);
    if (e.id === entryId || clock.end || !clock.start || clock.start >= changed) continue;
    const ends = [localDTs(new Date(changed))];
    if (e.source === 'pomodoro') ends.push(localDTs(new Date(new Date(e.start).getTime() + getSettings().pomodoro.work * 60000)));
    for (const o of store.all('entries')) if (o.id !== e.id && o.source !== 'manual' && o.start > e.start) ends.push(o.start);
    const end = ends.reduce((a, b) => (b < a ? b : a));
    store.write('entries', e.id, { end: end > e.start ? end : e.start }, { at: justAfter(clock.start) });
  }
}

/**
 * The sound as a phase ends. In the Mac app the window and the menu bar part each end a phase when
 * they notice it has run out, so the app itself plays it, once for each phase (ios/Mac/PhaseSound.swift).
 * `phaseStartedAt`: when the phase that ended began, which tells it from the others.
 */
export function chime(phaseStartedAt?: string) {
  if (!getSettings().pomodoro.sound) return;
  const mac = (window as Window & { plannerApp?: { phaseEnded?: (startedAt: string) => void } }).plannerApp;
  if (mac?.phaseEnded) { mac.phaseEnded(phaseStartedAt ?? ''); return; }
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    [0, 0.25].forEach((delay, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = i ? 880 : 660;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + delay);
      g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + delay + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + delay + 0.6);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + delay);
      o.stop(ctx.currentTime + delay + 0.65);
    });
  } catch {
    /* audio not available */
  }
}
