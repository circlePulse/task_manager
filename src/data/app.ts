// The app's store instance, React hooks and the actions screens call.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Store } from './store';
import {
  DEFAULT_SETTINGS, EMPTY_FOCUS, SINGLETON,
  type Course, type FocusTemplate, type Settings, type Space, type Tables, type Task, type TimeBlock, type TimeEntry, type TimerState,
} from './types';
import { addDays, daysBetween, fromMinutes, localDT, minutesOf, weekday, ymd } from '../lib/dates';

import { focusOn, stretchesOn } from '../lib/focus';
import { isMultiDay, lastDoDay, moveSpan, onDoDay, spanDays, startedSpan } from '../lib/span';
import { dayShare, workLeft } from '../lib/slots';
import { isRepeating } from '../lib/repeat';
import { doneDaysOf, hasDayMarks, isCyclic, isDoneOn, isPlaced, kindOf, nextOpenDay, partOnDay } from '../lib/occur';
import { backlinkIndex } from '../lib/refs';
import { isPart, partsOn } from '../lib/group';
import { activeCourses } from './terms';
import type { Parsed } from '../lib/parse';

export const store = new Store('planner');

export function useStore<T>(select: (s: Store) => T): T {
  useSyncExternalStore(store.subscribe, store.getVersion);
  return select(store);
}

/** Where syncing is up to (offline, pending, an error): follows only that, not every edit. */
export const useSyncState = () => useSyncExternalStore(store.subscribeSync, store.getSyncState);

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

/** Re-renders every `ms` with the current time, and at once when the page is back on screen. */
export function useNow(ms = 20000): Date {
  const [t, setT] = useState(now);
  useEffect(() => {
    const id = setInterval(() => setT(now()), ms);
    const back = () => { if (!document.hidden) setT(now()); };
    document.addEventListener('visibilitychange', back);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', back); };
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
/** The same, as drawn: stretches with their space and note. */
export function focusStretches(date: string, s: Store = store) {
  return stretchesOn(date, getFocus(s), s.all('overrides'));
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
  // A repeating parent's subtask can't have a date of its own: a day given becomes that weekday
  // (spec/RULES.md §4).
  const narrowed = !!parent && isRepeating(parent) && !!p.doDate;
  store.write('tasks', id, {
    title: p.title, spaceId: p.spaceId ?? parent?.spaceId, courseId: p.spaceId ? p.courseId : p.courseId ?? parent?.courseId,
    doDate: narrowed ? undefined : p.doDate, doEnd: narrowed ? undefined : p.doEnd, dueAt: p.dueAt, parentId,
    recurrence: narrowed ? undefined : p.recurrence, estimate: p.estimate, usualAt: narrowed ? undefined : p.usualAt,
    // A time with no day ("stretch 3pm") blocks today and keeps it on all its parent's days.
    partWeekdays: narrowed && !p.assumedToday ? [weekday(p.doDate!)] : undefined,
    status: 'open', createdAt: localDT(now()), order,
  });
  if (p.block) {
    // At least 15 minutes ("call 7pm for 10m" gets a quarter hour; its estimate stays 10).
    const day = p.block.start.slice(0, 10), s = minutesOf(p.block.start);
    store.write('blocks', newId(), { taskId: id, start: p.block.start, end: `${day}T${fromMinutes(atLeastQuarter(s, minutesOf(p.block.end)))}` });
  }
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
export function blockLength(taskId?: string, day: string = ymd(now())): number {
  const t = taskId ? store.get('tasks', taskId) : undefined;
  const len = t ? lengthToPlace(t, day) : undefined;
  // Nothing left to place that day (its parts placed or ticked): the shortest block, not the default.
  if (len === 0) return MIN_BLOCK;
  return roundUpQuarter(len ?? getSettings().defaultBlockMinutes);
}

/**
 * Calendar time comes in quarter hours (spec/RULES.md §13): nothing is shorter than 15 minutes,
 * and a length the app works out (an estimate, its parts' sum) rounds up to the next quarter.
 * Times typed by hand keep their minutes (1:32–1:57).
 */
export const MIN_BLOCK = 15;
export const roundUpQuarter = (m: number) => Math.max(MIN_BLOCK, Math.ceil(m / 15) * 15);
/** An end at least 15 minutes after the start (minutes since midnight). */
export const atLeastQuarter = (s: number, e: number) => Math.min(Math.max(e, s + MIN_BLOCK), 1439);

/** A multi-day task's days from today on that have no time yet and aren't marked done. */
export function spanOpenDays(t: Task, s: Store = store): string[] {
  const today = ymd(now()), taken = new Set((byTask('blocks', s).get(t.id) ?? []).map((b) => b.start.slice(0, 10)));
  return spanDays(t).filter((d) => d >= today && !taken.has(d) && !doneDaysOf(t).has(d));
}

/** What's left of a multi-day task's estimate, in minutes, after the work done and the blocks to come. */
export function spanLeft(t: Task, s: Store = store): number | undefined {
  if (!t.estimate) return undefined;
  const today = ymd(now()), ids = new Set([t.id, ...subtasksOf(t.id, s).map((k) => k.id)]);
  const blocks = [...ids].flatMap((id) => byTask('blocks', s).get(id) ?? []);
  const minutes = (list: TimeBlock[]) => list.reduce((n, b) => n + minutesOf(b.end) - minutesOf(b.start), 0);
  const tracked = Math.round(trackedMs(undefined, now(), s.all('entries').filter((e) => !!e.taskId && ids.has(e.taskId))) / 60000);
  return workLeft(t.estimate, { tracked, ticked: minutes(blocks.filter((b) => b.doneAt)) }, minutes(blocks.filter((b) => !b.doneAt && b.start.slice(0, 10) >= today)));
}

/**
 * How much of a task is still to place on `day`, in minutes: its own length if it has one (a multi-day
 * task's is for all its days, so that day's share of what's left of it: spec/RULES.md §13); for a
 * parent whose length comes from its parts, the open parts not yet blocked that day, added up
 * (0 once they're all blocked or done). Undefined when it has no length of either kind.
 */
export function lengthToPlace(t: Task, day: string, s: Store = store): number | undefined {
  if (t.estimate && isMultiDay(t)) return dayShare(spanLeft(t, s)!, spanOpenDays(t, s), day);
  if (t.estimate) return t.estimate;
  const today = ymd(now());
  const parts = partsOn(t, subtasksOf(t.id, s), day, today);
  if (!parts.length) return undefined;
  const blocks = byTask('blocks', s);
  // Parts placed already (a repeating task's that day; anyone else's on any day still to come) don't count.
  const left = parts.filter((k) => !isDoneOn(k, day, t) && !isPlaced(k, t, day, today, blocks));
  if (!left.length) return 0;
  return left.reduce((n, k) => n + (k.estimate ?? 0), 0) || undefined;
}

export function updateTask(id: string, patch: Partial<Task>, { keepBlocks = false } = {}) {
  const t = 'doDate' in patch ? store.get('tasks', id) : undefined;
  const today = ymd(now());
  // Clearing the first day clears the range; moving it moves the range (one under way keeps the
  // days gone by and moves the rest: lib/span.ts moveSpan).
  const started = !!t && t.status === 'open' && !('doEnd' in patch) && !!patch.doDate && patch.doDate >= today && startedSpan(t, today);
  const target = patch.doDate;
  if (t?.doEnd && !('doEnd' in patch)) patch = { ...patch, ...moveSpan(t, patch.doDate, t.status === 'open' ? today : undefined) };
  if (t?.doDate && target && (started || target !== t.doDate) && !keepBlocks) {
    // The blocks on the days that move go with them (only those from today on, for a range under way).
    const from = started ? today : t.doDate;
    const shift = daysBetween(from, target);
    const last = lastDoDay(t)!;
    const move = (at: string) => addDays(at.slice(0, 10), shift) + at.slice(10);
    // Its parts follow its days, so their blocks go with them too.
    for (const b of blocksOfTaskAndParts(id)) {
      const day = b.start.slice(0, 10);
      if (shift && day >= from && day <= last) store.write('blocks', b.id, { start: move(b.start), end: move(b.end) });
    }
  }
  store.write('tasks', id, patch);
}

/** A task's blocks and its parts' (they follow its days). */
function blocksOfTaskAndParts(id: string) {
  const blocks = byTask('blocks');
  return [id, ...subtasksOf(id).filter(isPart).map((k) => k.id)].flatMap((k) => blocks.get(k) ?? []);
}

/** Puts a task's and its parts' blocks back where they are now (for Undo after a move). */
export function snapshotBlocks(id: string): () => void {
  const saved = blocksOfTaskAndParts(id).map((b) => ({ id: b.id, start: b.start, end: b.end }));
  return () => { for (const b of saved) store.write('blocks', b.id, { start: b.start, end: b.end }); };
}

/** Move a block. If it is the task's only block, the task's do day follows it. */
export function moveBlock(blockId: string, start: string, end: string) {
  const b = store.get('blocks', blockId);
  if (!b) return;
  store.write('blocks', blockId, { start, end });
  const t = store.get('tasks', b.taskId);
  const others = store.all('blocks').filter((x) => x.taskId === b.taskId && x.id !== blockId);
  // Only the block moves (spec/RULES.md §9), except a one-day task's only block: its day follows.
  // A multi-day or repeating task's days and a part's never move with a block.
  if (t && kindOf(t) === 'oneoff' && !others.length && !onDoDay(t, start.slice(0, 10))) updateTask(t.id, { doDate: start.slice(0, 10) }, { keepBlocks: true });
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

let kidsCache: { of: Task[]; map: Map<string, Task[]> } | undefined;
/** A task's subtasks, in their order (grouped once per change to the tasks). */
export function subtasksOf(parentId: string, s: Store = store): Task[] {
  const tasks = s.all('tasks');
  if (kidsCache?.of !== tasks) {
    const map = new Map<string, Task[]>();
    for (const t of tasks) if (t.parentId) map.set(t.parentId, [...(map.get(t.parentId) ?? []), t]);
    for (const l of map.values()) l.sort((a, b) => a.order - b.order || a.createdAt.localeCompare(b.createdAt));
    if (s !== store) return map.get(parentId) ?? [];
    kidsCache = { of: tasks, map };
  }
  return kidsCache.map.get(parentId) ?? (EMPTY as Task[]);
}
export const useSubtasks = (parentId: string) => useStore((s) => subtasksOf(parentId, s));

let backlinkCache: { of: Task[]; map: Map<string, string[]> } | undefined;
/** Tasks whose notes refer to this one ("Referenced by"). */
export function backlinksOf(id: string, s: Store = store): Task[] {
  const tasks = s.all('tasks');
  if (backlinkCache?.of !== tasks) backlinkCache = { of: tasks, map: backlinkIndex(tasks) };
  return (backlinkCache.map.get(id) ?? []).map((k) => s.get('tasks', k)).filter((t): t is Task => !!t);
}
export const useBacklinks = (id: string) => useStore((s) => backlinksOf(id, s));

/**
 * Tick or untick one day of a task that happens on more than one day (repeating, multi-day, or a
 * part of either): the day joins or leaves its doneDays (the day model, lib/occur.ts). Unticking
 * also takes the day out of the older completions and daysDone, which are still read.
 */
export function setDayDone(id: string, day: string, done: boolean) {
  const t = store.get('tasks', id);
  if (!t) return;
  const days = new Set(t.doneDays ?? []);
  if (done) days.add(day); else days.delete(day);
  const patch: Partial<Task> = { doneDays: days.size ? [...days].sort().slice(-1000) : undefined };
  if (!done && t.completions?.includes(day)) patch.completions = t.completions.filter((d) => d !== day);
  if (!done && t.daysDone?.includes(day)) patch.daysDone = t.daysDone.filter((d) => d !== day);
  store.write('tasks', id, patch);
}

/**
 * Tick one day of a task that happens on more than one day (repeating, multi-day, or a part of
 * either): that day is done, and so are its parts on that day. A multi-day task's last day also
 * finishes it. Returns its next day still to do and an undo; undefined for a one-off task (use
 * setDone).
 */
export function tickOn(id: string, day: string): { next?: string; finished: boolean; undo: () => void } | undefined {
  const t = store.get('tasks', id);
  if (!t) return undefined;
  const parent = t.parentId ? store.get('tasks', t.parentId) : undefined;
  if (!isCyclic(t, parent) && !hasDayMarks(t)) return undefined;
  // A repeating task's parts that day are done with it; a multi-day task's parts are done once,
  // on their own, so marking its day leaves them be.
  const parts = isPart(t) || !isCyclic(t) ? [] : subtasksOf(t.id).filter((k) => isPart(k) && k.status === 'open' && partOnDay(k, t, day) && !doneDaysOf(k).has(day));
  setDayDone(t.id, day, true);
  for (const k of parts) setDayDone(k.id, day, true);
  const next = nextOpenDay(store.get('tasks', id)!, addDays(day, 1), ymd(now()), parent);
  const finished = kindOf(t) === 'span' && !next && day >= t.doEnd!;
  if (finished) setDone(id, true);
  return {
    next, finished,
    undo: () => {
      if (finished) setDone(id, false);
      setDayDone(id, day, false);
      for (const k of parts) setDayDone(k.id, day, false);
    },
  };
}

/**
 * Finish or reopen a task as a whole: a one-off task (or a part of one), or a repeating or
 * multi-day task ended early. Finishing also finishes its open subtasks (reopening brings them back).
 */
export function setDone(id: string, done: boolean): string | undefined {
  const t = store.get('tasks', id);
  if (!t) return;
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
/**
 * Skip a repeating task's day (its next day still to do, from `from`): not due, not missed.
 * Returns the skipped day and its next day after that, and an undo.
 */
export function skipOccurrence(id: string, from = ymd(now())): { skipped: string; next?: string; undo: () => void } | undefined {
  const t = store.get('tasks', id);
  if (!t || !isRepeating(t)) return undefined;
  const day = nextOpenDay(t, from, ymd(now()));
  if (!day) return undefined;
  const before = t.skipDays;
  store.write('tasks', id, { skipDays: [...new Set([...(t.skipDays ?? []), day])].sort().slice(-500) });
  return { skipped: day, next: nextOpenDay(store.get('tasks', id)!, addDays(day, 1), ymd(now())), undo: () => store.write('tasks', id, { skipDays: before }) };
}

/** Move one day of a repeating task to another day (the series itself stays put). Returns an undo. */
export function moveOccurrence(id: string, from: string, to: string): (() => void) | undefined {
  const t = store.get('tasks', id);
  if (!t || !isRepeating(t) || from === to) return undefined;
  const before = t.movedDays;
  const moved = { ...(t.movedDays ?? {}) };
  // Moving a day that was itself moved: from its original day.
  const original = Object.keys(moved).find((k) => moved[k] === from) ?? from;
  if (original === to) delete moved[original]; else moved[original] = to;
  // That day's blocks (its own and its parts') go with it.
  const restore = snapshotBlocks(id);
  const shift = daysBetween(from, to);
  for (const b of blocksOfTaskAndParts(id)) {
    if (b.start.slice(0, 10) !== from) continue;
    store.write('blocks', b.id, { start: addDays(from, shift) + b.start.slice(10), end: addDays(b.end.slice(0, 10), shift) + b.end.slice(10) });
  }
  store.write('tasks', id, { movedDays: Object.keys(moved).length ? moved : undefined });
  return () => { store.write('tasks', id, { movedDays: before }); restore(); };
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
const byTaskCache = new Map<string, { of: unknown[]; map: Map<string, unknown[]> }>();
/** Blocks or time entries grouped by task id, so each task row reads its own list instead of scanning all. */
export function byTask<K extends 'blocks' | 'entries'>(kind: K, s: Store = store): Map<string, Tables[K][]> {
  const hit = byTaskCache.get(kind), all = s.all(kind);
  if (hit?.of === all) return hit.map as Map<string, Tables[K][]>;
  const map = new Map<string, Tables[K][]>();
  for (const r of all) {
    const id = (r as { taskId?: string }).taskId;
    if (!id) continue;
    const list = map.get(id);
    if (list) list.push(r); else map.set(id, [r]);
  }
  byTaskCache.set(kind, { of: all, map: map as Map<string, unknown[]> });
  return map;
}
export const useTaskBlocks = (taskId: string) => useStore((s) => byTask('blocks', s).get(taskId) ?? (EMPTY as TimeBlock[]));
export const useTaskEntries = (taskId: string) => useStore((s) => byTask('entries', s).get(taskId) ?? (EMPTY as TimeEntry[]));

/**
 * Older data, written before the day model (or by an older app): a part of a repeating or
 * multi-day task ticked as done for good means done on the day it was ticked. Converted in place,
 * so a new day finds it open again.
 */
export function normalizeDays() {
  for (const k of store.all('tasks')) {
    // A repeating parent's open subtask with a date of its own (no longer allowed): that weekday.
    const rp = k.parentId && k.doDate && k.status === 'open' ? store.get('tasks', k.parentId) : undefined;
    if (rp && isRepeating(rp)) {
      store.write('tasks', k.id, { doDate: undefined, doEnd: undefined, recurrence: undefined, repeatAfter: undefined, partWeekdays: [...new Set([...(k.partWeekdays ?? []), weekday(k.doDate!)])].sort() });
      continue;
    }
    if (!k.parentId || !isPart(k)) continue;
    // A multi-day task's part ticked per day (before parts were done once): done for good, on
    // the last day it was ticked.
    const sp = store.get('tasks', k.parentId);
    if (sp && hasDayMarks(sp) && k.status === 'open' && k.doneDays?.length) {
      const last = [...k.doneDays].sort().pop()!;
      store.write('tasks', k.id, { status: 'done', completedAt: `${last}T12:00`, doneDays: undefined });
      continue;
    }
    if (k.status !== 'done') continue;
    const p = store.get('tasks', k.parentId);
    if (!p || p.status !== 'open' || !isCyclic(p)) continue;
    const day = k.completedAt?.slice(0, 10);
    store.write('tasks', k.id, { status: 'open', completedAt: undefined, doneDays: day ? [...new Set([...(k.doneDays ?? []), day])].sort() : k.doneDays });
  }
}

// ---------- moving events (drag on the calendar) ----------

/**
 * Move one occurrence of a repeating event (or a class meeting): recorded in `moved` under the
 * date it first had, so moving it again replaces that, and moving it back where it was removes it.
 * Returns an undo.
 */
export function moveEventOccurrence(id: string, orig: string, start: string, end: string): () => void {
  const ev = store.get('events', id);
  if (!ev) return () => {};
  const before = ev.moved;
  const moved = { ...(ev.moved ?? {}) };
  const home = `${orig}T${ev.start.slice(11, 16)}`;
  if (start === home && end.slice(11, 16) === ev.end.slice(11, 16)) delete moved[orig];
  else moved[orig] = { start, end };
  store.write('events', id, { moved: Object.keys(moved).length ? moved : undefined });
  return () => store.write('events', id, { moved: before });
}

/**
 * Move a whole event to where one occurrence was dropped: a one-off event to its new time; a
 * repeating one shifted by the same amount (its weekdays too, when it moved to another day), its
 * history kept. Returns an undo.
 */
export function moveEventSeries(id: string, orig: string, start: string, end: string): () => void {
  const ev = store.get('events', id);
  if (!ev) return () => {};
  const before = { start: ev.start, end: ev.end, rrule: ev.rrule };
  const shift = daysBetween(orig, start.slice(0, 10));
  const day = addDays(ev.start.slice(0, 10), shift);
  const len = minutesOf(end) - minutesOf(start);
  const s = `${day}T${start.slice(11, 16)}`;
  const e = `${day}T${fromMinutes(Math.min(minutesOf(s) + len, 1439))}`;
  const codes = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
  const rrule = ev.rrule && shift ? ev.rrule.replace(/BYDAY=([A-Z,]+)/, (_, days: string) =>
    `BYDAY=${days.split(',').map((c) => codes[(codes.indexOf(c.slice(-2)) + shift % 7 + 7) % 7]).join(',')}`) : ev.rrule;
  store.write('events', id, { start: s, end: e, rrule });
  return () => store.write('events', id, before);
}
