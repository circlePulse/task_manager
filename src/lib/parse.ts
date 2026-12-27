// One-line quick add. Grammar (spec §4):
//   due <date> [time]        due date
//   do <date> [time]         do day (a time also makes a block)
//   do <date> to <date>      several do days: "do mon-wed", "do fri through tue"
//   <date> <time>            do day plus a block, e.g. "fri 7:30pm", "3pm tomorrow", "fri at 7pm"
//   <time>                   today plus a block, e.g. "call the dentist 3:30pm" (with am or pm)
//   for 30m | for 1h | for 1.5h | for 1h30m | for 1h 30m | for 90 min   how long it takes
//                            (the estimate; also the block length with a time, where "for" may be left out)
//   every day | every 3 days | every mon wed fri | every 2 weeks | every month   repeats
//   <class alias>            class and its space ("ics33"); its full name works too ("ICS 33", "intermediate programming")
//   #space                   space
//   "anything in quotes"     title, as typed (no words in it are read as dates or classes)
//   everything else          title
import { addDays, fromMinutes, toMinutes, weekday, ymd } from './dates';
import { anchorRule, firstOccurrence, readRepeat } from './repeat';
import { fold } from './search';

export interface ParseCtx {
  today: string; // YYYY-MM-DD
  courses: { id: string; alias: string; spaceId: string; name: string }[];
  spaces: { id: string; name: string }[];
  defaultBlockMinutes: number;
}

export interface Parsed {
  title: string;
  courseId?: string;
  spaceId?: string;
  doDate?: string;
  doEnd?: string;
  dueAt?: string;
  /** A repeat schedule (rrule), from "every day", "every 3 days", "every mon wed fri". */
  recurrence?: string;
  /** Minutes it takes, from "for 2h" (also the block's length when a time is given). */
  estimate?: number;
  block?: { start: string; end: string };
  /** A repeating task's usual time (HH:MM), from "every day 4:30pm" (src/data/usual.ts). */
  usualAt?: string;
  /** A time was given with no day, so the day (doDate, block) is today. */
  assumedToday?: boolean;
  /** Starts with "@": an event (a routine if it repeats), not a task (spec/SCHEDULE.md decision 7). */
  event?: boolean;
}

const WEEKDAYS: Record<string, number> = {
  sun: 0, sunday: 0,
  mon: 1, monday: 1,
  tue: 2, tues: 2, tuesday: 2,
  wed: 3, weds: 3, wednesday: 3,
  thu: 4, thur: 4, thurs: 4, thursday: 4,
  fri: 5, friday: 5,
  sat: 6, saturday: 6,
};
const RANGE_WORDS = new Set(['to', 'through', 'thru', 'until', 'till', '-', '–']);
const MONTHS: Record<string, number> = {
  jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2, apr: 3, april: 3, may: 4,
  jun: 5, june: 5, jul: 6, july: 6, aug: 7, august: 7, sep: 8, sept: 8, september: 8,
  oct: 9, october: 9, nov: 10, november: 10, dec: 11, december: 11,
};

/** Try to read a date at tokens[i]. Returns the date and how many tokens it used. */
export function readDate(tokens: string[], i: number, today: string): { date: string; used: number } | null {
  const t = tokens[i]?.toLowerCase().replace(/[,.]$/, '');
  if (!t) return null;
  if (t === 'today' || t === 'tonight') return { date: today, used: 1 };
  if (t === 'tomorrow' || t === 'tmr' || t === 'tmrw' || t === 'tom') return { date: addDays(today, 1), used: 1 };
  if (t === 'next' && tokens[i + 1]) {
    const w = WEEKDAYS[tokens[i + 1].toLowerCase()];
    if (w !== undefined) {
      const diff = ((w - weekday(today) + 7) % 7) || 7;
      // "next mon": the first Monday strictly after today.
      return { date: addDays(today, diff), used: 2 };
    }
  }
  if (t in WEEKDAYS) {
    const diff = (WEEKDAYS[t] - weekday(today) + 7) % 7;
    return { date: addDays(today, diff), used: 1 };
  }
  if (t in MONTHS) {
    const n = tokens[i + 1]?.replace(/(st|nd|rd|th)?[,.]?$/i, '');
    if (n && /^\d{1,2}$/.test(n)) return { date: resolveMonthDay(MONTHS[t], +n, today), used: 2 };
    return null;
  }
  const md = /^(\d{1,2})\/(\d{1,2})$/.exec(t);
  if (md) return { date: resolveMonthDay(+md[1] - 1, +md[2], today), used: 1 };
  return null;
}

/** A month/day without a year: this year, or next year if it is well in the past. */
function resolveMonthDay(month: number, day: number, today: string): string {
  const y = +today.slice(0, 4);
  const cand = ymd(new Date(y, month, day));
  // More than 60 days ago means the user means next year.
  const ago = (new Date(+today.slice(0, 4), +today.slice(5, 7) - 1, +today.slice(8, 10)).getTime() - new Date(y, month, day).getTime()) / 86400000;
  return ago > 60 ? ymd(new Date(y + 1, month, day)) : cand;
}

/** Try to read a time ("7:30pm", "7pm", "19:30", "11:59 pm", "noon"). Returns HH:MM. */
export function readTime(tokens: string[], i: number): { time: string; used: number } | null {
  const t = tokens[i]?.toLowerCase().replace(/[,.]$/, '');
  if (!t) return null;
  if (t === 'noon') return { time: '12:00', used: 1 };
  if (t === 'midnight') return { time: '23:59', used: 1 };
  let m = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm|a|p)$/.exec(t);
  let used = 1;
  if (!m) {
    const next = tokens[i + 1]?.toLowerCase().replace(/[,.]$/, '');
    const m2 = /^(\d{1,2})(?::(\d{2}))?$/.exec(t);
    if (m2 && next && /^(am|pm|a|p)$/.test(next)) {
      m = [t, m2[1], m2[2], next] as unknown as RegExpExecArray;
      used = 2;
    }
  }
  if (m) {
    let h = +m[1];
    const min = m[2] ? +m[2] : 0;
    if (h < 1 || h > 12 || min > 59) return null;
    const pm = m[3].startsWith('p');
    if (h === 12) h = pm ? 12 : 0;
    else if (pm) h += 12;
    return { time: fromMinutes(h * 60 + min), used };
  }
  const m24 = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(t);
  if (m24) return { time: fromMinutes(+m24[1] * 60 + +m24[2]), used: 1 };
  return null;
}

/**
 * A time or a span of time: "7pm", "6:30-8:30pm", "6:30pm-8:30pm", "6:30 - 8:30pm", "6pm to 8pm".
 * A start without am/pm takes the end's ("6-8pm" is 6 to 8 PM). Returns HH:MM and minutes long.
 */
export function readTimeRange(tokens: string[], i: number): { time: string; minutes?: number; used: number } | null {
  const span = (a: string, b: string): { s: number; e: number } | null => {
    const end = readTime([b], 0);
    if (!end) return null;
    const suffix = /(am|pm|a|p)$/i.exec(b)?.[1] ?? '';
    const e = toMinutes(end.time);
    const bare = !/(am|pm|a|p)$/i.test(a);
    const withSuffix = bare && suffix ? readTime([a + suffix], 0) : null;
    const start = withSuffix && toMinutes(withSuffix.time) < e ? withSuffix : readTime([a], 0) ?? withSuffix;
    if (!start) return null;
    let s = toMinutes(start.time);
    // "11-1pm": the start is the morning before.
    if (s >= e && !/(am|pm|a|p)$/i.test(a) && s - 12 * 60 >= 0 && s - 12 * 60 < e) s -= 12 * 60;
    return e > s ? { s, e } : null;
  };
  const one = /^([\d:]+(?:am|pm|a|p)?)[-–]([\d:]+(?:am|pm|a|p))$/i.exec(tokens[i] ?? '');
  if (one) { const r = span(one[1], one[2]); if (r) return { time: fromMinutes(r.s), minutes: r.e - r.s, used: 1 }; }
  if (RANGE_WORDS.has(tokens[i + 1]?.toLowerCase()) && tokens[i + 2] && /^[\d:]+(am|pm|a|p)?$/i.test(tokens[i])) {
    const r = span(tokens[i], tokens[i + 2]);
    if (r) return { time: fromMinutes(r.s), minutes: r.e - r.s, used: 3 };
  }
  return readTime(tokens, i);
}

/** After these a time says something else: "ready before 5pm", "notes for the 3pm meeting". */
const NOT_WHEN = new Set(['before', 'after', 'until', 'till', 'since', 'for', 'than', 'the', 'a', 'my', 'our']);
const isAt = (t?: string) => t?.toLowerCase() === 'at';

/** Is the time that ends at tokens[k] written with am or pm? ("3a" and "18:10" could be anything.) */
const saysAmPm = (tokens: string[], k: number) => /(^|\d)(am|pm)[,.]?$/i.test(tokens[k] ?? '');

/**
 * A time that doesn't follow a day: "3:30pm", "at 3pm", "from 3-4pm", "at noon". Its day may come
 * after it ("3pm tomorrow", "3pm on fri"). In a task it needs am or pm, so "problem 3a" and "18:10"
 * stay in the title; an event (`loose`) takes any time.
 */
function readLooseTime(tokens: string[], i: number, today: string, loose: boolean): { time: string; minutes?: number; date?: string; used: number } | null {
  const lead = /^(at|from)$/i.test(tokens[i]) ? 1 : 0;
  const tm = readTimeRange(tokens, i + lead);
  if (!tm) return null;
  const used = lead + tm.used;
  if (!loose) {
    if (NOT_WHEN.has(tokens[i - 1]?.toLowerCase())) return null;
    const atNoon = lead && /^(noon|midnight)[,.]?$/i.test(tokens[i + 1]);
    if (!atNoon && !saysAmPm(tokens, i + used - 1)) return null;
  }
  const on = tokens[i + used]?.toLowerCase() === 'on' ? 1 : 0;
  const d = readDate(tokens, i + used + on, today);
  return { time: tm.time, minutes: tm.minutes, date: d?.date, used: used + (d ? on + d.used : 0) };
}

const HOUR_UNITS = new Set(['h', 'hr', 'hrs', 'hour', 'hours']);
const MINUTE_UNITS = new Set(['m', 'min', 'mins', 'minute', 'minutes']);

/** One amount and its unit: "90m", "1.5h", or as two words, "90 min", "2 hours". */
function readAmount(tokens: string[], i: number): { n: number; hours: boolean; used: number } | null {
  const t = tokens[i]?.toLowerCase();
  if (!t) return null;
  let m = /^(\d+(?:\.\d+)?)([a-z]+)$/.exec(t);
  let used = 1;
  if (!m && /^\d+(?:\.\d+)?$/.test(t)) {
    const unit = tokens[i + 1]?.toLowerCase();
    if (unit && /^[a-z]+$/.test(unit)) { m = [t, t, unit] as unknown as RegExpExecArray; used = 2; }
  }
  if (!m) return null;
  const hours = HOUR_UNITS.has(m[2]);
  if (!hours && !MINUTE_UNITS.has(m[2])) return null;
  return { n: parseFloat(m[1]), hours, used };
}

/**
 * Try to read a length at tokens[i]: "30m", "90 min", "1h", "1.5h", "2 hours", and hours with
 * minutes "1h30m", "1h30", "1h 30m", "1 hour 30 minutes". Returns minutes and how many tokens it used.
 */
export function readLength(tokens: string[], i: number): { minutes: number; used: number } | null {
  const t = tokens[i]?.toLowerCase();
  if (!t) return null;
  const hm = /^(\d+)(?:h|hrs?|hours?)(\d{1,2})(?:m|mins?|minutes?)?$/.exec(t);
  if (hm) return +hm[2] < 60 ? { minutes: +hm[1] * 60 + +hm[2], used: 1 } : null;
  const a = readAmount(tokens, i);
  if (!a) return null;
  if (!a.hours) return { minutes: Math.round(a.n), used: a.used };
  // Whole hours can be followed by minutes: "1h 30m".
  const b = Number.isInteger(a.n) ? readAmount(tokens, i + a.used) : null;
  if (b && !b.hours && Number.isInteger(b.n) && b.n < 60) return { minutes: a.n * 60 + b.n, used: a.used + b.used };
  return { minutes: Math.round(a.n * 60), used: a.used };
}

function spaceKey(name: string): string[] {
  const lower = name.toLowerCase();
  const words = lower.split(/[^a-z0-9À-ɏ]+/).filter(Boolean);
  return [words.join(''), words.map((w) => w[0]).join('')];
}

/** How a space is written after #: "#uci", "#personal"; a long name by its first word ("#institute"). */
export function spaceTag(name: string): string {
  const joined = spaceKey(name)[0];
  return joined.length <= 12 ? joined : name.toLowerCase().split(/[^a-z0-9À-ɏ]+/).filter(Boolean)[0] ?? joined;
}

export function matchSpace(tag: string, spaces: ParseCtx['spaces']): string | undefined {
  const t = tag.toLowerCase();
  if (!t) return undefined;
  const hit = spaces.find((s) => spaceKey(s.name).some((k) => k.startsWith(t)));
  return hit?.id;
}

/** Each class's name as folded words ("ics", "33"), longest names first so "ICS 33 lab" beats "ICS". */
function classNames(courses: ParseCtx['courses']) {
  return courses
    .map((course) => ({ course, words: fold(course.name).split(/\s+/).filter(Boolean) }))
    .filter((n) => n.words.length)
    .sort((a, b) => b.words.length - a.words.length);
}

/** A class written out by its full name at tokens[i], ignoring case, accents and a trailing comma. */
function classByName(tokens: string[], i: number, names: ReturnType<typeof classNames>) {
  for (const n of names) {
    if (n.words.every((w, k) => tokens[i + k] !== undefined && fold(tokens[i + k].replace(/[,.]$/, '')) === w)) return { course: n.course, used: n.words.length };
  }
  return null;
}

/** Marks a quoted phrase: no rule matches a word starting with it, so it can only be title. */
const LITERAL = '\u0001';

/** Split into words, keeping each "quoted phrase" (straight or curly quotes) as one literal word. */
function tokenize(input: string): { tokens: string[]; at: [number, number][] } {
  const tokens: string[] = [];
  const at: [number, number][] = [];
  for (const m of input.matchAll(/["“”]([^"“”]*)["“”]|\S+/g)) {
    if (m[1] === undefined) tokens.push(m[0]);
    else if (m[1].trim()) tokens.push(LITERAL + m[1].trim());
    else continue;
    at.push([m.index, m.index + m[0].length]);
  }
  return { tokens, at };
}

/** What a stretch of the typed text was read as, for colouring it in the box. */
export type MarkKind = 'key' | 'when' | 'due' | 'repeat' | 'length' | 'class' | 'space' | 'quote';
export interface Mark { from: number; to: number; kind: MarkKind }

/** Words that introduce a value ("do fri", "for 1h"): coloured as keywords, the rest as the value. */
const KEYWORDS = new Set(['due', 'by', 'do', 'for', 'every', 'and', '&', ...RANGE_WORDS]);

export function parseQuickAdd(input: string, ctx: ParseCtx): Parsed {
  return parseWithMarks(input, ctx).parsed;
}

/** Parse, and say which characters were read as what (dates, class, space…); the rest is title. */
export function parseWithMarks(input: string, ctx: ParseCtx): { parsed: Parsed; marks: Mark[] } {
  const ev = /^(\s*)@/.exec(input);
  if (ev) {
    const r = parseText(input.slice(0, ev[1].length) + ' ' + input.slice(ev[0].length), ctx, true);
    r.parsed.event = true;
    r.marks.unshift({ from: ev[1].length, to: ev[1].length + 1, kind: 'key' });
    return r;
  }
  return parseText(input, ctx);
}

function parseText(input: string, ctx: ParseCtx, isEvent = false, looseTimes = true): { parsed: Parsed; marks: Mark[] } {
  const { tokens, at } = tokenize(input);
  const marks: Mark[] = [];
  /** Tokens [from, from + n) were read as `kind`. */
  const mark = (from: number, n: number, kind: MarkKind) => {
    for (let k = from; k < from + n && k < tokens.length; k++) {
      const key = KEYWORDS.has(tokens[k].toLowerCase()) || (kind === 'when' && /^[-–]$/.test(tokens[k]));
      marks.push({ from: at[k][0], to: at[k][1], kind: key ? 'key' : kind });
    }
  };
  const titleParts: string[] = [];
  const out: Parsed = { title: '' };
  let blockTime: string | undefined;
  let blockMinutes: number | undefined;
  let firstQuoted = false;
  /** A day left in the title ("monday meeting notes"). */
  let dayInTitle = false;

  // The first class with an alias wins (callers list the current term's classes first).
  const aliases = new Map<string, ParseCtx['courses'][number]>();
  for (const c of ctx.courses) if (!aliases.has(c.alias.toLowerCase())) aliases.set(c.alias.toLowerCase(), c);
  const names = classNames(ctx.courses);

  for (let i = 0; i < tokens.length; ) {
    const raw = tokens[i];
    const low = raw.toLowerCase();

    // due <date> [time] | due <time>
    if ((low === 'due' || low === 'by') && i + 1 < tokens.length) {
      const d = readDate(tokens, i + 1, ctx.today);
      if (d) {
        const lead = isAt(tokens[i + 1 + d.used]) ? 1 : 0;
        const tm = readTime(tokens, i + 1 + d.used + lead);
        const used = 1 + d.used + (tm ? lead + tm.used : 0);
        out.dueAt = tm ? `${d.date}T${tm.time}` : d.date;
        mark(i, used, 'due');
        i += used;
        continue;
      }
      // A time alone is today's, unless its day comes after it ("due 5pm tomorrow").
      const lead = isAt(tokens[i + 1]) ? 1 : 0;
      const tm = readTime(tokens, i + 1 + lead);
      if (tm && (low === 'due' || saysAmPm(tokens, i + lead + tm.used))) {
        const day = readDate(tokens, i + 1 + lead + tm.used, ctx.today);
        const used = 1 + lead + tm.used + (day?.used ?? 0);
        out.dueAt = `${day?.date ?? ctx.today}T${tm.time}`;
        mark(i, used, 'due');
        i += used;
        continue;
      }
    }

    // do <date> [to <date>] [time]
    if (low === 'do' && i + 1 < tokens.length) {
      let j = i + 1;
      let first: string | undefined, last: string | undefined;
      const dash = /^([a-z]+)[-–]([a-z]+)$/i.exec(tokens[j]);
      const a = dash && readDate([dash[1]], 0, ctx.today), b = dash && readDate([dash[2]], 0, ctx.today);
      if (a && b) { first = a.date; last = b.date; j += 1; }
      else {
        const d = readDate(tokens, j, ctx.today);
        if (d) {
          first = d.date;
          j += d.used;
          if (RANGE_WORDS.has(tokens[j]?.toLowerCase())) {
            const e = readDate(tokens, j + 1, ctx.today);
            if (e) { last = e.date; j += 1 + e.used; }
          }
        }
      }
      if (first) {
        out.doDate = first;
        // "fri-mon": a weekday that comes before the start means the next one after it.
        while (last && last < first) last = addDays(last, 7);
        if (last && last > first) out.doEnd = last;
        const lead = isAt(tokens[j]) ? 1 : 0;
        const tm = readTimeRange(tokens, j + lead);
        if (tm) { blockTime = tm.time; if (tm.minutes) blockMinutes = tm.minutes; j += lead + tm.used; }
        mark(i, j - i, 'when');
        i = j;
        continue;
      }
    }

    // every day | every 3 days | every mon wed fri | every month
    if (!out.recurrence) {
      const rep = readRepeat(tokens, i);
      if (rep) {
        out.recurrence = rep.rule;
        mark(i, rep.used, 'repeat');
        i += rep.used;
        continue;
      }
    }

    // a time after a repeat: its usual time ("every day 4:30pm", "every tue at 6-8pm")
    if (out.recurrence && !blockTime) {
      const lead = low === 'at' ? 1 : 0;
      const tm = readTimeRange(tokens, i + lead);
      if (tm) {
        blockTime = tm.time;
        if (tm.minutes) blockMinutes = tm.minutes;
        mark(i, lead + tm.used, 'repeat');
        i += lead + tm.used;
        continue;
      }
    }

    // for 30m | for 1h30m | for 1h 30m | for 90 min
    if (low === 'for') {
      const len = readLength(tokens, i + 1);
      if (len) {
        blockMinutes = len.minutes;
        mark(i, 1 + len.used, 'length');
        i += 1 + len.used;
        continue;
      }
    }

    // bare <date> <time> → do day + block
    {
      const d = readDate(tokens, i, ctx.today);
      if (d) {
        const lead = isAt(tokens[i + d.used]) ? 1 : 0;
        const tm = readTimeRange(tokens, i + d.used + lead);
        if (tm) {
          out.doDate = d.date;
          blockTime = tm.time;
          if (tm.minutes) blockMinutes = tm.minutes;
          mark(i, d.used + lead + tm.used, 'when');
          i += d.used + lead + tm.used;
          continue;
        }
      }
    }

    // a time with no day before it: today, or the day right after it ("call 3:30pm", "gym 7pm fri")
    if (looseTimes && !blockTime && !out.recurrence) {
      const tm = readLooseTime(tokens, i, ctx.today, isEvent);
      if (tm) {
        blockTime = tm.time;
        if (tm.minutes) blockMinutes = tm.minutes;
        if (tm.date) out.doDate = tm.date;
        mark(i, tm.used, 'when');
        i += tm.used;
        continue;
      }
    }

    // bare duration only right after a block time was set: "fri 7pm 30m"
    if (blockTime && blockMinutes === undefined) {
      const len = readLength(tokens, i);
      if (len) {
        blockMinutes = len.minutes;
        mark(i, len.used, 'length');
        i += len.used;
        continue;
      }
    }

    // #space
    if (raw.startsWith('#') && raw.length > 1) {
      const id = matchSpace(raw.slice(1), ctx.spaces);
      if (id) {
        out.spaceId = id;
        mark(i, 1, 'space');
        i += 1;
        continue;
      }
    }

    // a class by its full name ("intermediate programming", "ICS 33"), longest name first
    if (!out.courseId) {
      const hit = classByName(tokens, i, names);
      if (hit) {
        out.courseId = hit.course.id;
        out.spaceId = hit.course.spaceId;
        mark(i, hit.used, 'class');
        i += hit.used;
        continue;
      }
    }

    // class alias
    const course = aliases.get(low);
    if (course && !out.courseId) {
      out.courseId = course.id;
      out.spaceId = course.spaceId;
      mark(i, 1, 'class');
      i += 1;
      continue;
    }

    if (raw.startsWith(LITERAL)) mark(i, 1, 'quote');
    if (readDate(tokens, i, ctx.today)) dayInTitle = true;
    if (!titleParts.length) firstQuoted = raw.startsWith(LITERAL);
    titleParts.push(raw.startsWith(LITERAL) ? raw.slice(1) : raw);
    i += 1;
  }

  // A repeating task starts on its first scheduled day; "weekly" means the do day's weekday.
  if (out.recurrence) {
    if (!out.doDate) out.doDate = firstOccurrence(out.recurrence, undefined, ctx.today);
    out.recurrence = anchorRule(out.recurrence, out.doDate);
  }

  if (blockMinutes !== undefined) out.estimate = blockMinutes;
  if (blockTime && !out.recurrence && !out.doDate) {
    // A day elsewhere in the title may be the one meant ("tomorrow call home 3pm"): don't guess today.
    if (dayInTitle && !isEvent) return parseText(input, ctx, isEvent, false);
    out.doDate = ctx.today;
    out.assumedToday = true;
  }
  if (blockTime && out.recurrence) out.usualAt = blockTime;
  else if (blockTime && out.doDate) {
    const mins = blockMinutes ?? ctx.defaultBlockMinutes;
    const startMin = toMinutes(blockTime);
    const endMin = Math.min(startMin + mins, 24 * 60 - 1);
    out.block = { start: `${out.doDate}T${blockTime}`, end: `${out.doDate}T${fromMinutes(endMin)}` };
  }

  const title = titleParts.join(' ');
  // A title that starts with a quoted phrase stays exactly as typed.
  out.title = firstQuoted ? title : capitalize(title);
  return { parsed: out, marks };
}

/**
 * Capitalize the first letter, looking past a leading ʿ (ayn), ʾ (hamza), quote or bracket,
 * so "ʿaqīdah review" becomes "ʿAqīdah review" as in standard transliteration.
 */
export function capitalize(title: string): string {
  return title.replace(/^([\u02BE\u02BF\u02BB\u2018\u2019'"([]*)(\p{Ll})/u, (_, pre: string, ch: string) => pre + ch.toUpperCase());
}
