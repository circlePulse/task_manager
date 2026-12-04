import { focusOnDate, now, trackedMs, useNow, useSettings, useStore } from '../data/app';
import { addDays, dayName, fmtDuration, fmtTime, minutesOf, startOfWeek, toMinutes, ymd } from '../lib/dates';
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

export function FocusNote() {
  const today = ymd(now());
  const { at, ranges } = useTodayStats(today);
  const nc = nextChange(ranges, at.getHours() * 60 + at.getMinutes());
  if (!nc) return null;
  return (
    <button className="panel focus-note" onClick={() => setUI({ view: 'routine' })} style={{ width: '100%', textAlign: 'left', border: 'none' }}>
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
        <div style={{ marginTop: 10 }}><WeekStats /></div>
      </details>
    </aside>
  );
}
