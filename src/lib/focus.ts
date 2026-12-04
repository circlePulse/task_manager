// Focus hours: a weekly template of ranges. Never an event (spec §3.6).
import type { FocusOverride, FocusTemplate, Range, Weekday } from '../data/types';
import { fmtTimeFull, fromMinutes, toMinutes } from './dates';

export const SLOT = 30; // minutes per cell in the editor

/** Merge overlapping or touching ranges and sort them. */
export function normalize(ranges: Range[]): Range[] {
  const xs = ranges
    .map((r) => [toMinutes(r.start), toMinutes(r.end)] as const)
    .filter(([a, b]) => b > a)
    .sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  for (const [a, b] of xs) {
    const last = out[out.length - 1];
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out.map(([a, b]) => ({ start: fromMinutes(a), end: fromMinutes(b) }));
}

/** Cells (slot indexes from midnight) to ranges. */
export function cellsToRanges(cells: Set<number>): Range[] {
  const sorted = [...cells].sort((a, b) => a - b);
  const out: Range[] = [];
  let s = -1, prev = -2;
  for (const c of sorted) {
    if (c !== prev + 1) {
      if (s >= 0) out.push({ start: fromMinutes(s * SLOT), end: fromMinutes((prev + 1) * SLOT) });
      s = c;
    }
    prev = c;
  }
  if (s >= 0) out.push({ start: fromMinutes(s * SLOT), end: fromMinutes((prev + 1) * SLOT) });
  return out;
}

export function rangesToCells(ranges: Range[]): Set<number> {
  const set = new Set<number>();
  for (const r of ranges) {
    for (let m = toMinutes(r.start); m < toMinutes(r.end); m += SLOT) set.add(Math.floor(m / SLOT));
  }
  return set;
}

const NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function dayOrder(weekStart: 0 | 1): Weekday[] {
  return (weekStart === 1 ? [1, 2, 3, 4, 5, 6, 0] : [0, 1, 2, 3, 4, 5, 6]) as Weekday[];
}

const fmtR = (r: Range) => `${fmtTimeFull(r.start)}–${fmtTimeFull(r.end)}`;

/** Group days with identical text, keeping week order. */
function groupDays(tpl: FocusTemplate['ranges'], weekStart: 0 | 1, text: (rs: Range[]) => string | null) {
  const groups: { days: Weekday[]; text: string }[] = [];
  for (const d of dayOrder(weekStart)) {
    const t = text(normalize(tpl[d] ?? []));
    if (!t) continue;
    const g = groups.find((x) => x.text === t);
    if (g) g.days.push(d);
    else groups.push({ days: [d], text: t });
  }
  return groups.map((g) => ({ label: g.days.map((d) => NAMES[d]).join(', '), text: g.text }));
}

export function exactLines(tpl: FocusTemplate['ranges'], weekStart: 0 | 1) {
  return groupDays(tpl, weekStart, (rs) => (rs.length ? rs.map(fmtR).join(', ') : null));
}

/** Screen Time Downtime takes one window per day: earliest start to latest end. */
export function downtimeLines(tpl: FocusTemplate['ranges'], weekStart: 0 | 1) {
  return groupDays(tpl, weekStart, (rs) => (rs.length ? fmtR({ start: rs[0].start, end: rs[rs.length - 1].end }) : null));
}

export function weeklyMinutes(tpl: FocusTemplate['ranges']): number {
  let total = 0;
  for (const d of [0, 1, 2, 3, 4, 5, 6] as Weekday[]) {
    for (const r of normalize(tpl[d] ?? [])) total += toMinutes(r.end) - toMinutes(r.start);
  }
  return total;
}

export function copyText(tpl: FocusTemplate['ranges'], weekStart: 0 | 1): string {
  const ex = exactLines(tpl, weekStart).map((l) => `${l.label}: ${l.text}`);
  const dt = downtimeLines(tpl, weekStart).map((l) => `${l.label}: ${l.text}`);
  return ['Focus hours', ...ex, '', 'As one downtime window per day', ...dt].join('\n');
}

/** Short pill text: "2:00–4:30 · 7:30–9:00". */
export function pillText(ranges: Range[]): string {
  const short = (x: string) => {
    const [h, m] = x.split(':').map(Number);
    return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')}`;
  };
  return normalize(ranges).map((r) => `${short(r.start)}–${short(r.end)}`).join(' · ');
}

/** The next change (start or end of a focus range) after `nowMin` on that day. */
export function nextChange(ranges: Range[], nowMin: number): { kind: 'start' | 'end'; at: string } | null {
  for (const r of normalize(ranges)) {
    const a = toMinutes(r.start), b = toMinutes(r.end);
    if (nowMin < a) return { kind: 'start', at: r.start };
    if (nowMin < b) return { kind: 'end', at: r.end };
  }
  return null;
}

/** The override that applies on a date: the one starting latest, then the shortest. */
export function overrideOn(date: string, overrides: FocusOverride[]): FocusOverride | undefined {
  let best: FocusOverride | undefined;
  for (const o of overrides) {
    if (o.deletedAt || date < o.from || date > o.to) continue;
    if (!best || o.from > best.from || (o.from === best.from && o.to < best.to)) best = o;
  }
  return best;
}

/** Focus ranges on a specific date: a date override if one covers it, else the weekly hours. */
export function focusOn(date: string, template: FocusTemplate['ranges'], overrides: FocusOverride[]): Range[] {
  const wd = new Date(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10)).getDay() as Weekday;
  const o = overrideOn(date, overrides);
  return normalize((o ? o.ranges : template)[wd] ?? []);
}

/**
 * Minutes of focus hours still free: inside the focus ranges, after `fromMin` (now, on today),
 * and not taken by anything in `busy` ([start, end] minutes: events and time blocks).
 */
export function freeFocusMinutes(ranges: Range[], busy: [number, number][], fromMin = 0): number {
  let free = 0;
  const taken = [...busy].sort((a, b) => a[0] - b[0]);
  for (const r of normalize(ranges)) {
    let a = Math.max(toMinutes(r.start), fromMin);
    const b = toMinutes(r.end);
    for (const [s, e] of taken) {
      if (e <= a || s >= b) continue;
      if (s > a) free += s - a;
      a = Math.max(a, e);
      if (a >= b) break;
    }
    if (a < b) free += b - a;
  }
  return free;
}
