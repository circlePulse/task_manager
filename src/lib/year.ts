// How the Year view's Rows and Timeline are laid out (docs/handoff/mockups/calendar-views.html):
// where each name goes so none overlap, what a week holds, and tracked hours by week and space.
// Pure: no store, no clock; the width of a piece of text is passed in.
import type { Task, Term, TimeEntry } from '../data/types';
import { WEEKDAY_SHORT, addDays, daysBetween, startOfWeek, weekday } from './dates';
import { barsOf, daysOfMonth, duesIn, type AboutRow, type Bar, type MonthData } from './month';
import { weekOf } from './terms';

// ---------- names that don't overlap ----------

/** Something to draw at `x`, `w` wide, with a name `text` wide. */
export interface Mark { x: number; w: number; text: number; /** The name can sit on the mark itself. */ holds?: boolean }
/** The line it goes on, and where its name is: on it, after it, or before it (near the right edge). */
export interface Place { lane: number; label: 'in' | 'after' | 'before' }

export const IN_PAD = 14, BESIDE = 5;

/**
 * Give each mark the first line where it and its name are clear of the others, in the order given
 * (so put what matters most first). One that fits on none of the `lanes` is undefined.
 */
export function placeMarks(marks: Mark[], { lanes, right, gap = 6 }: { lanes: number; right: number; gap?: number }): (Place | undefined)[] {
  const taken: [number, number][][] = [];
  return marks.map((m) => {
    const beside = m.text + BESIDE;
    const label = m.holds && m.text + IN_PAD <= m.w ? 'in' : m.x + m.w + beside <= right || m.x < beside ? 'after' : 'before';
    const a = label === 'before' ? m.x - beside : m.x, b = label === 'after' ? m.x + m.w + beside : m.x + m.w;
    for (let lane = 0; lane < lanes; lane++) {
      const row = (taken[lane] ??= []);
      if (row.every(([s, e]) => b + gap <= s || a >= e + gap)) { row.push([a, b]); return { lane, label }; }
    }
    return undefined;
  });
}

// ---------- Rows: a line per month ----------

export interface Thing { key: string; kind: 'bar' | 'start' | 'due'; title: string; from: string; to: string; spaceId?: string; bar?: Bar; term?: Term; task?: Task }

/** What a month's row names, the most lasting first: bars, terms starting, then what's due. */
export function monthThings(bars: Bar[], terms: Term[], dues: Task[], month: string): Thing[] {
  const days = daysOfMonth(month), first = days[0], last = days[days.length - 1];
  const out: Thing[] = [];
  for (const b of bars) {
    if (b.to < first || b.from > last) continue;
    out.push({ key: b.key, kind: 'bar', title: b.title, from: b.from < first ? first : b.from, to: b.to > last ? last : b.to, spaceId: b.spaceId, bar: b });
  }
  for (const t of terms) if (t.start >= first && t.start <= last) out.push({ key: `s|${t.id}`, kind: 'start', title: `${t.name} starts`, from: t.start, to: t.start, spaceId: t.spaceId, term: t });
  for (const t of dues) {
    const day = t.dueAt!.slice(0, 10);
    if (day >= first && day <= last) out.push({ key: `d|${t.id}`, kind: 'due', title: t.title, from: day, to: day, spaceId: t.spaceId, task: t });
  }
  return out;
}

// ---------- Timeline: a line per space, a column per week ----------

/** The first day of every week that touches the range. */
export function weeksIn(from: string, to: string, weekStart: 0 | 1): string[] {
  const out: string[] = [];
  for (let d = startOfWeek(from, weekStart); d <= to; d = addDays(d, 7)) out.push(d);
  return out;
}

export interface TrackedWeek { start: string; ms: number; parts: { spaceId?: string; ms: number }[] }

/** Tracked time in each of these weeks, split by space (`order` first, then the rest). A running timer counts up to `at`. */
export function trackedWeeks(entries: TimeEntry[], spaceOf: (e: TimeEntry) => string | undefined, weeks: string[], order: string[], at: Date, filter?: string): TrackedWeek[] {
  const sums = weeks.map(() => new Map<string, number>());
  const first = weeks[0], end = addDays(weeks[weeks.length - 1], 7);
  for (const e of entries) {
    const day = e.start.slice(0, 10);
    if (day < first || day >= end) continue;
    const space = spaceOf(e);
    if (filter && space !== filter) continue;
    const ms = (e.end ? new Date(e.end) : at).getTime() - new Date(e.start).getTime();
    if (!(ms > 0)) continue;
    const week = sums[Math.floor(daysBetween(first, day) / 7)], key = space ?? '';
    week.set(key, (week.get(key) ?? 0) + ms);
  }
  const rank = (id: string) => { const i = order.indexOf(id); return i < 0 ? order.length : i; };
  return weeks.map((start, i) => {
    const parts = [...sums[i]].sort(([a], [b]) => rank(a) - rank(b)).map(([id, ms]) => ({ spaceId: id || undefined, ms }));
    return { start, ms: parts.reduce((n, p) => n + p.ms, 0), parts };
  });
}

/** The hours to mark up the side for a top value: round numbers, at most four of them. */
export function hourTicks(max: number): number[] {
  const step = [1, 2, 5, 10, 20, 25, 50].find((s) => max / s <= 4) ?? Math.ceil(max / 400) * 100;
  const out: number[] = [];
  for (let h = step; h < max + step && out.length < 4; h += step) out.push(h);
  return out;
}

/** What's worth knowing about a week: what's due, what lasts, and how far along its terms are. */
export function aboutWeek(d: MonthData, start: string, filter?: string): AboutRow[] {
  const end = addDays(start, 6), on = (day: string) => WEEKDAY_SHORT[weekday(day)];
  const rows: AboutRow[] = duesIn(d.tasks, start, end, filter).map((t) => ({ key: `d|${t.id}`, kind: 'due', title: t.title, note: on(t.dueAt!.slice(0, 10)), spaceId: t.spaceId }));
  for (const b of barsOf(d, filter)) {
    if (b.from > end || b.to < start) continue;
    const starts = b.from >= start, ends = b.to <= end;
    rows.push({ key: b.key, kind: 'bar', title: b.title, note: starts && ends ? (b.from === b.to ? on(b.from) : `${on(b.from)} – ${on(b.to)}`) : starts ? `starts ${on(b.from)}` : ends ? `ends ${on(b.to)}` : 'all week', spaceId: b.spaceId });
  }
  for (const t of d.terms) {
    if (t.deletedAt || (filter && t.spaceId !== filter) || t.start > end || t.end < start) continue;
    const last = t.end < end ? t.end : end, w = weekOf(t, last)!;
    rows.push({ key: `w|${t.id}`, kind: 'term', title: t.name, note: t.finals && last >= t.finals ? 'finals' : `week ${w.n} of ${w.of}`, spaceId: t.spaceId });
  }
  return rows;
}
