// Multi-day tasks: a do day can be a range (doDate through doEnd).
import { addDays, daysBetween } from './dates';

interface Spanned { doDate?: string; doEnd?: string }

/** The last day you plan to work on it. */
export const lastDoDay = (t: Spanned) => (t.doDate && t.doEnd && t.doEnd > t.doDate ? t.doEnd : t.doDate);
export const isMultiDay = (t: Spanned) => !!t.doDate && !!t.doEnd && t.doEnd > t.doDate;

/** Is `day` one of the task's do days? */
export const onDoDay = (t: Spanned, day: string) => !!t.doDate && t.doDate <= day && day <= lastDoDay(t)!;

/** "Day 2 of 4" numbers, or undefined outside the range or for a one-day task. */
export function spanDay(t: Spanned, day: string): { n: number; of: number } | undefined {
  if (!isMultiDay(t) || !onDoDay(t, day)) return undefined;
  return { n: daysBetween(t.doDate!, day) + 1, of: daysBetween(t.doDate!, t.doEnd!) + 1 };
}

/** Change the first do day, keeping a range the same length. */
export function moveSpan(t: Spanned, doDate: string | undefined): { doDate?: string; doEnd?: string } {
  if (!doDate || !isMultiDay(t)) return { doDate, doEnd: undefined };
  return { doDate, doEnd: addDays(doDate, daysBetween(t.doDate!, t.doEnd!)) };
}
