// The app's store instance, React hooks and the actions screens call.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Store } from './store';
import {
  DEFAULT_SETTINGS, EMPTY_FOCUS, SINGLETON,
  type Course, type FocusTemplate, type Settings, type Space, type Tables, type Task, type TimeBlock, type TimeEntry, type TimerState,
} from './types';
import { addDays, daysBetween, localDT, ymd } from '../lib/dates';
import { nextDate } from '../lib/recur';
import { focusOn } from '../lib/focus';
import { lastDoDay, moveSpan, onDoDay } from '../lib/span';
import { isRepeating, nextOccurrence } from '../lib/repeat';
import { backlinkIndex } from '../lib/refs';
import { isPart, partsOn } from '../lib/group';
import { activeCourses } from './terms';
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
/** Classes for quick add and pickers: not finished, this term's first (see activeCourses). */
export const useActiveCourses = () => useStore((s) => activeCourses(s.all('courses'), ymd(now())));
export const useTasks = () => useStore((s) => s.all('tasks'));

export function spaceById(id?: string): Space | undefined {
  return id ? store.get('spaces', id) : undefined;
}
export function courseById(id?: string): Course | undefined {
  return id ? store.get('courses', id) : undefined;
}

/**
 * What a timer or a time entry counts toward, for showing it: its task, else its class, else its
 * space. No label: a free timer, not tracked.
 */
export function targetOf(x: { taskId?: string; courseId?: string; spaceId?: string }, s: Store = store): { label?: string; color?: string; task?: Task } {
  const task = x.taskId ? s.get('tasks', x.taskId) : undefined;
  if (x.taskId) return { label: task?.title, color: (task?.spaceId && s.get('spaces', task.spaceId)?.color) || undefined, task };
  const c = x.courseId ? s.get('courses', x.courseId) : undefined;
  const sp = (c?.spaceId ?? x.spaceId) ? s.get('spaces', (c?.spaceId ?? x.spaceId)!) : undefined;
  if (c) return { label: c.name, color: sp?.color };
  if (sp) return { label: sp.name, color: sp.color };
  return {};
}

// ---------- tasks ----------

export function addTask(p: Parsed, parentId?: string): string {
  const id = newId();
  // A new task goes to the top of its list; a new subtask to the bottom of its parent's.
  const order = parentId
    ? Math.max(0, ...subtasksOf(parentId).map((t) => t.order)) + 1
    : Math.min(0, ...store.all('tasks').map((t) => t.order)) - 1;
  const parent = parentId ? store.get('tasks', parentId) : undefined;
  store.write('tasks', id, {
    title: p.title, spaceId: p.spaceId ?? parent?.spaceId, courseId: p.spaceId ? p.courseId : p.courseId ?? parent?.courseId,
    doDate: p.doDate, doEnd: p.doEnd, dueAt: p.dueAt, parentId, recurrence: p.recurrence, estimate: p.estimate,
    status: 'open', createdAt: localDT(now()), order,
  });
  if (p.block) store.write('blocks', newId(), { taskId: id, start: p.block.start, end: p.block.end });
  return id;
}

/**
 * Change a task. Moving its do day takes the time blocks planned on that day along (same time,
 * new day), unless `keepBlocks`; a multi-day task's whole range moves, with its blocks.
 */
/**
 * Minutes for a new block of this task: its estimate; for a parent without one, its open parts'
 * estimates added up (today's); else the default block length.
 */
export function blockLength(taskId?: string): number {
  const t = taskId ? store.get('tasks', taskId) : undefined;
  return (t && lengthToPlace(t, ymd(now()))) || getSettings().defaultBlockMinutes;
}

/**
 * How much of a task is still to place on `day`, in minutes: its own length if it has one; for a
 * parent whose length comes from its parts, the open parts not yet blocked that day, added up
 * (0 once they're all blocked or done). Undefined when it has no length of either kind.
 */
export function lengthToPlace(t: Task, day: string, s: Store = store): number | undefined {
  if (t.estimate) return t.estimate;
  const parts = partsOn(t, subtasksOf(t.id, s), day);
  if (!parts.length) return undefined;
  const blocks = byTask('blocks', s);
  const left = parts.filter((k) => k.status === 'open' && !(blocks.get(k.id) ?? []).some((b) => !b.deletedAt && b.start.slice(0, 10) === day));
  if (!left.length) return 0;
  return left.reduce((n, k) => n + (k.estimate ?? 0), 0) || undefined;
}

export function updateTask(id: string, patch: Partial<Task>, { keepBlocks = false } = {}) {
  const t = 'doDate' in patch ? store.get('tasks', id) : undefined;
  // Clearing the first day clears the range; moving it moves the range.
  if (t?.doEnd && !('doEnd' in patch)) patch = { ...patch, ...moveSpan(t, patch.doDate) };
  if (t?.doDate && patch.doDate && patch.doDate !== t.doDate && !keepBlocks) {
    const shift = daysBetween(t.doDate, patch.doDate);
    const last = lastDoDay(t)!;
    const move = (at: string) => addDays(at.slice(0, 10), shift) + at.slice(10);
    for (const b of byTask('blocks').get(id) ?? []) {
      const day = b.start.slice(0, 10);
      if (day >= t.doDate && day <= last) store.write('blocks', b.id, { start: move(b.start), end: move(b.end) });
    }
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
  // A multi-day task keeps its range while the block stays inside it. A part has no days of its
  // own (it follows its parent), so its blocks just move.
  if (t && !isPart(t) && !others.length && !onDoDay(t, start.slice(0, 10))) updateTask(t.id, { doDate: start.slice(0, 10) }, { keepBlocks: true });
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

let kidsCache: { version: number; map: Map<string, Task[]> } | undefined;
/** A task's subtasks, in their order (grouped once per data change). */
export function subtasksOf(parentId: string, s: Store = store): Task[] {
  if (kidsCache?.version !== s.version || s !== store) {
    const map = new Map<string, Task[]>();
    for (const t of s.all('tasks')) if (t.parentId) map.set(t.parentId, [...(map.get(t.parentId) ?? []), t]);
    for (const l of map.values()) l.sort((a, b) => a.order - b.order || a.createdAt.localeCompare(b.createdAt));
    if (s !== store) return map.get(parentId) ?? [];
    kidsCache = { version: s.version, map };
  }
  return kidsCache.map.get(parentId) ?? (EMPTY as Task[]);
}
export const useSubtasks = (parentId: string) => useStore((s) => subtasksOf(parentId, s));

let backlinkCache: { version: number; map: Map<string, string[]> } | undefined;
/** Tasks whose notes refer to this one ("Referenced by"). */
export function backlinksOf(id: string, s: Store = store): Task[] {
  if (backlinkCache?.version !== s.version) backlinkCache = { version: s.version, map: backlinkIndex(s.all('tasks')) };
  return (backlinkCache.map.get(id) ?? []).map((k) => s.get('tasks', k)).filter((t): t is Task => !!t);
}
export const useBacklinks = (id: string) => useStore((s) => backlinksOf(id, s));

/**
 * Complete or reopen. Completing a repeating task schedules its next occurrence; completing a
 * parent also completes its open subtasks (and reopening it brings those back).
 */
/** What completing a repeating task changed, so Undo can put it back (this session only). */
const repeatUndo = new Map<string, { doDate?: string; doEnd?: string; completions?: string[]; kids: { id: string; status: Task['status']; completedAt?: string }[] }>();

/**
 * Do a repeating task: log today, move it to its next date, and reopen its subtasks. Its notes
 * stay (it's the same task). Returns the next date, or undefined if the schedule has ended.
 */
function doRepeat(t: Task): string | undefined {
  const today = ymd(now());
  const next = nextOccurrence(t, today);
  if (!next) return undefined;
  const kids = subtasksOf(t.id);
  repeatUndo.set(t.id, { doDate: t.doDate, doEnd: t.doEnd, completions: t.completions, kids: kids.map((k) => ({ id: k.id, status: k.status, completedAt: k.completedAt })) });
  for (const k of kids) if (k.status === 'done') store.write('tasks', k.id, { status: 'open', completedAt: undefined });
  updateTask(t.id, { ...moveSpan(t, next), completions: [...(t.completions ?? []).filter((d) => d !== today), today].slice(-500) }, { keepBlocks: true });
  return next;
}

/** Mark one day of a multi-day task done (or not). The task itself stays open. */
export function setDayDone(id: string, day: string, done: boolean) {
  const t = store.get('tasks', id);
  if (!t) return;
  const days = new Set(t.daysDone ?? []);
  if (done) days.add(day); else days.delete(day);
  store.write('tasks', id, { daysDone: days.size ? [...days].sort() : undefined });
}

export function setDone(id: string, done: boolean): string | undefined {
  const t = store.get('tasks', id);
  if (!t) return;
  if (done && t.status === 'open' && isRepeating(t)) {
    const next = doRepeat(t);
    if (next) return next;
  }
  if (!done && repeatUndo.has(id)) {
    const u = repeatUndo.get(id)!;
    repeatUndo.delete(id);
    store.write('tasks', id, { doDate: u.doDate, doEnd: u.doEnd, completions: u.completions });
    for (const k of u.kids) store.write('tasks', k.id, { status: k.status, completedAt: k.completedAt });
    return;
  }
  if (done) {
    const kids = subtasksOf(id).filter((k) => k.status === 'open').map((k) => k.id);
    for (const k of kids) store.write('tasks', k, { status: 'done', completedAt: localDT(now()) });
    store.write('tasks', id, { status: 'done', completedAt: localDT(now()), ...(kids.length ? { closedKids: kids } : {}) } as Partial<Task>);
  } else {
    const { nextId, closedKids } = t as Task & { nextId?: string; closedKids?: string[] };
    store.write('tasks', id, { status: 'open', completedAt: undefined, ...(closedKids ? { closedKids: undefined } : {}) } as Partial<Task>);
    for (const k of closedKids ?? []) store.write('tasks', k, { status: 'open', completedAt: undefined });
    if (nextId) {
      const n = store.get('tasks', nextId);
      if (n) store.write('tasks', id, { recurrence: n.recurrence, nextId: undefined } as Partial<Task>);
      store.remove('tasks', nextId);
    }
  }
}

/** Soft delete. Blocks and time entries stay, so undo brings everything back; views skip them. */
/** Skip this occurrence of a repeating task: move it to the rule's next date. Returns that date. */
/** Skip this time of a repeating task: move it to its next date without logging it as done. */
export function skipOccurrence(id: string): string | undefined {
  const t = store.get('tasks', id);
  if (!t || !isRepeating(t)) return undefined;
  const base = t.doDate && t.doDate > ymd(now()) ? t.doDate : ymd(now());
  const next = t.repeatAfter ? addDays(base, t.repeatAfter) : nextDate(t.recurrence!, t.doDate ?? base, base);
  if (next) updateTask(id, { doDate: next }, { keepBlocks: true });
  return next;
}

/** Deletes a task and its subtasks. Returns every id deleted, for undo. */
export function deleteTask(id: string): string[] {
  const ids = [id, ...subtasksOf(id).map((k) => k.id)];
  for (const k of ids) store.remove('tasks', k);
  return ids;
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

/**
 * A new day: subtasks of a repeating task ticked on an earlier day open again, even if the task
 * itself wasn't ticked that day (ticking it is what normally reopens them).
 */
export function reopenStaleParts() {
  const today = ymd(now());
  for (const k of store.all('tasks')) {
    if (!k.parentId || k.status !== 'done' || !k.completedAt || k.completedAt.slice(0, 10) >= today) continue;
    const p = store.get('tasks', k.parentId);
    if (p && p.status === 'open' && isRepeating(p)) store.write('tasks', k.id, { status: 'open', completedAt: undefined });
  }
}
