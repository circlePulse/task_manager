// View state that isn't synced: which day, which view, which task is open.
import { useSyncExternalStore } from 'react';

export interface UIState {
  date: string; // YYYY-MM-DD shown in the calendar
  view: 'day' | 'week' | 'routine';
  /** Week board: paint focus hours behind the calendar. */
  showFocus: boolean;
  /** Event details popover. */
  eventPop?: { id: string; date?: string };
  /** Week view: the add-task popover. */
  adding: boolean;
  /** Narrow laptops: the side panel as a slide-over. */
  sideOpen: boolean;
  /** The Help window (the manual). */
  help: boolean;
  /** The task search box. */
  search: boolean;
  /** Routine view: 'weekly' or a date override's id. */
  routineSel: string;
  filter?: string; // space id
  openTask?: string;
  fullPage: boolean;
  settings?: string; // open settings section
  review: boolean;
  toast?: { text: string; undo?: () => void; id: number; action?: string; sticky?: boolean };
  phoneTab: 'today' | 'week' | 'tasks' | 'stats';
  sheet: boolean; // phone quick-add sheet
}

let state: UIState = { date: '', view: 'day', showFocus: true, adding: false, sideOpen: false, search: false, help: false, routineSel: 'weekly', fullPage: false, review: false, phoneTab: 'today', sheet: false };
try {
  const saved = JSON.parse(localStorage.getItem('ui') ?? '{}');
  state = { ...state, view: saved.view === 'week' ? 'week' : 'day', filter: saved.filter, showFocus: saved.showFocus ?? true };
} catch { /* storage unavailable */ }

const subs = new Set<() => void>();
export function setUI(patch: Partial<UIState>) {
  state = { ...state, ...patch };
  try { localStorage.setItem('ui', JSON.stringify({ view: state.view, filter: state.filter, showFocus: state.showFocus })); } catch { /* ignore */ }
  subs.forEach((f) => f());
}
export function useUI(): UIState {
  return useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => state);
}
export const getUI = () => state;

let toastTimer: ReturnType<typeof setTimeout> | undefined;
/** Show a short message. `undo` adds a button (labelled `action`, default Undo); a custom action stays until dismissed. */
export function toast(text: string, undo?: () => void, action?: string) {
  clearTimeout(toastTimer);
  const id = Date.now();
  const sticky = !!action;
  setUI({ toast: { text, undo, id, action, sticky } });
  if (!sticky) toastTimer = setTimeout(() => { if (getUI().toast?.id === id) setUI({ toast: undefined }); }, 5000);
}
