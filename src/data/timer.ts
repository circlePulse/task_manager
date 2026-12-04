// Pomodoro and stopwatch. The timer is a synced record, so a timer started on the
// laptop is running on the phone too. Phase changes are computed from timestamps,
// so any device that notices a phase ended writes the same values.
import { getSettings, getTimer, newId, now, store } from './app';
import { SINGLETON, type TimerState } from './types';
import { localDTs } from '../lib/dates';

const write = (patch: Partial<TimerState>) => store.write('timer', SINGLETON, patch);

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

function openEntry(taskId: string | undefined, source: 'pomodoro' | 'timer', at: Date): string {
  const id = newId();
  store.write('entries', id, { taskId, start: localDTs(at), source });
  return id;
}
function closeEntry(id: string | undefined, at: Date, extra: { completesPomodoro?: boolean } = {}) {
  if (!id) return;
  const e = store.get('entries', id);
  if (e && !e.end) store.write('entries', id, { end: localDTs(at), ...extra });
}

export function startTimer(taskId: string | undefined, mode: 'pomodoro' | 'stopwatch' = 'pomodoro') {
  const t = getTimer();
  const at = now();
  if (t.mode !== 'idle') closeEntry(t.entryId, at);
  const sameSet = t.mode === 'pomodoro' && mode === 'pomodoro' && t.taskId === taskId;
  write({
    mode, taskId,
    phase: 'work',
    round: sameSet ? t.round ?? 1 : 1,
    phaseStartedAt: at.toISOString(),
    pausedAt: undefined,
    elapsedBeforeMs: 0,
    entryId: openEntry(taskId, mode === 'pomodoro' ? 'pomodoro' : 'timer', at),
  });
}

export function pauseTimer() {
  const t = getTimer();
  if (!isRunning(t)) return;
  const at = now();
  closeEntry(t.entryId, at);
  write({ pausedAt: at.toISOString(), elapsedBeforeMs: elapsedMs(t, at), entryId: undefined });
}

export function resumeTimer() {
  const t = getTimer();
  if (t.mode === 'idle' || !t.pausedAt) return;
  const at = now();
  const working = t.mode === 'stopwatch' || t.phase === 'work';
  write({
    pausedAt: undefined,
    phaseStartedAt: at.toISOString(),
    entryId: working ? openEntry(t.taskId, t.mode === 'pomodoro' ? 'pomodoro' : 'timer', at) : undefined,
  });
}

export function stopTimer() {
  const t = getTimer();
  if (t.mode === 'idle') return;
  closeEntry(t.entryId, now());
  write({ mode: 'idle', taskId: undefined, phase: undefined, round: undefined, phaseStartedAt: undefined, pausedAt: undefined, elapsedBeforeMs: undefined, entryId: undefined });
}

/** Skip the current break and start the next work phase now. */
export function skipBreak() {
  const t = getTimer();
  if (t.mode !== 'pomodoro' || t.phase === 'work') return;
  const at = now();
  write({ phase: 'work', round: nextRound(t), phaseStartedAt: at.toISOString(), pausedAt: undefined, elapsedBeforeMs: 0, entryId: openEntry(t.taskId, 'pomodoro', at) });
}

function nextRound(t: TimerState) {
  return t.phase === 'long' ? 1 : (t.round ?? 1) + 1;
}

/** Advance a pomodoro whose phase has run out. Returns the phase that ended, if any. */
export function advanceTimer(): 'work' | 'break' | null {
  const t = getTimer();
  if (t.mode !== 'pomodoro' || !isRunning(t) || !t.phaseStartedAt) return null;
  const len = phaseLengthMs(t);
  if (elapsedMs(t) < len) return null;
  const endAt = new Date(new Date(t.phaseStartedAt).getTime() + (len - (t.elapsedBeforeMs ?? 0)));
  const p = getSettings().pomodoro;
  if (t.phase === 'work') {
    closeEntry(t.entryId, endAt, { completesPomodoro: true });
    const long = (t.round ?? 1) % Math.max(1, p.longEvery) === 0;
    write({ phase: long ? 'long' : 'short', phaseStartedAt: endAt.toISOString(), elapsedBeforeMs: 0, entryId: undefined });
    return 'work';
  }
  // Break over: wait for the user to start the next round.
  write({ phase: 'work', round: nextRound(t), phaseStartedAt: endAt.toISOString(), pausedAt: endAt.toISOString(), elapsedBeforeMs: 0, entryId: undefined });
  return 'break';
}

export function chime() {
  if (!getSettings().pomodoro.sound) return;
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
