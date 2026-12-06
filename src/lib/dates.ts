// Local-date helpers. Never use toISOString() for "today": it is UTC.
// Date-only strings (YYYY-MM-DD) are always parsed as local dates.

const pad = (n: number) => String(n).padStart(2, '0');

export function ymd(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Local ISO datetime without zone: YYYY-MM-DDTHH:MM */
export function localDT(d: Date): string {
  return `${ymd(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Local ISO datetime with seconds: YYYY-MM-DDTHH:MM:SS */
export function localDTs(d: Date): string {
  return `${localDT(d)}:${pad(d.getSeconds())}`;
}

export function hm(d: Date): string {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Parse YYYY-MM-DD or YYYY-MM-DDTHH:MM[:SS] as local time. */
export function parseLocal(s: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(s);
  if (!m) return new Date(s);
  const [, y, mo, d, h, mi, se] = m;
  return new Date(+y, +mo - 1, +d, h ? +h : 0, mi ? +mi : 0, se ? +se : 0);
}

export function hasTime(s: string | undefined): boolean {
  return !!s && s.includes('T');
}

export function today(now = new Date()): string {
  return ymd(now);
}

export function addDays(dateStr: string, n: number): string {
  const d = parseLocal(dateStr);
  d.setDate(d.getDate() + n);
  return ymd(d);
}

/** Whole local days from a to b (b - a). */
export function daysBetween(a: string, b: string): number {
  const da = parseLocal(a.slice(0, 10));
  const db = parseLocal(b.slice(0, 10));
  return Math.round((db.getTime() - da.getTime()) / 86400000);
}

export function weekday(dateStr: string): number {
  return parseLocal(dateStr).getDay();
}

export function startOfWeek(dateStr: string, weekStart: 0 | 1): string {
  const wd = weekday(dateStr);
  const diff = (wd - weekStart + 7) % 7;
  return addDays(dateStr, -diff);
}

export function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + (m || 0);
}

export function fromMinutes(min: number): string {
  return `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
}

/** Minutes since local midnight for a local datetime string. */
export function minutesOf(dt: string): number {
  return toMinutes(dt.slice(11, 16));
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const dayName = (dateStr: string) => DAYS[weekday(dateStr)];
export const dayNameLong = (dateStr: string) => DAYS_LONG[weekday(dateStr)];
export const WEEKDAY_SHORT = DAYS;

export function fmtMonthDay(dateStr: string): string {
  const d = parseLocal(dateStr);
  return `${MONTHS[d.getMonth()]} ${d.getDate()}`;
}

export function fmtLongDate(dateStr: string): string {
  return `${dayNameLong(dateStr)}, ${fmtMonthDay(dateStr)}`;
}

/** "3 PM", "3:30 PM" */
export function fmtTime(hhmm: string, withSuffix = true): string {
  const [h, m] = hhmm.split(':').map(Number);
  const h12 = ((h + 11) % 12) + 1;
  const suf = h < 12 ? 'AM' : 'PM';
  const base = m ? `${h12}:${pad(m)}` : `${h12}`;
  return withSuffix ? `${base} ${suf}` : base;
}

/** "3:00 PM" always with minutes, for Screen Time text. */
export function fmtTimeFull(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  const h12 = ((h + 11) % 12) + 1;
  return `${h12}:${pad(m)} ${h < 12 ? 'AM' : 'PM'}`;
}

/** "2:00–3:30 PM" (suffix once when both share AM/PM). */
export function fmtRange(a: string, b: string): string {
  const sameHalf = toMinutes(a) < 720 === toMinutes(b) < 720;
  const full = (x: string) => {
    const [h, m] = x.split(':').map(Number);
    return `${((h + 11) % 12) + 1}:${pad(m)}`;
  };
  if (sameHalf) return `${full(a)}–${full(b)} ${toMinutes(b) < 720 ? 'AM' : 'PM'}`;
  return `${fmtTimeFull(a)}–${fmtTimeFull(b)}`;
}

export function fmtDuration(ms: number): string {
  const min = Math.round(ms / 60000);
  if (min < 60) return `${min}m`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${h}h ${pad(m)}m`;
}

export function fmtClock(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(s / 60);
  return `${m}:${pad(s % 60)}`;
}

/**
 * The due chip text: "Due Tue", "Due Wed · 5 days", "Due today", "Overdue 2 days".
 * Within a week: weekday only; beyond 4 days the count is added, matching the mockups.
 */
export function dueLabel(dueAt: string, todayStr: string): string {
  const d = daysBetween(todayStr, dueAt);
  const t = hasTime(dueAt) ? ` ${fmtTime(dueAt.slice(11, 16))}` : '';
  if (d < 0) return d === -1 ? 'Overdue 1 day' : `Overdue ${-d} days`;
  if (d === 0) return `Due today${t}`;
  if (d === 1) return `Due tomorrow${t}`;
  if (d < 7) return `Due ${dayName(dueAt)}${d >= 5 ? ` · ${d} days` : ''}`;
  return `Due ${fmtMonthDay(dueAt)} · ${d} days`;
}

/** Short label for a do day relative to today: "Today", "Tomorrow", "Sun", "Jan 24". */
export function doLabel(doDate: string, todayStr: string): string {
  const d = daysBetween(todayStr, doDate);
  if (d === 0) return 'Today';
  if (d === 1) return 'Tomorrow';
  if (d > 1 && d < 7) return dayName(doDate);
  return fmtMonthDay(doDate);
}

/** A length in minutes, short: "45m", "2h", "1h 30m". */
export function fmtMinutes(m: number): string {
  const h = Math.floor(m / 60), r = m % 60;
  return h ? `${h}h${r ? ` ${r}m` : ''}` : `${r}m`;
}

/** A week earlier or later (n = -1 or 1): the same weekday, or today when that week has it. */
export function stepWeek(date: string, n: number, today: string, weekStart: 0 | 1): string {
  const d = addDays(date, 7 * n);
  return startOfWeek(d, weekStart) === startOfWeek(today, weekStart) ? today : d;
}

/** The heading of a day's list of tasks still to do: Today, Tomorrow, a weekday in the week ahead,
 *  else the date. A past day's is "Not done". */
export function dayListTitle(day: string, today: string): string {
  if (day === today) return 'Today';
  if (day < today) return 'Not done';
  if (day === addDays(today, 1)) return 'Tomorrow';
  const n = daysBetween(today, day);
  return n < 7 ? ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][parseLocal(day).getDay()] : fmtLongDate(day);
}
