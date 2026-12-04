import { useEffect } from 'react';
import { getTimer, now, store, useNow, useSettings, useStore, useTimer } from '../data/app';
import { checkReminders, onOpenTask, openUrl, refreshPush, show } from '../data/notify';
import { advanceTimer, chime, elapsedMs, isRunning, pauseTimer, phaseLengthMs, resumeTimer, skipBreak, startTimer, stopTimer } from '../data/timer';
import { groupTasks } from '../lib/group';
import type { TimerState } from '../data/types';
import { fmtClock, ymd } from '../lib/dates';
import { completeWithUndo } from './TaskCard';
import { Pause, Play, SkipForward, Square, Check, ic } from './icons';
import { setUI, toast } from './state';

/** Moves a pomodoro on when a phase runs out (on whichever device is open). */
const LONG_RUN_MS = 2 * 60 * 60 * 1000;

export function TimerTicker() {
  const t = useTimer();
  // A stopwatch has no end: after every 2 hours of it running, ask whether you're still at it.
  useEffect(() => {
    if (t.mode !== 'stopwatch' || !isRunning(t)) return;
    let asked = Math.floor(elapsedMs(t) / LONG_RUN_MS);
    const id = setInterval(() => {
      const n = Math.floor(elapsedMs(getTimer()) / LONG_RUN_MS);
      if (n > asked) {
        asked = n;
        toast(`Your timer has run for ${n * 2} hours. Still working?`, () => stopTimer(), 'Stop it');
      }
    }, 30000);
    return () => clearInterval(id);
  }, [t]);
  useEffect(() => {
    if (t.mode !== 'pomodoro' || !isRunning(t)) return;
    const tick = () => {
      // Catch up every phase that has already run out (say, after the app was closed for hours).
      const before = getTimer();
      let ended: ReturnType<typeof advanceTimer> = null;
      for (let i = 0; i < 4; i++) { const e = advanceTimer(); if (!e) break; ended = e; }
      if (ended) {
        chime();
        // Same tag as the push from the server, so a device that gets both shows one.
        if (document.hidden) {
          void show(ended === 'work'
            ? { key: `timer:${before.phaseStartedAt}`, title: 'Pomodoro done. Take a break.', body: (before.taskId && store.get('tasks', before.taskId)?.title) || 'Nice work.' }
            : { key: `timer:${before.phaseStartedAt}`, title: 'Break over', body: 'Ready for the next round?' });
        }
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [t]);
  return null;
}

/** Reminders while the app is open, and opening a task from a notification. */
export function ReminderTicker() {
  useEffect(() => {
    onOpenTask((id) => setUI({ openTask: id }));
    const q = new URLSearchParams(location.search).get('task');
    if (q) { openUrl(location.href); history.replaceState(null, '', location.pathname); }
    const onMessage = (e: MessageEvent) => { if (e.data?.type === 'open') openUrl(e.data.url); };
    navigator.serviceWorker?.addEventListener('message', onMessage);
    void refreshPush();
    checkReminders();
    const id = setInterval(checkReminders, 20000);
    return () => { clearInterval(id); navigator.serviceWorker?.removeEventListener('message', onMessage); };
  }, []);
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
  const cls = 'btn';
  if (t.mode === 'idle') return null;
  const onBreak = t.phase === 'short' || t.phase === 'long';
  return (
    <div className="row" style={big ? { justifyContent: 'center' } : undefined}>
      {isRunning(t) && !onBreak && <button className={`${cls} primary`} onClick={pauseTimer}><Pause {...ic} fill="currentColor" /> Pause</button>}
      {t.pausedAt && <button className={`${cls} primary`} onClick={resumeTimer}><Play {...ic} fill="currentColor" /> {(t.elapsedBeforeMs ?? 0) === 0 && t.mode === 'pomodoro' ? 'Start' : 'Resume'}</button>}
      {onBreak && !t.pausedAt && <button className={`${cls} primary`} onClick={skipBreak}><SkipForward {...ic} /> Skip break</button>}
      {big && task && task.status === 'open' && <button className={cls} onClick={() => { stopTimer(); completeWithUndo(task); }}><Check {...ic} /> Done</button>}
      <button className={cls} onClick={stopTimer}><Square {...ic} size={13} fill="currentColor" /> Stop</button>
    </div>
  );
}

/** The Timer panel: the running timer, or a way to start one for today's tasks. */
export function TimerPanel() {
  const t = useTimer();
  useNow(1000);
  const settings = useSettings();
  const task = useStore((s) => (t.taskId ? s.get('tasks', t.taskId) : undefined));
  const today = useStore((s) => groupTasks(s.all('tasks'), ymd(now())).today.filter((i) => i.task.status === 'open').slice(0, 5).map((i) => i.task));
  if (t.mode === 'idle') {
    return (
      <div className="timer-idle">
        <p className="muted">No timer running. Start a pomodoro for one of today's tasks, or with ▶ on any task.</p>
        {today.map((x) => (
          <button key={x.id} className="start-row" onClick={() => startTimer(x.id)} title="Start a pomodoro">
            <Play {...ic} size={13} fill="currentColor" /><span dir="auto">{x.title}</span>
          </button>
        ))}
      </div>
    );
  }
  const d = timerDisplay(t);
  const every = settings.pomodoro.longEvery;
  const inSet = (((t.round ?? 1) - 1) % every) + 1;
  return (
    <div className="timer-body" aria-live="off">
      <div className="timer-meta"><span className="label">{timerLabel(t)}</span>{t.mode === 'pomodoro' && t.phase === 'work' && <span className="badge">Pomodoro {inSet}/{every}</span>}</div>
      <button className="timer-task" dir="auto" onClick={() => task && setUI({ openTask: task.id })} disabled={!task}>{task?.title ?? 'No task'}</button>
      <div className="timer-big" role="timer">{d.text}</div>
      {t.mode === 'pomodoro' && (
        <div className="rounds" aria-label={`Pomodoro ${inSet} of ${every}`}>
          {Array.from({ length: every }, (_, i) => <i key={i} className={i < inSet ? 'on' : ''} />)}
        </div>
      )}
      <TimerControls />
    </div>
  );
}

/** The small timer in the right bar: a ring with the time, Pause or Resume, and Stop. */
export function MiniTimer({ onOpen }: { onOpen: () => void }) {
  const t = useTimer();
  useNow(1000);
  if (t.mode === 'idle') return null;
  const d = timerDisplay(t);
  const running = isRunning(t);
  const C = 2 * Math.PI * 15;
  const frac = t.mode === 'stopwatch' ? 1 : d.frac;
  return (
    <div className="mini-timer" role="group" aria-label="Running timer">
      <button className="mt-ring" onClick={onOpen} title={`${timerLabel(t)} · open the timer`} aria-label={`${d.text} left, open the timer`}>
        <svg width="36" height="36" viewBox="0 0 36 36" aria-hidden>
          <circle cx="18" cy="18" r="15" className="mt-track" />
          <circle cx="18" cy="18" r="15" className="mt-fill" strokeDasharray={C} strokeDashoffset={C * (1 - frac)} transform="rotate(-90 18 18)" />
        </svg>
        <span className="num">{d.text}</span>
      </button>
      <button className="mt-btn" onClick={() => (running ? pauseTimer() : resumeTimer())} aria-label={running ? 'Pause timer' : 'Resume timer'} title={running ? 'Pause' : 'Resume'}>
        {running ? <Pause {...ic} size={14} fill="currentColor" /> : <Play {...ic} size={14} fill="currentColor" />}
      </button>
      <button className="mt-btn" onClick={() => { stopTimer(); toast('Timer stopped. The time so far is saved.'); }} aria-label="Stop timer" title="Stop (the time so far is saved)">
        <Square {...ic} size={12} fill="currentColor" />
      </button>
    </div>
  );
}

/**
 * The running-timer pill: a pause/resume button (it shows the action, like a media player)
 * joined to a label that opens the task (or, on a phone, the focus screen).
 */
export function TimerPill({ onOpen }: { onOpen?: () => void }) {
  const t = useTimer();
  useNow(1000);
  const task = useStore((s) => (t.taskId ? s.get('tasks', t.taskId) : undefined));
  if (t.mode === 'idle') return null;
  const d = timerDisplay(t);
  const running = isRunning(t);
  const onBreak = t.phase === 'short' || t.phase === 'long';
  const label = onBreak ? timerLabel(t) : task?.title.split(':')[0] ?? 'Timer';
  return (
    <div className="pill-timer split" role="group" aria-label="Running timer">
      <button className="pt-act" onClick={() => (running ? pauseTimer() : resumeTimer())} aria-label={running ? 'Pause timer' : 'Resume timer'} title={running ? 'Pause' : 'Resume'}>
        {running ? <Pause {...ic} fill="currentColor" /> : <Play {...ic} fill="currentColor" />}
      </button>
      <button className="pt-stop" onClick={() => { stopTimer(); toast(task ? `Timer stopped. Time saved on ${task.title}.` : 'Timer stopped.'); }} aria-label="Stop timer" title="Stop (the time so far is saved)">
        <Square {...ic} size={13} fill="currentColor" />
      </button>
      <button className="pt-open" onClick={() => (onOpen ? onOpen() : task && setUI({ openTask: task.id }))} title={task ? `Open ${task.title}` : undefined}>
        <span className="num">{d.text}</span> <span className="pt-label" dir="auto">{label}</span>
      </button>
    </div>
  );
}

