import { useEffect, useState } from 'react';
import { getTimer, now, normalizeDays, saveSettings, targetOf, useActiveCourses, useNow, useSettings, useSpaces, useStore, useTimer } from '../data/app';
import { checkReminders, devicePrefs, onOpenTask, openUrl, refreshPush, show } from '../data/notify';
import { advanceTimer, chime, closeLostEntries, elapsedMs, isRunning, pauseTimer, phaseLengthMs, resumeTimer, skipBreak, startTimer, stopTimer, type TimerTarget } from '../data/timer';
import type { TimerState } from '../data/types';
import { fmtClock } from '../lib/dates';
import { timerDone } from './TaskCard';
import { Pause, Play, SkipForward, Square, Check, Settings as Gear, ic } from './icons';
import { setUI, toast } from './state';

/** Moves a pomodoro on when a phase runs out (on whichever device is open). */
const LONG_RUN_MS = 2 * 60 * 60 * 1000;

export function TimerTicker() {
  const t = useTimer();
  const entries = useStore((s) => s.all('entries'));
  // An entry the timer lost track of would count forever.
  useEffect(() => { closeLostEntries(); }, [t, entries]);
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
      let began: string | undefined; // the last one that ended
      for (let i = 0; i < 4; i++) { const at = getTimer().phaseStartedAt, e = advanceTimer(); if (!e) break; ended = e; began = at; }
      if (ended) {
        chime(began);
        // Same tag as the push from the server, so a device that gets both shows one.
        if (document.hidden && devicePrefs().on && devicePrefs().timer) {
          void show(ended === 'work'
            ? { kind: 'timer', key: `timer:${before.phaseStartedAt}`, title: 'Pomodoro done. Take a break.', body: targetOf(before).label || 'Nice work.' }
            : { kind: 'timer', key: `timer:${before.phaseStartedAt}`, title: 'Break over', body: 'Ready for the next round?' });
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
    // The native Mac app's menu bar asking for a Settings section (its gear → Settings…).
    const onSettings = (e: Event) => setUI({ settings: String((e as CustomEvent).detail || 'spaces') });
    window.addEventListener('planner-open-settings', onSettings);
    void refreshPush();
    const tick = () => { checkReminders(); normalizeDays(); };
    tick();
    const id = setInterval(tick, 20000);
    return () => { clearInterval(id); navigator.serviceWorker?.removeEventListener('message', onMessage); window.removeEventListener('planner-open-settings', onSettings); };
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
    // One line: the main action (Pause, Resume or Skip break) wide, Done beside it, Stop as a small
    // square (in the big timer, all three in words).
    <div className={`row timer-acts${big ? ' big' : ''}`} style={big ? { justifyContent: 'center' } : undefined}>
      {isRunning(t) && !onBreak && <button className={`${cls} primary`} onClick={pauseTimer}><Pause {...ic} fill="currentColor" /> Pause</button>}
      {t.pausedAt && <button className={`${cls} primary`} onClick={resumeTimer}><Play {...ic} fill="currentColor" /> {(t.elapsedBeforeMs ?? 0) === 0 && t.mode === 'pomodoro' ? 'Start' : 'Resume'}</button>}
      {onBreak && !t.pausedAt && <button className={`${cls} primary`} onClick={skipBreak}><SkipForward {...ic} /> Skip break</button>}
      {/* Done: stops the timer and ticks the task (that day, for one on several days), as on the phone. */}
      {task && task.status === 'open' && <button className={cls} onClick={() => { stopTimer(); timerDone(task); }}><Check {...ic} /> Done</button>}
      {big
        ? <button className={cls} onClick={stopTimer}><Square {...ic} size={13} fill="currentColor" /> Stop</button>
        : <button className={`${cls} icon-only stop`} onClick={stopTimer} title="Stop" aria-label="Stop the timer"><Square {...ic} size={12} fill="currentColor" /></button>}
    </div>
  );
}

/** The pomodoro settings: here in the Timer panel and in Settings → Timer (the same synced setting). */
export function PomodoroFields({ compact }: { compact?: boolean }) {
  const p = useSettings().pomodoro;
  const set = (patch: Partial<typeof p>) => saveSettings({ pomodoro: { ...p, ...patch } });
  const num = (label: string, value: number, onChange: (n: number) => void, max = 180) => (
    <label className="field"><span>{label}</span>
      <input className="input" type="number" min={1} max={max} value={value} onChange={(e) => { const n = parseInt(e.target.value, 10); if (n >= 1 && n <= max) onChange(n); }} />
    </label>
  );
  return (
    <div className={compact ? 'pomo-fields compact' : 'pomo-fields'}>
      <div className={compact ? undefined : 'grid2'}>
        {num(compact ? 'Work' : 'Work', p.work, (n) => set({ work: n }))}
        {num('Short break', p.short, (n) => set({ short: n }))}
        {num('Long break', p.long, (n) => set({ long: n }))}
        {num(compact ? 'Rounds to long break' : 'Rounds before a long break', p.longEvery, (n) => set({ longEvery: n }), 12)}
      </div>
      <label className="row pomo-sound"><input type="checkbox" checked={p.sound} onChange={(e) => set({ sound: e.target.checked })} /> {compact ? 'Sound when a phase ends' : 'Play a sound when a phase ends'}</label>
    </div>
  );
}

type Pick = { mode: 'pomodoro' | 'stopwatch'; target: string };
const PICK_KEY = 'planner.timerPick';
function loadPick(): Pick {
  try {
    const v = JSON.parse(localStorage.getItem(PICK_KEY) ?? '');
    if (v && (v.mode === 'pomodoro' || v.mode === 'stopwatch') && typeof v.target === 'string') return v;
  } catch { /* nothing saved */ }
  return { mode: 'pomodoro', target: '' };
}
/** The picker's value: '' (nothing, not tracked), 'c:<class id>' or 's:<space id>'. */
const toTarget = (v: string): TimerTarget => (v.startsWith('c:') ? { courseId: v.slice(2) } : v.startsWith('s:') ? { spaceId: v.slice(2) } : {});

function Ring({ frac, children }: { frac: number; children: React.ReactNode }) {
  const r = 76, C = 2 * Math.PI * r;
  return (
    <div className="timer-ring">
      <svg width="168" height="168" viewBox="0 0 168 168" aria-hidden>
        <circle cx="84" cy="84" r={r} className="mt-track" />
        {frac > 0 && <circle cx="84" cy="84" r={r} className="mt-fill" strokeDasharray={C} strokeDashoffset={C * (1 - frac)} transform="rotate(-90 84 84)" />}
      </svg>
      <div className="timer-ring-in">{children}</div>
    </div>
  );
}

/** Before a timer runs: the dial with Start, what it counts toward, the settings, and today's tasks. */
function TimerStart() {
  const settings = useSettings();
  const spaces = useSpaces();
  const courses = useActiveCourses();
  const [pick, setPickState] = useState(loadPick);
  const [gear, setGear] = useState(false);
  const setPick = (p: Partial<Pick>) => {
    const v = { ...pick, ...p };
    setPickState(v);
    try { localStorage.setItem(PICK_KEY, JSON.stringify(v)); } catch { /* private mode */ }
  };
  // A class or space that has since gone (deleted, archived) falls back to nothing.
  const valid = (v: string) => (v.startsWith('c:') ? courses.some((c) => c.id === v.slice(2)) : v.startsWith('s:') ? spaces.some((x) => x.id === v.slice(2)) : v === '');
  const target = valid(pick.target) ? pick.target : '';
  const name = targetOf(toTarget(target)).label;
  const pomo = pick.mode === 'pomodoro';
  return (
    <div className="timer-idle">
      <Ring frac={0}>
        <div className="timer-big">{pomo ? fmtClock(settings.pomodoro.work * 60000) : '0:00'}</div>
        <button className="btn primary timer-go" onClick={() => startTimer(toTarget(target), pick.mode)}><Play {...ic} size={14} fill="currentColor" /> Start</button>
      </Ring>
      <div className="timer-picks">
        <select className="chip" value={pick.mode} onChange={(e) => setPick({ mode: e.target.value as Pick['mode'] })} aria-label="Kind of timer">
          <option value="pomodoro">Pomodoro</option>
          <option value="stopwatch">Timer (counts up)</option>
        </select>
        <select className="chip" value={target} onChange={(e) => setPick({ target: e.target.value })} aria-label="Counts toward">
          <option value="">Nothing</option>
          {spaces.map((sp) => {
            const cs = courses.filter((c) => c.spaceId === sp.id);
            return (
              <optgroup key={sp.id} label={sp.name}>
                <option value={`s:${sp.id}`}>{cs.length ? `${sp.name} (no class)` : sp.name}</option>
                {cs.map((c) => <option key={c.id} value={`c:${c.id}`}>{c.name}</option>)}
              </optgroup>
            );
          })}
        </select>
        <button className="chip" aria-pressed={gear} aria-label="Timer settings" title="Timer settings" onClick={() => setGear(!gear)}><Gear {...ic} size={14} /></button>
      </div>
      <p className="timer-note muted">{name ? <>Counts toward <b dir="auto">{name}</b>.</> : 'Not tracked. Pick a class or space to log the time.'}</p>
      {gear && <div className="timer-gear"><PomodoroFields compact /></div>}
    </div>
  );
}

/** The Timer panel: the running timer, or the dial to start one. */
export function TimerPanel() {
  const t = useTimer();
  useNow(1000);
  const settings = useSettings();
  const target = useStore((s) => targetOf(t, s));
  if (t.mode === 'idle') return <TimerStart />;
  const task = target.task;
  const d = timerDisplay(t);
  const every = settings.pomodoro.longEvery;
  const inSet = (((t.round ?? 1) - 1) % every) + 1;
  return (
    <div className="timer-body" aria-live="off">
      <div className="timer-meta"><span className="label">{timerLabel(t)}</span>{t.mode === 'pomodoro' && t.phase === 'work' ? <span className="badge">Pomodoro {inSet}/{every}</span> : t.mode === 'stopwatch' && <span className="badge">Timer</span>}</div>
      {task || !target.label
        ? <button className="timer-task" dir="auto" onClick={() => task && setUI({ openTask: task.id })} disabled={!task}>{target.label ?? 'Free timer'}</button>
        : <div className="timer-task" dir="auto">{target.color && <i className="dot" style={{ background: target.color }} />}{target.label}</div>}
      {!target.label && <span className="timer-free">not tracked</span>}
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
      <button className="mt-btn" onClick={() => { const tracked = !!targetOf(t).label; stopTimer(); toast(tracked ? 'Timer stopped. The time so far is saved.' : 'Timer stopped.'); }} aria-label="Stop timer" title="Stop (the time so far is saved)">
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
  const target = useStore((s) => targetOf(t, s));
  const task = target.task;
  if (t.mode === 'idle') return null;
  const d = timerDisplay(t);
  const running = isRunning(t);
  const onBreak = t.phase === 'short' || t.phase === 'long';
  const label = onBreak ? timerLabel(t) : target.label?.split(':')[0] ?? 'Timer';
  return (
    <div className="pill-timer split" role="group" aria-label="Running timer">
      <button className="pt-act" onClick={() => (running ? pauseTimer() : resumeTimer())} aria-label={running ? 'Pause timer' : 'Resume timer'} title={running ? 'Pause' : 'Resume'}>
        {running ? <Pause {...ic} fill="currentColor" /> : <Play {...ic} fill="currentColor" />}
      </button>
      <button className="pt-stop" onClick={() => { stopTimer(); toast(target.label ? `Timer stopped. Time saved on ${target.label}.` : 'Timer stopped.'); }} aria-label="Stop timer" title="Stop (the time so far is saved)">
        <Square {...ic} size={13} fill="currentColor" />
      </button>
      <button className="pt-open" onClick={() => (onOpen ? onOpen() : task && setUI({ openTask: task.id }))} title={task ? `Open ${task.title}` : undefined}>
        <span className="num">{d.text}</span> <span className="pt-label" dir="auto">{label}</span>
      </button>
    </div>
  );
}

