// Repeating tasks. A repeating task is one task that comes back: completing it logs the day and
// moves it to its next date. The schedule is either fixed to the calendar (an rrule in
// `recurrence`: every N days, chosen weekdays every N weeks, monthly) or counted from when it's
// done (`repeatAfter` days).
import { addDays, weekday } from './dates';
import { nextDate } from './recur';

export interface Repeating { doDate?: string; recurrence?: string; repeatAfter?: number }

export const isRepeating = (t: Repeating) => !!t.recurrence || !!t.repeatAfter;

const CODES = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** The parts of a fixed schedule, for the editor. */
export interface RuleParts { freq: 'DAILY' | 'WEEKLY' | 'MONTHLY'; interval: number; days: number[]; monthDay?: number }

export function ruleParts(rule?: string): RuleParts | undefined {
  if (!rule) return undefined;
  const get = (k: string) => new RegExp(`${k}=([^;]+)`).exec(rule)?.[1];
  const freq = get('FREQ') as RuleParts['freq'] | undefined;
  if (freq !== 'DAILY' && freq !== 'WEEKLY' && freq !== 'MONTHLY') return undefined;
  const days = (get('BYDAY') ?? '').split(',').filter(Boolean).map((c) => CODES.indexOf(c.slice(-2))).filter((d) => d >= 0).sort();
  return { freq, interval: Math.max(1, +(get('INTERVAL') ?? 1)), days, monthDay: get('BYMONTHDAY') ? +get('BYMONTHDAY')! : undefined };
}

export function buildRule(p: RuleParts): string {
  const parts = [`FREQ=${p.freq}`];
  if (p.interval > 1) parts.push(`INTERVAL=${p.interval}`);
  if (p.freq === 'WEEKLY' && p.days.length) parts.push(`BYDAY=${[...p.days].sort().map((d) => CODES[d]).join(',')}`);
  if (p.freq === 'MONTHLY' && p.monthDay) parts.push(`BYMONTHDAY=${p.monthDay}`);
  return parts.join(';');
}

const ordinal = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`;

/** "Every day", "Every 3 days", "Every Mon, Wed, Fri", "Every 2 weeks on Tue", "Monthly on the 15th", "3 days after done". */
export function describeRepeat(t: Repeating): string {
  if (t.repeatAfter) return t.repeatAfter === 1 ? 'The day after it’s done' : `${t.repeatAfter} days after it’s done`;
  const p = ruleParts(t.recurrence);
  if (!p) return t.recurrence ? 'Repeats' : '';
  if (p.freq === 'DAILY') return p.interval === 1 ? 'Every day' : `Every ${p.interval} days`;
  if (p.freq === 'MONTHLY') return `${p.interval === 1 ? 'Monthly' : `Every ${p.interval} months`}${p.monthDay ? ` on the ${ordinal(p.monthDay)}` : ''}`;
  const days = p.days.length ? p.days : t.doDate ? [weekday(t.doDate)] : [];
  const weekdays = days.length === 5 && !days.includes(0) && !days.includes(6);
  const list = weekdays ? 'weekday' : days.length === 1 ? LONG[days[0]] : days.map((d) => SHORT[d]).join(', ');
  return p.interval === 1 ? `Every ${list}` : `Every ${p.interval} weeks on ${list}`;
}

/** Short form for a task card: "every 3 days", "Mon, Wed, Fri", "3 days after done". */
export function shortRepeat(t: Repeating): string {
  const d = describeRepeat(t);
  return d.replace(/^Every (Mon|Tue|Wed|Thu|Fri|Sat|Sun)/, '$1').replace(/^Every /, 'every ').replace(/ after it’s done$/, ' after done').replace(/^The day after/, '1 day after');
}

/**
 * The next date after doing it on `doneOn`. Fixed schedules give the next date on the
 * calendar after both the do day and the day it was done (a late workout doesn't make the
 * next one early). "After done" counts from the day it was done.
 */
export function nextOccurrence(t: Repeating, doneOn: string): string | undefined {
  if (t.repeatAfter) return addDays(doneOn, t.repeatAfter);
  if (!t.recurrence) return undefined;
  const anchor = t.doDate ?? doneOn;
  const after = t.doDate && t.doDate > doneOn ? t.doDate : doneOn;
  return nextDate(t.recurrence, anchor, after);
}

/** The first do day for a new schedule, on or after `from`. */
export function firstOccurrence(rule: string | undefined, repeatAfter: number | undefined, from: string): string {
  if (repeatAfter || !rule) return from;
  const p = ruleParts(rule);
  if (p?.freq === 'WEEKLY' && p.days.length && !p.days.includes(weekday(from))) return nextDate(rule, from, from) ?? from;
  if (p?.freq === 'MONTHLY' && p.monthDay && +from.slice(8) !== p.monthDay) return nextDate(rule, from, from) ?? from;
  return from;
}

/** Quick add: read "every …" at tokens[i]. Returns the rule and how many tokens it used. */
export function readRepeat(tokens: string[], i: number): { rule: string; used: number } | null {
  const t = (k: number) => tokens[i + k]?.toLowerCase().replace(/[,.]$/, '');
  const DAYS: Record<string, number> = { sun: 0, sunday: 0, mon: 1, monday: 1, tue: 2, tues: 2, tuesday: 2, wed: 3, weds: 3, wednesday: 3, thu: 4, thur: 4, thurs: 4, thursday: 4, fri: 5, friday: 5, sat: 6, saturday: 6 };
  // Only "every …": words like "weekly" stay in titles ("Weekly review").
  if (t(0) !== 'every') return null;
  const w1 = t(1);
  if (!w1) return null;
  if (w1 === 'day') return { rule: 'FREQ=DAILY', used: 2 };
  if (w1 === 'week') return { rule: 'FREQ=WEEKLY', used: 2 };
  if (w1 === 'month') return { rule: 'FREQ=MONTHLY', used: 2 };
  if (w1 === 'weekday' || w1 === 'weekdays') return { rule: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', used: 2 };
  const n = /^\d+$/.test(w1) ? +w1 : w1 === 'other' ? 2 : NaN;
  if (n >= 1 && n <= 365) {
    const unit = t(2);
    if (unit === 'days' || unit === 'day') return { rule: n === 1 ? 'FREQ=DAILY' : `FREQ=DAILY;INTERVAL=${n}`, used: 3 };
    if (unit === 'weeks' || unit === 'week') return { rule: n === 1 ? 'FREQ=WEEKLY' : `FREQ=WEEKLY;INTERVAL=${n}`, used: 3 };
    if (unit === 'months' || unit === 'month') return { rule: n === 1 ? 'FREQ=MONTHLY' : `FREQ=MONTHLY;INTERVAL=${n}`, used: 3 };
    return null;
  }
  // every mon wed fri / every mon, thu / every tue and thu
  const days: number[] = [];
  let k = 1;
  for (; ; k++) {
    const w = t(k);
    if (w === undefined) break;
    if (w === 'and' || w === '&') continue;
    const parts = w.split(/[,/]/).filter(Boolean);
    if (!parts.length || !parts.every((x) => x in DAYS)) break;
    for (const x of parts) if (!days.includes(DAYS[x])) days.push(DAYS[x]);
  }
  while (k > 1 && (t(k - 1) === 'and' || t(k - 1) === '&')) k--;
  if (!days.length) return null;
  return { rule: `FREQ=WEEKLY;BYDAY=${days.sort().map((d) => CODES[d]).join(',')}`, used: k };
}

/** A weekly or monthly rule without its day: fill it from the do day ("weekly" → every Tuesday). */
export function anchorRule(rule: string, doDate: string): string {
  const p = ruleParts(rule);
  if (!p) return rule;
  if (p.freq === 'WEEKLY' && !p.days.length) return buildRule({ ...p, days: [weekday(doDate)] });
  if (p.freq === 'MONTHLY' && !p.monthDay) return buildRule({ ...p, monthDay: +doDate.slice(8) });
  return rule;
}
