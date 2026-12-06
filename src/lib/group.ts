// The task rail groups (spec §3.3). Lists are organised by do day.
import type { Task } from '../data/types';
import { addDays, daysBetween, weekday } from './dates';
import { doneOnDay, isMultiDay, lastDoDay } from './span';
import { nextDate } from './recur';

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

const byOrder = (a: RailItem, b: RailItem) =>
  a.task.order - b.task.order || a.task.createdAt.localeCompare(b.task.createdAt);

export function groupTasks(tasks: Task[], todayStr: string, spaceFilter?: string): RailGroups {
  const g: RailGroups = { today: [], needsDay: [], later: [], inbox: [], everyDay: [] };
  for (const t of tasks) {
    if (!visibleToday(t, todayStr)) continue;
    if (spaceFilter && t.spaceId !== spaceFilter) continue;
    // A subtask with no dates lives on its parent's page, not in the Inbox.
    if (t.parentId && !t.doDate && !t.dueAt) continue;
    if (t.doDate) {
      const d = daysBetween(todayStr, t.doDate);
      if (d <= 0) {
        // A done task from an earlier do day only shows if it was completed today. A multi-day
        // task only rolls over once its last day has passed.
        const last = lastDoDay(t)!;
        g.today.push({ task: t, rolledFrom: last < todayStr && t.status === 'open' ? last : undefined });
      } else {
        (t.onlyOnDay ? g.everyDay : g.later).push({ task: t });
        // Ticked today and moved on to its next day: also in today's Done.
        if (t.completions?.includes(todayStr)) g.today.push({ task: t, doneToday: true });
      }
      // A multi-day task done for today, with days still to come: also in Later on its next day.
      if (d <= 0 && t.status === 'open' && doneOnDay(t, todayStr) && lastDoDay(t)! > todayStr) g.later.push({ task: t, on: addDays(todayStr, 1) });
    } else if (t.dueAt) g.needsDay.push({ task: t });
    else g.inbox.push({ task: t });
  }
  // Open tasks in their order; finished ones sink to the bottom, most recent first.
  // A multi-day task done for today sinks with them.
  g.today.sort((a, b) => {
    const da = !!a.doneToday || finishedOn(a.task, todayStr), db = !!b.doneToday || finishedOn(b.task, todayStr);
    if (da !== db) return da ? 1 : -1;
    return da ? (b.task.completedAt ?? '').localeCompare(a.task.completedAt ?? '') : byOrder(a, b);
  });
  g.needsDay.sort((a, b) => a.task.dueAt!.localeCompare(b.task.dueAt!) || byOrder(a, b));
  // Parts with days of their own (Kahf on Fridays under a daily Quran, day 3 of a paper) are listed
  // in Later on their next day, so they can be planned; on the day they're under their parent.
  const byId = new Map(tasks.map((t) => [t.id, t]));
  for (const t of tasks) {
    if (t.deletedAt || t.status !== 'open' || !isPart(t)) continue;
    const parent = byId.get(t.parentId!);
    if (!parent || parent.deletedAt || parent.status !== 'open') continue;
    if (spaceFilter && (t.spaceId ?? parent.spaceId) !== spaceFilter) continue;
    // Already on today's list, under its parent: not listed ahead too.
    // Unless the parent is done for today: then its parts are listed ahead too.
    const parentDone = doneOnDay(parent, todayStr) || !!parent.completions?.includes(todayStr);
    if (!parentDone && parent.doDate && parent.doDate <= todayStr && partOnDay(t, parent, todayStr)) continue;
    const on = partNextDay(t, parent, todayStr);
    if (on) g.later.push({ task: t, on });
  }
  const dayOf = (i: RailItem) => i.on ?? i.task.doDate!;
  g.later.sort((a, b) => dayOf(a).localeCompare(dayOf(b)) || byOrder(a, b));
  g.inbox.sort(byOrder);
  g.everyDay.sort((a, b) => a.task.doDate!.localeCompare(b.task.doDate!) || byOrder(a, b));
  return g;
}

type Blocks = Map<string, { start: string }[]>;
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
 * The tasks a week view shows at the top of a day: open one-day tasks planned for it (and, on
 * today, those rolled over from earlier days) that have no time block on it yet.
 */
export function unscheduledOn(tasks: Task[], blocks: Blocks, day: string, today: string, spaceFilter?: string): Task[] {
  return tasks.filter((t) => {
    if (t.deletedAt || t.status !== 'open' || !t.doDate || (t.doEnd && t.doEnd > t.doDate)) return false;
    if (spaceFilter && t.spaceId !== spaceFilter) return false;
    // "Only on its day": not shown ahead on a later day.
    if (t.onlyOnDay && day > today) return false;
    const on = t.doDate === day || (day === today && t.doDate < today);
    return on && !firstBlockOn(t.id, day, blocks);
  }).sort((a, b) => a.order - b.order || a.createdAt.localeCompare(b.createdAt));
}

// ---------- parts: subtasks that follow their parent's days ----------

/** A subtask with no dates of its own: it's planned with its parent (and lives under it). */
export const isPart = (t: Task) => !!t.parentId && !t.doDate && !t.dueAt;

/** Is this part on `day`, given its parent is? It narrows the parent's days, never adds to them. */
export function partOnDay(part: Task, parent: Task, day: string): boolean {
  if (part.partWeekdays?.length && !part.partWeekdays.includes(weekday(day))) return false;
  if (part.partDay !== undefined && isMultiDay(parent) && parent.doDate) return addDays(parent.doDate, part.partDay) === day;
  return true;
}

/** A parent's parts on `day` (open and done), in order. */
export function partsOn(parent: Task, kids: Task[], day: string): Task[] {
  return kids.filter((k) => !k.deletedAt && isPart(k) && partOnDay(k, parent, day));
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
  const g = groupTasks(tasks, today);
  const kids = new Map<string, Task[]>();
  for (const t of tasks) if (t.parentId) kids.set(t.parentId, [...(kids.get(t.parentId) ?? []), t]);
  let left = 0, done = 0;
  for (const { task: t, doneToday } of g.today) {
    if (doneToday || finishedOn(t, today)) { done++; continue; }
    const parts = partsOn(t, kids.get(t.id) ?? [], today);
    const open = parts.filter((p) => p.status === 'open');
    const blocked = open.filter((p) => firstBlockOn(p.id, today, blocks)).length;
    done += parts.filter((p) => p.status === 'done' && p.completedAt?.slice(0, 10) === today).length;
    // Its scheduled parts, one each; the task itself only if it's in Scheduled or none of its
    // open parts is scheduled (no parts left, or parts not planned yet, like Anki's decks).
    left += blocked + (firstBlockOn(t.id, today, blocks) || !blocked ? 1 : 0);
  }
  return { left, done };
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
