import { useEffect, useRef, useState } from 'react';
import { deleteTask, getSettings, newId, now, store, trackedMs, updateTask, useCourses, useNow, useSpaces, useStore, useTimer } from '../data/app';
import { isRunning, pauseTimer, resumeTimer, startTimer } from '../data/timer';
import { addDays, daysBetween, dayName, fmtDuration, fmtLongDate, fmtMonthDay, fmtRange, fmtTime, fromMinutes, localDTs, toMinutes, weekday, ymd, hasTime } from '../lib/dates';
import { weeklyRule } from '../lib/recur';
import { sc } from './common';
import { DocEditor } from './Editor';
import { setUI, toast, useUI } from './state';
import { completeWithUndo } from './TaskCard';
import { timerDisplay } from './Timer';

function TimerButton({ taskId }: { taskId: string }) {
  const t = useTimer();
  useNow(1000);
  const mine = t.mode !== 'idle' && t.taskId === taskId;
  if (!mine) {
    return (
      <div className="row">
        <button className="btn primary" onClick={() => startTimer(taskId, 'pomodoro')}>▶ Pomodoro</button>
        <button className="btn" onClick={() => startTimer(taskId, 'stopwatch')} title="Plain stopwatch">Timer</button>
      </div>
    );
  }
  const d = timerDisplay(t);
  return (
    <button className="pill-timer" onClick={() => (isRunning(t) ? pauseTimer() : resumeTimer())} aria-label={isRunning(t) ? 'Pause timer' : 'Resume timer'}>
      <span aria-hidden>{isRunning(t) ? '❚❚' : '▶'}</span> <span className="num">{d.text}</span>
    </button>
  );
}

const REPEATS: { id: string; label: string; rule: (doDate: string) => string | undefined }[] = [
  { id: 'none', label: "Doesn't repeat", rule: () => undefined },
  { id: 'daily', label: 'Every day', rule: () => 'FREQ=DAILY' },
  { id: 'weekly', label: 'Every week', rule: (d) => weeklyRule([weekday(d)]) },
  { id: 'weekdays', label: 'Every weekday', rule: () => weeklyRule([1, 2, 3, 4, 5]) },
];
const repeatId = (r?: string) => (!r ? 'none' : r === 'FREQ=DAILY' ? 'daily' : r.includes('MO,TU,WE,TH,FR') ? 'weekdays' : 'weekly');

function TimeLog({ taskId }: { taskId: string }) {
  const entries = useStore((s) => s.all('entries')).filter((e) => e.taskId === taskId).sort((a, b) => b.start.localeCompare(a.start));
  const at = useNow(30000);
  const [adding, setAdding] = useState(false);
  const [date, setDate] = useState(ymd(now()));
  const [start, setStart] = useState('');
  const [mins, setMins] = useState('25');
  const today = ymd(at);
  return (
    <>
      <div className="section-h row" style={{ justifyContent: 'space-between' }}>
        <span>Time log</span>
        <button className="btn small" onClick={() => setAdding((v) => !v)}>{adding ? 'Cancel' : 'Log time'}</button>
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
          <input className="input" style={{ width: 'auto' }} type="time" value={start} onChange={(e) => setStart(e.target.value)} aria-label="Start time" required />
          <input className="input" style={{ width: 80 }} type="number" min={1} value={mins} onChange={(e) => setMins(e.target.value)} aria-label="Minutes" />
          <span className="muted">min</span>
          <button className="btn primary small">Add</button>
        </form>
      )}
      {!entries.length && !adding && <p className="empty">No time tracked yet. Start a pomodoro from the button at the top.</p>}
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
                {e.end && <button className="iconbtn" aria-label="Delete entry" onClick={() => store.remove('entries', e.id)}>✕</button>}
              </span>
            </li>
          );
        })}
      </ul>
    </>
  );
}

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
  const [blockTime, setBlockTime] = useState('');

  useEffect(() => { if (task && document.activeElement !== titleRef.current) setTitle(task.title); }, [task?.title]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const el = titleRef.current;
    if (el) { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px`; }
  }, [title]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !(e.target as HTMLElement).closest('.ProseMirror')) setUI({ openTask: undefined, fullPage: false }); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!task) {
    return (
      <aside className={`drawer${fullPage ? ' full' : ''}`}>
        <button className="btn ghost" onClick={() => setUI({ openTask: undefined, fullPage: false })}>✕ Close</button>
        <p className="empty">This task was deleted.</p>
      </aside>
    );
  }

  const today = ymd(at);
  const space = spaces.find((s) => s.id === task.spaceId);
  const course = courses.find((c) => c.id === task.courseId);
  const tracked = trackedMs(id, at, entries);
  const mine = entries.filter((e) => e.taskId === id);
  const pomos = mine.filter((e) => e.completesPomodoro).length;
  const runningNow = timer.mode !== 'idle' && timer.taskId === id && isRunning(timer);
  const close = () => setUI({ openTask: undefined, fullPage: false });
  const dueDate = task.dueAt?.slice(0, 10) ?? '';
  const dueTime = hasTime(task.dueAt) ? task.dueAt!.slice(11, 16) : '';
  const saveTitle = () => { const t = title.trim(); if (t && t !== task.title) updateTask(id, { title: t }); else setTitle(task.title); };

  const addBlock = () => {
    if (!blockTime) return;
    const date = task.doDate ?? today;
    const len = getSettings().defaultBlockMinutes;
    store.write('blocks', newId(), { taskId: id, start: `${date}T${blockTime}`, end: `${date}T${fromMinutes(Math.min(toMinutes(blockTime) + len, 1439))}` });
    if (!task.doDate) updateTask(id, { doDate: date });
    setBlockTime('');
  };

  return (
    <aside className={`drawer${fullPage ? ' full' : ''}`} aria-label="Task page">
      <div className="drawer-top">
        <button className="btn ghost" onClick={close}>✕ Close</button>
        <button className="btn ghost" onClick={() => setUI({ fullPage: !fullPage })}>{fullPage ? '↙ Back to drawer' : '↗ Open as full page'}</button>
        <span style={{ flex: 1 }} />
        {task.status === 'open' && <TimerButton taskId={id} />}
      </div>
      <div className="crumb">{space?.name ?? 'No space'}{course ? ` › ${course.name}` : ''}</div>
      <textarea
        ref={titleRef} className="page-title" rows={1} value={title} dir="auto" aria-label="Title"
        onChange={(e) => setTitle(e.target.value.replace(/\n/g, ' '))}
        onBlur={saveTitle}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); (e.target as HTMLTextAreaElement).blur(); } }}
      />
      <div className="props">
        <span>Space</span>
        <div className="inline" style={sc(space?.color)}>
          {space && <i className="dot" />}
          <select className="input" value={task.spaceId ?? ''} aria-label="Space"
            onChange={(e) => updateTask(id, { spaceId: e.target.value || undefined, courseId: courses.find((c) => c.id === task.courseId)?.spaceId === e.target.value ? task.courseId : undefined })}>
            <option value="">None</option>
            {spaces.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>

        <span>Class</span>
        <select className="input" style={{ width: 'auto' }} value={task.courseId ?? ''} aria-label="Class"
          onChange={(e) => { const c = courses.find((x) => x.id === e.target.value); updateTask(id, { courseId: c?.id, spaceId: c?.spaceId ?? task.spaceId }); }}>
          <option value="">None</option>
          {courses.filter((c) => !task.spaceId || c.spaceId === task.spaceId).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>

        <span>Do</span>
        <div className="inline">
          <input className="input" type="date" value={task.doDate ?? ''} aria-label="Do day" onChange={(e) => updateTask(id, { doDate: e.target.value || undefined })} />
          {!task.doDate && <button className="btn small" onClick={() => updateTask(id, { doDate: today })}>Today</button>}
          {!task.doDate && <button className="btn small" onClick={() => updateTask(id, { doDate: addDays(today, 1) })}>Tomorrow</button>}
          {blocks.map((b) => (
            <span key={b.id} className="chip num" style={{ padding: '3px 6px 3px 10px' }}>
              {b.start.slice(0, 10) !== task.doDate ? `${dayName(b.start)} ` : ''}{fmtRange(b.start.slice(11, 16), b.end.slice(11, 16))}
              <button className="iconbtn" style={{ padding: '2px 4px' }} aria-label="Remove block" onClick={() => store.remove('blocks', b.id)}>✕</button>
            </span>
          ))}
          <input className="input" type="time" value={blockTime} aria-label="Add a time block" title="Add a time block" onChange={(e) => setBlockTime(e.target.value)} style={{ width: 110 }} />
          {blockTime && <button className="btn small primary" onClick={addBlock}>Add block</button>}
        </div>

        <span>Due</span>
        <div className="inline">
          <input className="input" type="date" value={dueDate} aria-label="Due date" onChange={(e) => updateTask(id, { dueAt: e.target.value ? (dueTime ? `${e.target.value}T${dueTime}` : e.target.value) : undefined })} />
          {dueDate && <input className="input" type="time" value={dueTime} aria-label="Due time" onChange={(e) => updateTask(id, { dueAt: e.target.value ? `${dueDate}T${e.target.value}` : dueDate })} />}
          {dueDate && <span className="due">{daysBetween(today, dueDate) >= 0 ? `${daysBetween(today, dueDate)} days` : 'overdue'}</span>}
        </div>

        <span>Repeats</span>
        <select className="input" style={{ width: 'auto' }} value={repeatId(task.recurrence)} aria-label="Repeats"
          onChange={(e) => {
            const r = REPEATS.find((x) => x.id === e.target.value)!;
            updateTask(id, { recurrence: r.rule(task.doDate ?? today), doDate: task.doDate ?? (e.target.value !== 'none' ? today : undefined) });
          }}>
          {REPEATS.map((r) => <option key={r.id} value={r.id}>{r.id === 'weekly' ? `Every ${task.doDate ? fmtLongDate(task.doDate).split(',')[0] : 'week'}` : r.label}</option>)}
        </select>

        <span>Tracked</span>
        <span className="num">{tracked ? fmtDuration(tracked) : '—'}{pomos ? ` · ${pomos} pomodoro${pomos > 1 ? 's' : ''}` : ''}{runningNow ? ', 1 running' : ''}</span>

        <span>Status</span>
        <div className="inline">
          <span>{task.status === 'done' ? 'Done' : tracked ? 'In progress' : 'Open'}</span>
          <button className="btn small" onClick={() => completeWithUndo(task)}>{task.status === 'done' ? 'Reopen' : 'Mark done'}</button>
        </div>
      </div>
      <hr className="sep" />
      <DocEditor key={id} taskId={id} doc={task.doc} onChange={(doc) => updateTask(id, { doc })} />
      <TimeLog taskId={id} />
      <hr className="sep" />
      <button className="btn danger small" onClick={() => {
        const snapshot = { ...task };
        deleteTask(id);
        close();
        toast(`Deleted "${snapshot.title}"`, () => updateTask(id, { deletedAt: undefined }));
      }}>Delete task</button>
    </aside>
  );
}
