// Panels added with the panel bars: Deadlines and Classes (left), Up next and Time log (right).
import { useState } from 'react';
import { focusOnDate, newId, now, store, trackedMs, useActiveCourses, useNow, useSpaces, useStore, blockLength } from '../data/app';
import type { Task } from '../data/types';
import { dayName, daysBetween, doLabel, fmtDuration, fmtLongDate, fmtMonthDay, fmtTime, fromMinutes, localDTs, minutesOf, ymd, addDays } from '../lib/dates';
import { normalize } from '../lib/focus';
import { groupTasks } from '../lib/group';
import { deadlines, planState, upNext } from '../lib/panels';
import { expandEvents } from '../lib/recur';
import { sc } from './common';
import { askConfirm } from './dialog';
import { endDrag, startDrag } from './drag';
import { ChevronDown, ChevronRight, Pencil, Plus, Trash2, ic } from './icons';
import { setUI, useUI } from './state';
import { TaskCard } from './TaskCard';

const spaceColor = (id?: string) => (id ? store.get('spaces', id)?.color : undefined);

/** A one-line task row that opens the task and can be dragged onto the calendar or a week day. */
function Row({ t, children }: { t: Task; children?: React.ReactNode }) {
  return (
    <div className="prow" role="button" tabIndex={0} draggable
      onClick={() => setUI({ openTask: t.id })}
      onKeyDown={(e) => { if (e.key === 'Enter') setUI({ openTask: t.id }); }}
      onDragStart={(e) => { e.dataTransfer.setData('text/task-id', t.id); e.dataTransfer.effectAllowed = 'copyMove'; startDrag({ taskId: t.id, minutes: blockLength(t.id) }); }}
      onDragEnd={endDrag}>
      <i className="dot" style={sc(spaceColor(t.spaceId))} />
      <span className="prow-t" dir="auto">{t.title}</span>
      {children}
    </div>
  );
}

// ---------- Deadlines ----------

export function DeadlinesPanel() {
  useNow(60000);
  const tasks = useStore((s) => s.all('tasks'));
  const { filter } = useUI();
  const today = ymd(now());
  const groups = deadlines(tasks, today, 14, filter);
  if (!groups.length) return <p className="empty dpanel-pad">Nothing due in the next two weeks{filter ? ' in this space' : ''}.</p>;
  return (
    <div className="dpanel-list">
      {groups.map((g) => (
        <section key={g.day}>
          <div className={`plist-h${g.day === 'overdue' ? ' due' : ''}`}>{g.day === 'overdue' ? 'Overdue' : g.day === today ? 'Today' : g.day === addDays(today, 1) ? 'Tomorrow' : `${dayName(g.day)} ${fmtMonthDay(g.day).split(' ')[1]}`}</div>
          {g.tasks.map((t) => {
            const st = planState(t);
            return (
              <Row key={t.id} t={t}>
                <span className={`prow-m ${st}`} title={st === 'none' ? 'No do day yet: drag it onto a day or the calendar' : st === 'late' ? 'Planned after it’s due' : undefined}>
                  {st === 'none' ? 'no do day' : `${st === 'late' ? 'late · ' : ''}${doLabel(t.doDate!, today) === 'Today' ? 'today' : doLabel(t.doDate!, today)}`}
                </span>
              </Row>
            );
          })}
        </section>
      ))}
      <p className="hint dpanel-pad">Drag one onto the calendar or a day to plan it.</p>
    </div>
  );
}

// ---------- Classes ----------

/** "Tue" within the week, "overdue", or "Feb 3" further out. */
function shortDue(dueAt: string, today: string) {
  const d = dueAt.slice(0, 10);
  if (d < today) return 'overdue';
  if (d === today) return 'today';
  return daysBetween(today, d) < 7 ? dayName(d) : fmtMonthDay(d);
}

export function ClassesPanel() {
  useNow(60000);
  const courses = useActiveCourses();
  const spaces = useSpaces();
  const tasks = useStore((s) => s.all('tasks'));
  const { filter } = useUI();
  const [open, setOpen] = useState<string | null>(null);
  const today = ymd(now());
  const openTasks = tasks.filter((t) => t.status === 'open' && !t.parentId);
  const rows = [...courses].filter((c) => !filter || c.spaceId === filter)
    .sort((a, b) => spaces.findIndex((s) => s.id === a.spaceId) - spaces.findIndex((s) => s.id === b.spaceId) || a.name.localeCompare(b.name))
    .map((c) => ({ id: c.id, name: c.name, spaceId: c.spaceId, tasks: openTasks.filter((t) => t.courseId === c.id) }));
  const other = openTasks.filter((t) => !t.courseId && (!filter || t.spaceId === filter));
  if (other.length) rows.push({ id: 'none', name: 'No class', spaceId: '', tasks: other });
  if (!rows.length) return <p className="empty dpanel-pad">No classes yet. Add them in Settings → Classes.</p>;
  return (
    <div className="dpanel-list">
      {rows.map((r) => {
        const next = r.tasks.filter((t) => t.dueAt).sort((a, b) => a.dueAt!.localeCompare(b.dueAt!))[0];
        const isOpen = open === r.id;
        return (
          <section key={r.id}>
            <button className="crow" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : r.id)}>
              {isOpen ? <ChevronDown {...ic} size={14} /> : <ChevronRight {...ic} size={14} />}
              <i className="dot" style={sc(spaceColor(r.spaceId))} />
              <span className="crow-t" dir="auto">{r.name}</span>
              <span className="crow-m">{r.tasks.length ? `${r.tasks.length} open` : 'all done'}{next ? ` · ${shortDue(next.dueAt!, today)}` : ''}</span>
            </button>
            {isOpen && (
              <div className="crow-tasks">
                {r.tasks.length ? r.tasks.sort((a, b) => (a.dueAt ?? '9').localeCompare(b.dueAt ?? '9')).map((t) => <TaskCard key={t.id} task={t} today={today} showDoDay />)
                  : <p className="empty">Nothing open.</p>}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

// ---------- Up next ----------

export function UpNextPanel() {
  const at = useNow(30000);
  const today = ymd(at);
  const nowMin = at.getHours() * 60 + at.getMinutes();
  const events = useStore((s) => s.all('events'));
  const blocks = useStore((s) => s.all('blocks'));
  const tasks = useStore((s) => s.all('tasks'));
  const focus = useStore((s) => normalize(focusOnDate(today, s)));
  const items = upNext(expandEvents(events, today, today), blocks, new Map(tasks.map((t) => [t.id, t])), focus, today, nowMin);
  const g = groupTasks(tasks, today);
  const left = g.today.filter((i) => i.task.status === 'open').length;
  return (
    <div className="dpanel-list">
      {items.length ? items.slice(0, 7).map((i) => (
        <div key={i.key} className={`nrow ${i.kind}${i.now ? ' now' : ''}`} role={i.taskId ? 'button' : undefined} tabIndex={i.taskId ? 0 : undefined}
          onClick={() => i.taskId && setUI({ openTask: i.taskId })}>
          <span className="nrow-time">{i.now ? 'Now' : fmtTime(fromMinutes(i.start))}</span>
          <span className="nrow-t" dir="auto">{i.title}</span>
          {i.now && i.end !== undefined && <span className="nrow-m">until {fmtTime(fromMinutes(i.end))}</span>}
        </div>
      )) : <p className="empty dpanel-pad">Nothing else on the calendar today.</p>}
      <p className="hint dpanel-pad">{left ? `${left} task${left > 1 ? 's' : ''} left in Today.` : 'Today’s list is clear.'}</p>
    </div>
  );
}

// ---------- Time log ----------

export function TimeLogPanel() {
  const at = useNow(30000);
  const today = ymd(at);
  const entries = useStore((s) => s.all('entries')).filter((e) => e.start.slice(0, 10) === today).sort((a, b) => a.start.localeCompare(b.start));
  const tasks = useStore((s) => s.all('tasks'));
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const total = trackedMs(undefined, at, entries, today);
  return (
    <div className="dpanel-list">
      <div className="tl-total"><span>Tracked today</span><b className="num">{fmtDuration(total)}</b></div>
      {!entries.length && <p className="empty dpanel-pad">Nothing tracked yet today.</p>}
      {entries.map((e) => {
        const t = e.taskId ? byId.get(e.taskId) : undefined;
        const dur = (e.end ? new Date(e.end).getTime() : at.getTime()) - new Date(e.start).getTime();
        if (editing === e.id && e.end) return <EntryEditor key={e.id} id={e.id} start={e.start} end={e.end} title={t?.title ?? 'No task'} onDone={() => setEditing(null)} />;
        return (
          <div key={e.id} className="lrow">
            <span className="lrow-time">{fmtTime(e.start.slice(11, 16))}</span>
            <button className="lrow-t" dir="auto" onClick={() => t && setUI({ openTask: t.id })} disabled={!t}>{t?.title ?? 'No task'}</button>
            <span className="lrow-m">{e.end ? fmtDuration(dur) : 'running'}</span>
            {e.end && <button className="iconbtn" aria-label={`Change ${t?.title ?? 'this'} entry`} title="Change start or end" onClick={() => setEditing(e.id)}><Pencil {...ic} size={13} /></button>}
          </div>
        );
      })}
      {adding ? <LogForm today={today} onDone={() => setAdding(false)} /> : (
        <div className="dpanel-pad"><button className="btn small" onClick={() => setAdding(true)}><Plus {...ic} size={14} /> Log time</button></div>
      )}
    </div>
  );
}

function EntryEditor({ id, start, end, title, onDone }: { id: string; start: string; end: string; title: string; onDone: () => void }) {
  const [s, setS] = useState(start.slice(11, 16));
  const [e, setE] = useState(end.slice(11, 16));
  const day = start.slice(0, 10);
  const valid = s && e && e > s;
  return (
    <form className="lrow-edit" onSubmit={(ev) => {
      ev.preventDefault();
      if (!valid) return;
      store.write('entries', id, { start: localDTs(new Date(`${day}T${s}:00`)), end: localDTs(new Date(`${day}T${e}:00`)) });
      onDone();
    }}>
      <b dir="auto">{title}</b>
      <div className="row">
        <input className="input" type="time" value={s} onChange={(x) => setS(x.target.value)} aria-label="Start" />
        <span className="muted">to</span>
        <input className="input" type="time" value={e} onChange={(x) => setE(x.target.value)} aria-label="End" />
      </div>
      <div className="row">
        <button className="btn primary small" disabled={!valid}>Save</button>
        <button type="button" className="btn small" onClick={onDone}>Cancel</button>
        <span style={{ flex: 1 }} />
        <button type="button" className="btn small danger" onClick={async () => {
          if (await askConfirm({ title: 'Delete this entry?', body: `${fmtTime(s)}–${fmtTime(e)} on ${title}. It comes off the task's tracked time.`, ok: 'Delete', danger: true })) { store.remove('entries', id); onDone(); }
        }}><Trash2 {...ic} size={13} /> Delete</button>
      </div>
    </form>
  );
}

function LogForm({ today, onDone }: { today: string; onDone: () => void }) {
  const tasks = useStore((s) => s.all('tasks'));
  // Today's tasks first, then other open ones, then anything finished today.
  const g = groupTasks(tasks, today);
  const seen = new Set<string>();
  const options: Task[] = [];
  for (const t of [...g.today.map((i) => i.task), ...tasks.filter((t) => t.status === 'open').sort((a, b) => a.title.localeCompare(b.title))]) {
    if (!seen.has(t.id)) { seen.add(t.id); options.push(t); }
  }
  const [taskId, setTaskId] = useState(options[0]?.id ?? '');
  const [start, setStart] = useState(fromMinutes(Math.max(0, minutesOf(localDTs(now())) - 30)).slice(0, 5));
  const [mins, setMins] = useState('25');
  return (
    <form className="lrow-edit" onSubmit={(e) => {
      e.preventDefault();
      const m = parseInt(mins, 10);
      if (!start || !m) return;
      const s = new Date(`${today}T${start}:00`);
      store.write('entries', newId(), { taskId: taskId || undefined, start: localDTs(s), end: localDTs(new Date(s.getTime() + m * 60000)), source: 'manual' });
      onDone();
    }}>
      <b>Log time for {fmtLongDate(today)}</b>
      <select className="input" value={taskId} onChange={(e) => setTaskId(e.target.value)} aria-label="Task">
        {options.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
        <option value="">No task</option>
      </select>
      <div className="row">
        <input className="input" type="time" value={start} onChange={(e) => setStart(e.target.value)} aria-label="Start" required />
        <input className="input" type="number" min={1} max={600} value={mins} onChange={(e) => setMins(e.target.value)} aria-label="Minutes" style={{ width: 80 }} />
        <span className="muted">min</span>
      </div>
      <div className="row"><button className="btn primary small">Add</button><button type="button" className="btn small" onClick={onDone}>Cancel</button></div>
    </form>
  );
}
