// The app's store instance, React hooks and the actions screens call.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Store } from './store';
import {
  DEFAULT_SETTINGS, EMPTY_FOCUS, SINGLETON,
  type Course, type FocusTemplate, type Settings, type Space, type Tables, type Task, type TimeBlock, type TimeEntry, type TimerState,
} from './types';
import { localDT, ymd } from '../lib/dates';
import { nextDate } from '../lib/recur';
import { focusOn } from '../lib/focus';
import { moveSpan, onDoDay } from '../lib/span';
import type { Parsed } from '../lib/parse';

export const store = new Store('planner');

export function useStore<T>(select: (s: Store) => T): T {
  useSyncExternalStore(store.subscribe, store.getVersion);
  return select(store);
}

export const newId = () =>
  (globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`);

// ---------- clock (with a dev-only override: ?now=2027-01-15T15:10) ----------

let clockOffset = 0;
if (import.meta.env.DEV && typeof location !== 'undefined') {
  const p = new URLSearchParams(location.search).get('now') ?? sessionStorage.getItem('dev-now');
  if (p) {
    sessionStorage.setItem('dev-now', p);
    clockOffset = new Date(p).getTime() - Date.now();
  }
}
export const now = () => new Date(Date.now() + clockOffset);

/** Re-renders every `ms` with the current time. */
export function useNow(ms = 20000): Date {
  const [t, setT] = useState(now);
  useEffect(() => {
    const id = setInterval(() => setT(now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return t;
}

// ---------- singletons ----------

export function getSettings(s: Store = store): Settings {
  const rec = s.get('settings', SINGLETON);
  return {
    id: SINGLETON, updatedAt: '', ...DEFAULT_SETTINGS, ...rec,
    pomodoro: { ...DEFAULT_SETTINGS.pomodoro, ...rec?.pomodoro },
  };
}
export const useSettings = () => useStore(getSettings);

export function saveSettings(patch: Partial<Settings>) {
  // Only the changed fields are written, so a new device never overwrites with defaults.
  store.write('settings', SINGLETON, patch);
}

export function getFocus(s: Store = store): FocusTemplate['ranges'] {
  return s.get('focus', SINGLETON)?.ranges ?? EMPTY_FOCUS;
}
export const useFocus = () => useStore(getFocus);
/** Focus ranges on a date, with any date override applied. */
export function focusOnDate(date: string, s: Store = store) {
  return focusOn(date, getFocus(s), s.all('overrides'));
}
export const useOverrides = () => useStore((s) => [...s.all('overrides')].sort((a, b) => a.from.localeCompare(b.from)));
export function saveFocus(ranges: FocusTemplate['ranges']) {
  store.write('focus', SINGLETON, { ranges });
}

export const getTimer = (s: Store = store): TimerState =>
  s.get('timer', SINGLETON) ?? { id: SINGLETON, updatedAt: '', mode: 'idle' };
export const useTimer = () => useStore(getTimer);

// ---------- lookups ----------

export const useSpaces = () =>
  useStore((s) => s.all('spaces').filter((x) => !x.archived).sort((a, b) => a.order - b.order));
export const useAllSpaces = () => useStore((s) => [...s.all('spaces')].sort((a, b) => a.order - b.order));
export const useCourses = () => useStore((s) => s.all('courses'));
/** Classes in use now (not moved to Past classes). */
export const useActiveCourses = () => useStore((s) => s.all('courses').filter((c) => !c.archived));
export const useTasks = () => useStore((s) => s.all('tasks'));

export function spaceById(id?: string): Space | undefined {
  return id ? store.get('spaces', id) : undefined;
}
export function courseById(id?: string): Course | undefined {
  return id ? store.get('courses', id) : undefined;
}

// ---------- tasks ----------

export function addTask(p: Parsed): string {
  const id = newId();
  const minOrder = Math.min(0, ...store.all('tasks').map((t) => t.order));
  store.write('tasks', id, {
    title: p.title, spaceId: p.spaceId, courseId: p.courseId, doDate: p.doDate, doEnd: p.doEnd, dueAt: p.dueAt,
    status: 'open', createdAt: localDT(now()), order: minOrder - 1,
  });
  if (p.block) store.write('blocks', newId(), { taskId: id, start: p.block.start, end: p.block.end });
  return id;
}

export function updateTask(id: string, patch: Partial<Task>) {
  // Moving a multi-day task's first day moves the whole range; clearing it clears the range.
  if ('doDate' in patch && !('doEnd' in patch)) {
    const t = store.get('tasks', id);
    if (t?.doEnd) patch = { ...patch, ...moveSpan(t, patch.doDate) };
  }
  store.write('tasks', id, patch);
}

/** Move a block. If it is the task's only block, the task's do day follows it. */
export function moveBlock(blockId: string, start: string, end: string) {
  const b = store.get('blocks', blockId);
  if (!b) return;
  store.write('blocks', blockId, { start, end });
  const t = store.get('tasks', b.taskId);
  const others = store.all('blocks').filter((x) => x.taskId === b.taskId && x.id !== blockId);
  // A multi-day task keeps its range while the block stays inside it.
  if (t && !others.length && !onDoDay(t, start.slice(0, 10))) updateTask(t.id, { doDate: start.slice(0, 10) });
}

/** Place a task between two neighbours in a list (either may be missing). */
export function placeTask(id: string, before?: Task, after?: Task, patch: Partial<Task> = {}) {
  let order: number;
  if (before && after) order = (before.order + after.order) / 2;
  else if (before) order = before.order + 1;
  else if (after) order = after.order - 1;
  else order = 0;
  store.write('tasks', id, { ...patch, order });
}

/** Complete or reopen. Completing a repeating task schedules its next occurrence. */
export function setDone(id: string, done: boolean) {
  const t = store.get('tasks', id);
  if (!t) return;
  if (done) {
    store.write('tasks', id, { status: 'done', completedAt: localDT(now()) });
    if (t.recurrence && !t.deletedAt) {
      const base = t.doDate ?? ymd(now());
      const next = nextDate(t.recurrence, base, base);
      if (next) {
        const nid = newId();
        store.write('tasks', nid, {
          title: t.title, spaceId: t.spaceId, courseId: t.courseId, recurrence: t.recurrence,
          ...moveSpan(t, next), status: 'open', createdAt: localDT(now()), order: t.order,
        });
        // Remember the spawned copy so "undo" can remove it again.
        store.write('tasks', id, { recurrence: undefined, nextId: nid } as Partial<Task>);
      }
    }
  } else {
    const nextId = (t as Task & { nextId?: string }).nextId;
    store.write('tasks', id, { status: 'open', completedAt: undefined });
    if (nextId) {
      const n = store.get('tasks', nextId);
      if (n) store.write('tasks', id, { recurrence: n.recurrence, nextId: undefined } as Partial<Task>);
      store.remove('tasks', nextId);
    }
  }
}

/** Soft delete. Blocks and time entries stay, so undo brings everything back; views skip them. */
/** Skip this occurrence of a repeating task: move it to the rule's next date. Returns that date. */
export function skipOccurrence(id: string): string | undefined {
  const t = store.get('tasks', id);
  if (!t?.recurrence) return undefined;
  const base = t.doDate ?? ymd(now());
  const next = nextDate(t.recurrence, base, base);
  if (next) updateTask(id, { doDate: next });
  return next;
}

export function deleteTask(id: string) {
  store.remove('tasks', id);
}

export function trackedMs(taskId: string | undefined, at: Date, entries: TimeEntry[], onDay?: string): number {
  let ms = 0;
  for (const e of entries) {
    if (taskId && e.taskId !== taskId) continue;
    if (onDay && e.start.slice(0, 10) !== onDay) continue;
    const end = e.end ? new Date(e.end).getTime() : at.getTime();
    ms += Math.max(0, end - new Date(e.start).getTime());
  }
  return ms;
}

// ---------- lookups by task (rebuilt only when data changes) ----------

const EMPTY: never[] = [];
const byTaskCache = new Map<string, { version: number; map: Map<string, unknown[]> }>();
/** Blocks or time entries grouped by task id, so each task row reads its own list instead of scanning all. */
export function byTask<K extends 'blocks' | 'entries'>(kind: K, s: Store = store): Map<string, Tables[K][]> {
  const hit = byTaskCache.get(kind);
  if (hit && hit.version === s.version) return hit.map as Map<string, Tables[K][]>;
  const map = new Map<string, Tables[K][]>();
  for (const r of s.all(kind)) {
    const id = (r as { taskId?: string }).taskId;
    if (!id) continue;
    const list = map.get(id);
    if (list) list.push(r); else map.set(id, [r]);
  }
  byTaskCache.set(kind, { version: s.version, map: map as Map<string, unknown[]> });
  return map;
}
export const useTaskBlocks = (taskId: string) => useStore((s) => byTask('blocks', s).get(taskId) ?? (EMPTY as TimeBlock[]));
export const useTaskEntries = (taskId: string) => useStore((s) => byTask('entries', s).get(taskId) ?? (EMPTY as TimeEntry[]));
