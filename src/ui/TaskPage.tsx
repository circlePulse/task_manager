import { useEffect, useRef, useState, type ReactNode } from 'react';
import { addTask, deleteTask, useBacklinks, moveBlock, setDone, useSubtasks, skipOccurrence, getSettings, newId, now, store, trackedMs, updateTask, useCourses, useNow, useSettings, useSpaces, useStore, useTimer } from '../data/app';
import { isRunning, pauseTimer, resumeTimer, startTimer } from '../data/timer';
import type { Task } from '../data/types';
import { WEEKDAY_SHORT, addDays, daysBetween, dayName, doLabel, dueLabel, dayNameLong, fmtDuration, fmtLongDate, fmtMonthDay, fmtRange, fmtTime, fromMinutes, hasTime, localDTs, toMinutes, weekday, ymd } from '../lib/dates';
import { isMultiDay, onDoDay, spanDay } from '../lib/span';
import { ruleWeekdays, weeklyRule } from '../lib/recur';
import { Check, sc } from './common';
import { DocEditor } from './Editor';
import { ArrowUpRight, ChevronDown, CornerDownRight, Link2, Minimize2, Pause, Play, Plus, TimerIcon, Trash2, X, Clock, ic } from './icons';
import { noteDismiss, setUI, toast, useUI } from './state';
import { completeWithUndo } from './TaskCard';
import { timerDisplay } from './Timer';
import { ParseChips, useParse } from './QuickAdd';

// ---------- timer start ----------

function TimerButton({ taskId, onLog }: { taskId: string; onLog: () => void }) {
  const t = useTimer();
  const [menu, setMenu] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useNow(1000);
  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) { noteDismiss(); setMenu(false); } };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [menu]);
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
    <div className="split-btn" ref={ref}>
      <button className="btn primary" onClick={() => startTimer(taskId, 'pomodoro')} title={`Start a ${getSettings().pomodoro.work}-minute pomodoro`}>
        <Play {...ic} fill="currentColor" /> Start timer
      </button>
      <button className="btn primary" aria-label="More ways to track time" aria-expanded={menu} onClick={() => setMenu(!menu)}><ChevronDown {...ic} /></button>
      {menu && (
        <div className="menu" role="menu">
          <button role="menuitem" onClick={() => { setMenu(false); startTimer(taskId, 'pomodoro'); }}><Play {...ic} /> Pomodoro <small>{getSettings().pomodoro.work} min</small></button>
          <button role="menuitem" onClick={() => { setMenu(false); startTimer(taskId, 'stopwatch'); }}><TimerIcon {...ic} /> Plain timer <small>counts up</small></button>
          <button role="menuitem" onClick={() => { setMenu(false); onLog(); }}><Clock {...ic} /> Log time later</button>
        </div>
      )}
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
      <label className="chip" aria-pressed={!!value && !days.includes(value)} style={{ position: 'relative', cursor: 'pointer' }}>
        {value && !days.includes(value) ? `${dayName(value)} ${fmtMonthDay(value)}` : 'Pick…'}
        <input type="date" className="date-overlay" value={value ?? ''} aria-label="Pick a date" onChange={(e) => e.target.value && onPick(e.target.value)} />
      </label>
      {value && onClear && <button className="btn ghost small" onClick={onClear}>{clearLabel ?? 'Clear'}</button>}
    </div>
  );
}

/** Smaller steps inside a task: each is a task of its own (with its own page, dates and timer). */
function Subtasks({ parent, today }: { parent: Task; today: string }) {
  const kids = useSubtasks(parent.id);
  const [text, setText] = useState('');
  const p = useParse(text, false);
  const done = kids.filter((k) => k.status === 'done').length;
  const add = () => {
    if (!p?.title) return;
    addTask(p, parent.id);
    setText('');
  };
  return (
    <section className="subtasks" aria-label="Subtasks">
      <div className="sub-head">
        <span className="small-h">Subtasks</span>
        {kids.length > 0 && <span className="num muted">{done} of {kids.length}</span>}
      </div>
      {kids.map((k) => (
        <div key={k.id} className={`sub-row${k.status === 'done' ? ' done' : ''}`}>
          <Check checked={k.status === 'done'} onChange={(v) => setDone(k.id, v)} label={k.status === 'done' ? `Reopen ${k.title}` : `Complete ${k.title}`} />
          <button className="sub-title" dir="auto" onClick={() => setUI({ openTask: k.id })}>{k.title}</button>
          <span className="sub-meta num">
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

const LENGTHS = [30, 60, 90, 120];
const spanLength = (t: Task) => spanDay(t, t.doEnd!)!.of;

function DoEditor({ task, today }: { task: Task; today: string }) {
  const settings = useSettings();
  const blocks = useStore((s) => s.all('blocks')).filter((b) => b.taskId === task.id).sort((a, b) => a.start.localeCompare(b.start));
  const [time, setTime] = useState('');
  const [len, setLen] = useState(settings.defaultBlockMinutes);
  // New blocks go on today while a multi-day task is in progress, else on its first day.
  const day = onDoDay(task, today) ? today : task.doDate ?? today;
  const add = () => {
    if (!time) return;
    store.write('blocks', newId(), { taskId: task.id, start: `${day}T${time}`, end: `${day}T${fromMinutes(Math.min(toMinutes(time) + len, 1439))}` });
    if (!task.doDate) updateTask(task.id, { doDate: day });
    setTime('');
  };
  return (
    <>
      <div className="muted small-h">Day I'll work on it</div>
      <DayChips value={task.doDate} today={today} onPick={(d) => updateTask(task.id, { doDate: d })}
        onClear={() => updateTask(task.id, { doDate: undefined })} clearLabel={task.dueAt ? 'Back to Needs a day' : 'Back to Inbox'} />
      {task.doDate && (
        <div className="row until-row">
          <label className="chip" aria-pressed={isMultiDay(task)} style={{ position: 'relative', cursor: 'pointer' }}>
            {isMultiDay(task) ? `Until ${dayName(task.doEnd!)} ${fmtMonthDay(task.doEnd!)} · ${spanLength(task)} days` : 'Several days? Until…'}
            <input type="date" className="date-overlay" min={addDays(task.doDate, 1)} value={task.doEnd ?? ''} aria-label="Last day to work on it"
              onChange={(e) => e.target.value && updateTask(task.id, { doEnd: e.target.value > task.doDate! ? e.target.value : undefined })} />
          </label>
          {isMultiDay(task) && <button className="btn ghost small" onClick={() => updateTask(task.id, { doEnd: undefined })}>Just one day</button>}
        </div>
      )}
      <div className="muted small-h">Time blocks</div>
      {blocks.map((b) => (
        <div key={b.id} className="row block-row">
          <span className="num row" style={{ gap: 6 }}>
            {b.start.slice(0, 10) !== day ? `${dayName(b.start)} ${fmtMonthDay(b.start)} · ` : ''}
            <input className="block-time" type="time" value={b.start.slice(11, 16)} aria-label="Block start (moves the block)"
              onChange={(e) => {
                const t = e.target.value;
                if (!t) return;
                const len = toMinutes(b.end.slice(11, 16)) - toMinutes(b.start.slice(11, 16));
                const d = b.start.slice(0, 10);
                moveBlock(b.id, `${d}T${t}`, `${d}T${fromMinutes(Math.min(toMinutes(t) + len, 1439))}`);
              }} />
            – {fmtTime(b.end.slice(11, 16))}
          </span>
          <button className="iconbtn" aria-label={`Remove block ${fmtRange(b.start.slice(11, 16), b.end.slice(11, 16))}`} onClick={() => store.remove('blocks', b.id)}><X {...ic} size={14} /></button>
        </div>
      ))}
      <div className="row">
        <input className="input" type="time" value={time} aria-label="Block start time" onChange={(e) => setTime(e.target.value)} style={{ width: 130 }} />
        {LENGTHS.map((m) => <button key={m} className="chip" aria-pressed={len === m} onClick={() => setLen(m)}>{m < 60 ? `${m}m` : `${m / 60}h`}</button>)}
        <button className="btn primary small" disabled={!time} onClick={add}><Plus {...ic} size={14} /> Block {day === today ? 'today' : dayName(day)}</button>
      </div>
      <p className="hint">On a laptop you can also drag the task onto the calendar.</p>
    </>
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
          <input className="input" type="time" value={time} aria-label="Due time" style={{ width: 130 }} onChange={(e) => set(date, e.target.value)} />
          {time !== '23:59' && <button className="chip" onClick={() => set(date, '23:59')}>11:59 PM</button>}
          {time && <button className="btn ghost small" onClick={() => set(date)}>Any time that day</button>}
        </div>
      )}
    </>
  );
}

const REPEATS: { id: string; label: (doDay: string) => string; rule: (doDay: string) => string | undefined }[] = [
  { id: 'none', label: () => "Doesn't repeat", rule: () => undefined },
  { id: 'daily', label: () => 'Every day', rule: () => 'FREQ=DAILY' },
  { id: 'weekly', label: (d) => `Every ${dayNameLong(d)}`, rule: (d) => weeklyRule([weekday(d)]) },
  { id: 'weekdays', label: () => 'Every weekday', rule: () => weeklyRule([1, 2, 3, 4, 5]) },
];
const repeatId = (r?: string) => (!r ? 'none' : r === 'FREQ=DAILY' ? 'daily' : r.includes('MO,TU,WE,TH,FR') ? 'weekdays' : 'weekly');
function repeatText(r?: string) {
  if (!r) return '';
  if (r === 'FREQ=DAILY') return 'Every day';
  const days = ruleWeekdays(r);
  if (days.length === 5 && !days.includes(0) && !days.includes(6)) return 'Every weekday';
  return `Every ${days.map((d) => (days.length === 1 ? dayNameLong(addDays('2027-01-03', d)) : WEEKDAY_SHORT[d])).join(', ')}`;
}

type PropKey = 'space' | 'class' | 'do' | 'due' | 'repeat';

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
          <input className="input" style={{ width: 'auto' }} type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Date" />
          <input className="input" style={{ width: 'auto' }} type="time" value={start} onChange={(e) => setStart(e.target.value)} aria-label="Start time" required autoFocus />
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

export function TaskPage({ id }: { id: string }) {
  const task = useStore((s) => s.get('tasks', id));
  const spaces = useSpaces();
  const courses = useCourses();
  const blocks = useStore((s) => s.all('blocks')).filter((b) => b.taskId === id).sort((a, b) => a.start.localeCompare(b.start));
  const entries = useStore((s) => s.all('entries'));
  const timer = useTimer();
  const { fullPage } = useUI();
  const at = useNow(30000);
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const [title, setTitle] = useState(task?.title ?? '');
  const [open, setOpen] = useState<PropKey | null>(null);
  const [logging, setLogging] = useState(false);

  useEffect(() => { if (task && document.activeElement !== titleRef.current) setTitle(task.title); }, [task?.title]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const el = titleRef.current;
    if (el) { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px`; }
  }, [title]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || (e.target as HTMLElement).closest('.ProseMirror')) return;
      if (open) setOpen(null); else setUI({ openTask: undefined, fullPage: false });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const close = () => setUI({ openTask: undefined, fullPage: false });
  if (!task) {
    return (
      <aside className={`drawer${fullPage ? ' full' : ''}`}>
        <button className="btn ghost" onClick={close}><X {...ic} /> Close</button>
        <p className="empty">This task was deleted.</p>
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
  const saveTitle = () => { const t = title.trim(); if (t && t !== task.title) updateTask(id, { title: t }); else setTitle(task.title); };

  const doDay = task.doDate;
  const dayBlocks = blocks.filter((b) => b.start.slice(0, 10) === doDay);
  const otherBlocks = blocks.filter((b) => b.start.slice(0, 10) !== doDay);
  const doText = doDay
    ? [fmtLongDate(doDay).replace(/^(\w{3})\w*/, '$1') + (isMultiDay(task) ? ` – ${fmtLongDate(task.doEnd!).replace(/^(\w{3})\w*/, '$1')}${spanDay(task, today) ? ` (day ${spanDay(task, today)!.n} of ${spanDay(task, today)!.of})` : ''}` : ''), ...dayBlocks.map((b) => `block ${fmtRange(b.start.slice(11, 16), b.end.slice(11, 16))}`),
      ...otherBlocks.map((b) => `${dayName(b.start)} ${fmtTime(b.start.slice(11, 16))}`)].join(' · ')
    : blocks.length ? `${blocks.length} block${blocks.length > 1 ? 's' : ''}` : task.dueAt ? 'Not planned · Needs a day' : 'Not planned';
  const dueDays = task.dueAt ? daysBetween(today, task.dueAt) : 0;
  const dueText = task.dueAt
    ? `${fmtLongDate(task.dueAt.slice(0, 10)).replace(/^(\w{3})\w*/, '$1')}${hasTime(task.dueAt) ? ` · ${fmtTime(task.dueAt.slice(11, 16))}` : ''} · ${dueDays < 0 ? `overdue ${-dueDays} day${dueDays === -1 ? '' : 's'}` : dueDays === 0 ? 'today' : `${dueDays} day${dueDays === 1 ? '' : 's'}`}`
    : 'No due date';

  return (
    <aside className={`drawer${fullPage ? ' full' : ''}`} aria-label="Task page">
      <div className="drawer-top">
        <button className="btn ghost" onClick={close}><X {...ic} /> Close</button>
        <button className="btn ghost hide-phone" onClick={() => setUI({ fullPage: !fullPage })} aria-label={fullPage ? 'Back to drawer' : 'Open as full page'} title={fullPage ? 'Back to drawer' : 'Open as full page'}>
          {fullPage ? <Minimize2 {...ic} /> : <ArrowUpRight {...ic} />}<span className="btn-label">{fullPage ? 'Back to drawer' : 'Open as full page'}</span>
        </button>
        <span style={{ flex: 1 }} />
        {task.status === 'open' && <TimerButton taskId={id} onLog={() => setLogging(true)} />}
      </div>
      <div className="crumb">{space?.name ?? 'No space'}{course ? ` › ${course.name}` : ''}</div>
      {parent && (
        <button className="parent-link" onClick={() => setUI({ openTask: parent.id })} title="Open the main task">
          <CornerDownRight {...ic} size={14} /> Subtask of <span dir="auto">{parent.title}</span>
        </button>
      )}
      <textarea
        ref={titleRef} className="page-title" rows={1} value={title} dir="auto" aria-label="Title"
        onChange={(e) => setTitle(e.target.value.replace(/\n/g, ' '))}
        onBlur={saveTitle}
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

        <Prop k="do" label="Do" open={open} setOpen={setOpen} empty={!doDay && !blocks.length} value={doText}>
          <DoEditor task={task} today={today} />
        </Prop>

        <Prop k="due" label="Due" open={open} setOpen={setOpen} empty={!task.dueAt}
          value={task.dueAt ? <span className="due">{dueText}</span> : dueText}>
          <DueEditor task={task} today={today} />
        </Prop>

        <Prop k="repeat" label="Repeats" open={open} setOpen={setOpen} empty={!task.recurrence} value={task.recurrence ? repeatText(task.recurrence) : "Doesn't repeat"}>
          {task.recurrence && task.status === 'open' && (
            <div className="row">
              <button className="btn small" onClick={() => {
                const prev = task.doDate;
                const next = skipOccurrence(id);
                if (next) { setOpen(null); toast(`Skipped to ${fmtLongDate(next)}`, () => updateTask(id, { doDate: prev })); }
              }}>Skip this one</button>
              <span className="hint" style={{ margin: 0 }}>Moves it to the next {repeatText(task.recurrence).replace(/^Every /, '').toLowerCase()} without completing it.</span>
            </div>
          )}
          <div className="row">
            {REPEATS.map((r) => (
              <button key={r.id} className="chip" aria-pressed={repeatId(task.recurrence) === r.id}
                onClick={() => { updateTask(id, { recurrence: r.rule(doDay ?? today), doDate: doDay ?? (r.id !== 'none' ? today : undefined) }); setOpen(null); }}>
                {r.label(doDay ?? today)}
              </button>
            ))}
          </div>
        </Prop>

        <span>Tracked</span>
        <span className="propstatic num">{tracked ? fmtDuration(tracked) : '—'}{pomos ? ` · ${pomos} pomodoro${pomos > 1 ? 's' : ''}` : ''}{runningNow ? ', 1 running' : ''}</span>

        <span>Status</span>
        <span className="propstatic row">
          {task.status === 'done' ? 'Done' : tracked ? 'In progress' : 'Not started'}
          <button className="btn small" onClick={() => completeWithUndo(task)}>{task.status === 'done' ? 'Reopen' : 'Mark done'}</button>
        </span>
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
