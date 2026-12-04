import { now, useFocus, useStore } from '../data/app';
import { addDays, fmtLongDate, fmtMonthDay, startOfWeek, weekday, ymd } from '../lib/dates';
import { pillText } from '../lib/focus';
import { useSettings } from '../data/app';
import { TimerPill } from './Timer';
import { setUI, useUI } from './state';
import { cloudConfigured } from '../data/supabase';

export function SyncBadge() {
  const status = useStore((s) => s.status);
  const pending = useStore((s) => s.pendingCount);
  const label = status === 'local' ? (cloudConfigured ? 'Not signed in' : 'This device only')
    : status === 'synced' ? 'Synced' : status === 'syncing' ? 'Syncing…' : status === 'offline' ? `Offline${pending ? ` · ${pending} to sync` : ''}` : 'Sync error';
  return <span className="sync" data-s={status} title={label}><i className="dot" />{label}</span>;
}

export function TopBar() {
  const { date, view } = useUI();
  const focus = useFocus();
  const settings = useSettings();
  const today = ymd(now());
  const step = view === 'week' ? 7 : 1;
  const ws = startOfWeek(date, settings.weekStart);
  const we = addDays(ws, 6);
  const weekTitle = ws.slice(5, 7) === we.slice(5, 7) ? `${fmtMonthDay(ws)} – ${+we.slice(8)}` : `${fmtMonthDay(ws)} – ${fmtMonthDay(we)}`;
  const title = view === 'week' ? weekTitle : fmtLongDate(date);
  const isCurrent = view === 'week' ? startOfWeek(today, settings.weekStart) === ws : date === today;
  const ranges = focus[weekday(date) as 0] ?? [];
  return (
    <header className="topbar">
      <h1>{title}</h1>
      <div className="nav">
        <button aria-label="Previous" onClick={() => setUI({ date: addDays(date, -step) })}>‹</button>
        <button onClick={() => setUI({ date: today })} aria-current={isCurrent}>{view === 'week' ? 'This week' : 'Today'}</button>
        <button aria-label="Next" onClick={() => setUI({ date: addDays(date, step) })}>›</button>
      </div>
      <span className="spacer" />
      <SyncBadge />
      <button className="btn" aria-pressed={view === 'day'} onClick={() => setUI({ view: 'day' })}>Day</button>
      <button className="btn" aria-pressed={view === 'week'} onClick={() => setUI({ view: 'week' })}>Week</button>
      {ranges.length > 0 && (
        <button className="pill-focus" onClick={() => setUI({ settings: 'focus' })} title="Edit focus hours">Focus {pillText(ranges)}</button>
      )}
      <TimerPill />
      <button className="iconbtn" aria-label="Settings" title="Settings" onClick={() => setUI({ settings: 'spaces' })}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></svg>
      </button>
    </header>
  );
}
