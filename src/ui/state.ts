// View state that isn't synced: which day, which view, which task is open.
import { useState, useSyncExternalStore } from 'react';
import { schoolYearOf } from '../lib/month';
import type { EventMenuAt } from './EventMenu';
import type { StripMenuAt } from './StripTools';

/** Panels in the bars on either side of the desktop layout (see Panels.tsx). */
export type PanelId = 'tasks' | 'deadlines' | 'classes' | 'done' | 'timer' | 'upnext' | 'today' | 'timelog' | 'week';
export interface Docked { left: PanelId[]; right: PanelId[] }
export const DEFAULT_DOCK: Docked = { left: ['tasks'], right: ['timer', 'today'] };

export const VIEWS = ['day', 'week', 'month', 'year'] as const;
export type View = (typeof VIEWS)[number];

export const YEAR_LAYOUTS = ['grid', 'rows', 'timeline'] as const;
export type YearLayout = (typeof YEAR_LAYOUTS)[number];

export interface UIState {
  date: string; // YYYY-MM-DD shown in the calendar
  /** Goes up each time a day is picked, the same one again included. */
  dateN: number;
  /** Goes up when the calendar moves to a new day by itself (ui/newDay.ts). */
  newDayN: number;
  view: View;
  /** Month view: the month on screen (YYYY-MM); it follows the scroll. The day in focus stays `date`. */
  monthAt: string;
  /** Year view: the school year on screen, by the year it starts (August to July). */
  yearAt: number;
  /** Year view: how it's laid out, and whether its Timeline shows tracked hours. */
  yearLayout: YearLayout;
  showTracked: boolean;
  /** Where Month view should scroll to, and a count that goes up with each request (Today, again). */
  goTo: string;
  goN: number;
  /** Month view: the month on screen when the day in focus was picked there (it can be a neighbour's day). */
  pickedAt?: string;
  /** Month view: classes, routines and repeating tasks. */
  showRepeats: boolean;
  /** Month view: Islamic dates. */
  showHijri: boolean;
  /** The Routine window (classes, routines and focus hours) over the calendar. */
  routine: boolean;
  /** Week board: paint focus hours behind the calendar. */
  showFocus: boolean;
  /** Event details popover. */
  eventPop?: { id: string; date?: string };
  /** Week view: the add-task popover. */
  /** Open search straight into a mode ('add' for the n key when there's no quick-add box). */
  searchMode?: 'add' | 'cmd';
  /** Narrow laptops: the side panel as a slide-over. */
  sideOpen: boolean;
  /** Desktop: which panels are open beside the calendar, on each side (this device only). */
  dock: Docked;
  /** Desktop: docked column widths in px, when dragged (this device only; unset is the default). */
  widths: { left?: number; right?: number };
  /** A task's action card (TaskTools.tsx), at a point on screen. */
  taskMenu?: { id: string; x: number; y: number };
  /** The right-click menu of a class or an event (EventMenu.tsx), or of something in the strip above the calendar (StripTools.tsx). */
  eventMenu?: EventMenuAt;
  stripMenu?: StripMenuAt;
  /** The Help window (the manual). */
  help: boolean;
  /** The task search box. */
  search: boolean;
  /** Routine window: 'weekly' or a date override's id. */
  routineSel: string;
  /** My week's tab (spec/SCHEDULE.md §4). */
  routineTab?: 'grid' | 'classes' | 'events' | 'tasks' | 'dates';
  /** What My week opened for: 'class:<id>' or 'event:<id>[:<date>]' (an Edit from the calendar). */
  routineFocus?: string;
  /** Calendar items picked with ⇧-click, moved together: 'b|<block id>' or 'e|<event id>|<orig date>|<start>|<end>'. */
  calSel?: string[];
  filter?: string; // space id
  openTask?: string;
  /** A block whose editor opens on its task page ("Edit time…" on the calendar). */
  editBlock?: string;
  fullPage: boolean;
  settings?: string; // open settings section
  review: boolean;
  toast?: { text: string; undo?: () => void; id: number; action?: string; sticky?: boolean; sub?: string; through?: boolean; more?: { label: string; run: () => void } };
  phoneTab: 'today' | 'week' | 'tasks' | 'stats';
  sheet: boolean; // phone quick-add sheet
}

let state: UIState = { date: '', dateN: 0, newDayN: 0, view: 'day', monthAt: '', yearAt: 0, yearLayout: 'grid', showTracked: true, goTo: '', goN: 0, showRepeats: true, showHijri: true, showFocus: true, sideOpen: false, dock: DEFAULT_DOCK, widths: {}, search: false, help: false, routine: false, routineSel: 'weekly', fullPage: false, review: false, phoneTab: 'tasks', sheet: false };
try {
  const saved = JSON.parse(localStorage.getItem('ui') ?? '{}');
  const dock = saved.dock && Array.isArray(saved.dock.left) && Array.isArray(saved.dock.right) ? saved.dock as Docked : DEFAULT_DOCK;
  const num = (x: unknown) => (typeof x === 'number' && x > 0 ? x : undefined);
  const widths = { left: num(saved.widths?.left), right: num(saved.widths?.right) };
  state = { ...state, view: VIEWS.includes(saved.view) ? saved.view : 'day', filter: saved.filter, showFocus: saved.showFocus ?? true, showRepeats: saved.showRepeats ?? true, showHijri: saved.showHijri ?? true, yearLayout: YEAR_LAYOUTS.includes(saved.yearLayout) ? saved.yearLayout : 'grid', showTracked: saved.showTracked ?? true, dock, widths };
} catch { /* storage unavailable */ }

const subs = new Set<() => void>();
export function setUI(patch: Partial<UIState>) {
  state = { ...state, ...patch, dateN: state.dateN + (patch.date ? 1 : 0), pickedAt: patch.pickedAt ?? (patch.date ? undefined : state.pickedAt) };
  // Any jump to a day (Today, the date picker, search) takes Month and Year there too.
  const go = patch.goTo ?? patch.date;
  if (go && !patch.pickedAt) state = { ...state, goTo: go, goN: state.goN + 1, monthAt: patch.monthAt ?? go.slice(0, 7), yearAt: patch.yearAt ?? schoolYearOf(go) };
  try { localStorage.setItem('ui', JSON.stringify({ view: state.view, filter: state.filter, showFocus: state.showFocus, showRepeats: state.showRepeats, showHijri: state.showHijri, yearLayout: state.yearLayout, showTracked: state.showTracked, dock: state.dock, widths: state.widths })); } catch { /* ignore */ }
  subs.forEach((f) => f());
}
const subscribeUI = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

/** What one component has read of the view state, and the state it was last drawn with. */
class Reader {
  /** (A new day redraws everything: what's on screen may say "today" without asking for the date.) */
  private used = new Set<keyof UIState>(['newDayN']);
  private drawn = state;
  ui = new Proxy({} as UIState, { get: (_, k) => { this.used.add(k as keyof UIState); return state[k as keyof UIState]; } });
  drawing() { this.drawn = state; }
  /** The same answer until something this component reads is different. */
  snapshot = () => {
    if (this.drawn !== state) for (const k of this.used) if (!Object.is(this.drawn[k], state[k])) { this.drawn = state; break; }
    return this.drawn;
  };
}

/**
 * The view state. A component is redrawn only when a part of it that it reads changes, so take
 * what's needed while drawing (`const { date } = useUI()`); opening a task leaves the calendar be.
 */
export function useUI(): UIState {
  const [reader] = useState(() => new Reader());
  reader.drawing();
  useSyncExternalStore(subscribeUI, reader.snapshot);
  return reader.ui;
}
/** One thing worked out from it (is this the open task?): redrawn only when the answer changes. */
export const useUIPick = <T extends string | number | boolean | undefined>(pick: (ui: UIState) => T): T => useSyncExternalStore(subscribeUI, () => pick(state));
export const getUI = () => state;

/** Month view: put a day in focus (the task lists follow it) without moving the calendar under the pointer. */
export const pickDay = (date: string) => setUI({ date, pickedAt: state.monthAt || date.slice(0, 7) });

/**
 * A new day has come: the day in focus goes from the old today to the new one. Month and Year only
 * move if they were showing the old one's month or year and the new one is in the next.
 */
export function toNewDay(today: string) {
  const { view, date, monthAt, yearAt, newDayN } = state;
  const moves = view === 'month' ? monthAt === date.slice(0, 7) && monthAt !== today.slice(0, 7)
    : view === 'year' ? yearAt === schoolYearOf(date) && yearAt !== schoolYearOf(today) : true;
  if (!moves) state = { ...state, date: today, dateN: state.dateN + 1, pickedAt: undefined };
  setUI({ newDayN: newDayN + 1, ...(moves ? { date: today } : {}) });
}

/** Year view's next layout: Grid, Rows, Timeline, and round again. */
export const nextYearLayout = () => setUI({ yearLayout: YEAR_LAYOUTS[(YEAR_LAYOUTS.indexOf(state.yearLayout) + 1) % YEAR_LAYOUTS.length] });

/**
 * Switch view. Day and Week open on the day in focus; coming from a month or year that doesn't
 * hold it, on today if that does, else on its first day. `today`: YYYY-MM-DD.
 */
export function setView(view: View, today: string) {
  const { view: from, date, monthAt, yearAt } = state;
  if (view === from) return;
  const holds = (d: string) => (from === 'month' ? d.slice(0, 7) === monthAt || (d === date && state.pickedAt === monthAt) : from === 'year' ? schoolYearOf(d) === yearAt : true);
  const first = from === 'month' ? `${monthAt}-01` : `${yearAt}-08-01`;
  const at = holds(date) ? date : holds(today) ? today : first;
  setUI(view === 'day' || view === 'week' ? { view, date: at } : { view, goTo: at });
}

/**
 * Show a short message. `undo` adds a button (labelled `action`, default Undo); `sub` is a
 * second, quieter line. It goes after 5 seconds (a bar drains under it; the pointer over it holds
 * it), except a custom action, which stays until dismissed unless `sticky` is false. `through`:
 * the pointer reaches what's under its words (after a drag on the calendar, where the next one may be).
 * `more`: a further step on offer, before Undo.
 */
export function toast(text: string, undo?: () => void, action?: string, opts: { sub?: string; sticky?: boolean; through?: boolean; more?: { label: string; run: () => void } } = {}) {
  const sticky = opts.sticky ?? !!action;
  setUI({ toast: { text, undo, id: Date.now() + Math.random(), action, sticky, sub: opts.sub, through: opts.through, more: opts.more } });
}

/**
 * A click that closes a popup (by clicking outside it) shouldn't also act on what's under it,
 * like opening the add box on an empty calendar slot. Popups call noteDismiss when they close
 * that way; justDismissed says whether that just happened.
 */
let lastDismiss = 0;
export const noteDismiss = () => { lastDismiss = Date.now(); };
export const justDismissed = () => Date.now() - lastDismiss < 500;
