// View state that isn't synced: which day, which view, which task is open.
import { useSyncExternalStore } from 'react';

/** Panels in the bars on either side of the desktop layout (see Panels.tsx). */
export type PanelId = 'tasks' | 'deadlines' | 'classes' | 'done' | 'timer' | 'upnext' | 'today' | 'timelog' | 'week';
export interface Docked { left: PanelId[]; right: PanelId[] }
export const DEFAULT_DOCK: Docked = { left: ['tasks'], right: ['timer', 'today'] };

export interface UIState {
  date: string; // YYYY-MM-DD shown in the calendar
  view: 'day' | 'week';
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
  toast?: { text: string; undo?: () => void; id: number; action?: string; sticky?: boolean; sub?: string };
  phoneTab: 'today' | 'week' | 'tasks' | 'stats';
  sheet: boolean; // phone quick-add sheet
}

let state: UIState = { date: '', view: 'day', showFocus: true, sideOpen: false, dock: DEFAULT_DOCK, widths: {}, search: false, help: false, routine: false, routineSel: 'weekly', fullPage: false, review: false, phoneTab: 'tasks', sheet: false };
try {
  const saved = JSON.parse(localStorage.getItem('ui') ?? '{}');
  const dock = saved.dock && Array.isArray(saved.dock.left) && Array.isArray(saved.dock.right) ? saved.dock as Docked : DEFAULT_DOCK;
  const num = (x: unknown) => (typeof x === 'number' && x > 0 ? x : undefined);
  const widths = { left: num(saved.widths?.left), right: num(saved.widths?.right) };
  state = { ...state, view: saved.view === 'week' ? 'week' : 'day', filter: saved.filter, showFocus: saved.showFocus ?? true, dock, widths };
} catch { /* storage unavailable */ }

const subs = new Set<() => void>();
export function setUI(patch: Partial<UIState>) {
  state = { ...state, ...patch };
  try { localStorage.setItem('ui', JSON.stringify({ view: state.view, filter: state.filter, showFocus: state.showFocus, dock: state.dock, widths: state.widths })); } catch { /* ignore */ }
  subs.forEach((f) => f());
}
export function useUI(): UIState {
  return useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => state);
}
export const getUI = () => state;

/**
 * Show a short message. `undo` adds a button (labelled `action`, default Undo); `sub` is a
 * second, quieter line. It goes after 5 seconds (a bar drains under it; the pointer over it holds
 * it), except a custom action, which stays until dismissed unless `sticky` is false.
 */
export function toast(text: string, undo?: () => void, action?: string, opts: { sub?: string; sticky?: boolean } = {}) {
  const sticky = opts.sticky ?? !!action;
  setUI({ toast: { text, undo, id: Date.now() + Math.random(), action, sticky, sub: opts.sub } });
}

/**
 * A click that closes a popup (by clicking outside it) shouldn't also act on what's under it,
 * like opening the add box on an empty calendar slot. Popups call noteDismiss when they close
 * that way; justDismissed says whether that just happened.
 */
let lastDismiss = 0;
export const noteDismiss = () => { lastDismiss = Date.now(); };
export const justDismissed = () => Date.now() - lastDismiss < 500;
