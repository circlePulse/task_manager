// What the Month and Year views show (docs/handoff/mockups/calendar-views.html): each day's lines,
// the bars across several days, what folds into "+N more", the school year, and Islamic dates.
// Pure: no store, no clock. What's on a day comes from the day model (lib/occur.ts), so a day here
// holds what Day and Week view show for it.
import type { CalEvent, FocusOverride, Task, Term, TimeBlock } from '../data/types';
import { addDays, daysBetween, fmtTime, hasTime, startOfWeek } from './dates';
import { dayLists, isDoneOn, isPart, kindOf } from './occur';
import { expandEvents, type Occurrence } from './recur';
import { weekOf } from './terms';

export interface MonthData {
  tasks: Task[];
  /** Time blocks by task id. */
  blocks: Map<string, TimeBlock[]>;
  events: CalEvent[];
  terms: Term[];
  overrides: FocusOverride[];
  /** Was a repeating task's usual-time block deleted for that day? (data/usual.ts) */
  cleared?: (taskId: string, day: string) => boolean;
}

// ---------- bars: things that last several days ----------

export interface Bar {
  key: string;
  title: string;
  from: string;
  to: string;
  spaceId?: string;
  done?: boolean;
  /** What a click opens. */
  task?: Task;
  override?: FocusOverride;
}

/**
 * Multi-day tasks, and the date ranges with their own focus hours (Ramadan, travel). A multi-day
 * task finished early stops on the day it was finished. Focus hours made for a term (My week names
 * and dates them after it) are left out: the term already shows, and they'd say it twice.
 */
export function barsOf(d: Pick<MonthData, 'tasks' | 'overrides' | 'terms'>, filter?: string): Bar[] {
  const out: Bar[] = [];
  const ofTerm = (o: FocusOverride) => d.terms.some((t) => !t.deletedAt
    && ((t.start === o.from && t.end === o.to) || (t.name === o.label && t.start <= o.to && t.end >= o.from)));
  for (const t of d.tasks) {
    if (t.deletedAt || kindOf(t) !== 'span' || (filter && t.spaceId !== filter)) continue;
    const done = t.status === 'done';
    const doneDay = t.completedAt?.slice(0, 10);
    const to = done && doneDay && doneDay < t.doEnd! ? (doneDay < t.doDate! ? t.doDate! : doneDay) : t.doEnd!;
    out.push({ key: `t|${t.id}`, title: t.title, from: t.doDate!, to, spaceId: t.spaceId, done, task: t });
  }
  for (const o of d.overrides) {
    if (o.deletedAt || !o.from || !o.to || o.to < o.from || ofTerm(o)) continue;
    out.push({ key: `o|${o.id}`, title: o.label, from: o.from, to: o.to, override: o });
  }
  // The longest first among those starting together, so short ones sit under it.
  return out.sort((a, b) => a.from.localeCompare(b.from) || b.to.localeCompare(a.to) || a.key.localeCompare(b.key));
}

/** The bars that touch these days, each in its own row (lane): the first one free over its days. */
export function lanesOf(bars: Bar[], from: string, to: string): { bar: Bar; lane: number }[] {
  const ends: string[] = [];
  return bars.filter((b) => b.from <= to && b.to >= from).map((bar) => {
    let lane = ends.findIndex((e) => e < bar.from);
    if (lane < 0) { lane = ends.length; ends.push(bar.to); } else ends[lane] = bar.to;
    return { bar, lane };
  });
}

// ---------- a day's lines ----------

export interface Line {
  key: string;
  kind: 'term' | 'due' | 'event' | 'task';
  title: string;
  spaceId?: string;
  /** HH:MM, when it has a time. */
  time?: string;
  /** A class, a routine or a repeating task: quieter, and the first to fold away. */
  repeats?: boolean;
  done?: boolean;
  task?: Task;
  /** A subtask's parent, named before it. */
  parent?: string;
  occ?: Occurrence;
  /** A task's blocks that day (its line stands for all of them). */
  blocks?: TimeBlock[];
}

// Sorted out by day once per change, so scrolling doesn't go through every task for every day.
interface Index { byId: Map<string, Task>; due: Map<string, Task[]>; blocks: Map<string, Map<string, TimeBlock[]>>; everyDay: Set<Task>; onDay: Map<string, Set<Task>> }
const indexes = new WeakMap<Task[], { blocks: MonthData['blocks']; index: Index }>();

function indexOf(d: Pick<MonthData, 'tasks' | 'blocks'>): Index {
  const had = indexes.get(d.tasks);
  if (had?.blocks === d.blocks) return had.index;
  const index: Index = { byId: new Map(d.tasks.map((t) => [t.id, t])), due: new Map(), blocks: new Map(), everyDay: new Set(), onDay: new Map() };
  const put = (day: string | undefined, t: Task) => { if (!day) return; const s = index.onDay.get(day); if (s) s.add(t); else index.onDay.set(day, new Set([t])); };
  for (const t of d.tasks) {
    if (t.deletedAt) continue;
    const k = t.status === 'open' ? t.dueAt?.slice(0, 10) : undefined;
    if (k) { const l = index.due.get(k); if (l) l.push(t); else index.due.set(k, [t]); }
    // Anything whose days aren't simply its own date, and both ends of a parent and subtask.
    const kind = kindOf(t);
    if (kind === 'repeat' || kind === 'span' || t.parentId) index.everyDay.add(t);
    if (t.parentId) { const p = index.byId.get(t.parentId); if (p) index.everyDay.add(p); }
    put(t.doDate, t);
    put(t.completedAt?.slice(0, 10), t);
  }
  for (const [id, all] of d.blocks) {
    const t = index.byId.get(id);
    if (!t || t.deletedAt) continue;
    for (const b of all) {
      const day = b.start.slice(0, 10);
      put(day, t);
      let m = index.blocks.get(day);
      if (!m) index.blocks.set(day, (m = new Map()));
      const l = m.get(id);
      if (l) l.push(b); else m.set(id, [b]);
    }
  }
  indexes.set(d.tasks, { blocks: d.blocks, index });
  return index;
}

/** The tasks that could be to do or done on a day, in their order. Today can also have anything overdue. */
export function tasksNear(d: Pick<MonthData, 'tasks' | 'blocks'>, day: string, today: string): Task[] {
  if (day === today) return d.tasks;
  const { everyDay, onDay } = indexOf(d), there = onDay.get(day);
  return d.tasks.filter((t) => everyDay.has(t) || there?.has(t));
}

export interface LineOpts { today: string; filter?: string; repeats?: boolean }

/**
 * A day's lines, top to bottom: terms starting and ending, what's due, then everything with a
 * time in order, then tasks with none. `occ`: that day's event occurrences.
 */
export function linesOn(d: MonthData, day: string, occ: Occurrence[], { today, filter, repeats = true }: LineOpts): Line[] {
  const top: Line[] = [], timed: Line[] = [], untimed: Line[] = [];
  const keep = (spaceId?: string) => !filter || spaceId === filter;

  for (const t of d.terms) {
    if (t.deletedAt || !keep(t.spaceId)) continue;
    if (t.start === day) top.push({ key: `ts|${t.id}`, kind: 'term', title: `${t.name} starts`, spaceId: t.spaceId });
    if (t.finals === day && day > t.start && day <= t.end) top.push({ key: `tf|${t.id}`, kind: 'term', title: `${t.name} finals`, spaceId: t.spaceId });
    if (t.end === day) top.push({ key: `te|${t.id}`, kind: 'term', title: `${t.name} ends`, spaceId: t.spaceId });
  }

  const { byId, due, blocks: blocksOn } = indexOf(d);
  const spaceOf = (t: Task) => t.spaceId ?? (t.parentId ? byId.get(t.parentId)?.spaceId : undefined);
  const dueIds = new Set<string>();
  for (const t of due.get(day) ?? []) {
    if (!keep(spaceOf(t))) continue;
    dueIds.add(t.id);
    top.push({ key: `d|${t.id}`, kind: 'due', title: t.title, spaceId: spaceOf(t), time: hasTime(t.dueAt) ? t.dueAt!.slice(11, 16) : undefined, task: t });
  }

  for (const o of occ) {
    if (o.date !== day || !keep(o.event.spaceId)) continue;
    const rep = !!o.event.rrule;
    if (rep && !repeats) continue;
    timed.push({ key: `e|${o.event.id}|${o.orig ?? o.date}`, kind: 'event', title: o.event.title, spaceId: o.event.spaceId, time: o.start.slice(11, 16), repeats: rep, occ: o });
  }

  // Tasks with time blocks on the day: one line each, at the first block.
  const taskLine = (t: Task, blocks?: TimeBlock[]): Line | undefined => {
    const parent = t.parentId ? byId.get(t.parentId) : undefined;
    const rep = kindOf(t) === 'repeat' || (isPart(t) && !!parent && kindOf(parent) === 'repeat');
    if (rep && !repeats) return undefined;
    return {
      key: `t|${t.id}`, kind: 'task', title: t.title, spaceId: spaceOf(t), task: t, repeats: rep || undefined,
      parent: isPart(t) ? parent?.title : undefined, time: blocks?.[0].start.slice(11, 16), blocks,
      done: isDoneOn(t, day, parent) || (!!blocks && blocks.every((b) => b.doneAt)),
    };
  };
  const placed = new Set<string>();
  for (const [id, mine] of blocksOn.get(day) ?? []) {
    const t = byId.get(id)!;
    if (!keep(spaceOf(t))) continue;
    placed.add(id);
    const l = taskLine(t, [...mine].sort((a, b) => a.start.localeCompare(b.start)));
    if (l) timed.push(l);
  }

  // Then the day's tasks with no time: to do (as at the top of Week view) and finished that day.
  // A multi-day task is its bar; one that's also due today is already up there with its flag.
  const L = dayLists(tasksNear(d, day, today), d.blocks, day, today, { spaceFilter: filter, dayOnly: true });
  for (const { task: t } of L.todo) {
    if (placed.has(t.id) || dueIds.has(t.id) || kindOf(t) === 'span') continue;
    // A repeating task with a usual time gets its block when its day comes near (data/usual.ts).
    // Further ahead it's shown at that time without making one, so scrolling a year adds nothing.
    if (kindOf(t) === 'repeat' && t.usualAt && day >= today && !d.cleared?.(t.id, day)) {
      const l = taskLine(t);
      if (l) timed.push({ ...l, time: t.usualAt });
      continue;
    }
    if (kindOf(t) === 'repeat' && !t.showAhead && day > today) continue;
    const l = taskLine(t);
    if (l) untimed.push(l);
  }
  for (const { task: t } of L.done) {
    if (placed.has(t.id) || kindOf(t) === 'span') continue;
    const l = taskLine(t);
    if (l) untimed.push({ ...l, done: true });
  }

  timed.sort((a, b) => a.time!.localeCompare(b.time!) || a.title.localeCompare(b.title));
  return [...top, ...timed, ...untimed];
}

/**
 * The lines that fit in `room`, and how many are hidden ("+N more" takes a line of its own; `also`
 * counts bars already hidden that day). Repeating things fold first, from the end of the day; then
 * finished ones; then the rest.
 */
export function foldLines(lines: Line[], room: number, also = 0): { shown: Line[]; hidden: number } {
  if (lines.length + (also ? 1 : 0) <= room) return { shown: lines, hidden: also };
  const shown = [...lines];
  const last = (f: (l: Line) => boolean) => { for (let i = shown.length - 1; i >= 0; i--) if (f(shown[i])) return i; return -1; };
  while (shown.length > Math.max(0, room - 1)) {
    let i = last((l) => !!l.repeats);
    if (i < 0) i = last((l) => !!l.done);
    if (i < 0) i = shown.length - 1;
    shown.splice(i, 1);
  }
  return { shown, hidden: lines.length - shown.length + also };
}

/** The events of a stretch of days, by day. */
export function occurrencesByDay(events: CalEvent[], from: string, to: string): Map<string, Occurrence[]> {
  const out = new Map<string, Occurrence[]>();
  for (const o of expandEvents(events, from, to)) {
    const l = out.get(o.date);
    if (l) l.push(o); else out.set(o.date, [o]);
  }
  return out;
}

// ---------- months and school years ----------

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "2027-01" → "January 2027". */
export const monthTitle = (month: string) => `${MONTHS[+month.slice(5, 7) - 1]} ${month.slice(0, 4)}`;

/** A month `n` months on: ("2026-12", 1) → "2027-01". */
export function stepMonth(month: string, n: number): string {
  const i = +month.slice(0, 4) * 12 + +month.slice(5, 7) - 1 + n;
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`;
}

/** The school year a day is in, by the year it starts: August to July. */
export const schoolYearOf = (day: string) => +day.slice(0, 4) - (+day.slice(5, 7) >= 8 ? 0 : 1);

/** Its twelve months, "YYYY-MM", August first. */
export const schoolMonths = (year: number) => Array.from({ length: 12 }, (_, i) => stepMonth(`${year}-08`, i));

/** "Aug 2026 – Jul 2027". */
export const schoolYearTitle = (year: number) => `Aug ${year} – Jul ${year + 1}`;

/** The days of a month. */
export function daysOfMonth(month: string): string[] {
  const first = `${month}-01`;
  return Array.from({ length: daysBetween(first, `${stepMonth(month, 1)}-01`) }, (_, i) => addDays(first, i));
}

/**
 * The month a scrolled Month view is on: that of its second week's middle day, so a month's name
 * takes over once its first full week is near the top.
 */
export const monthOfTopWeek = (topWeek: string) => addDays(topWeek, 10).slice(0, 7);

/** The first week shown for a day: the week it's in. */
export const weekFor = (day: string, weekStart: 0 | 1) => startOfWeek(day, weekStart);

// ---------- Islamic dates ----------

const hijriFmt = (() => {
  try { return new Intl.DateTimeFormat('en-u-ca-islamic-civil', { day: 'numeric', month: 'long', timeZone: 'UTC' }); } catch { return undefined; }
})();
const hijriCache = new Map<string, { day: number; month: string } | undefined>();

/** The Islamic (civil calendar) day and month of a date; undefined where the system can't say. */
export function hijri(day: string): { day: number; month: string } | undefined {
  if (hijriCache.has(day)) return hijriCache.get(day);
  let out: { day: number; month: string } | undefined;
  if (hijriFmt && /islamic/.test(hijriFmt.resolvedOptions().calendar)) {
    const parts = hijriFmt.formatToParts(new Date(Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10))));
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
    out = { day: parseInt(get('day'), 10), month: get('month').replace(/[ʻʿʾ`']/g, '’') };
  }
  if (hijriCache.size > 5000) hijriCache.clear();
  hijriCache.set(day, out);
  return out;
}

// ---------- the Year grid ----------

export interface YearDay {
  /** The thing lasting several days that shades the day (the shortest one there). */
  bar?: Bar;
  due: Task[];
}

/** For each day of the range: its shading and what's due. */
export function yearDays(d: Pick<MonthData, 'tasks' | 'overrides' | 'terms'>, from: string, to: string, filter?: string): Map<string, YearDay> {
  const out = new Map<string, YearDay>();
  const at = (day: string) => { let x = out.get(day); if (!x) out.set(day, x = { due: [] }); return x; };
  const len = (b: Bar) => daysBetween(b.from, b.to);
  for (const b of barsOf(d, filter)) {
    for (let k = b.from < from ? from : b.from; k <= b.to && k <= to; k = addDays(k, 1)) {
      const x = at(k);
      if (!x.bar || len(b) < len(x.bar)) x.bar = b;
    }
  }
  for (const t of duesIn(d.tasks, from, to, filter)) at(t.dueAt!.slice(0, 10)).due.push(t);
  return out;
}

/** Open tasks due in the range, by date. */
export function duesIn(tasks: Task[], from: string, to: string, filter?: string): Task[] {
  return tasks.filter((t) => {
    const day = t.dueAt?.slice(0, 10);
    return !t.deletedAt && t.status === 'open' && !!day && day >= from && day <= to && (!filter || t.spaceId === filter);
  }).sort((a, b) => a.dueAt!.localeCompare(b.dueAt!) || a.title.localeCompare(b.title));
}

/** The term of a space running on a day, and whether it's in its finals. */
export function termOn(terms: Term[], spaceId: string, day: string): { term: Term; finals: boolean } | undefined {
  const term = terms.find((t) => !t.deletedAt && t.spaceId === spaceId && t.start <= day && day <= t.end);
  return term && { term, finals: !!term.finals && day >= term.finals };
}

/** What the Year's card says about a day besides its date. */
export interface AboutRow { key: string; kind: 'due' | 'bar' | 'term' | 'event' | 'task'; title: string; note: string; spaceId?: string }

/** Everything worth knowing about a day at the scale of a year (nothing that repeats). */
export function aboutDay(d: MonthData, day: string, { today, filter }: { today: string; filter?: string }): AboutRow[] {
  const rows: AboutRow[] = [];
  const oneOff = d.events.filter((e) => !e.rrule);
  const lines = linesOn({ ...d, events: oneOff }, day, expandEvents(oneOff, day, day), { today, filter, repeats: false });
  for (const l of lines) if (l.kind === 'due') rows.push({ key: l.key, kind: 'due', title: l.title, note: l.time ? `due ${fmtTime(l.time)}` : 'due', spaceId: l.spaceId });
  for (const b of barsOf(d, filter)) {
    if (b.from > day || b.to < day) continue;
    const of = daysBetween(b.from, b.to) + 1;
    rows.push({ key: b.key, kind: 'bar', title: b.title, note: of > 1 ? `day ${daysBetween(b.from, day) + 1} of ${of}` : '', spaceId: b.spaceId });
  }
  for (const l of lines) if (l.kind === 'event' || l.kind === 'task') rows.push({ key: l.key, kind: l.kind, title: l.title, note: l.time ?? '', spaceId: l.spaceId });
  for (const t of d.terms) {
    if (t.deletedAt || (filter && t.spaceId !== filter)) continue;
    const w = weekOf(t, day);
    if (w) rows.push({ key: `w|${t.id}`, kind: 'term', title: t.name, note: t.finals && day >= t.finals ? 'finals' : `week ${w.n} of ${w.of}`, spaceId: t.spaceId });
  }
  return rows;
}
