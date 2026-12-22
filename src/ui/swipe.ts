// A two-finger sideways swipe on the calendar moves a day, week, month or year (whichever view is
// open), as the top bar's arrows do. Browsers only report scrolling, so it's one step per swipe: the sideways
// scroll adds up until it passes a threshold, steps once, then ignores the rest of that swipe
// (and the trackpad's coasting) until it pauses. The calendar slides in from the side it came
// from, so the change isn't a jump. Mostly-vertical scrolling (through the hours) never counts,
// and a part of the calendar that itself scrolls sideways scrolls first.
import { useEffect } from 'react';
import { getSettings, now } from '../data/app';
import { addDays, stepWeek, ymd } from '../lib/dates';
import { schoolYearOf, stepMonth } from '../lib/month';
import { getUI, setUI } from './state';

const VIEWS = '.cal, .week-board, .month-view, .year-view';
const THRESHOLD = 28; // px of sideways scroll for one step
const QUIET_MS = 160; // a pause this long ends a swipe
const DECIDE = 8; // px of movement before the swipe's direction is judged (sideways or not)

/** Can `el` or something between it and `root` still scroll sideways in that direction? */
function scrollsSideways(el: Element | null, root: Element, dx: number): boolean {
  for (let n = el; n && n !== root.parentElement; n = n.parentElement) {
    const h = n as HTMLElement;
    if (h.scrollWidth > h.clientWidth + 8 && /(auto|scroll)/.test(getComputedStyle(h).overflowX)) {
      if (dx > 0 ? h.scrollLeft + h.clientWidth < h.scrollWidth - 1 : h.scrollLeft > 0) return true;
    }
  }
  return false;
}

/** Slide the calendar in from the side it came from (a fade alone when motion is reduced). */
function slideIn(root: Element, dir: 1 | -1) {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const from = reduce ? { opacity: 0.4 } : { opacity: 0.3, transform: `translateX(${dir * 28}px)` };
  root.animate([from, { opacity: 1, transform: 'none' }], { duration: reduce ? 120 : 200, easing: 'cubic-bezier(.2,.7,.3,1)' });
}

/**
 * The step the arrows take: a day; a week (keeping the weekday in focus; today in its own week); a
 * month or a school year, which move what's on screen and leave the day in focus alone.
 */
export function stepCalendar(dir: 1 | -1) {
  const { view, date, monthAt, yearAt } = getUI();
  const today = ymd(now());
  if (view === 'month') { setUI({ goTo: `${stepMonth(monthAt || today.slice(0, 7), dir)}-01` }); return; }
  if (view === 'year') { setUI({ yearAt: (yearAt || schoolYearOf(today)) + dir }); return; }
  const d = date || today;
  setUI({ date: view === 'week' ? stepWeek(d, dir, today, getSettings().weekStart) : addDays(d, dir) });
}

export function useSwipeNav() {
  useEffect(() => {
    // One swipe: its direction is judged once on its first few pixels (a slightly diagonal start
    // still counts as sideways), then every event of it is ours or not. It steps once; a new swipe
    // (a pause, a turn back, or the fingers pushing again while the last one still coasts) can
    // step again.
    let acc = 0, sx = 0, sy = 0, mode: 'undecided' | 'side' | 'other' = 'undecided', used = false;
    let lastAbs = 0, steppedAt = 0;
    let quiet: ReturnType<typeof setTimeout> | undefined;
    const reset = () => { acc = 0; sx = 0; sy = 0; mode = 'undecided'; used = false; lastAbs = 0; };
    const onWheel = (e: WheelEvent) => {
      const root = (e.target as Element | null)?.closest?.(VIEWS);
      if (!root || e.ctrlKey || e.metaKey) return; // ctrl/⌘ + scroll zooms
      clearTimeout(quiet);
      quiet = setTimeout(reset, QUIET_MS);
      if (mode === 'undecided') {
        sx += e.deltaX; sy += e.deltaY;
        if (Math.abs(sx) + Math.abs(sy) < DECIDE) { if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) e.preventDefault(); return; }
        mode = Math.abs(sx) > Math.abs(sy) * 0.8 && !scrollsSideways(e.target as Element, root, sx) ? 'side' : 'other';
        acc = sx;
      } else if (mode === 'side') acc += e.deltaX;
      if (mode !== 'side') return;
      e.preventDefault(); // not Safari's back/forward swipe
      const abs = Math.abs(e.deltaX);
      // Pushed again while the last swipe coasts (speeding up, a moment after it stepped): a new swipe.
      if (used && performance.now() - steppedAt > 300 && abs > lastAbs + 4 && abs > 6) { used = false; acc = e.deltaX; }
      // Turned back: a new swipe the other way.
      if (used && Math.sign(e.deltaX) !== Math.sign(acc) && abs > 4) { used = false; acc = e.deltaX; }
      lastAbs = abs;
      if (used || Math.abs(acc) < THRESHOLD) return;
      const dir = acc > 0 ? 1 : -1;
      used = true;
      steppedAt = performance.now();
      stepCalendar(dir);
      // After the new day draws, slide it in from where the fingers came from.
      requestAnimationFrame(() => {
        const now = document.querySelector<HTMLElement>(VIEWS);
        if (!now) return;
        // Month scrolls to the next one by itself.
        if (getUI().view !== 'month') slideIn(now, dir);
        // The day's redraw can take away what had focus: give it back to the calendar, so keys
        // and the next swipe work without a click first.
        if (!document.activeElement || document.activeElement === document.body || !document.activeElement.isConnected) {
          if (!now.hasAttribute('tabindex')) now.setAttribute('tabindex', '-1');
          now.focus({ preventScroll: true });
        }
      });
    };
    window.addEventListener('wheel', onWheel, { passive: false });
    return () => { window.removeEventListener('wheel', onWheel); clearTimeout(quiet); };
  }, []);
}
