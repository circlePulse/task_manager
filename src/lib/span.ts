// Multi-day tasks: a do day can be a range (doDate through doEnd).
import { addDays, daysBetween } from './dates';
import { doneDaysOf, hasDayMarks, isCyclic } from './occur';
import type { Task } from '../data/types';

interface Spanned { doDate?: string; doEnd?: string; daysDone?: string[] }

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

/**
 * Move a task's days to start on `doDate`, keeping a range the same length. Given `today` (an
 * open task's): a range already under way, moved to today or later, keeps the days gone by and
 * moves only the rest: its end goes by as many days as the move ("push the rest back a day").
 */
export function moveSpan(t: Spanned, doDate: string | undefined, today?: string): { doDate?: string; doEnd?: string } {
  if (!doDate || !isMultiDay(t)) return { doDate, doEnd: undefined };
  if (today && startedSpan(t, today) && doDate >= today) return { doDate: t.doDate, doEnd: addDays(t.doEnd!, daysBetween(today, doDate)) };
  return { doDate, doEnd: addDays(doDate, daysBetween(t.doDate!, t.doEnd!)) };
}

/** A range under way: its first day gone by, its last still to come. */
export const startedSpan = (t: Spanned, today: string) => isMultiDay(t) && t.doDate! < today && t.doEnd! >= today;

/** Each day of a multi-day task, first to last. */
export function spanDays(t: Spanned): string[] {
  if (!isMultiDay(t)) return t.doDate ? [t.doDate] : [];
  return Array.from({ length: daysBetween(t.doDate!, t.doEnd!) + 1 }, (_, i) => addDays(t.doDate!, i));
}

/** A multi-day task marked done for this day (it stays open for its other days). */
/** Done for that day: a repeating or multi-day task (lib/occur.ts keeps the days). */
export const doneOnDay = (t: Spanned, day: string) => (isCyclic(t as Task) || hasDayMarks(t as Task)) && doneDaysOf(t as Task).has(day);

/** Days of the range before today that weren't marked done. */
export const missedDays = (t: Spanned, today: string) => (isMultiDay(t) ? spanDays(t).filter((d) => d < today && !doneDaysOf(t as Task).has(d)) : []);

/** How a multi-day task is going: days marked done and days missed so far, of how many. */
export function spanProgress(t: Spanned, today: string): { done: number; missed: number; of: number } {
  const days = spanDays(t);
  return { done: days.filter((d) => doneDaysOf(t as Task).has(d)).length, missed: missedDays(t, today).length, of: days.length };
}
