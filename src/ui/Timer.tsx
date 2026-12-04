import { useEffect } from 'react';
import { getSettings, now, store, useNow, useSettings, useStore, useTimer } from '../data/app';
import { advanceTimer, chime, elapsedMs, isRunning, pauseTimer, phaseLengthMs, resumeTimer, skipBreak, startTimer, stopTimer } from '../data/timer';
import type { TimerState } from '../data/types';
import { fmtClock } from '../lib/dates';
import { completeWithUndo } from './TaskCard';

/** Moves a pomodoro on when a phase runs out (on whichever device is open). */
export function TimerTicker() {
  const t = useTimer();
  useEffect(() => {
    if (t.mode !== 'pomodoro' || !isRunning(t)) return;
    const id = setInterval(() => {
      const ended = advanceTimer();
      if (ended) {
        chime();
        if ('Notification' in window && Notification.permission === 'granted' && document.hidden) {
          new Notification(ended === 'work' ? 'Pomodoro done. Take a break.' : 'Break over. Ready for the next round?');
        }
      }
    }, 1000);
    return () => clearInterval(id);
  }, [t]);
  return null;
}

export function timerDisplay(t: TimerState, at = now()) {
  const el = elapsedMs(t, at);
  if (t.mode === 'stopwatch') return { text: fmtClock(el), ms: el, frac: 0 };
  const len = phaseLengthMs(t);
  return { text: fmtClock(len - el), ms: len - el, frac: Math.min(1, el / len) };
}

export function timerLabel(t: TimerState) {
  if (t.mode === 'stopwatch') return t.pausedAt ? 'Paused' : 'Timing';
  if (t.phase === 'short' || t.phase === 'long') return t.phase === 'long' ? 'Long break' : 'Short break';
  if (t.pausedAt && (t.elapsedBeforeMs ?? 0) === 0) return 'Ready for the next round';
  return t.pausedAt ? 'Paused' : 'Focusing on';
}

export function TimerControls({ big }: { big?: boolean }) {
  const t = useTimer();
  const task = useStore((s) => (t.taskId ? s.get('tasks', t.taskId) : undefined));
  const cls = big ? 'btn' : 'btn';
  if (t.mode === 'idle') return null;
  const onBreak = t.phase === 'short' || t.phase === 'long';
  return (
    <div className="row" style={big ? { justifyContent: 'center' } : undefined}>
      {isRunning(t) && !onBreak && <button className={`${cls} primary`} onClick={pauseTimer}>Pause</button>}
      {t.pausedAt && <button className={`${cls} primary`} onClick={resumeTimer}>{(t.elapsedBeforeMs ?? 0) === 0 && t.mode === 'pomodoro' ? 'Start' : 'Resume'}</button>}
      {onBreak && <button className={`${cls} primary`} onClick={skipBreak}>Skip break</button>}
      {big && task && task.status === 'open' && <button className={cls} onClick={() => { stopTimer(); completeWithUndo(task); }}>Done</button>}
      <button className={cls} onClick={stopTimer}>Stop</button>
    </div>
  );
}

export function TimerCard() {
  const t = useTimer();
  useNow(1000);
  const settings = useSettings();
  const task = useStore((s) => (t.taskId ? s.get('tasks', t.taskId) : undefined));
  if (t.mode === 'idle') return null;
  const d = timerDisplay(t);
  const every = settings.pomodoro.longEvery;
  const round = t.round ?? 1;
  const inSet = ((round - 1) % every) + 1;
  return (
    <div className="panel" aria-live="off">
      <div className="muted">{timerLabel(t)}</div>
      <b dir="auto">{task?.title ?? 'No task'}</b>
      <div className="timer-big" role="timer">{d.text}</div>
      {t.mode === 'pomodoro' && (
        <div className="rounds" aria-label={`Pomodoro ${inSet} of ${every}`}>
          {Array.from({ length: every }, (_, i) => <i key={i} className={i < inSet - (t.phase === 'work' ? 0 : 0) ? 'on' : ''} />)}
        </div>
      )}
      <TimerControls />
    </div>
  );
}

export function TimerPill() {
  const t = useTimer();
  useNow(1000);
  const task = useStore((s) => (t.taskId ? s.get('tasks', t.taskId) : undefined));
  if (t.mode === 'idle') return null;
  const d = timerDisplay(t);
  const running = isRunning(t);
  return (
    <button className="pill-timer" onClick={() => (running && t.phase === 'work' ? pauseTimer() : t.pausedAt ? resumeTimer() : task && store.get('tasks', task.id) && startTimer(task.id))}
      title={running ? 'Pause' : 'Resume'} aria-label={`${running ? 'Pause' : 'Resume'} timer, ${d.text} left`}>
      <span aria-hidden>{running ? '❚❚' : '▶'}</span> <span className="num">{d.text}</span>
      {task && <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{task.title.split(':')[0]}</span>}
    </button>
  );
}

export const pomodoroMinutes = () => getSettings().pomodoro.work;
