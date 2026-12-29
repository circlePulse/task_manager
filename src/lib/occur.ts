// The day model: what a task is on any day D, and what each list holds for D.
//
// Every task can have an *occurrence* on a day:
//  - one-off (a do day, no repeat): on its do day; if it's still open after that day, it rolls
//    into today.
//  - multi-day (doDate to doEnd): on each day of the range.
//  - repeating (recurrence or repeatAfter; doDate is the series' anchor and doesn't move): on each
//    day its rule gives, minus skipped days, with moved days on their new day. A day that passes
//    unticked is missed: it doesn't roll over.
//  - part (a subtask with no dates): on its parent's days, narrowed by its own weekdays or day of
//    the range.
//
// "Done" is per day for anything that happens on more than one day (doneDays; the older
// `completions` and `daysDone` are read too), and done/open for a one-off task. The same rules
// are in the iPhone app (ios/Planner/Occur.swift); spec/fixtures/days.json holds cases both check.
// Pure: no store, no clock (today is passed in).
import type { Task } from '../data/types';
import { addDays, weekday } from './dates';
import { nextDate } from './recur';

export type Kind = 'oneoff' | 'span' | 'repeat' | 'undated';
type Blocks = Map<string, { start: string; doneAt?: string }[]>;

const isRepeat = (t: Task) => !!t.doDate && (!!t.recurrence || !!t.repeatAfter);
const isSpan = (t: Task) => !!t.doDate && !!t.doEnd && t.doEnd > t.doDate;

export function kindOf(t: Task): Kind {
  if (!t.doDate) return 'undated';
  if (isRepeat(t)) return 'repeat';
  if (isSpan(t)) return 'span';
  return 'oneoff';
}

/**
 * A subtask with no day of its own: it follows its parent's days (a due date alone doesn't give it
 * a day; it shows as a marker). spec/RULES.md §4.
 */
export const isPart = (t: Task) => !!t.parentId && !t.doDate;

/**
 * Is "done" per day? Only for a repeating task (each day is its own occurrence) and its parts,
 * which start fresh each day. A one-off or multi-day task is one occurrence, done once, and so
 * are its parts (docs/MANUAL.md, Core logic).
 */
export const isCyclic = (t: Task, parent?: Task): boolean => (isPart(t) ? !!parent && isRepeat(parent) : isRepeat(t));

/** A multi-day task's day marks ("done for today"): progress, not completion. */
export const hasDayMarks = (t: Task): boolean => !isPart(t) && isSpan(t);

/**
 * Is a part placed (on the calendar) as of `day`? A repeating task's part: by a block still to
 * do that day. Anyone else's: by a block still to do on any day from then on (an unticked block
 * in the past doesn't count: the part comes back to be placed).
 */
export function isPlaced(part: Task, parent: Task, day: string, today: string, blocks: Blocks): boolean {
  if (isRepeat(parent)) return !!firstOpenBlockOn(part.id, day, blocks);
  const from = day < today ? day : today;
  return (blocks.get(part.id) ?? []).some((b) => !b.doneAt && b.start.slice(0, 10) >= from);
}

/** The days it was finished: doneDays, and the older completions (repeating) and daysDone (multi-day). */
export function doneDaysOf(t: Task): Set<string> {
  const s = new Set(t.doneDays ?? []);
  for (const d of t.completions ?? []) s.add(d);
  for (const d of t.daysDone ?? []) s.add(d);
  return s;
}

// ---------- repeating ----------

/** Does the rule itself (before skips and moves) fall on `day`? */
function ruleDay(t: Task, day: string, today: string): boolean {
  if (!t.doDate || day < t.doDate) return false;
  if (t.repeatAfter) return day === afterDoneDue(t, day < today ? day : today, day);
  if (!t.recurrence) return false;
  // Only the days the rule gives: a first day that isn't one of them (a Tuesday, for a Mon/Fri
  // workout) doesn't count.
  return nextDate(t.recurrence, t.doDate, addDays(day, -1)) === day;
}

/**
 * "N days after it's done": the day it's due, seen from `from`: the anchor, or n days after the
 * last day done before `day`; once that's past it's due now (from), as it isn't tied to a calendar.
 */
function afterDoneDue(t: Task, from: string, day: string): string {
  const done = [...doneDaysOf(t)].filter((d) => d < day).sort();
  const last = done[done.length - 1];
  const due = last ? addDays(last, t.repeatAfter!) : t.doDate!;
  const base = due > t.doDate! ? due : t.doDate!;
  return base < from ? from : base;
}

/** Is `day` one of the task's days? For a one-off task, its do day only (rolling is the lists' job). */
export function occursOn(t: Task, day: string, today: string, parent?: Task): boolean {
  if (t.deletedAt) return false;
  if (isPart(t)) {
    if (!parent) return false;
    // A multi-day parent rolled into today (open after its range) brings its parts.
    const parentOn = occursOn(parent, day, today) || (isSpan(parent) && parent.status === 'open' && day === today && parent.doEnd! < today);
    return parentOn && partOnDay(t, parent, day, today);
  }
  switch (kindOf(t)) {
    case 'oneoff': return t.doDate === day;
    case 'span': return t.doDate! <= day && day <= t.doEnd!;
    case 'repeat': {
      // Done on a day counts as having happened then (the history), whatever the rule says now.
      if (doneDaysOf(t).has(day)) return true;
      if (t.skipDays?.includes(day)) return false;
      const moved = t.movedDays ?? {};
      if (Object.values(moved).includes(day)) return true;
      if (day in moved) return false;
      return ruleDay(t, day, today);
    }
    default: return false;
  }
}

/**
 * Is this part on `day`, given its parent is? It narrows the parent's days, never adds to them.
 * A multi-day task's part set to one of its days that's still open after that day carries
 * forward into today (pass `today`).
 */
export function partOnDay(part: Task, parent: Task, day: string, today?: string): boolean {
  if (part.partWeekdays?.length && !part.partWeekdays.includes(weekday(day))) return false;
  if (part.partDay !== undefined && isSpan(parent)) {
    const d = addDays(parent.doDate!, part.partDay);
    return d === day || (!!today && day === today && d < today && part.status === 'open');
  }
  return true;
}

/** Done on `day`: done at all, or (a repeating task or its part) that day's occurrence done, or (a multi-day task) that day marked done. */
export function isDoneOn(t: Task, day: string, parent?: Task): boolean {
  if (t.status === 'done') return true;
  if (!isCyclic(t, parent) && !hasDayMarks(t)) return false;
  return doneDaysOf(t).has(day);
}

/**
 * Due soon, with no day (spec/RULES.md §5): an open task in the Inbox (no do day) due within
 * `days` days of today, or overdue. The Inbox flags these.
 */
export function isDueSoon(t: Task, today: string, days: number): boolean {
  return t.status === 'open' && !t.deletedAt && !t.doDate && !!t.dueAt && t.dueAt.slice(0, 10) <= addDays(today, days);
}

/**
 * The first day from `from` to `end` a task that repeats by a rule is on, of those `ok` accepts.
 * It goes from one of the rule's days to the next, so a rule that has ended, or comes round once
 * a year, costs no more than a daily one (a day-by-day search looked through 800 days).
 */
function nextRuleDay(t: Task, from: string, end: string, ok: (day: string) => boolean): string | undefined {
  let best: string | undefined;
  // Days it's on whatever the rule says: moved there, or done then.
  const other = (d: string) => { if (d >= from && d <= end && (!best || d < best) && ok(d) && occursOn(t, d, d)) best = d; };
  for (const d of Object.values(t.movedDays ?? {})) other(d);
  for (const d of doneDaysOf(t)) other(d);
  for (let d = from < t.doDate! ? t.doDate! : from; ;) {
    const n = nextDate(t.recurrence!, t.doDate!, addDays(d, -1));
    if (!n || n > (best ?? end)) return best;
    if (ok(n) && occursOn(t, n, n)) return n;
    d = addDays(n, 1);
  }
}

/** The first of its days on or after `from` that's still to do. */
export function nextOpenDay(t: Task, from: string, today: string, parent?: Task): string | undefined {
  if (t.deletedAt || t.status === 'done') return undefined;
  if (isPart(t)) {
    if (!parent) return undefined;
    if (kindOf(parent) === 'repeat' && !parent.repeatAfter) {
      return parent.deletedAt ? undefined : nextRuleDay(parent, from, addDays(from, 399), (d) => partOnDay(t, parent, d, today) && !isDoneOn(t, d, parent));
    }
    for (let d = from, k = 0; k < 400; k++, d = addDays(d, 1)) if (occursOn(t, d, today, parent) && !isDoneOn(t, d, parent)) return d;
    return undefined;
  }
  switch (kindOf(t)) {
    case 'oneoff': return t.doDate! >= from ? t.doDate : undefined;
    case 'span': {
      for (let d = from < t.doDate! ? t.doDate! : from; d <= t.doEnd!; d = addDays(d, 1)) if (!doneDaysOf(t).has(d)) return d;
      return undefined;
    }
    case 'repeat': {
      if (t.repeatAfter) {
        // Due n days after the last time it was done (or today, once that's past): until it's
        // done again, that's its only day ahead.
        const due = afterDoneDue(t, today, '9999-12-31');
        return due >= from ? due : undefined;
      }
      const done = doneDaysOf(t);
      return nextRuleDay(t, from, addDays(from, 799), (d) => !done.has(d));
    }
    default: return undefined;
  }
}

// ---------- the lists for a day ----------

export interface DayItem {
  task: Task;
  /** Coming up: the day it's next on. */
  on?: string;
  /** A one-off task rolled into today from an earlier do day. */
  rolledFrom?: string;
  /** On the calendar: its first block's start on the day. */
  at?: string;
}

export interface DayLists {
  /** Open, with a time block on the day: by time. Parts with their own block are here too. */
  calendar: DayItem[];
  /** Open, on the day, no block: in their order. */
  todo: DayItem[];
  /** Finished on the day. */
  done: DayItem[];
  /** Next days after the day: future one-off tasks, the next day of a repeating or multi-day task
   *  that isn't still to do on the day, and parts with days of their own. */
  comingUp: DayItem[];
  /** No do day yet: with a due date first (soonest), then the rest. */
  inbox: DayItem[];
  /** "Only show it on the day" repeating tasks before their day. */
  routines: DayItem[];
  /** Not listed: parents on the day whose subtasks that day are all covered (for the counts). */
  settled: DayItem[];
  /**
   * Planned: an open one-off or multi-day task on the day with every subtask covered (ticked,
   * blocked, or on a day of its own) and no later day of its own to come up on.
   */
  planned: DayItem[];
}

export interface DayOpts {
  spaceFilter?: string;
  /** Only the day's own lists (calendar, to do, done): skips working out what comes up next, for
   *  views that ask about many days at once (Month). */
  dayOnly?: boolean;
}

/** The earliest start of a task's open blocks on a day. */
export function firstOpenBlockOn(taskId: string, day: string, blocks: Blocks): string | undefined {
  let first: string | undefined;
  for (const b of blocks.get(taskId) ?? []) if (!b.doneAt && b.start.slice(0, 10) === day && (!first || b.start < first)) first = b.start;
  return first;
}

const byOrder = (a: DayItem, b: DayItem) => a.task.order - b.task.order || a.task.createdAt.localeCompare(b.task.createdAt);

/**
 * What each list holds on `day`. `today` is the real date: one-off tasks roll into it, and done
 * one-off tasks show on the day they were completed.
 */
export function dayLists(tasks: Task[], blocks: Blocks, day: string, today: string, opts: DayOpts = {}): DayLists {
  // The panel, the badges, the pill and the calendar all ask for the same day after each change:
  // worked out once per set of tasks and blocks (the store hands out the same ones until they change).
  let byBlocks = keptLists.get(tasks);
  if (!byBlocks) keptLists.set(tasks, (byBlocks = new WeakMap()));
  let kept = byBlocks.get(blocks);
  if (!kept) byBlocks.set(blocks, (kept = new Map()));
  const key = `${day}|${today}|${opts.spaceFilter ?? ''}|`;
  const hit = kept.get(`${key}all`) ?? (opts.dayOnly ? kept.get(`${key}day`) : undefined);
  if (hit) return hit;
  const L = workOutLists(tasks, blocks, day, today, opts);
  kept.set(key + (opts.dayOnly ? 'day' : 'all'), L);
  return L;
}
const keptLists = new WeakMap<Task[], WeakMap<Blocks, Map<string, DayLists>>>();

function workOutLists(tasks: Task[], blocks: Blocks, day: string, today: string, opts: DayOpts): DayLists {
  const L: DayLists = { calendar: [], todo: [], done: [], comingUp: [], inbox: [], routines: [], settled: [], planned: [] };
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const inSpace = (t: Task) => !opts.spaceFilter || (t.spaceId ?? (t.parentId ? byId.get(t.parentId)?.spaceId : undefined)) === opts.spaceFilter;
  const onDayIds = new Set<string>();
  const kids = new Map<string, Task[]>();
  for (const k of tasks) if (!k.deletedAt && isPart(k)) kids.set(k.parentId!, [...(kids.get(k.parentId!) ?? []), k]);
  // Subtasks that aren't parts (a day or due date of their own): open ones, by parent.
  const others = new Map<string, Task[]>();
  for (const k of tasks) if (!k.deletedAt && k.parentId && !isPart(k) && k.status === 'open') others.set(k.parentId, [...(others.get(k.parentId) ?? []), k]);

  // Nothing left to plan from `next` on: an open block of its own then or later, or subtasks all
  // covered (ticked, blocked, or on a day of their own).
  const coveredAhead = (t: Task, next: string): boolean => {
    if ((blocks.get(t.id) ?? []).some((b) => !b.doneAt && b.start.slice(0, 10) >= next)) return true;
    const ps = kids.get(t.id) ?? [], own = others.get(t.id) ?? [];
    if (!ps.length && !own.length) return false;
    return own.every((k) => !!k.doDate) && ps.every((k) => k.status === 'done' || isDoneOn(k, next, t) || isPlaced(k, t, next, today, blocks));
  };

  for (const t of tasks) {
    if (t.deletedAt || isPart(t) || !inSpace(t)) continue;
    const kind = kindOf(t);
    const doneDay = t.completedAt?.slice(0, 10);

    if (kind === 'undated') {
      if (t.status === 'done') { if (doneDay === day) L.done.push({ task: t }); }
      else L.inbox.push({ task: t });
      continue;
    }

    // On the day? A one-off or multi-day task still open after its (last) day rolls into today;
    // a repeating task's missed day doesn't (it moves on to its next day).
    const last = kind === 'span' ? t.doEnd! : t.doDate!;
    const rolled = (kind === 'oneoff' || kind === 'span') && t.status === 'open' && day === today && last < today;
    const on = occursOn(t, day, today) || rolled;
    // Settled: its parts that day are all placed or ticked (see below); it moves on to its next day.
    let settled = false;
    // A one-day task's own unticked block on a later day (from today on) plans it: the day of the
    // first one (spec/RULES.md §5, §7).
    const ownAhead = kind === 'oneoff' && t.status === 'open'
      ? (blocks.get(t.id) ?? []).filter((b) => !b.doneAt && b.start.slice(0, 10) > day && b.start.slice(0, 10) >= today).map((b) => b.start.slice(0, 10)).sort()[0]
      : undefined;
    const ps = on ? (kids.get(t.id) ?? []).filter((k) => occursOn(k, day, today, t)) : [];
    // A multi-day task is done for the day once that day's parts are all ticked (its share of
    // the work); the checkbox itself finishes it.
    const partsDone = kind === 'span' && ps.length > 0 && ps.every((k) => isDoneOn(k, day, t));
    const dayDone = isDoneOn(t, day) || partsDone;
    if (on) {
      onDayIds.add(t.id);
      if (dayDone) {
        // Finished that day; or finished altogether (a one-off task, or a series ended early):
        // then only on the day it was finished.
        if (doneDaysOf(t).has(day) || !doneDay || doneDay === day) L.done.push({ task: t });
      } else {
        const at = firstOpenBlockOn(t.id, day, blocks);
        // A parent whose parts that day are all placed or ticked isn't listed: its parts are on
        // the calendar (and lead to it), or there's nothing left of it that day.
        // A subtask with a day of its own is covered by that day (it's listed there itself).
        const own = kind === 'repeat' ? [] : others.get(t.id) ?? [];
        settled = (ps.length + own.length > 0 && own.every((k) => !!k.doDate) && ps.every((k) => isDoneOn(k, day, t) || isPlaced(k, t, day, today, blocks)))
          || !!ownAhead;
        if (at) L.calendar.push({ task: t, at, rolledFrom: rolled ? last : undefined });
        else if (!settled) L.todo.push({ task: t, rolledFrom: rolled ? last : undefined });
        else L.settled.push({ task: t });
      }
    } else if (t.status === 'done' && doneDay === day) {
      L.done.push({ task: t });
    } else if (t.status === 'open' && (day >= today || kind === 'repeat')) {
      // Its own block on a day that isn't one of its days (a Fri/Sat workout put on Wednesday): on
      // the calendar there, like any block; its own days stay as they are (spec/RULES.md §5). A
      // past day's is left out for one-time work, which rolls into today instead.
      const at = firstOpenBlockOn(t.id, day, blocks);
      if (at) { L.calendar.push({ task: t, at }); onDayIds.add(t.id); continue; }
    }

    // Coming up after the day (or Routines), unless it's still to do on the day.
    if (opts.dayOnly) continue;
    if (t.status === 'open' && !(on && !dayDone && !settled)) {
      // A multi-day task with parts comes up on the next day that has a part still to place;
      // with every part done or placed, nowhere.
      const parts = kids.get(t.id) ?? [];
      const next = kind === 'oneoff' ? (t.doDate! > day ? t.doDate : undefined)
        : kind === 'span' && parts.length && (settled || partsDone)
          ? parts.filter((k) => k.status === 'open' && k.partDay !== undefined && !isPlaced(k, t, day, today, blocks))
            .map((k) => addDays(t.doDate!, k.partDay!)).filter((d) => d > day).sort()[0]
          : nextOpenDay(t, addDays(day, 1), today);
      // A repeating task waits for its next day in Routines; a multi-day one is Planned once nothing
      // is left to plan (covered on the day, or ahead: its own block, or every subtask covered).
      // Anything else comes up in Coming up on its next day.
      if (kind === 'repeat') { if (next) L.routines.push({ task: t, on: next }); }
      else if (kind === 'span' && (settled || (next && coveredAhead(t, next)))) L.planned.push({ task: t, on: next });
      // A one-day task covered on its own day: Planned, that day only (ahead it's in Coming up).
      else if (kind === 'oneoff' && settled) L.planned.push({ task: t, on: ownAhead });
      else if (next) L.comingUp.push({ task: t, on: next });
    }
  }

  // Parts: with their own block on the day, on the calendar (their parent stays where it is);
  // with days of their own, in Coming up on their next day unless they're still to do on the day.
  for (const k of tasks) {
    if (k.deletedAt || !isPart(k) || k.status === 'done') continue;
    const p = byId.get(k.parentId!);
    if (!p || p.deletedAt || p.status === 'done' || !inSpace(k)) continue;
    const onDay = onDayIds.has(p.id) && occursOn(k, day, today, p);
    const openOnDay = onDay && !isDoneOn(k, day, p);
    // A part is on the calendar on any day it has a block still to do, whatever day it's set to
    // and whether or not its parent is on that day.
    const at = firstOpenBlockOn(k.id, day, blocks);
    if (at && !isDoneOn(k, day, p)) {
      L.calendar.push({ task: k, at });
    } else if (!opts.dayOnly && !openOnDay && (k.partWeekdays?.length || k.partDay !== undefined)) {
      const next = nextOpenDay(k, addDays(day, 1), today, p);
      if (next) L.comingUp.push({ task: k, on: next });
    }
  }

  L.calendar.sort((a, b) => a.at!.localeCompare(b.at!));
  L.todo.sort(byOrder);
  L.done.sort((a, b) => (b.task.completedAt ?? '').localeCompare(a.task.completedAt ?? '') || byOrder(a, b));
  L.comingUp.sort((a, b) => a.on!.localeCompare(b.on!) || byOrder(a, b));
  L.routines.sort((a, b) => a.on!.localeCompare(b.on!) || byOrder(a, b));
  L.planned.sort(byOrder);
  L.inbox.sort((a, b) => (a.task.dueAt ?? '9').localeCompare(b.task.dueAt ?? '9') || byOrder(a, b));
  return L;
}

/**
 * "N left" for a day: the rows in On the calendar plus the day's list, exactly what you see
 * (spec/RULES.md §7). `done` counts finished tasks and parts ticked that day, for the ring; on a
 * day ahead it's always 0: nothing of it is done yet, and a tick made ahead only leaves it out.
 */
export function leftOn(tasks: Task[], blocks: Blocks, day: string, today: string): { left: number; done: number } {
  const L = dayLists(tasks, blocks, day, today);
  const left = L.calendar.length + L.todo.length;
  if (day > today) return { left, done: 0 };
  const kids = new Map<string, Task[]>();
  for (const t of tasks) if (t.parentId && !t.deletedAt) kids.set(t.parentId, [...(kids.get(t.parentId) ?? []), t]);
  const partsOnDay = (p: Task) => (kids.get(p.id) ?? []).filter((k) => isPart(k) && occursOn(k, day, today, p));
  // A part counts as done on the day its occurrence was done that day (a repeating task's), or
  // the day it was finished (anyone else's: done once).
  const doneThatDay = (k: Task, p: Task) => (isCyclic(k, p) ? isDoneOn(k, day, p) : k.status === 'done' && k.completedAt?.slice(0, 10) === day);
  let done = 0;
  for (const { task: t } of L.done) {
    done++;
    done += partsOnDay(t).filter((k) => doneThatDay(k, t)).length;
  }
  for (const { task: t } of [...L.todo, ...L.settled, ...L.calendar.filter((i) => !isPart(i.task))]) {
    done += partsOnDay(t).filter((k) => doneThatDay(k, t)).length;
  }
  return { left, done };
}
