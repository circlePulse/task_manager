import { useCallback, useEffect, useState } from 'react';
import { focusOnDate, focusStretches, now, spaceById, targetOf, trackedMs, useNow, useSettings, useStore, useTimer } from '../data/app';
import { addDays, dayNameLong, dueLabel, fmtDuration, fmtLongDate, fmtMonthDay, fmtRange, fmtTime, minutesOf, startOfWeek, toMinutes, ymd } from '../lib/dates';
import { nextChange } from '../lib/focus';
import type { FocusRange } from '../data/types';
import { finishedOn, groupTasks } from '../lib/group';
import { DayView, useDayData } from './Calendar';
import { BlockCard, useLongPress } from './BlockTools';
import { SpaceFilter, sc, useDialogFocus } from './common';
import { ParseChips, submitQuickAdd, useParse } from './QuickAdd';
import { setUI, useUI } from './state';
import { TaskGroups } from './TaskRail';
import { TodayStats, Trends, WeekStats } from './SidePanel';
import { SyncBadge } from './TopBar';
import { TimerControls, TimerPill, timerDisplay, timerLabel } from './Timer';
import { RoutineView } from './lazy';
import { Suspense } from 'react';
import { ChevronLeft, ChevronRight, Play, Plus, Search as SearchIcon, Settings, ic } from './icons';

interface Row { key: string; blockId?: string; min: number; time: string; title: string; sub: string; kind: 'class' | 'event' | 'block'; color?: string; onClick: () => void; dim: boolean; running?: boolean; done?: boolean }

function Agenda({ date }: { date: string }) {
  const data = useDayData(date, date);
  const ranges = useStore((s) => focusStretches(date, s));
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
      onClick: () => setUI({ eventPop: { id: ev.id, date: o.date } }), dim: !!filter && ev.spaceId !== filter,
    });
  }
  for (const b of data.blocks) {
    if (!b.start.startsWith(date)) continue;
    const t = data.taskMap.get(b.taskId);
    if (!t) continue;
    const running = timer.mode !== 'idle' && timer.taskId === t.id;
    const len = minutesOf(b.end) - minutesOf(b.start);
    rows.push({
      key: b.id, blockId: b.id, min: minutesOf(b.start), time: b.start.slice(11, 16), title: t.title,
      sub: running ? `${timerDisplay(timer).text} left${t.dueAt ? ` · ${dueLabel(t.dueAt, today).replace(/^Due/, 'due')}` : ''}` : [t.dueAt ? dueLabel(t.dueAt, today) : '', len >= 60 ? `${len / 60} hr` : `${len} min`].filter(Boolean).join(' · '),
      kind: 'block', color: spaceById(t.spaceId)?.color, onClick: () => setUI({ openTask: t.id }), dim: !!filter && t.spaceId !== filter, running, done: t.status === 'done' || !!b.doneAt,
    });
  }
  rows.sort((a, b) => a.min - b.min);
  const inRange = (m: number) => ranges.find((r) => m >= toMinutes(r.start) && m < toMinutes(r.end));

  // Group consecutive rows that fall inside the same focus range.
  const out: (Row | { range: FocusRange; rows: Row[] })[] = [];
  for (const r of rows) {
    const rg = inRange(r.min);
    const last = out[out.length - 1];
    if (rg && last && 'range' in last && last.range === rg) last.rows.push(r);
    else if (rg) out.push({ range: rg, rows: [r] });
    else out.push(r);
  }
  const [card, setCard] = useState<{ id: string; x: number; y: number } | null>(null);
  const longPress = useLongPress((id, x, y) => setCard({ id, x, y }));
  const g = groupTasks(tasks, today, filter);
  const blockTaskIds = new Set(data.blocks.filter((b) => b.start.startsWith(date)).map((b) => b.taskId));
  const anytime = date === today ? g.today.filter((i) => !blockTaskIds.has(i.task.id) && !finishedOn(i.task, today)) : [];

  // Hold a block for its card (start, tick off, remove, move…), as hovering does on a laptop.
  const RowView = ({ r }: { r: Row }) => (
    <li className={r.kind === 'class' ? 'is-class' : r.kind === 'block' ? 'is-block' : ''} style={{ ...sc(r.color), opacity: r.dim ? 0.4 : 1, cursor: 'pointer' }} onClick={r.onClick}
      {...(r.blockId ? longPress.bind(r.blockId) : {})}>
      <span className="t">{fmtTime(r.time, false).replace(/^(\d+)$/, '$1:00')}</span>
      <span className="what">
        <b dir="auto" style={r.done ? { textDecoration: 'line-through' } : r.kind !== 'block' && r.kind !== 'class' ? { color: 'var(--ink)' } : undefined}>{r.running && <Play {...ic} size={13} fill="currentColor" style={{ marginRight: 4, verticalAlign: '-1px' }} />}{r.title}</b>
        <small className={r.sub.startsWith('Due') ? 'due' : ''}>{r.sub}</small>
      </span>
    </li>
  );

  return (
    <>
    <ul className="agenda">
      {!rows.length && <li><span /><span className="muted">Nothing scheduled. Tap a task, then add a time to block it.</span></li>}
      {out.map((x) => ('range' in x ? (
        <li key={x.range.start} style={{ display: 'block', padding: 0 }}>
          <div className={`focus-wrap${spaceById(x.range.spaceId)?.color ? ' of-space' : ''}`} style={sc(spaceById(x.range.spaceId)?.color)}>
            <div className="lbl">Focus hours · {fmtRange(x.range.start, x.range.end).replace(/ [AP]M$/, '')}</div>
            {(x.range.note || spaceById(x.range.spaceId)) && <div className="focus-says" dir="auto">{x.range.note ?? spaceById(x.range.spaceId)!.name}</div>}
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
    {card && <BlockCard blockId={card.id} x={card.x} y={card.y} onClose={() => setCard(null)} />}
    </>
  );
}

function QuickAddSheet() {
  const dialog = useDialogFocus<HTMLDivElement>();
  const [text, setText] = useState('');
  const p = useParse(text);
  const close = () => setUI({ sheet: false });
  const add = (again: boolean) => { if (submitQuickAdd(p)) { setText(''); if (!again) close(); } };
  return (
    <div className="sheet-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div ref={dialog} className="sheet" role="dialog" aria-label="New task">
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
  const target = useStore((s) => targetOf(t, s));
  const task = target.task;
  const entries = useStore((s) => s.all('entries'));
  const at = now();
  const today = ymd(at);
  const ranges = useStore((s) => focusOnDate(today, s));
  const blocks = useStore((s) => s.all('blocks'));
  useEffect(() => { if (t.mode === 'idle') onClose(); }, [t.mode, onClose]);
  if (t.mode === 'idle') return null;
  const d = timerDisplay(t);
  const nc = nextChange(ranges, at.getHours() * 60 + at.getMinutes());
  const block = blocks.find((b) => b.taskId === t.taskId && b.start.startsWith(today));
  const R = 46, C = 2 * Math.PI * R;
  const every = settings.pomodoro.longEvery;
  return (
    <div className="phone-main focus-screen" style={{ position: 'fixed', inset: 0, bottom: 'calc(49px + env(safe-area-inset-bottom))', zIndex: 30, background: 'var(--bg)', paddingBottom: 24 }}>
      <div style={{ textAlign: 'left' }}>
        <button className="btn ghost" style={{ paddingLeft: 0 }} onClick={onClose}><ChevronLeft {...ic} /> Back</button>
        <div className="muted">{timerLabel(t)}{t.mode === 'pomodoro' && t.phase === 'work' ? ` · pomodoro ${(((t.round ?? 1) - 1) % every) + 1} of ${every}` : ''}</div>
        <h1 style={{ margin: '2px 0 0', fontSize: 22, fontWeight: 800 }} dir="auto" onClick={() => task && setUI({ openTask: task.id })}>{target.label ?? 'Free timer'}</h1>
        {!target.label && <span className="timer-free">not tracked</span>}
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

/** Page heading with the running-timer pill, which opens the focus screen. */
function PhoneHead({ sub, title, right, onTimer }: { sub?: string; title: string; right?: React.ReactNode; onTimer: () => void }) {
  return (
    <div className="phone-head">
      <div style={{ minWidth: 0 }}>{sub && <div className="muted">{sub}</div>}<h1>{title}</h1></div>
      <div className="row" style={{ flexWrap: 'nowrap', justifyContent: 'flex-end', minWidth: 0 }}>
        <TimerPill onOpen={onTimer} />
        <SyncBadge />
        {right}
      </div>
    </div>
  );
}

function WeekList({ onTimer }: { onTimer: () => void }) {
  const settings = useSettings();
  const { date } = useUI();
  const start = startOfWeek(date, settings.weekStart);
  const today = ymd(now());
  return (
    <>
      <PhoneHead sub={`Week of ${fmtMonthDay(start)}`} title="Week" onTimer={onTimer} />
      <div className="row" style={{ marginBottom: 6 }}>
        <button className="iconbtn" aria-label="Previous week" onClick={() => setUI({ date: addDays(date, -7) })}><ChevronLeft {...ic} size={18} /></button>
        <button className="btn small" onClick={() => setUI({ date: today })}>This week</button>
        <button className="iconbtn" aria-label="Next week" onClick={() => setUI({ date: addDays(date, 7) })}><ChevronRight {...ic} size={18} /></button>
      </div>
      {Array.from({ length: 7 }, (_, i) => addDays(start, i)).map((d) => (
        <section key={d} style={{ marginBottom: 10 }}>
          <div className="group-h"><h2 style={d === today ? { color: 'var(--accent-ink)' } : undefined}>{fmtLongDate(d)}</h2></div>
          <Agenda date={d} />
        </section>
      ))}
    </>
  );
}

export function PhoneApp() {
  const { phoneTab, sheet, routine } = useUI();
  const timer = useTimer();
  const [focusOpen, setFocusOpen] = useState(false);
  const [grid, setGridState] = useState(() => { try { return localStorage.getItem('phone-grid') === '1'; } catch { return false; } });
  const setGrid = (v: boolean) => { setGridState(v); setUI({ date: today }); try { localStorage.setItem('phone-grid', v ? '1' : '0'); } catch { /* ignore */ } };
  const openFocus = useCallback(() => setFocusOpen(true), []);
  const closeFocus = useCallback(() => setFocusOpen(false), []);
  useNow(30000);
  const today = ymd(now());
  const tab = (id: typeof phoneTab, label: string) => (
    <button aria-current={phoneTab === id} onClick={() => { setUI({ phoneTab: id, date: today, view: 'day' }); setFocusOpen(false); }}>{label}</button>
  );
  const timerOn = timer.mode !== 'idle';
  const settingsBtn = (
    <>
      <button className="iconbtn" aria-label="Search tasks" onClick={() => setUI({ search: true })}><SearchIcon {...ic} size={19} /></button>
      <button className="iconbtn" aria-label="Settings" onClick={() => setUI({ settings: 'spaces' })}><Settings {...ic} size={19} /></button>
    </>
  );
  return (
    <div className="phone">
      <main className={`phone-main${phoneTab === 'tasks' ? ' rail' : ''}`}>
        {phoneTab === 'today' && (
          <>
            <PhoneHead sub={fmtLongDate(today)} title="Today" onTimer={openFocus} right={settingsBtn} />
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
              <SpaceFilter />
              <div className="seg" role="group" aria-label="Show as">
                <button aria-pressed={!grid} onClick={() => setGrid(false)}>Agenda</button>
                <button aria-pressed={grid} onClick={() => setGrid(true)}>Day</button>
              </div>
            </div>
            {grid ? <div className="phone-day"><DayView /></div> : <Agenda date={today} />}
          </>
        )}
        {phoneTab === 'week' && <WeekList onTimer={openFocus} />}
        {phoneTab === 'tasks' && (
          <>
            <PhoneHead title="Tasks" onTimer={openFocus} right={settingsBtn} />
            <SpaceFilter />
            <TaskGroups />
          </>
        )}
        {phoneTab === 'stats' && (
          <>
            <PhoneHead title="Stats" onTimer={openFocus} right={settingsBtn} />
            <div className="panel"><h3>Today so far</h3><TodayStats date={today} /></div>
            <div className="panel"><h3>This week</h3><div className="panel-body"><WeekStats /><Trends /></div></div>
            <div className="row">
              <button className="btn" onClick={() => setUI({ review: true })}>End-of-day review</button>
              <button className="btn" onClick={() => setUI({ routine: true })}>My week: classes, routines and focus hours</button>
              <button className="btn" onClick={() => setUI({ help: true })}>Help and manual</button>
            </div>
          </>
        )}
      </main>
      {routine && <Suspense fallback={null}><RoutineView onBack={() => setUI({ routine: false })} /></Suspense>}
      {focusOpen && timerOn && <FocusScreen onClose={closeFocus} />}
      {!focusOpen && !routine && <button className="fab" aria-label="New task" onClick={() => setUI({ sheet: true })}><Plus {...ic} size={26} /></button>}
      <nav className="tabs" aria-label="Sections">
        {tab('today', 'Today')}{tab('week', 'Week')}{tab('tasks', 'Tasks')}{tab('stats', 'Stats')}
      </nav>
      {sheet && <QuickAddSheet />}
    </div>
  );
}
