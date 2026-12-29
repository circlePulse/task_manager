// How My week and terms fit together (spec/SCHEDULE.md §7): which terms are running or next, what
// a term's typical week holds, and on which dates "every week" focus hours give way to a term's
// own or to specific dates. Pure: no store, no clock.
import type { CalEvent, FocusOverride, Term, Weekday } from '../data/types';
import { WEEKDAY_SHORT, addDays, daysBetween, fmtMonthDay, minutesOf, weekday } from './dates';
import { overrideOn } from './focus';
import { ruleUntil, ruleWeekdays } from './recur';
import { rangesFor, termState } from './terms';

type T = Pick<Term, 'name' | 'start' | 'end'>;
type O = Pick<FocusOverride, 'label' | 'from' | 'to'>;

/** Focus hours made for a term: on exactly its dates, or named after it and touching them. */
export const isHoursOf = (o: O, t: T): boolean =>
  (o.from === t.start && o.to === t.end) || (o.label === t.name && o.from <= t.end && o.to >= t.start);

/** A term's own focus hours, if it has any (the ones on exactly its dates first). */
export function hoursOfTerm(t: T, overrides: FocusOverride[]): FocusOverride | undefined {
  const mine = overrides.filter((o) => !o.deletedAt && isHoursOf(o, t));
  return mine.find((o) => o.label === t.name && o.from === t.start && o.to === t.end)
    ?? mine.find((o) => o.from === t.start && o.to === t.end) ?? mine[0];
}

/** The term these focus hours were made for: the one with their name and dates, else the closest. */
export function termOfHours(o: O, terms: Term[]): Term | undefined {
  const mine = terms.filter((t) => !t.deletedAt && isHoursOf(o, t));
  return mine.find((t) => t.name === o.label && t.start === o.from) ?? mine.find((t) => t.name === o.label) ?? mine[0];
}

/** One space's place in its terms: the one running, the next one, or neither (undefined: no terms). */
export interface TermPlace { spaceId: string; running?: Term; next?: Term; last?: Term }
export function termPlaces(terms: Term[], today: string): TermPlace[] {
  const by = new Map<string, Term[]>();
  for (const t of terms) if (!t.deletedAt) by.set(t.spaceId, [...(by.get(t.spaceId) ?? []), t]);
  return [...by].map(([spaceId, list]) => {
    list.sort((a, b) => a.start.localeCompare(b.start));
    return {
      spaceId,
      running: list.find((t) => termState(t, today) === 'now'),
      next: list.find((t) => termState(t, today) === 'next'),
      last: [...list].reverse().find((t) => termState(t, today) === 'past'),
    };
  });
}

/** What repeats, on one weekday of a stretch of dates. */
export interface WeekItem {
  ev: CalEvent; day: Weekday; start: number; end: number;
  /** It only starts, or has already stopped, partway through the stretch (more than a week in). */
  from?: string; until?: string;
}

/**
 * The typical week of a stretch of dates: every weekly and daily event that runs in it, on its
 * weekdays. One that covers only part of it says from when, or until when. A class counts only
 * while one of its terms runs, so a year-long class isn't on the week during a break.
 */
export function typicalWeek(events: CalEvent[], from: string, to: string): WeekItem[] {
  const out: WeekItem[] = [];
  for (const ev of events) {
    if (!ev.rrule || ev.deletedAt) continue;
    const first = ev.start.slice(0, 10), last = ruleUntil(ev.rrule) ?? '9999-12-31';
    const runs = (ev.within ?? [{ from: first, to: last }])
      .map((r) => ({ from: [r.from, first, from].sort()[2], to: [r.to, last, to].sort()[0] }))
      .filter((r) => r.from <= r.to);
    if (!runs.length) continue;
    const a = runs.map((r) => r.from).sort()[0], b = runs.map((r) => r.to).sort()[runs.length - 1];
    const own = ruleWeekdays(ev.rrule);
    const days = /FREQ=DAILY/.test(ev.rrule) ? [0, 1, 2, 3, 4, 5, 6] : /FREQ=WEEKLY/.test(ev.rrule) && !own.length ? [weekday(first)] : own;
    for (const d of days) {
      out.push({
        ev, day: d as Weekday, start: minutesOf(ev.start), end: minutesOf(ev.end),
        ...(daysBetween(from, a) > 6 ? { from: a } : {}), ...(daysBetween(b, to) > 6 ? { until: b } : {}),
      });
    }
  }
  // What's on from the start first, so side by side a class sits before the one that follows it.
  return out.sort((x, y) => (x.from ?? '').localeCompare(y.from ?? ''));
}

/** Side by side where they overlap: each item's column, and how many columns its group has. */
export function sideBySide<X extends { day: number; start: number; end: number }>(items: X[]): Map<X, { col: number; cols: number }> {
  const out = new Map<X, { col: number; cols: number }>();
  for (let d = 0; d < 7; d++) {
    let group: X[] = [], ends: number[] = [], stop = -1;
    const close = () => { for (const x of group) out.get(x)!.cols = ends.length; group = []; ends = []; };
    for (const x of items.filter((i) => i.day === d).sort((p, q) => p.start - q.start || q.end - p.end)) {
      if (x.start >= stop) { close(); stop = -1; }
      let col = ends.findIndex((e) => e <= x.start);
      if (col < 0) { col = ends.length; ends.push(x.end); } else ends[col] = x.end;
      out.set(x, { col, cols: 1 });
      group.push(x);
      stop = Math.max(stop, x.end);
    }
    close();
  }
  return out;
}

export interface Stretch { from: string; to: string; hours?: FocusOverride }

/**
 * Whose focus hours apply between two dates, in order: a stretch with `hours` has its own (a term's
 * or specific dates'), one without uses every week's. Days are only looked at where that can change.
 */
export function hoursBetween(from: string, to: string, overrides: FocusOverride[]): Stretch[] {
  if (to < from) return [];
  const cuts = new Set([from]);
  for (const o of overrides) {
    if (o.deletedAt) continue;
    for (const d of [o.from, addDays(o.to, 1)]) if (d > from && d <= to) cuts.add(d);
  }
  const days = [...cuts].sort(), out: Stretch[] = [];
  days.forEach((d, i) => {
    const hours = overrideOn(d, overrides), end = i + 1 < days.length ? addDays(days[i + 1], -1) : to;
    const last = out[out.length - 1];
    if (last && last.hours?.id === hours?.id) last.to = end; else out.push({ from: d, to: end, ...(hours ? { hours } : {}) });
  });
  return out;
}

/** "Mon, Jan 4". */
export const fmtDay = (d: string) => `${WEEKDAY_SHORT[weekday(d)]}, ${fmtMonthDay(d)}`;
const list = (xs: string[]) => (xs.length < 3 ? xs.join(' and ') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

/**
 * When a class or routine runs, against the terms, in a sentence: only in its terms, through
 * breaks too, or from or until a date (named after the term that starts or ends on it). Nothing
 * where there are no terms to speak of. `mine`: the terms a class is in.
 */
export function runsText(ev: CalEvent, mine: Term[], all: Term[], today: string): string | undefined {
  const terms = all.filter((t) => !t.deletedAt);
  if (!ev.rrule || !terms.length) return undefined;
  if (mine.length) {
    const s = [...mine].sort((a, b) => a.start.localeCompare(b.start));
    if (s.length === 1) return `Meets only in ${s[0].name} (${fmtMonthDay(s[0].start)} – ${fmtMonthDay(s[0].end)}), not in breaks.`;
    return `Meets in ${list(s.map((t) => t.name))}${rangesFor(s).length > 1 ? ', not in the breaks between them' : ''}.`;
  }
  const first = ev.start.slice(0, 10), last = ruleUntil(ev.rrule);
  const near = (hit: (t: Term) => boolean) => { const f = terms.filter(hit); return f.find((t) => t.spaceId === ev.spaceId) ?? f[0]; };
  const bits: string[] = [];
  if (first > today) { const t = near((x) => x.start === first); bits.push(`from ${fmtMonthDay(first)}${t ? `, when ${t.name} starts` : ''}`); }
  if (last) { const t = near((x) => x.end === last); bits.push(`until ${fmtMonthDay(last)}${t ? `, when ${t.name} ends` : ''}`); }
  // A class outside any term, in a space that has them, is probably a slip: say what it does.
  if (ev.courseId) return terms.some((t) => t.spaceId === ev.spaceId) ? `Not in a term, so it meets in breaks too${bits.length ? ` (${bits.join('; ')})` : ''}.` : undefined;
  return `Runs in terms and breaks alike${bits.length ? `, ${bits.join(', and ')}` : ''}.`;
}
