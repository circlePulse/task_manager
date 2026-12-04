import { useState } from 'react';
import { now, spaceById, trackedMs, useFocus, useNow, useSettings, useStore, useTimer } from '../data/app';
import { addDays, dayNameLong, dueLabel, fmtDuration, fmtLongDate, fmtMonthDay, fmtRange, fmtTime, minutesOf, startOfWeek, toMinutes, weekday, ymd } from '../lib/dates';
import { normalize, nextChange } from '../lib/focus';
import { groupTasks } from '../lib/group';
import { useDayData } from './Calendar';
import { SpaceFilter, sc } from './common';
import { ParseChips, submitQuickAdd, useParse } from './QuickAdd';
import { setUI, useUI } from './state';
import { TaskGroups } from './TaskRail';
import { TodayStats } from './SidePanel';
import { SyncBadge } from './TopBar';
import { TimerControls, timerDisplay, timerLabel } from './Timer';
import { isRunning } from '../data/timer';

interface Row { key: string; min: number; time: string; title: string; sub: string; kind: 'class' | 'event' | 'block'; color?: string; onClick: () => void; dim: boolean; running?: boolean; done?: boolean }

function Agenda({ date }: { date: string }) {
  const data = useDayData(date, date);
  const focus = useFocus();
  const tasks = useStore((s) => s.all('tasks'));
  const timer = useTimer();
  const { filter } = useUI();
  useNow(1000);
  const today = ymd(now());
  const rows: Row[] = [];
  for (const o of data.occ) {
    const ev = o.event;
    rows.push({
      key: `${ev.id}-${o.date}`, min: minutesOf(o.start), time: o.start.slice(11, 16), title: ev.title,
      sub: [ev.location, ev.kind === 'class' ? 'class' : ev.rrule ? `Every ${dayNameLong(date)}` : fmtRange(o.start.slice(11), o.end.slice(11))].filter(Boolean).join(' · '),
      kind: ev.kind === 'class' ? 'class' : 'event', color: spaceById(ev.spaceId)?.color,
      onClick: () => setUI({ settings: `event:${ev.id}:${o.date}` }), dim: !!filter && ev.spaceId !== filter,
    });
  }
  for (const b of data.blocks) {
    if (!b.start.startsWith(date)) continue;
    const t = data.taskMap.get(b.taskId);
    if (!t) continue;
    const running = timer.mode !== 'idle' && timer.taskId === t.id;
    const len = minutesOf(b.end) - minutesOf(b.start);
    rows.push({
      key: b.id, min: minutesOf(b.start), time: b.start.slice(11, 16), title: t.title,
      sub: running ? `${timerDisplay(timer).text} left${t.dueAt ? ` · ${dueLabel(t.dueAt, today).replace(/^Due/, 'due')}` : ''}` : [t.dueAt ? dueLabel(t.dueAt, today) : '', len >= 60 ? `${len / 60} hr` : `${len} min`].filter(Boolean).join(' · '),
      kind: 'block', color: spaceById(t.spaceId)?.color, onClick: () => setUI({ openTask: t.id }), dim: !!filter && t.spaceId !== filter, running, done: t.status === 'done',
    });
  }
  rows.sort((a, b) => a.min - b.min);
  const ranges = normalize(focus[weekday(date) as 0] ?? []);
  const inRange = (m: number) => ranges.find((r) => m >= toMinutes(r.start) && m < toMinutes(r.end));

  // Group consecutive rows that fall inside the same focus range.
  const out: (Row | { range: { start: string; end: string }; rows: Row[] })[] = [];
  for (const r of rows) {
    const rg = inRange(r.min);
    const last = out[out.length - 1];
    if (rg && last && 'range' in last && last.range === rg) last.rows.push(r);
    else if (rg) out.push({ range: rg, rows: [r] });
    else out.push(r);
  }
  const g = groupTasks(tasks, today, filter);
  const blockTaskIds = new Set(data.blocks.filter((b) => b.start.startsWith(date)).map((b) => b.taskId));
  const anytime = date === today ? g.today.filter((i) => !blockTaskIds.has(i.task.id) && i.task.status === 'open') : [];

  const RowView = ({ r }: { r: Row }) => (
    <li className={r.kind === 'class' ? 'is-class' : r.kind === 'block' ? 'is-block' : ''} style={{ ...sc(r.color), opacity: r.dim ? 0.4 : 1, cursor: 'pointer' }} onClick={r.onClick}>
      <span className="t">{fmtTime(r.time, false).replace(/^(\d+)$/, '$1:00')}</span>
      <span className="what">
        <b dir="auto" style={r.done ? { textDecoration: 'line-through' } : r.kind !== 'block' && r.kind !== 'class' ? { color: 'var(--ink)' } : undefined}>{r.running ? '▶ ' : ''}{r.title}</b>
        <small className={r.sub.startsWith('Due') ? 'due' : ''}>{r.sub}</small>
      </span>
    </li>
  );

  return (
    <ul className="agenda">
      {!rows.length && <li><span /><span className="muted">Nothing scheduled. Tap a task, then add a time to block it.</span></li>}
      {out.map((x) => ('range' in x ? (
        <li key={x.range.start} style={{ display: 'block', padding: 0 }}>
          <div className="focus-wrap">
            <div className="lbl">Focus hours · {fmtRange(x.range.start, x.range.end).replace(/ [AP]M$/, '')}</div>
            <ul className="agenda">{x.rows.map((r) => <RowView key={r.key} r={r} />)}</ul>
          </div>
        </li>
      ) : <RowView key={x.key} r={x} />))}
      {anytime.length > 0 && (
        <li><span className="t small">Anytime</span><span className="what">{anytime.map((i) => <b key={i.task.id} dir="auto" style={{ fontWeight: 600, cursor: 'pointer' }} onClick={() => setUI({ openTask: i.task.id })}>{i.task.title}</b>)}</span></li>
      )}
      {date === today && g.needsDay.length > 0 && (
        <li style={{ cursor: 'pointer' }} onClick={() => setUI({ phoneTab: 'tasks' })}>
          <span className="t small">Needs a day</span>
          <span className="what"><b style={{ fontWeight: 600 }}>{g.needsDay.length} task{g.needsDay.length > 1 ? 's' : ''}</b>
            <small>{g.needsDay.slice(0, 2).map((i) => `${i.task.title} ${dueLabel(i.task.dueAt!, today).replace(/^Due/, 'due')}`).join(' · ')}</small></span>
        </li>
      )}
    </ul>
  );
}

function QuickAddSheet() {
  const [text, setText] = useState('');
  const p = useParse(text);
  const close = () => setUI({ sheet: false });
  const add = (again: boolean) => { if (submitQuickAdd(p)) { setText(''); if (!again) close(); } };
  return (
    <div className="sheet-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="sheet" role="dialog" aria-label="New task">
        <h2>New task</h2>
        <div className="quickadd">
          <textarea autoFocus rows={2} dir="auto" value={text} aria-label="Task" style={{ paddingLeft: 14 }} placeholder="read ch 3 wr39b due wed do sun"
            onChange={(e) => setText(e.target.value.replace(/\n/g, ' '))}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(false); } }} />
        </div>
        <ParseChips p={p} />
        <p className="hint">Only the title is needed. With no do day it goes to Needs a day; with no dates at all, to Inbox.</p>
        <div className="row" style={{ marginTop: 12 }}>
          <button className="btn primary" style={{ flex: 1, padding: 12 }} disabled={!p?.title} onClick={() => add(false)}>Add</button>
          <button className="btn" style={{ flex: 1, padding: 12 }} disabled={!p?.title} onClick={() => add(true)}>Add another</button>
        </div>
      </div>
    </div>
  );
}

function FocusScreen({ onClose }: { onClose: () => void }) {
  const t = useTimer();
  const settings = useSettings();
  useNow(1000);
  const task = useStore((s) => (t.taskId ? s.get('tasks', t.taskId) : undefined));
  const entries = useStore((s) => s.all('entries'));
  const focus = useFocus();
  const blocks = useStore((s) => s.all('blocks'));
  if (t.mode === 'idle') { onClose(); return null; }
  const d = timerDisplay(t);
  const at = now();
  const today = ymd(at);
  const nc = nextChange(focus[weekday(today) as 0] ?? [], at.getHours() * 60 + at.getMinutes());
  const block = blocks.find((b) => b.taskId === t.taskId && b.start.startsWith(today));
  const R = 46, C = 2 * Math.PI * R;
  const every = settings.pomodoro.longEvery;
  return (
    <div className="phone-main focus-screen" style={{ position: 'fixed', inset: 0, bottom: 'calc(49px + env(safe-area-inset-bottom))', zIndex: 30, background: 'var(--bg)', paddingBottom: 24 }}>
      <div style={{ textAlign: 'left' }}>
        <button className="btn ghost" style={{ paddingLeft: 0 }} onClick={onClose}>‹ Back</button>
        <div className="muted">{timerLabel(t)}{t.mode === 'pomodoro' && t.phase === 'work' ? ` · pomodoro ${(((t.round ?? 1) - 1) % every) + 1} of ${every}` : ''}</div>
        <h1 style={{ margin: '2px 0 0', fontSize: 22, fontWeight: 800 }} dir="auto" onClick={() => task && setUI({ openTask: task.id })}>{task?.title ?? 'Timer'}</h1>
      </div>
      <div className="ring" role="timer" aria-label={d.text}>
        <svg viewBox="0 0 100 100" aria-hidden>
          <circle cx="50" cy="50" r={R} fill="none" stroke="var(--line)" strokeWidth="5" />
          <circle cx="50" cy="50" r={R} fill="none" stroke="var(--accent)" strokeWidth="5" strokeLinecap="round"
            strokeDasharray={C} strokeDashoffset={t.mode === 'stopwatch' ? 0 : C * d.frac} />
        </svg>
        <div className="lbl">{d.text}</div>
      </div>
      <TimerControls big />
      <div className="panel" style={{ marginTop: 18, textAlign: 'left', border: '1px solid var(--line)', boxShadow: 'none' }}>
        <ul className="stats">
          <li style={{ borderTop: 'none' }}><span>Tracked today</span><b>{fmtDuration(trackedMs(undefined, at, entries, today))}</b></li>
          {nc && <li><span>Focus hours {nc.kind === 'end' ? 'end' : 'start'}</span><b>{fmtTime(nc.at)}</b></li>}
          {block && <li><span>Block ends</span><b>{fmtTime(block.end.slice(11, 16))}</b></li>}
        </ul>
      </div>
    </div>
  );
}

function TimerTaskName() {
  const t = useTimer();
  const task = useStore((s) => (t.taskId ? s.get('tasks', t.taskId) : undefined));
  return <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{t.phase === 'short' || t.phase === 'long' ? timerLabel(t) : task?.title ?? timerLabel(t)}</span>;
}

function WeekList() {
  const settings = useSettings();
  const { date } = useUI();
  const start = startOfWeek(date, settings.weekStart);
  const today = ymd(now());
  return (
    <>
      <div className="phone-head">
        <div><div className="muted">Week of {fmtMonthDay(start)}</div><h1>Week</h1></div>
        <div className="row">
          <button className="iconbtn" aria-label="Previous week" onClick={() => setUI({ date: addDays(date, -7) })}>‹</button>
          <button className="iconbtn" onClick={() => setUI({ date: today })}>This week</button>
          <button className="iconbtn" aria-label="Next week" onClick={() => setUI({ date: addDays(date, 7) })}>›</button>
        </div>
      </div>
      {Array.from({ length: 7 }, (_, i) => addDays(start, i)).map((d) => (
        <section key={d} style={{ marginBottom: 10 }}>
          <div className="group-h"><h2 style={d === today ? { color: 'var(--accent)' } : undefined}>{fmtLongDate(d)}</h2></div>
          <Agenda date={d} />
        </section>
      ))}
    </>
  );
}

export function PhoneApp() {
  const { phoneTab, sheet } = useUI();
  const timer = useTimer();
  const [focusOpen, setFocusOpen] = useState(false);
  useNow(30000);
  const today = ymd(now());
  const tab = (id: typeof phoneTab, label: string) => (
    <button aria-current={phoneTab === id} onClick={() => { setUI({ phoneTab: id, date: id === 'week' ? today : today }); setFocusOpen(false); }}>{label}</button>
  );
  const timerOn = timer.mode !== 'idle';
  return (
    <div className="phone">
      <main className={`phone-main${phoneTab === 'tasks' ? ' rail' : ''}`}>
        {timerOn && !focusOpen && (
          <button className="pill-timer" style={{ width: '100%', justifyContent: 'center', marginBottom: 12, maxWidth: 'none' }} onClick={() => setFocusOpen(true)}>
            {isRunning(timer) ? '▶' : '❚❚'} {timerDisplay(timer).text} · <TimerTaskName />
          </button>
        )}
        {phoneTab === 'today' && (
          <>
            <div className="phone-head">
              <div><div className="muted">{fmtLongDate(today)}</div><h1>Today</h1></div>
              <button className="iconbtn" aria-label="Settings" onClick={() => setUI({ settings: 'spaces' })}>⚙</button>
            </div>
            <SpaceFilter />
            <Agenda date={today} />
          </>
        )}
        {phoneTab === 'week' && <WeekList />}
        {phoneTab === 'tasks' && (
          <>
            <div className="phone-head"><h1>Tasks</h1><SyncBadge /></div>
            <SpaceFilter />
            <TaskGroups />
          </>
        )}
        {phoneTab === 'stats' && (
          <>
            <div className="phone-head"><h1>Stats</h1><SyncBadge /></div>
            <div className="panel"><h3>Today so far</h3><TodayStats date={today} /></div>
            <div className="row">
              <button className="btn" onClick={() => setUI({ review: true })}>End-of-day review</button>
              <button className="btn" onClick={() => setUI({ settings: 'focus' })}>Focus hours</button>
              <button className="btn" onClick={() => setUI({ settings: 'spaces' })}>Settings</button>
            </div>
          </>
        )}
      </main>
      {focusOpen && timerOn && <FocusScreen onClose={() => setFocusOpen(false)} />}
      {!focusOpen && <button className="fab" aria-label="New task" onClick={() => setUI({ sheet: true })}>+</button>}
      <nav className="tabs" aria-label="Sections">
        {tab('today', 'Today')}{tab('week', 'Week')}{tab('tasks', 'Tasks')}{tab('stats', 'Stats')}
      </nav>
      {sheet && <QuickAddSheet />}
    </div>
  );
}
