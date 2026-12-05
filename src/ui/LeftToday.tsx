// "N left today" on a laptop: a ring and count beside the Tasks panel's title, a badge on its
// icon in the left bar, and the app's own badge (the Dock icon in the Mac app; the Home Screen
// icon of the installed web app where the system allows it). Counted by leftToday (lib/group).
import { useEffect } from 'react';
import { byTask, now, useNow, useTasks } from '../data/app';
import { leftToday } from '../lib/group';
import { ymd } from '../lib/dates';

export function useLeftToday() {
  useNow(60000);
  const tasks = useTasks();
  return leftToday(tasks, ymd(now()), byTask('blocks'));
}

/** A ring that fills as today's tasks are ticked, and how many are left. */
export function LeftPill() {
  const { left, done } = useLeftToday();
  if (!left && !done) return null;
  const total = left + done, r = 6, c = 2 * Math.PI * r;
  return (
    <span className="left-pill" title={`${left} left today, ${done} done`} aria-label={left ? `${left} left today` : 'All done today'}>
      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
        {/* The track: faint green, so an empty ring still reads as part of the pill. */}
        <circle cx="8" cy="8" r={r} fill="none" stroke="var(--accent)" strokeOpacity="0.3" strokeWidth="2.5" />
        <circle cx="8" cy="8" r={r} fill="none" stroke="var(--accent)" strokeWidth="2.5" strokeLinecap="round"
          strokeDasharray={`${(done / total) * c} ${c}`} transform="rotate(-90 8 8)" />
      </svg>
      {left ? `${left} left` : 'All done'}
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
