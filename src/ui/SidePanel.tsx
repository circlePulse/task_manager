import { focusOnDate, now, trackedMs, useNow, useSettings, useStore } from '../data/app';
import { addDays, dayName, fmtDuration, fmtMonthDay, fmtTime, minutesOf, startOfWeek, toMinutes, ymd } from '../lib/dates';
import { totalsByClass, weeklyTotals } from '../lib/stats';
import { sc } from './common';
import { nextChange } from '../lib/focus';
import { TimerCard } from './Timer';
import { X, ic } from './icons';
import { setUI, useUI } from './state';

export function useTodayStats(date: string) {
  const at = useNow(30000);
  const ranges = useStore((s) => focusOnDate(date, s));
  const blocks = useStore((s) => s.all('blocks'));
  const tasks = useStore((s) => s.all('tasks'));
  const entries = useStore((s) => s.all('entries'));
  const focusMin = ranges.reduce((a, r) => a + toMinutes(r.end) - toMinutes(r.start), 0);
  const live = new Set(tasks.map((t) => t.id));
  const blockMin = blocks.filter((b) => b.start.startsWith(date) && live.has(b.taskId)).reduce((a, b) => a + minutesOf(b.end) - minutesOf(b.start), 0);
  const tracked = trackedMs(undefined, at, entries, date);
  const pomos = entries.filter((e) => e.start.startsWith(date) && e.completesPomodoro).length;
  return { at, ranges, focusMin, blockMin, tracked, pomos };
}

export function TodayStats({ date }: { date: string }) {
  const s = useTodayStats(date);
  return (
    <ul className="stats">
      <li><span>Focus hours</span><b>{fmtDuration(s.focusMin * 60000)}</b></li>
      <li><span>Blocks planned</span><b>{fmtDuration(s.blockMin * 60000)}</b></li>
      <li><span>Tracked</span><b>{fmtDuration(s.tracked)}</b></li>
      <li><span>Pomodoros</span><b>{s.pomos} done</b></li>
    </ul>
  );
}

/** This week, day by day: focus hours available (light) against time tracked (solid). */
export function WeekStats() {
  const settings = useSettings();
  const at = useNow(60000);
  const today = ymd(at);
  const start = startOfWeek(today, settings.weekStart);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const entries = useStore((s) => s.all('entries'));
  const focus = useStore((s) => days.map((d) => focusOnDate(d, s).reduce((a, r) => a + toMinutes(r.end) - toMinutes(r.start), 0) * 60000));
  const tracked = days.map((d) => trackedMs(undefined, at, entries, d));
  const pomos = entries.filter((e) => e.completesPomodoro && e.start.slice(0, 10) >= days[0] && e.start.slice(0, 10) <= days[6]).length;
  const max = Math.max(1, ...focus, ...tracked);
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  return (
    <>
      <ul className="weekstats" aria-label="This week by day">
        {days.map((d, i) => (
          <li key={d} className={d === today ? 'today' : d > today ? 'future' : ''}>
            <span>{dayName(d)}</span>
            <div className="bars">
              <div className="bar plan"><i style={{ width: `${(focus[i] / max) * 100}%` }} /></div>
              <div className="bar track"><i style={{ width: `${(tracked[i] / max) * 100}%` }} /></div>
            </div>
            <b className="num">{tracked[i] > 30000 ? fmtDuration(tracked[i]) : '—'}</b>
          </li>
        ))}
      </ul>
      <ul className="stats">
        <li><span>Tracked this week</span><b>{fmtDuration(sum(tracked))}</b></li>
        <li><span>Focus hours this week</span><b>{fmtDuration(sum(focus))}</b></li>
        <li><span>Pomodoros</span><b>{pomos} done</b></li>
      </ul>
    </>
  );
}

/** This week's tracked time by class, and the last 8 weeks' totals. */
export function Trends() {
  const settings = useSettings();
  const at = useNow(60000);
  const today = ymd(at);
  const start = startOfWeek(today, settings.weekStart);
  const entries = useStore((s) => s.all('entries'));
  const tasks = useStore((s) => s.all('tasks'));
  const courses = useStore((s) => s.all('courses'));
  const spaces = useStore((s) => s.all('spaces'));
  const classes = totalsByClass(entries, tasks, courses, spaces, start, addDays(start, 6), at);
  const weeks = weeklyTotals(entries, start, 8, at);
  const max = Math.max(1, ...weeks.map((w) => w.ms));
  const top = Math.max(1, ...classes.map((c) => c.ms));
  return (
    <>
      <div className="label trend-h">By class this week</div>
      {classes.length ? (
        <ul className="weekstats by-class">
          {classes.map((c) => (
            <li key={c.key} style={sc(c.color)}>
              <span className="cls" dir="auto"><i className="dot" /> {c.label}</span>
              <div className="bars"><div className="bar track"><i style={{ width: `${(c.ms / top) * 100}%` }} /></div></div>
              <b className="num">{fmtDuration(c.ms)}</b>
            </li>
          ))}
        </ul>
      ) : <p className="empty">Nothing tracked yet this week.</p>}
      <div className="label trend-h">Last 8 weeks</div>
      <div className="trend" role="img" aria-label={`Tracked per week: ${weeks.map((w) => `${fmtMonthDay(w.start)} ${fmtDuration(w.ms)}`).join(', ')}`}>
        {weeks.map((w) => (
          <div key={w.start} className={w.start === start ? 'now' : ''} title={`Week of ${fmtMonthDay(w.start)}: ${fmtDuration(w.ms)}`}>
            <i style={{ height: `${Math.max(2, (w.ms / max) * 100)}%` }} />
            <span>{fmtMonthDay(w.start).split(' ')[1]}</span>
          </div>
        ))}
      </div>
    </>
  );
}

export function FocusNote() {
  const today = ymd(now());
  const { at, ranges } = useTodayStats(today);
  const nc = nextChange(ranges, at.getHours() * 60 + at.getMinutes());
  if (!nc) return null;
  return (
    <button className="panel focus-note" onClick={() => setUI({ view: 'routine' })} style={{ width: '100%', textAlign: 'left', display: 'block' }}>
      <b>Next: focus hours {nc.kind === 'end' ? `end at ${fmtTime(nc.at, false)}` : `start at ${fmtTime(nc.at)}`}</b>
      <span>Your Screen Time schedule should match. Edit it in the routine view.</span>
    </button>
  );
}

export function SidePanel() {
  const today = ymd(now());
  const { sideOpen } = useUI();
  return (
    <aside className={`side${sideOpen ? ' open' : ''}`} aria-label="Today">
      {sideOpen && <button className="btn ghost side-close" onClick={() => setUI({ sideOpen: false })}><X {...ic} /> Close</button>}
      <TimerCard />
      <div className="panel">
        <h3>Today so far</h3>
        <TodayStats date={today} />
      </div>
      <FocusNote />
      <button className="btn" style={{ width: '100%', marginBottom: 14 }} onClick={() => setUI({ review: true })}>End-of-day review</button>
      <details className="panel">
        <summary><h3 style={{ display: 'inline' }}>This week</h3></summary>
        <div className="panel-body"><WeekStats /><Trends /></div>
      </details>
    </aside>
  );
}
