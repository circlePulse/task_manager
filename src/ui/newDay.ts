// The app can stay open for days (closing the Mac window keeps its page loaded). A calendar left on
// today is on the new today when you come back to it; one left on another day stays there. While
// you're using it nothing moves: at midnight it waits until you've stopped for a bit.
import { useEffect } from 'react';
import { now, store } from '../data/app';
import { ymd } from '../lib/dates';
import { getDraft } from './AddDraft';
import { drag } from './drag';
import { isFollowing } from './pointerDrag';
import { getUI, toNewDay, useUI } from './state';

/** Untouched this long, the calendar isn't being used. */
export const IDLE_MS = 2 * 60000;
const TICK_MS = 30000;
const TOUCHES = ['pointerdown', 'pointermove', 'wheel', 'keydown'] as const;

/** The day in focus if it was today when it was last looked at or picked, else nothing. */
let wasToday: string | undefined;

/** Something half done on the calendar that moving it would take away. */
const midway = () => !!getDraft() || !!(drag.taskId || drag.blockId || drag.eventId) || isFollowing();

/** The real date everything on screen was last drawn for. */
let drawnFor = '';

function check() {
  const { date } = getUI(), today = ymd(now());
  // Lists, badges and "today" marks are drawn when something changes; a new day changes them all.
  if (drawnFor !== today) { const first = !drawnFor; drawnFor = today; if (!first) store.redraw(); }
  if (date === today) wasToday = today;
  else if (date && date === wasToday && !midway()) toNewDay(today);
}

export function useNewDay() {
  const { date, dateN } = useUI();
  // A day picked: only today is followed. Yesterday, gone back to after midnight, stays.
  useEffect(() => { wasToday = date === ymd(now()) ? date : undefined; }, [date, dateN]);
  useEffect(() => {
    let touched = Date.now();
    drawnFor ||= ymd(now());
    const idle = () => Date.now() - touched > IDLE_MS;
    // The first touch after a while (the laptop was asleep) counts as coming back.
    const touch = () => { if (idle()) check(); touched = Date.now(); };
    const tick = () => { if (document.hidden || idle()) check(); };
    const back = () => { if (!document.hidden) check(); };
    const id = setInterval(tick, TICK_MS);
    for (const t of TOUCHES) window.addEventListener(t, touch, { capture: true, passive: true });
    window.addEventListener('focus', tick);
    document.addEventListener('visibilitychange', back);
    return () => {
      clearInterval(id);
      for (const t of TOUCHES) window.removeEventListener(t, touch, { capture: true });
      window.removeEventListener('focus', tick);
      document.removeEventListener('visibilitychange', back);
    };
  }, []);
}
