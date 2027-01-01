// Terms (quarters, semesters): where a term stands, and a guess at the next one.
import { addDays, daysBetween, weekday } from './dates';

export type TermSystem = 'quarter' | 'semester' | 'custom';
interface T { name: string; start: string; end: string }

export const SYSTEM_LABEL: Record<TermSystem | 'none', string> = { quarter: 'quarters', semester: 'semesters', custom: 'terms', none: 'no terms' };
export const SYSTEM_SINGULAR: Record<TermSystem, string> = { quarter: 'quarter', semester: 'semester', custom: 'term' };
/** Usual length in weeks (a quarter's ten weeks plus finals). */
const WEEKS: Record<TermSystem, number> = { quarter: 11, semester: 16, custom: 8 };

export function termState(t: T, today: string): 'past' | 'now' | 'next' {
  if (t.end < today) return 'past';
  if (t.start <= today) return 'now';
  return 'next';
}

/** "week 6 of 11" while a term runs. */
export function weekOf(t: T, today: string): { n: number; of: number } | undefined {
  if (today < t.start || today > t.end) return undefined;
  return { n: Math.floor(daysBetween(t.start, today) / 7) + 1, of: Math.ceil((daysBetween(t.start, t.end) + 1) / 7) };
}

/** The term to show first: the running one, else the next to start, else the most recent. */
export function defaultTerm<X extends T>(terms: X[], today: string): X | undefined {
  const sorted = [...terms].sort((a, b) => a.start.localeCompare(b.start));
  return sorted.find((t) => termState(t, today) === 'now') ?? sorted.find((t) => t.start > today) ?? sorted[sorted.length - 1];
}

const SEASONS = ['Winter', 'Spring', 'Summer', 'Fall'];
/** The earliest a season's term usually starts (month-day), for skipping summer when suggesting. */
const QUARTER_START: Record<string, string> = { Winter: '01-03', Spring: '03-25', Summer: '06-20', Fall: '09-20' };
const SEMESTER_START: Record<string, string> = { Spring: '01-10', Summer: '05-20', Fall: '08-20', Winter: '01-03' };
function seasonFor(date: string, system: TermSystem) {
  const m = +date.slice(5, 7) - 1;
  if (system === 'semester') return m <= 4 ? 'Spring' : m <= 7 ? 'Summer' : 'Fall';
  return m <= 2 ? 'Winter' : m <= 5 ? 'Spring' : m <= 7 ? 'Summer' : 'Fall';
}

/** The name after this one: Winter 2027 → Spring 2027, Year 2 · Semester 2 → Year 3 · Semester 1, Term 3 → Term 4. */
export function nextName(name: string, system: TermSystem): string {
  const season = /^(.*?)\b(Fall|Autumn|Winter|Spring|Summer)(\s+)(\d{4})(.*)$/i.exec(name);
  if (season) {
    const [, pre, s, sp, y, post] = season;
    const cur = s.toLowerCase() === 'autumn' ? 'Fall' : s[0].toUpperCase() + s.slice(1).toLowerCase();
    // Quarters: Fall → Winter → Spring → Fall (summer is skipped; rename if you take it). Semesters: Fall ↔ Spring.
    const order = system === 'semester' ? { Fall: 'Spring', Spring: 'Fall', Summer: 'Fall', Winter: 'Spring' } : { Fall: 'Winter', Winter: 'Spring', Spring: 'Fall', Summer: 'Fall' };
    const nxt = order[cur as keyof typeof order];
    const year = +y + (cur === 'Fall' ? 1 : 0);
    return `${pre}${nxt}${sp}${year}${post}`;
  }
  const sem = /(semester|sem\.?|term|quarter)(\s*)(\d+)/i.exec(name);
  if (sem) {
    const n = +sem[3];
    const year = /(year)(\s*)(\d+)/i.exec(name);
    const perYear = /quarter/i.test(sem[1]) ? 3 : 2;
    if (year && n >= perYear) {
      return name.replace(year[0], `${year[1]}${year[2]}${+year[3] + 1}`).replace(sem[0], `${sem[1]}${sem[2]}1`);
    }
    return name.replace(sem[0], `${sem[1]}${sem[2]}${n + 1}`);
  }
  const num = /(\d+)(?!.*\d)/.exec(name);
  if (num) return name.slice(0, num.index) + (+num[1] + 1) + name.slice(num.index + num[1].length);
  return `${name} (next)`;
}

/**
 * A guess at the next term, to correct before saving. It follows the last term: the same length
 * and the same break as between the last two (a week if there's only one). With no terms yet,
 * it starts next Monday and runs the usual length for the system.
 */
export function suggestNext(terms: T[], system: TermSystem, today: string, customWeeks?: number): T {
  const sorted = [...terms].sort((a, b) => a.start.localeCompare(b.start));
  const last = sorted[sorted.length - 1];
  if (!last) {
    const start = addDays(today, (8 - weekday(today)) % 7 || 7);
    const weeks = system === 'custom' ? customWeeks ?? WEEKS.custom : WEEKS[system];
    const name = system === 'custom' ? 'Term 1' : `${seasonFor(start, system)} ${start.slice(0, 4)}`;
    return { name, start, end: addDays(start, weeks * 7 - 3) };
  }
  const prev = sorted[sorted.length - 2];
  const gap = prev ? Math.max(1, daysBetween(prev.end, last.start)) : 10;
  const length = daysBetween(last.start, last.end);
  const name = nextName(last.name, system);
  let start = addDays(last.end, gap);
  let len = length;
  // The same slot last time (an earlier "Semester 1", last year's Fall): start on its date a year
  // on, and run as long, so the summer break is kept.
  const slot = (n: string) => n.replace(/\b(19|20)\d{2}\b/g, '').replace(/\byear\s*\d+/i, '').replace(/\s+/g, ' ').trim().toLowerCase();
  const same = [...sorted].reverse().find((t) => t !== last && slot(t.name) === slot(name));
  if (same) {
    const yearOn = `${+same.start.slice(0, 4) + 1}${same.start.slice(4)}`;
    if (yearOn > start) start = yearOn;
    len = daysBetween(same.start, same.end);
  }
  // A season's term doesn't start before that season usually does (Spring → Fall skips summer).
  const season = /\b(Fall|Winter|Spring|Summer)\s+(\d{4})/.exec(name);
  if (season) {
    const usual = `${season[2]}-${(system === 'semester' ? SEMESTER_START : QUARTER_START)[season[1]]}`;
    if (usual > start) start = usual;
  }
  return { name, start, end: addDays(start, len) };
}

interface Dates { start: string; end: string; breaks?: { from: string; to: string }[] }
/** A term without its breaks. */
function runsOf(t: Dates): { from: string; to: string }[] {
  const out: { from: string; to: string }[] = [];
  let from = t.start;
  for (const b of [...(t.breaks ?? [])].sort((x, y) => x.from.localeCompare(y.from))) {
    if (b.to < from || b.from > t.end || b.to < b.from) continue;
    if (b.from > from) out.push({ from, to: addDays(b.from, -1) });
    from = addDays(b.to, 1);
  }
  if (from <= t.end) out.push({ from, to: t.end });
  return out;
}

/** Date ranges a class meets in: its terms' (without their breaks), merged where they touch. */
export function rangesFor(terms: Dates[]): { from: string; to: string }[] {
  const out: { from: string; to: string }[] = [];
  for (const r of terms.flatMap(runsOf).sort((a, b) => a.from.localeCompare(b.from))) {
    const last = out[out.length - 1];
    if (last && r.from <= addDays(last.to, 1)) { if (r.to > last.to) last.to = r.to; } else out.push({ ...r });
  }
  return out;
}

export const SEASON_NAMES = SEASONS;
