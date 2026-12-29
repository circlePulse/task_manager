// The task rail groups (spec §3.3). Lists are organised by do day.
import type { Task } from '../data/types';
import { addDays, weekday } from './dates';
import { doneOnDay, isMultiDay, onDoDay } from './span';
import { nextDate } from './recur';
import { dayLists, kindOf, leftOn, type DayItem } from './occur';

export interface RailItem {
  task: Task;
  /** For a task rolled over from a past do day: the original do day. */
  rolledFrom?: string;
  /** For a part listed in Later: its next day (it has no do day of its own). */
  on?: string;
  /** A repeating task ticked today (it has moved on to its next day): listed in Done today. */
  doneToday?: boolean;
}

export interface RailGroups {
  today: RailItem[];
  needsDay: RailItem[];
  later: RailItem[];
  /** "Only show it on the day" tasks before their day: a folded list to plan them ahead from. */
  everyDay: RailItem[];
  inbox: RailItem[];
}

/** Done tasks stay visible (struck through) until the end of the day they were completed. */
export function visibleToday(t: Task, todayStr: string): boolean {
  if (t.deletedAt) return false;
  if (t.status === 'open') return true;
  return !!t.completedAt && t.completedAt.slice(0, 10) === todayStr;
}

/** Finished as far as `day` goes: done, or a multi-day task marked done for that day. */
export const finishedOn = (t: Task, day: string) => t.status === 'done' || doneOnDay(t, day);

/**
 * The rail's groups for today, from the day model (lib/occur.ts dayLists): Today holds what's on
 * today (to do, on the calendar and done; the rail splits them), Needs a day and Inbox are the
 * undated tasks with and without a due date, Later is Coming up, Every day is Routines.
 * `blocks` is optional only for callers that don't split by time.
 */
export function groupTasks(tasks: Task[], dayStr: string, spaceFilter?: string, blocks: Blocks = NO_BLOCKS, todayStr = dayStr): RailGroups {
  const L = dayLists(tasks, blocks, dayStr, todayStr, { spaceFilter });
  const top = (xs: DayItem[]) => xs.filter((i) => !isPart(i.task));
  return {
    today: [...top(L.calendar), ...L.todo, ...L.done].map((i) => ({ task: i.task, rolledFrom: i.rolledFrom, doneToday: L.done.includes(i) || undefined })),
    needsDay: L.inbox.filter((i) => i.task.dueAt).map((i) => ({ task: i.task })),
    inbox: L.inbox.filter((i) => !i.task.dueAt).map((i) => ({ task: i.task })),
    later: L.comingUp.map((i) => ({ task: i.task, on: i.on })),
    everyDay: L.routines.map((i) => ({ task: i.task, on: i.on })),
  };
}

type Blocks = Map<string, { start: string; doneAt?: string }[]>;
const NO_BLOCKS: Blocks = new Map();
/** Earliest start of a task's time blocks on a day, if it has any (YYYY-MM-DDTHH:MM). */
export function firstBlockOn(taskId: string, day: string, blocks: Blocks): string | undefined {
  let first: string | undefined;
  for (const b of blocks.get(taskId) ?? []) if (b.start.slice(0, 10) === day && (!first || b.start < first)) first = b.start;
  return first;
}

/**
 * Today's open tasks split by whether they have a time block today: the unscheduled ones stay
 * in Today (in their order), the scheduled ones go to their own group, by time. Done tasks
 * stay in Today.
 */
export function splitScheduled(items: RailItem[], blocks: Blocks, today: string): { today: RailItem[]; scheduled: RailItem[] } {
  const scheduled: { item: RailItem; at: string }[] = [];
  const rest: RailItem[] = [];
  for (const i of items) {
    const at = i.task.status === 'open' && !doneOnDay(i.task, today) ? firstBlockOn(i.task.id, today, blocks) : undefined;
    if (at) scheduled.push({ item: i, at }); else rest.push(i);
  }
  return { today: rest, scheduled: scheduled.sort((a, b) => a.at.localeCompare(b.at)).map((x) => x.item) };
}

/**
 * The tasks at the top of a day (the strip above the calendar, a Week view column): that day's
 * list from the day model, so the two always agree (spec/RULES.md §10). Multi-day tasks show as
 * bars instead; a repeating task shows on days after today only with Show on days ahead.
 */
export function unscheduledOn(tasks: Task[], blocks: Blocks, day: string, today: string, spaceFilter?: string): Task[] {
  return dayLists(tasks, blocks, day, today, { spaceFilter, dayOnly: true }).todo.map((i) => i.task)
    .filter((t) => kindOf(t) !== 'span' && !(kindOf(t) === 'repeat' && !t.showAhead && day > today));
}

/**
 * The multi-day bars at the top of a day: every open multi-day task with this among its days, even
 * one with a time block that day (its bar would break off there), in Week view's order.
 */
export function spansOn(tasks: Task[], day: string, spaceFilter?: string): Task[] {
  return tasks.filter((t) => t.status === 'open' && !t.deletedAt && isMultiDay(t) && onDoDay(t, day) && (!spaceFilter || t.spaceId === spaceFilter))
    .sort((a, b) => a.doDate!.localeCompare(b.doDate!) || a.id.localeCompare(b.id));
}

// ---------- parts: subtasks that follow their parent's days ----------

// Parts (subtasks with no dates of their own) and their days: one definition, in the day model.
export { isPart, partOnDay } from './occur';
import { isPart, partOnDay } from './occur';

/** A parent's parts on `day` (open and done), in order. */
export function partsOn(parent: Task, kids: Task[], day: string, today?: string): Task[] {
  return kids.filter((k) => !k.deletedAt && isPart(k) && partOnDay(k, parent, day, today));
}

/**
 * Parts with a time block today, still open, whose parent is in today's lists: they show in
 * Scheduled at their time (under the parent they keep their row, marked with the time).
 */
export function scheduledParts(tasks: Task[], parentsToday: Set<string>, blocks: Blocks, today: string): { item: RailItem; at: string }[] {
  const out: { item: RailItem; at: string }[] = [];
  const byId = new Map(tasks.map((t) => [t.id, t]));
  for (const t of tasks) {
    if (t.deletedAt || t.status !== 'open' || !isPart(t) || !parentsToday.has(t.parentId!)) continue;
    const parent = byId.get(t.parentId!);
    if (!parent || !partOnDay(t, parent, today)) continue;
    const at = firstBlockOn(t.id, today, blocks);
    if (at) out.push({ item: { task: t }, at });
  }
  return out;
}

/**
 * "N left today" (the Tasks title and icon on a laptop, the phone, the app's badge). Everything in
 * Scheduled counts once: a task with a time block today, and each part with one. A task in Today
 * counts once too, unless any of its open parts is scheduled today: then only those parts count
 * (in Scheduled). A task with parts but none scheduled counts once however many there are. `done` is
 * counted alike (finished tasks, and parts ticked today), for the ring that fills as you go.
 */
export function leftToday(tasks: Task[], today: string, blocks: Blocks): { left: number; done: number } {
  return leftOn(tasks, blocks, today, today);
}

/**
 * A part with days of its own: its next day after today, if any. Under a repeating parent, the
 * parent's next time that falls on one of the part's weekdays; under a multi-day parent, its day
 * of the span. A part that follows all its parent's days has none (it's with its parent).
 */
export function partNextDay(part: Task, parent: Task, today: string): string | undefined {
  if (part.partDay !== undefined && isMultiDay(parent) && parent.doDate) {
    const d = addDays(parent.doDate, part.partDay);
    return d > today ? d : undefined;
  }
  if (!part.partWeekdays?.length || !parent.recurrence || parent.repeatAfter || !parent.doDate) return undefined;
  // The parent's own next time may be today or later; look from the day before so it counts.
  let after = parent.doDate > today ? addDays(parent.doDate, -1) : today;
  for (let k = 0; k < 60; k++) {
    const d = nextDate(parent.recurrence, parent.doDate, after);
    if (!d) return undefined;
    if (part.partWeekdays.includes(weekday(d))) return d;
    after = d;
  }
  return undefined;
}
