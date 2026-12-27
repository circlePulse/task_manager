// "N left today" on a laptop: a ring and count beside the Tasks panel's title, a badge on its
// icon in the left bar, and the app's own badge (the Dock icon in the Mac app; the Home Screen
// icon of the installed web app where the system allows it). Counted by leftToday (lib/group).
import { useEffect } from 'react';
import { byTask, now, useNow, useTasks } from '../data/app';
import { leftToday } from '../lib/group';
import { leftOn } from '../lib/occur';
import { useUI } from './state';
import { ymd } from '../lib/dates';

export function useLeftToday() {
  useNow(60000);
  const tasks = useTasks();
  return leftToday(tasks, ymd(now()), byTask('blocks'));
}

/** A ring that fills as the day's tasks are ticked: today, how many are left; a day ahead, how many
 *  are planned (the ring is empty: nothing of it is done yet); a day gone by, how many of them were done. The day is the calendar's. */
export function LeftPill() {
  useNow(60000);
  const tasks = useTasks();
  const today = ymd(now());
  const day = useUI().date || today;
  const { left, done } = leftOn(tasks, byTask('blocks'), day, today);
  if (!left && !done) return null;
  const total = left + done, r = 6, c = 2 * Math.PI * r;
  const text = day < today ? `${done} of ${total} done` : day > today ? `${total} planned` : left ? `${left} left` : 'All done';
  const label = day < today ? `${done} of ${total} done that day` : day > today ? `${total} planned` : left ? `${left} left today` : 'All done today';
  return (
    <span className={`left-pill${day < today ? ' past' : ''}`} title={label} aria-label={label}>
      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
        {/* The track: faint, so an empty ring still reads as part of the pill. */}
        <circle cx="8" cy="8" r={r} fill="none" stroke="currentColor" strokeOpacity="0.3" strokeWidth="2.5" />
        {/* Nothing done: no arc at all, as its round ends would still draw a dot. */}
        {done > 0 && <circle cx="8" cy="8" r={r} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"
          strokeDasharray={`${(done / total) * c} ${c}`} transform="rotate(-90 8 8)" />}
      </svg>
      {text}
    </span>
  );
}

/** The count on the Tasks icon in the left bar. */
export function LeftBadge() {
  const { left } = useLeftToday();
  return left ? <span className="pbar-badge" aria-hidden="true">{left > 99 ? '99+' : left}</span> : null;
}

declare global {
  interface Window { plannerApp?: { setBadge: (n: number) => void } }
  interface Navigator { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> }
}

/** Keeps the app's own badge at the count: the Mac app's Dock icon, or an installed web app's icon. */
export function AppBadge() {
  const { left } = useLeftToday();
  useEffect(() => {
    if (window.plannerApp) { window.plannerApp.setBadge(left); return; }
    try {
      if (left) navigator.setAppBadge?.(left)?.catch(() => {});
      else navigator.clearAppBadge?.()?.catch(() => {});
    } catch { /* not supported here */ }
  }, [left]);
  return null;
}
