// Reading a day or a meeting time typed in a few words: "fri", "dec 12", "next mon" (a day),
// "mon wed 10am-11:20", "every fri 12:30pm-1:30pm", "dec 12 3-5pm" (a time on days or a date).
import { fromMinutes, toMinutes } from './dates';
import { readDate, readTime } from './parse';

const WEEKDAYS: Record<string, number> = {
  sun: 0, sunday: 0, mon: 1, monday: 1, tue: 2, tues: 2, tuesday: 2, wed: 3, weds: 3, wednesday: 3,
  thu: 4, thur: 4, thurs: 4, thursday: 4, fri: 5, friday: 5, sat: 6, saturday: 6,
};

const words = (text: string) => text.toLowerCase()
  .replace(/([0-9apm])\s*[-–]\s*(\d)/g, '$1 - $2')
  .split(/[\s,]+/).flatMap((w) => (/^\d+\/\d+$/.test(w) ? [w] : w.split('/'))).filter(Boolean);

/** A single day: "today", "tomorrow", "fri", "next mon", "dec 12", "3/14". */
export function readDay(text: string, today: string): string | undefined {
  const t = words(text);
  if (!t.length) return undefined;
  const d = readDate(t, 0, today);
  return d && d.used === t.length ? d.date : undefined;
}

export interface When {
  /** Weekdays (0 = Sunday) for something weekly. */
  days: number[];
  /** A single date, for a one-off. */
  date?: string;
  /** "every …", or several weekdays: it repeats each week. One weekday alone ("fri 7pm") also
   *  gets `date`, its next day, for a one-off; classes use `days` either way. */
  weekly: boolean;
  start: string; // HH:MM
  end: string;
}

/** A bare hour or a time: "10", "10am", "11:20", "1:30pm". */
function timeAt(t: string[], i: number): { time: string; used: number; half?: boolean } | null {
  const tm = readTime(t, i);
  if (tm) return { ...tm, half: /[ap]m?$/.test(t[i + tm.used - 1]) };
  const n = /^(\d{1,2})$/.exec(t[i] ?? '');
  if (n && +n[1] >= 1 && +n[1] <= 23) return { time: fromMinutes(+n[1] * 60), used: 1 };
  return null;
}

/** Days and a time range; null unless both a day and a start time are there. */
export function readWhen(text: string, today: string): When | null {
  const t = words(text).filter((w) => !['on', 'at', 'from'].includes(w));
  const days: number[] = [];
  let date: string | undefined;
  let weekly = false;
  let i = 0;
  for (; i < t.length; i++) {
    if (t[i] === 'every') { weekly = true; continue; }
    if (t[i] === 'and' || t[i] === '&') continue;
    if (t[i] in WEEKDAYS && !(t[i - 1] === 'next')) { if (!days.includes(WEEKDAYS[t[i]])) days.push(WEEKDAYS[t[i]]); continue; }
    if (!days.length && !date) {
      const d = readDate(t, i, today);
      if (d) { date = d.date; i += d.used - 1; continue; }
    }
    break;
  }
  const a = timeAt(t, i);
  if (!a || (!days.length && !date)) return null;
  let start = toMinutes(a.time);
  i += a.used;
  let end: number | undefined;
  if (['-', '–', 'to', 'until', 'till'].includes(t[i])) {
    const b = timeAt(t, i + 1);
    if (!b) return null;
    end = toMinutes(b.time);
    i += 1 + b.used;
    // "10-11am", "3-5pm": the start takes the end's half of the day.
    if (!a.half && b.half && end >= 720 && start < 720 && start + 720 < end) start += 720;
    // "12:30pm-1:30": an end before the start is in the afternoon.
    if (end <= start && end + 720 > start) end += 720;
  } else if (!a.half && start < 7 * 60) start += 720; // a bare "3" means 3 PM
  if (i < t.length) return null;
  end ??= start + 60;
  if (end <= start || end > 24 * 60) return null;
  if (!date && days.length === 1) date = readDate([Object.keys(WEEKDAYS).find((k) => WEEKDAYS[k] === days[0])!], 0, today)?.date;
  return { days: days.sort(), date, weekly: weekly || days.length > 1, start: fromMinutes(start), end: fromMinutes(Math.min(end, 24 * 60 - 1)) };
}
