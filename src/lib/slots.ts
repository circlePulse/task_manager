// Finding time on a day, and sharing a multi-day task's time out over its days
// (spec/RULES.md §13): what "Block time today", "Block each day left" and a multi-day bar dragged
// onto the calendar use.
import type { Range } from '../data/types';
import { toMinutes } from './dates';

/**
 * Where `len` minutes fit between `from` and `to` (minutes of the day) without touching `busy`, on a
 * quarter hour. With `want`: there if it's free, else the nearest free time (the later of two as
 * near). Without: the first time wholly inside focus hours, else the first free one.
 */
export function freeSlot({ len, busy, focus = [], from, to, want }: { len: number; busy: [number, number][]; focus?: Range[]; from: number; to: number; want?: number }): number | undefined {
  const free: number[] = [];
  for (let s = Math.ceil(from / 15) * 15; s + len <= to; s += 15) if (!busy.some(([a, b]) => a < s + len && b > s)) free.push(s);
  if (want !== undefined) return free.reduce<number | undefined>((best, s) => (best === undefined || Math.abs(s - want) <= Math.abs(best - want) ? s : best), undefined);
  return free.find((s) => focus.some((r) => toMinutes(r.start) <= s && s + len <= toMinutes(r.end))) ?? free[0];
}

/** What's left of an estimate, in minutes: less the time put in (tracked, or in ticked blocks, whichever is more) and the time already planned. */
export const workLeft = (estimate: number, done: { tracked: number; ticked: number }, planned: number) => Math.max(0, estimate - Math.max(done.tracked, done.ticked) - planned);

/** A multi-day task's time on `day`: what's left shared equally with the other days still without time. */
export const dayShare = (left: number, openDays: string[], day: string) => Math.ceil(left / new Set([...openDays, day]).size);
