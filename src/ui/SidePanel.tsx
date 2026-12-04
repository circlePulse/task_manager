import { now, trackedMs, useFocus, useNow, useStore } from '../data/app';
import { fmtDuration, fmtTime, minutesOf, toMinutes, weekday, ymd } from '../lib/dates';
import { nextChange, normalize } from '../lib/focus';
import { TimerCard } from './Timer';
import { setUI } from './state';

export function useTodayStats(date: string) {
  const at = useNow(30000);
  const focus = useFocus();
  const blocks = useStore((s) => s.all('blocks'));
  const tasks = useStore((s) => s.all('tasks'));
  const entries = useStore((s) => s.all('entries'));
  const ranges = normalize(focus[weekday(date) as 0] ?? []);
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

export function FocusNote() {
  const today = ymd(now());
  const { at, ranges } = useTodayStats(today);
  const nc = nextChange(ranges, at.getHours() * 60 + at.getMinutes());
  if (!nc) return null;
  return (
    <div className="panel focus-note">
      <b>{nc.kind === 'end' ? `Focus hours end at ${fmtTime(nc.at, false)}` : `Focus hours start at ${fmtTime(nc.at)}`}</b>
      <span>Screen Time should match.</span>
    </div>
  );
}

export function SidePanel() {
  const today = ymd(now());
  return (
    <aside className="side" aria-label="Today">
      <TimerCard />
      <div className="panel">
        <h3>Today so far</h3>
        <TodayStats date={today} />
      </div>
      <FocusNote />
      <button className="btn" style={{ width: '100%' }} onClick={() => setUI({ review: true })}>End-of-day review</button>
    </aside>
  );
}
