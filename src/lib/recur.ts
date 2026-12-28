// Recurrence with rrule using "floating" local times: local wall-clock components are
// stored in a UTC Date so DST and the device zone never shift an occurrence.
import { RRule } from 'rrule';
import type { CalEvent } from '../data/types';
import { addDays, minutesOf, parseLocal } from './dates';

const pad = (n: number) => String(n).padStart(2, '0');

function toFloating(local: string): Date {
  const d = parseLocal(local);
  return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()));
}
function fromFloating(d: Date): string {
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

export function makeRule(rule: string, dtstartLocal: string): RRule {
  const opts = RRule.parseString(rule.replace(/^RRULE:/, ''));
  return new RRule({ ...opts, dtstart: toFloating(dtstartLocal) });
}

export interface Occurrence {
  event: CalEvent;
  date: string; // YYYY-MM-DD
  start: string; // local datetime
  end: string;
  /** A moved occurrence: the date it was moved from (its key in `moved`). */
  orig?: string;
}

/** All occurrences of the events between from and to (inclusive, YYYY-MM-DD). */
export function expandEvents(events: CalEvent[], from: string, to: string): Occurrence[] {
  const out: Occurrence[] = [];
  const winStart = toFloating(from);
  const winEnd = toFloating(addDays(to, 1));
  for (const ev of events) {
    if (ev.deletedAt) continue;
    const durMin = (parseLocal(ev.end).getTime() - parseLocal(ev.start).getTime()) / 60000;
    const push = (startLocal: string) => {
      const date = startLocal.slice(0, 10);
      if (ev.exdates?.includes(date)) return;
      // Moved on its own: shown at its new time instead (below).
      if (ev.moved?.[date]) return;
      if (ev.within && !ev.within.some((r) => date >= r.from && date <= r.to)) return;
      const endMin = minutesOf(startLocal) + durMin;
      const end = `${date}T${pad(Math.floor(Math.min(endMin, 1439) / 60))}:${pad(Math.min(endMin, 1439) % 60)}`;
      out.push({ event: ev, date, start: startLocal, end });
    };
    // Occurrences moved on their own, at their new time (skipped: by their old date or their new one).
    for (const [orig, m] of Object.entries(ev.moved ?? {})) {
      const date = m.start.slice(0, 10);
      if (ev.exdates?.includes(orig) || ev.exdates?.includes(date)) continue;
      if (date >= from && date <= to) out.push({ event: ev, date, start: m.start.slice(0, 16), end: m.end.slice(0, 16), orig });
    }
    if (!ev.rrule) {
      const s = toFloating(ev.start);
      if (s >= winStart && s < winEnd) push(ev.start.slice(0, 16));
      continue;
    }
    try {
      const rule = makeRule(ev.rrule, ev.start);
      for (const d of rule.between(winStart, winEnd, true)) {
        if (d >= winEnd) continue;
        push(fromFloating(d));
      }
    } catch {
      // A malformed rule should never break the calendar; show the first occurrence only.
      const s = toFloating(ev.start);
      if (s >= winStart && s < winEnd) push(ev.start.slice(0, 16));
    }
  }
  return out.sort((a, b) => a.start.localeCompare(b.start));
}

// The same few rules are asked about the same days over and over (every list, every day on
// show), and an answer never changes: keep them.
const nextCache = new Map<string, string | undefined>();

/** The next date (YYYY-MM-DD) strictly after `after` that the rule produces, anchored at `anchor`. */
export function nextDate(rule: string, anchor: string, after: string): string | undefined {
  const key = `${rule}|${anchor.slice(0, 10)}|${after}`;
  if (nextCache.has(key)) return nextCache.get(key);
  let out: string | undefined;
  try {
    const r = makeRule(rule, `${anchor.slice(0, 10)}T00:00`);
    const d = r.after(toFloating(`${after}T23:59`), false);
    out = d ? fromFloating(d).slice(0, 10) : undefined;
  } catch {
    out = undefined;
  }
  if (nextCache.size > 20000) nextCache.clear();
  nextCache.set(key, out);
  return out;
}

/** Build an rrule string for weekly repeats on the given weekdays (0 = Sunday). */
export function weeklyRule(days: number[], untilYmd?: string): string {
  const codes = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
  const by = [...days].sort().map((d) => codes[d]).join(',');
  const until = untilYmd ? `;UNTIL=${untilYmd.replace(/-/g, '')}T235959Z` : '';
  return `FREQ=WEEKLY;BYDAY=${by}${until}`;
}

/** An event's rule with other weekdays (none: it happens once) or another end date (null: no end).
 * What isn't changed stays: a daily or monthly rule, "every 2 weeks", the end date. */
export function editRule(rule: string | undefined, p: { days?: number[]; until?: string | null }): string | undefined {
  const until = p.until === null ? undefined : p.until ?? ruleUntil(rule);
  if (p.days) {
    if (!p.days.length) return undefined;
    const every = /FREQ=WEEKLY/.test(rule ?? '') ? /INTERVAL=\d+/.exec(rule!)?.[0] : undefined;
    return weeklyRule(p.days, until).replace('FREQ=WEEKLY', every ? `FREQ=WEEKLY;${every}` : 'FREQ=WEEKLY');
  }
  if (!rule) return undefined;
  return rule.split(';').filter((x) => !x.startsWith('UNTIL=')).join(';') + (until ? `;UNTIL=${until.replace(/-/g, '')}T235959Z` : '');
}

/** Weekdays of a weekly rule, for editing. */
export function ruleWeekdays(rule?: string): number[] {
  const m = /BYDAY=([A-Z,]+)/.exec(rule ?? '');
  if (!m) return [];
  const codes = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
  return m[1].split(',').map((c) => codes.indexOf(c.slice(-2))).filter((x) => x >= 0);
}

export function ruleUntil(rule?: string): string | undefined {
  const m = /UNTIL=(\d{4})(\d{2})(\d{2})/.exec(rule ?? '');
  return m ? `${m[1]}-${m[2]}-${m[3]}` : undefined;
}

