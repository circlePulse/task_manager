import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { RemindEditor, remindSummary } from './Remind';
import { lengthToPlace, addTask, deleteTask, useBacklinks, setDayDone, useSubtasks, getSettings, newId, now, store, trackedMs, updateTask, useCourses, useNow, useSpaces, useStore, useSyncState, useTimer } from '../data/app';
import { isRunning, pauseTimer, resumeTimer, startTimer } from '../data/timer';
import type { Task } from '../data/types';
import { WEEKDAY_SHORT, fmtMinutes, addDays, daysBetween, dayName, doLabel, dueLabel, fmtDuration, fmtLongDate, fmtMonthDay, fmtRange, fmtTime, hasTime, localDTs, ymd } from '../lib/dates';
import { doneOnDay, isMultiDay, spanDay, spanProgress } from '../lib/span';
import { isRepeating } from '../lib/repeat';
import { isCyclic, isDoneOn, nextOpenDay } from '../lib/occur';
import { Check, isTopDialog, sc } from './common';
import { Check as CheckIcon } from './icons';
import { DocEditor } from './Editor';
import { ArrowUpRight, CornerDownRight, Link2, Minimize2, Pause, Play, Plus, TimerIcon, Trash2, X, ic } from './icons';
import { setUI, toast, useUI } from './state';
import { completeWithUndo } from './TaskCard';
import { isPart } from '../lib/group';
import { HowLong, ScheduleEditor, scheduleSummary } from './Schedule';
import { timerDisplay } from './Timer';
import { ParseChips, useParse } from './QuickAdd';
import { DateField, TimeField } from './Pickers';

// ---------- timer start ----------

/** A big Start (a plain timer: it counts up) and the pomodoro as an icon; this task's running timer instead. */
function TimerButton({ taskId }: { taskId: string }) {
  const t = useTimer();
  useNow(1000);
  const mine = t.mode !== 'idle' && t.taskId === taskId;
  if (mine) {
    const d = timerDisplay(t);
    return (
      <button className="pill-timer" onClick={() => (isRunning(t) ? pauseTimer() : resumeTimer())} aria-label={isRunning(t) ? 'Pause timer' : 'Resume timer'}>
        {isRunning(t) ? <Pause {...ic} fill="currentColor" /> : <Play {...ic} fill="currentColor" />} <span className="num">{d.text}</span>
      </button>
    );
  }
  return (
    <div className="start-pair">
      <button className="btn icon-only pomo" onClick={() => startTimer(taskId, 'pomodoro')} title={`Start a ${getSettings().pomodoro.work}-minute pomodoro`} aria-label="Start a pomodoro">
        <TimerIcon {...ic} />
      </button>
      <button className="btn primary" onClick={() => startTimer(taskId, 'stopwatch')} title="Start a timer: it counts up until you stop it">
        <Play {...ic} fill="currentColor" /> Start
      </button>
    </div>
  );
}

// ---------- property editors ----------

/** Today plus the next few days as one-tap chips, then a date picker. */
function DayChips({ value, today, onPick, onClear, clearLabel }: { value?: string; today: string; onPick: (d: string) => void; onClear?: () => void; clearLabel?: string }) {
  const days = [0, 1, 2, 3].map((n) => addDays(today, n));
  return (
    <div className="row">
      {days.map((d, i) => (
        <button key={d} className="chip" aria-pressed={value === d} onClick={() => onPick(d)}>{i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : dayName(d)}</button>
      ))}
      <DateField className="chip" value={value} pressed={!!value && !days.includes(value)} ariaLabel="Pick a date" onChange={onPick}>
        {value && !days.includes(value) ? `${dayName(value)} ${fmtMonthDay(value)}` : 'Pick…'}
      </DateField>
      {value && onClear && <button className="btn ghost small" onClick={onClear}>{clearLabel ?? 'Clear'}</button>}
    </div>
  );
}

/** Smaller steps inside a task: each is a task of its own (with its own page, dates and timer). */
function Subtasks({ parent, today }: { parent: Task; today: string }) {
  const kids = useSubtasks(parent.id);
  const [text, setText] = useState('');
  const p = useParse(text, false);
  // Done on the day (a repeating or multi-day parent's parts are per day), or done at all.
  const isDone = (k: Task) => isDoneOn(k, today, parent);
  const done = kids.filter(isDone).length;
  const add = () => {
    if (!p?.title) return;
    addTask(p, parent.id);
    setText('');
  };
  return (
    <section className="subtasks" aria-label="Subtasks">
      <div className="sub-head">
        <span className="small-h">Subtasks</span>
        {/* A repeating task's subtasks are ticked per day: these are today's, whatever day the list showed. */}
        {kids.length > 0 && <span className="num muted">{isCyclic(parent) ? 'Today · ' : ''}{done} of {kids.length}</span>}
      </div>
      {kids.map((k) => (
        <div key={k.id} className={`sub-row${isDone(k) ? ' done' : ''}`}>
          <Check checked={isDone(k)} onChange={() => completeWithUndo(k, { day: today })} label={isDone(k) ? `Reopen ${k.title}` : `Complete ${k.title}`} />
          <button className="sub-title" dir="auto" onClick={() => setUI({ openTask: k.id })}>{k.title}</button>
          <span className="sub-meta num">
            {isPart(k) && k.partWeekdays?.length ? k.partWeekdays.map((d) => WEEKDAY_SHORT[d]).join(', ') : ''}
            {isPart(k) && k.partDay !== undefined && parent.doDate ? dayName(addDays(parent.doDate, k.partDay)) : ''}
            {k.doDate ? (isMultiDay(k) ? `${dayName(k.doDate)}–${dayName(k.doEnd!)}` : doLabel(k.doDate, today)) : ''}
            {k.dueAt && k.status === 'open' ? <span className="due"> {dueLabel(k.dueAt, today)}</span> : null}
          </span>
        </div>
      ))}
      <div className="sub-add">
        <Plus {...ic} size={14} />
        <input className="input bare" value={text} dir="auto" placeholder="Add a subtask…" aria-label="Add a subtask"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } if (e.key === 'Escape') setText(''); }} />
      </div>
      {p && (p.doDate || p.dueAt || p.courseId || p.spaceId) && <ParseChips p={p} />}
    </section>
  );
}

/** Tasks whose notes link to this one. */
function Backlinks({ id, today }: { id: string; today: string }) {
  const from = useBacklinks(id);
  if (!from.length) return null;
  return (
    <section className="backlinks" aria-label="Referenced by">
      <div className="small-h">Referenced by</div>
      {from.map((t) => (
        <button key={t.id} className={`backlink${t.status === 'done' ? ' done' : ''}`} onClick={() => setUI({ openTask: t.id })}>
          <Link2 {...ic} size={13} /><span dir="auto">{t.title}</span>
          <small className="num">{t.status === 'done' ? 'done' : t.doDate ? doLabel(t.doDate, today) : ''}</small>
        </button>
      ))}
    </section>
  );
}

function DueEditor({ task, today }: { task: Task; today: string }) {
  const date = task.dueAt?.slice(0, 10);
  const time = hasTime(task.dueAt) ? task.dueAt!.slice(11, 16) : '';
  const set = (d?: string, t?: string) => updateTask(task.id, { dueAt: d ? (t ? `${d}T${t}` : d) : undefined });
  return (
    <>
      <DayChips value={date} today={today} onPick={(d) => set(d, time)} onClear={() => set(undefined)} clearLabel="No due date" />
      {date && (
        <div className="row">
          <span className="muted">Time</span>
          <TimeField value={time} ariaLabel="Due time" placeholder="Any time" style={{ width: 130 }} onChange={(t) => set(date, t)} />
          {time !== '23:59' && <button className="chip" onClick={() => set(date, '23:59')}>11:59 PM</button>}
          {time && <button className="btn ghost small" onClick={() => set(date)}>Any time that day</button>}
        </div>
      )}
    </>
  );
}

type PropKey = 'space' | 'class' | 'schedule' | 'length' | 'due' | 'remind';

function Prop({ k, label, open, setOpen, value, empty, children }: { k: PropKey; label: string; open: PropKey | null; setOpen: (k: PropKey | null) => void; value: ReactNode; empty?: boolean; children: ReactNode }) {
  const isOpen = open === k;
  return (
    <>
      <span>{label}</span>
      <button className={`propval${empty ? ' unset' : ''}`} aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : k)}>{value}</button>
      {isOpen && <div className="prop-edit">{children}</div>}
    </>
  );
}

// ---------- time log ----------

function TimeLog({ taskId, adding, setAdding }: { taskId: string; adding: boolean; setAdding: (v: boolean) => void }) {
  const entries = useStore((s) => s.all('entries')).filter((e) => e.taskId === taskId).sort((a, b) => b.start.localeCompare(a.start));
  const at = useNow(30000);
  const [date, setDate] = useState(ymd(now()));
  const [start, setStart] = useState('');
  const [mins, setMins] = useState('25');
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (adding) ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [adding]);
  const today = ymd(at);
  return (
    <div ref={ref}>
      <div className="section-h row" style={{ justifyContent: 'space-between' }}>
        <span>Time log</span>
        <button className="btn small" onClick={() => setAdding(!adding)}>{adding ? 'Cancel' : 'Log time'}</button>
      </div>
      {adding && (
        <form className="row subcard" onSubmit={(e) => {
          e.preventDefault();
          const m = parseInt(mins, 10);
          if (!start || !m) return;
          const s = new Date(`${date}T${start}:00`);
          store.write('entries', newId(), { taskId, start: localDTs(s), end: localDTs(new Date(s.getTime() + m * 60000)), source: 'manual' });
          setAdding(false);
        }}>
          <DateField value={date} ariaLabel="Date" onChange={setDate} />
          <TimeField value={start} onChange={setStart} ariaLabel="Start time" autoFocus />
          <input className="input" style={{ width: 80 }} type="number" min={1} value={mins} onChange={(e) => setMins(e.target.value)} aria-label="Minutes" />
          <span className="muted">min</span>
          <button className="btn primary small">Add</button>
        </form>
      )}
      {!entries.length && !adding && <p className="empty">No time tracked yet.</p>}
      <ul className="timelog">
        {entries.map((e) => {
          const s = e.start.slice(11, 16);
          const end = e.end?.slice(11, 16);
          const dur = (e.end ? new Date(e.end).getTime() : at.getTime()) - new Date(e.start).getTime();
          const day = e.start.slice(0, 10) === today ? '' : `${dayName(e.start)} ${fmtMonthDay(e.start)} · `;
          return (
            <li key={e.id}>
              <span>{day}{end ? fmtRange(s, end) : `${fmtTime(s)} – now`}{e.source === 'manual' ? ' · logged' : ''}</span>
              <span className="row">
                <b>{e.end ? fmtDuration(dur) : 'running'}</b>
                {e.end && <button className="iconbtn" aria-label="Delete entry" onClick={() => store.remove('entries', e.id)}><X {...ic} size={14} /></button>}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// ---------- page ----------

/** Where the task stands, with the right buttons: a multi-day task can be done for today. */
function StatusLine({ task, today, tracked }: { task: Task; today: string; tracked: number }) {
  if (task.status === 'done') return <>Done <button className="btn small" onClick={() => completeWithUndo(task)}>Reopen</button></>;
  const state = tracked ? 'In progress' : 'Not started';
  if (isRepeating(task)) return <>{state} <button className="btn small primary" onClick={() => completeWithUndo(task)}><CheckIcon {...ic} size={13} /> Done for today</button></>;
  if (isMultiDay(task)) {
    const sd = spanDay(task, today);
    const p = spanProgress(task, today);
    const doneToday = doneOnDay(task, today);
    const where = sd ? (sd.n === sd.of ? 'Last day' : `Day ${sd.n} of ${sd.of}`) : today < task.doDate! ? `Starts ${dayName(task.doDate!)}` : 'Past its days';
    return (
      <>
        {where}{p.done ? ` · ${p.done} done` : ''}{p.missed ? ` · ${p.missed} missed` : ''}
        {sd && sd.n < sd.of && (doneToday
          ? <button className="btn small" onClick={() => setDayDone(task.id, today, false)}>Not done today</button>
          : <button className="btn small primary" onClick={() => completeWithUndo(task, { forDay: true })}><CheckIcon {...ic} size={13} /> Done for today</button>)}
        <button className={`btn small${sd && sd.n < sd.of ? '' : ' primary'}`} onClick={() => completeWithUndo(task, { finish: true })}>Finish task</button>
      </>
    );
  }
  return <>{state} <button className="btn small" onClick={() => completeWithUndo(task)}>Mark done</button></>;
}

/** The title as you edit it. It saves shortly after you stop typing, and at once when you leave the
 *  field or the page closes: a field that's removed while you're in it (Esc, a click outside the
 *  window) never gets its blur event, so leaving it can't be the only time it saves. */
function useTitleEdit(id: string, saved: string, field: RefObject<HTMLTextAreaElement | null>) {
  const [title, setTitle] = useState(saved);
  const typed = useRef<string | undefined>(undefined); // typed and not saved yet
  const before = useRef<string | undefined>(undefined); // the title before this edit's first save
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // A new title from elsewhere shows here, unless you're in the field.
  useEffect(() => { if (document.activeElement !== field.current) setTitle(saved); }, [saved]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = () => {
    clearTimeout(timer.current);
    const t = typed.current?.trim();
    const task = store.get('tasks', id);
    if (!t || !task || task.deletedAt) return;
    typed.current = undefined;
    if (t === task.title) return;
    before.current ??= task.title;
    updateTask(id, { title: t });
  };
  const typeTitle = (text: string) => {
    typed.current = text;
    setTitle(text);
    clearTimeout(timer.current);
    timer.current = setTimeout(save, 400);
  };
  const finishTitle = () => {
    // Left empty: back to the title it had, not to the last letters a pause while deleting saved.
    if (typed.current !== undefined && !typed.current.trim()) typed.current = before.current;
    save();
    typed.current = before.current = undefined;
    setTitle(store.get('tasks', id)?.title ?? '');
  };
  // Everything these use is a ref or `id`, and the page is keyed by its task.
  useEffect(() => () => finishTitle(), []); // eslint-disable-line react-hooks/exhaustive-deps
  return { title, typeTitle, finishTitle };
}

/**
 * In place of a task that isn't here. Not always a deleted one: a task just added somewhere else (the
 * Mac app's quick box, the phone) can be opened here before its record has arrived.
 */
function MissingTask({ id }: { id: string }) {
  const deleted = useStore((s) => !!s.peek('tasks', id)?.deletedAt);
  const { status } = useSyncState();
  const [waiting, setWaiting] = useState(true);
  useEffect(() => {
    if (deleted) return;
    // It comes by the live connection, or by asking: more than once, as it may still be on its way up.
    const asks = [0, 1000, 3000].map((ms) => setTimeout(() => void store.sync(), ms));
    const enough = setTimeout(() => setWaiting(false), 8000);
    return () => { asks.forEach(clearTimeout); clearTimeout(enough); };
  }, [deleted]);
  return (
    <p className="empty" role="status">
      {deleted ? 'This task was deleted.'
        : status === 'offline' ? 'This task hasn’t synced here yet. It shows as soon as you’re back online.'
          : waiting && status !== 'local' ? 'Opening…'
            : 'This task isn’t here. It may have been deleted, or not have synced yet.'}
    </p>
  );
}

export function TaskPage({ id, windowed }: { id: string; windowed?: boolean }) {
  const page = useRef<HTMLElement>(null);
  const task = useStore((s) => s.get('tasks', id));
  const spaces = useSpaces();
  const courses = useCourses();
  const blocks = useStore((s) => s.all('blocks')).filter((b) => b.taskId === id).sort((a, b) => a.start.localeCompare(b.start));
  const hasParts = useStore((s) => s.all('tasks').some((k) => k.parentId === id && !k.deletedAt && isPart(k)));
  // A parent with no length of its own: its parts still to place on its next day (undefined if it has no parts).
  const fromParts = useStore((s) => {
    const t = s.get('tasks', id);
    if (!t || t.estimate) return undefined;
    const today = ymd(now());
    return lengthToPlace(t, nextOpenDay(t, today, today) ?? today, s);
  });
  const entries = useStore((s) => s.all('entries'));
  const timer = useTimer();
  const { fullPage } = useUI();
  const at = useNow(30000);
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const { title, typeTitle, finishTitle } = useTitleEdit(id, task?.title ?? '', titleRef);
  const [open, setOpen] = useState<PropKey | null>(null);
  const [logging, setLogging] = useState(false);

  useEffect(() => {
    const el = titleRef.current;
    if (el) { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px`; }
  }, [title]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || (e.target as HTMLElement).closest('.ProseMirror')) return;
      // A window opened over the task (Settings, a question) closes first.
      if (windowed && !isTopDialog(page.current?.closest('.task-window') ?? null)) return;
      if (open) setOpen(null); else setUI({ openTask: undefined, fullPage: false });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, windowed]);

  const close = () => setUI({ openTask: undefined, fullPage: false });
  if (!task) {
    return (
      <aside className={`drawer${fullPage ? ' full' : ''}`}>
        <div className="drawer-top"><button className="btn ghost" onClick={close}><X {...ic} /> Close</button></div>
        <MissingTask id={id} />
      </aside>
    );
  }

  const today = ymd(at);
  const parent = task.parentId ? store.get('tasks', task.parentId) : undefined;
  const space = spaces.find((s) => s.id === task.spaceId);
  const course = courses.find((c) => c.id === task.courseId);
  const spaceCourses = courses.filter((c) => (!c.archived || c.id === task.courseId) && (!task.spaceId || c.spaceId === task.spaceId));
  const tracked = trackedMs(id, at, entries);
  const pomos = entries.filter((e) => e.taskId === id && e.completesPomodoro).length;
  const runningNow = timer.mode !== 'idle' && timer.taskId === id && isRunning(timer);

  const dueDays = task.dueAt ? daysBetween(today, task.dueAt) : 0;
  const dueText = task.dueAt
    ? `${fmtLongDate(task.dueAt.slice(0, 10)).replace(/^(\w{3})\w*/, '$1')}${hasTime(task.dueAt) ? ` · ${fmtTime(task.dueAt.slice(11, 16))}` : ''} · ${dueDays < 0 ? `overdue ${-dueDays} day${dueDays === -1 ? '' : 's'}` : dueDays === 0 ? 'today' : `${dueDays} day${dueDays === 1 ? '' : 's'}`}`
    : 'No due date';

  return (
    <aside ref={page} className={`drawer${fullPage && !windowed ? ' full' : ''}`} aria-label="Task page">
      <div className="drawer-top">
        <button className="btn ghost" onClick={close}><X {...ic} /> Close</button>
        <button className="btn ghost hide-phone" onClick={() => setUI({ fullPage: !fullPage })} aria-label={fullPage ? 'Smaller window' : 'Open as full page'} title={fullPage ? 'Smaller window' : 'Open as full page'}>
          {fullPage ? <Minimize2 {...ic} /> : <ArrowUpRight {...ic} />}<span className="btn-label">{fullPage ? 'Smaller window' : 'Open as full page'}</span>
        </button>
        <span style={{ flex: 1 }} />
        {task.status === 'open' && <TimerButton taskId={id} />}
      </div>
      <div className="crumb">{space?.name ?? 'No space'}{course ? ` › ${course.name}` : ''}</div>
      {parent && (
        <button className="parent-link" onClick={() => setUI({ openTask: parent.id })} title="Open the main task">
          <CornerDownRight {...ic} size={14} /> Subtask of <span dir="auto">{parent.title}</span>
        </button>
      )}
      <textarea
        ref={titleRef} className="page-title" rows={1} value={title} dir="auto" aria-label="Title"
        onChange={(e) => typeTitle(e.target.value.replace(/\n/g, ' '))}
        onBlur={finishTitle}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); (e.target as HTMLTextAreaElement).blur(); } }}
      />
      <div className="props">
        <Prop k="space" label="Space" open={open} setOpen={setOpen} empty={!space}
          value={space ? <span style={sc(space.color)} className="row" ><i className="dot" />{space.name}</span> : 'None'}>
          <div className="row">
            {spaces.map((s) => (
              <button key={s.id} className="chip" style={sc(s.color)} aria-pressed={s.id === task.spaceId}
                onClick={() => { updateTask(id, { spaceId: s.id, courseId: course?.spaceId === s.id ? task.courseId : undefined }); setOpen(null); }}>
                <i className="dot" /> {s.name}
              </button>
            ))}
            <button className="chip" aria-pressed={!task.spaceId} onClick={() => { updateTask(id, { spaceId: undefined, courseId: undefined }); setOpen(null); }}>None</button>
          </div>
        </Prop>

        {(spaceCourses.length > 0 || course) && (
          <Prop k="class" label="Class" open={open} setOpen={setOpen} empty={!course} value={course?.name ?? 'None'}>
            <div className="row">
              {spaceCourses.map((c) => (
                <button key={c.id} className="chip" aria-pressed={c.id === task.courseId} onClick={() => { updateTask(id, { courseId: c.id, spaceId: c.spaceId }); setOpen(null); }}>{c.name}</button>
              ))}
              <button className="chip" aria-pressed={!task.courseId} onClick={() => { updateTask(id, { courseId: undefined }); setOpen(null); }}>None</button>
            </div>
          </Prop>
        )}

        <Prop k="schedule" label="Schedule" open={open} setOpen={setOpen} empty={!task.doDate && !blocks.length} value={scheduleSummary(task, blocks, today, task.parentId ? store.get('tasks', task.parentId) : undefined)}>
          <ScheduleEditor task={task} today={today} />
        </Prop>

        <Prop k="length" label="How long" open={open} setOpen={setOpen} empty={!task.estimate && !hasParts}
          value={task.estimate ? fmtMinutes(task.estimate) : hasParts ? (fromParts !== undefined ? `Auto · ${fromParts ? fmtMinutes(fromParts) : 'parts placed'} from its parts` : 'Auto · from its parts') : `Not set · blocks are ${fmtMinutes(getSettings().defaultBlockMinutes)}`}>
          <HowLong task={task} defaultLen={getSettings().defaultBlockMinutes} fromParts={fromParts} hasParts={hasParts} />
        </Prop>

        <Prop k="due" label="Due" open={open} setOpen={setOpen} empty={!task.dueAt}
          value={task.dueAt ? <span className="due">{dueText}</span> : dueText}>
          <DueEditor task={task} today={today} />
        </Prop>

        <Prop k="remind" label="Remind me" open={open} setOpen={setOpen} empty={!task.remind} value={remindSummary(task.remind, 'task')}>
          <RemindEditor value={task.remind} what="task" onChange={(v) => updateTask(id, { remind: v })} />
        </Prop>

        <span>Tracked</span>
        <span className="propstatic num">{tracked ? fmtDuration(tracked) : '—'}{pomos ? ` · ${pomos} pomodoro${pomos > 1 ? 's' : ''}` : ''}{runningNow ? ', 1 running' : ''}</span>

        <span>Status</span>
        <span className="propstatic row"><StatusLine task={task} today={today} tracked={tracked} /></span>
      </div>
      {!task.parentId && <Subtasks parent={task} today={today} />}
      <hr className="sep" />
      <DocEditor key={id} taskId={id} doc={task.doc} onChange={(doc) => updateTask(id, { doc })} />
      <Backlinks id={id} today={today} />
      <TimeLog taskId={id} adding={logging} setAdding={setLogging} />
      <hr className="sep" />
      <button className="btn danger small" onClick={() => {
        const snapshot = { ...task };
        const ids = deleteTask(id);
        close();
        toast(`Deleted "${snapshot.title}"${ids.length > 1 ? ` and ${ids.length - 1} subtask${ids.length > 2 ? 's' : ''}` : ''}`, () => ids.forEach((k) => updateTask(k, { deletedAt: undefined })));
      }}><Trash2 {...ic} size={14} /> Delete task</button>
    </aside>
  );
}
