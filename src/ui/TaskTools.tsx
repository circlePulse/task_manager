// The task list's quick actions, like the calendar blocks' (BlockTools.tsx): hovering a task card
// shows Start, Done, Tomorrow and ⋯; ⋯, a right-click or (on a phone) a long press opens a card with
// the task's details and every action. ▶ starts a plain timer (it counts up), the stopwatch a
// pomodoro. While hovering a card, S starts its timer, P a pomodoro, D ticks it off and Backspace
// deletes it.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { courseById, deleteTask, moveOccurrence, now, skipOccurrence, snapshotBlocks, spaceById, store, trackedMs, updateTask, useStore, useTimer } from '../data/app';
import { isRunning } from '../data/timer';
import type { Task } from '../data/types';
import { addDays, doLabel, dueLabel, fmtDuration, fmtLongDate, ymd } from '../lib/dates';
import { describeRepeat, isRepeating } from '../lib/repeat';
import { nextOpenDay } from '../lib/occur';
import { isPart } from '../lib/group';
import { doneOnDay, isMultiDay, onDoDay, spanDay, startedSpan } from '../lib/span';
import { startPomodoro, toggleBlockTimer } from './blockActions';
import { sc } from './common';
import { useDismiss } from './DatePicker';
import { ArrowRight, ArrowUpRight, CalendarRange, Check, Inbox, Pause, Play, RotateCcw, SkipForward, TimerIcon, Trash2, ic } from './icons';
import { DateField } from './Pickers';
import { getUI, setUI, toast, useUI } from './state';
import { completeWithUndo } from './TaskCard';

/** Start / Pause / Resume, for this task's timer. */
export function useTaskTimerLabel(taskId: string): { label: string; Icon: typeof Play } {
  const timer = useTimer();
  if (timer.mode === 'idle' || timer.taskId !== taskId) return { label: 'Start', Icon: Play };
  return isRunning(timer) ? { label: 'Pause', Icon: Pause } : { label: 'Resume', Icon: Play };
}

// ---------- actions ----------

/**
 * A repeating task's next day still to do moves to `day` (that one day; the series stays put).
 * Returns false when it doesn't repeat.
 */
export function moveRepeatDay(t: Task, day: string, fromDay?: string): boolean {
  if (!isRepeating(t)) return false;
  const today = ymd(now());
  // The day it was dragged from (Week view), else its next day still to do.
  const from = fromDay ?? nextOpenDay(t, today, today);
  const undo = from ? moveOccurrence(t.id, from, day) : undefined;
  if (undo) toast(`${t.title}: ${fmtLongDate(from!)} moved to ${fmtLongDate(day)}`, undo);
  return true;
}

/**
 * Tomorrow (spec/RULES.md §9): a one-day task moves there; a multi-day one is pushed back a day (under
 * way, the rest of it; not started, the whole range); a repeating one moves its next day.
 */
export function taskToTomorrow(t: Task) {
  const today = ymd(now()), tomorrow = addDays(today, 1);
  if (moveRepeatDay(t, tomorrow)) return;
  if (isMultiDay(t) && !startedSpan(t, today)) moveTask(t, addDays(t.doDate!, 1));
  else moveTask(t, tomorrow);
}

/** Pick a day: moves it there (a multi-day task keeps its length; under way, only the rest moves). */
export function taskToDay(t: Task, day: string) {
  if (moveRepeatDay(t, day)) return;
  moveTask(t, day);
}

/** Moves a task by the one move rule (data/app.ts updateTask), its blocks with it; Undo puts all back. */
function moveTask(t: Task, day: string) {
  const before = { doDate: t.doDate, doEnd: t.doEnd };
  const restore = snapshotBlocks(t.id);
  const started = isMultiDay(t) && startedSpan(t, ymd(now()));
  updateTask(t.id, { doDate: day });
  const after = store.get('tasks', t.id);
  const msg = started ? `${t.title}: the rest moved, now through ${fmtLongDate(after?.doEnd ?? day)}`
    : isMultiDay(t) ? `${t.title}: now ${fmtLongDate(after?.doDate ?? day)} – ${fmtLongDate(after?.doEnd ?? day)}`
    : `Moved to ${fmtLongDate(day)}: ${t.title}`;
  toast(msg, () => { updateTask(t.id, before, { keepBlocks: true }); restore(); });
}

export function deleteWithUndo(t: Task) {
  const ids = deleteTask(t.id);
  if (getUI().openTask && ids.includes(getUI().openTask!)) setUI({ openTask: undefined });
  toast(`Deleted "${t.title}"${ids.length > 1 ? ` and ${ids.length - 1} subtask${ids.length > 2 ? 's' : ''}` : ''}`, () => ids.forEach((k) => updateTask(k, { deletedAt: undefined })));
}

// ---------- the hover toolbar on a card ----------

let hovered: string | null = null;
/** TaskCard reports the card under the pointer, for the S / D / Backspace keys. */
export const hoverTask = (id: string | null) => { hovered = id; };

export function TaskToolbar({ t, today }: { t: Task; today: string }) {
  const { label, Icon } = useTaskTimerLabel(t.id);
  const done = t.status === 'done' || doneOnDay(t, today);
  const idle = label === 'Start';
  const btn = (text: string, icon: React.ReactNode, run: (e: React.MouseEvent) => void, cls = '') => (
    <button type="button" className={cls} title={text} aria-label={`${text}: ${t.title}`} draggable={false}
      onMouseDown={(e) => e.preventDefault()} onClick={(e) => { e.stopPropagation(); run(e); }}>{icon}</button>
  );
  return (
    <div className="ttools" role="toolbar" aria-label="Task actions" onClick={(e) => e.stopPropagation()}>
      {!done && btn(idle ? 'Start timer' : label, <Icon {...ic} size={14} fill={label === 'Pause' ? 'none' : 'currentColor'} />, () => toggleBlockTimer(t.id), 'go')}
      {!done && idle && btn('Start a pomodoro', <TimerIcon {...ic} size={14} />, () => startPomodoro(t.id), 'go')}
      {!done && t.status === 'open' && !isPart(t) && btn('Tomorrow', <ArrowRight {...ic} size={14} />, () => taskToTomorrow(t))}
      {btn('More', <span className="ttools-more">⋯</span>, (e) => { const r = e.currentTarget.getBoundingClientRect(); setUI({ taskMenu: { id: t.id, x: r.right - 260, y: r.bottom + 4 } }); })}
    </div>
  );
}

// ---------- the card ----------

function TaskMenu({ id, x, y }: { id: string; x: number; y: number }) {
  const t = useStore((s) => s.get('tasks', id));
  const entries = useStore((s) => s.all('entries'));
  const kids = useStore((s) => s.all('tasks')).filter((k) => k.parentId === id && !k.deletedAt);
  const ref = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setUI({ taskMenu: undefined }), []);
  useDismiss(ref, close);
  const [pos, setPos] = useState({ left: x, top: y });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setPos({ left: Math.max(8, Math.min(x, window.innerWidth - el.offsetWidth - 8)), top: Math.max(8, Math.min(y, window.innerHeight - el.offsetHeight - 8)) });
  }, [x, y]);
  const { label, Icon } = useTaskTimerLabel(id);
  if (!t || t.deletedAt) return null;
  const today = ymd(now());
  const space = spaceById(t.spaceId);
  const course = courseById(t.courseId);
  const sd = spanDay(t, today);
  const total = trackedMs(t.id, now(), entries);
  const kidsDone = kids.filter((k) => k.status === 'done').length;
  const open = t.status === 'open';
  const multiDay = isMultiDay(t) && onDoDay(t, today) && today !== t.doEnd && open;
  const dayDone = doneOnDay(t, today);
  const act = (run: () => void) => () => { close(); run(); };
  // A part follows its parent's days, so it has no day of its own to move.
  const movable = open && !isPart(t);
  const when = t.doDate ? (isMultiDay(t) ? `${doLabel(t.doDate, today)} – ${doLabel(t.doEnd!, today)}` : doLabel(t.doDate, today)) : 'No day';
  return (
    <div ref={ref} className="bcard tcard" style={{ left: pos.left, top: pos.top }} role="dialog" aria-label={t.title} onClick={(e) => e.stopPropagation()}>
      <div className="bcard-h" style={sc(space?.color)}><i className="dot" /><b dir="auto">{t.title}</b>{t.status === 'done' && <span className="bcard-done"><Check {...ic} size={12} /> done</span>}</div>
      <div className="bcard-m">{[course?.name ?? space?.name, when, sd ? `Day ${sd.n} of ${sd.of}` : '', isRepeating(t) ? describeRepeat(t) : ''].filter(Boolean).join(' · ')}</div>
      <div className="bcard-m">
        {[total > 60000 ? `Tracked ${fmtDuration(total)}` : 'Nothing tracked yet', kids.length ? `${kidsDone}/${kids.length} subtasks` : ''].filter(Boolean).join(' · ')}
        {t.dueAt && open && <> · <span className="due">{dueLabel(t.dueAt, today)}</span></>}
      </div>
      <div className="bcard-acts">
        {open && <button type="button" className="btn small primary" title={label === 'Start' ? 'A plain timer: it counts up' : undefined} onClick={act(() => toggleBlockTimer(t.id))}><Icon {...ic} size={13} fill={label === 'Pause' ? 'none' : 'currentColor'} /> {label}</button>}
        {open && label === 'Start' && <button type="button" className="btn small icon-only" title="Start a pomodoro" aria-label="Start a pomodoro" onClick={act(() => startPomodoro(t.id))}><TimerIcon {...ic} size={14} /></button>}
        {t.status === 'done' || dayDone
          ? <button type="button" className="btn small" onClick={act(() => completeWithUndo(t, { day: today }))}><RotateCcw {...ic} size={13} /> {dayDone && open ? 'Not done today' : 'Reopen'}</button>
          : <button type="button" className="btn small" onClick={act(() => completeWithUndo(t, { day: today, forDay: multiDay }))}><Check {...ic} size={13} /> {multiDay ? 'Done for today' : isRepeating(t) ? 'Done for today' : 'Done'}</button>}
      </div>
      <div className="bcard-list">
        {multiDay && <button type="button" onClick={act(() => completeWithUndo(t, { finish: true }))}><Check {...ic} size={13} /> Finish task</button>}
        {movable && t.doDate !== today && !isMultiDay(t) && <button type="button" onClick={act(() => taskToDay(t, today))}><CalendarRange {...ic} size={13} /> Do today</button>}
        {movable && <button type="button" onClick={act(() => taskToTomorrow(t))}><ArrowRight {...ic} size={13} /> {isMultiDay(t) ? 'Through tomorrow' : 'Move to tomorrow'}</button>}
        {movable && !isMultiDay(t) && (
          <DateField className="" value={t.doDate} min={today} ariaLabel={`Pick a day for ${t.title}`} onChange={(d) => { close(); taskToDay(t, d); }}>
            <CalendarRange {...ic} size={13} /> Pick a day…
          </DateField>
        )}
        {open && isRepeating(t) && <button type="button" onClick={act(() => { const r = skipOccurrence(t.id); if (r) toast(`Skipped ${fmtLongDate(r.skipped)}${r.next ? `; next ${fmtLongDate(r.next)}` : ''}`, r.undo); })}><SkipForward {...ic} size={13} /> Skip this one<small>not done</small></button>}
        {open && t.doDate && !isRepeating(t) && <button type="button" onClick={act(() => { const before = { doDate: t.doDate, doEnd: t.doEnd }; updateTask(t.id, { doDate: undefined, doEnd: undefined }); toast(`Back to Inbox: ${t.title}`, () => updateTask(t.id, before)); })}><Inbox {...ic} size={13} /> Remove its day<small>to Inbox</small></button>}
        <button type="button" onClick={act(() => setUI({ openTask: t.id }))}><ArrowUpRight {...ic} size={13} /> Open task</button>
        <button type="button" className="danger" onClick={act(() => deleteWithUndo(t))}><Trash2 {...ic} size={13} /> Delete task<kbd>⌫</kbd></button>
      </div>
      <p className="bcard-keys">While hovering a task: <kbd>S</kbd> start · <kbd>P</kbd> pomodoro · <kbd>D</kbd> done · <kbd>⌫</kbd> delete</p>
    </div>
  );
}

/** One host for the card, and the hover keys. Rendered once by the app. */
export function TaskMenuHost() {
  const { taskMenu } = useUI();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!hovered || e.metaKey || e.ctrlKey || e.altKey) return;
      if ((e.target as HTMLElement).closest('input, textarea, select, [contenteditable="true"]') || document.querySelector('.scrim, .bcard')) return;
      const t = store.get('tasks', hovered);
      if (!t || t.deletedAt) return;
      const k = e.key.toLowerCase();
      const today = ymd(now());
      if (k === 's' && t.status === 'open') { e.preventDefault(); toggleBlockTimer(t.id); }
      else if (k === 'p' && t.status === 'open') { e.preventDefault(); startPomodoro(t.id); }
      else if (k === 'd') { e.preventDefault(); completeWithUndo(t, { day: today }); }
      else if (k === 'backspace' || k === 'delete') { e.preventDefault(); hovered = null; deleteWithUndo(t); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return taskMenu ? <TaskMenu key={taskMenu.id} {...taskMenu} /> : null;
}
