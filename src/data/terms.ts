// Terms and the classes in them: keeping meetings inside a class's terms, planning a new term
// (copying or continuing classes), and deleting one.
import type { CalEvent, Course, Term } from './types';
import { newId, store } from './app';
import { rangesFor } from '../lib/terms';
import { hoursOfTerm } from '../lib/termWeek';
import { withBlocks } from './termBlocks';
import { ruleWeekdays, weeklyRule } from '../lib/recur';

export const termsOf = (spaceId: string) => store.all('terms').filter((t) => t.spaceId === spaceId).sort((a, b) => a.start.localeCompare(b.start));

/**
 * Fit a class's meetings to its terms: each weekly meeting starts with the first term, ends with
 * the last, and skips the dates between terms. A class with no terms is left as it is.
 */
export function syncCourseMeetings(courseId: string) {
  const c = store.get('courses', courseId);
  if (!c?.termIds?.length) return;
  const terms = c.termIds.map((id) => store.get('terms', id)).filter((t): t is NonNullable<typeof t> => !!t);
  if (!terms.length) return;
  const within = rangesFor(terms);
  const first = within[0].from, last = within[within.length - 1].to;
  for (const m of store.all('events').filter((e) => e.courseId === courseId)) fitMeeting(m, first, last, within);
}

function fitMeeting(m: CalEvent, first: string, last: string, within: { from: string; to: string }[]) {
  const days = ruleWeekdays(m.rrule);
  store.write('events', m.id, {
    start: `${first}${m.start.slice(10)}`, end: `${first}${m.end.slice(10)}`,
    rrule: days.length ? weeklyRule(days, last) : m.rrule,
    within,
  });
}

/** After a term's dates change, refit every class in it. */
export function syncTerm(termId: string) {
  for (const c of store.all('courses')) if (c.termIds?.includes(termId)) syncCourseMeetings(c.id);
}

/**
 * Rename a term, or change its dates or breaks. Its classes are refitted, and the focus hours of
 * My week's blocks move with it (and any an older version made for the term): without that they'd
 * stay on the old dates.
 */
export function editTerm(termId: string, patch: Partial<Pick<Term, 'name' | 'start' | 'end' | 'finals' | 'breaks'>>) {
  withBlocks(() => changeTerm(termId, patch));
}
function changeTerm(termId: string, patch: Partial<Pick<Term, 'name' | 'start' | 'end' | 'finals' | 'breaks'>>) {
  const t = store.get('terms', termId);
  if (!t) return;
  const own = hoursOfTerm(t, store.all('overrides'));
  store.write('terms', termId, patch);
  if (own) {
    const named = patch.name !== undefined && own.label === t.name ? { label: patch.name } : {};
    const start = patch.start !== undefined && own.from === t.start ? { from: patch.start } : {};
    const end = patch.end !== undefined && own.to === t.end ? { to: patch.end } : {};
    const change = { ...named, ...start, ...end };
    if (Object.keys(change).length) store.write('overrides', own.id, change);
  }
  if ('start' in patch || 'end' in patch || 'breaks' in patch) syncTerm(termId);
}

/** A new meeting time for a class: in its terms if it has them. */
export function addMeeting(c: Course, days = [1, 3], start = '10:00', end = '10:50') {
  const terms = (c.termIds ?? []).map((id) => store.get('terms', id)).filter((t): t is NonNullable<typeof t> => !!t);
  const date = terms.length ? rangesFor(terms)[0].from : new Date().toISOString().slice(0, 10);
  const id = newId();
  store.write('events', id, {
    spaceId: c.spaceId, courseId: c.id, kind: 'class', title: c.name,
    start: `${date}T${start}`, end: `${date}T${end}`, rrule: weeklyRule(days),
  });
  syncCourseMeetings(c.id);
  return id;
}

export type CarryMode = 'copy' | 'continue';

/**
 * Plan a term. Each carried class either continues (the same class, now also in the new term:
 * a year-long class) or is copied into it with its meeting times (so renaming one doesn't
 * rename the other).
 */
export function createTerm(spaceId: string, name: string, start: string, end: string, carry: { courseId: string; mode: CarryMode }[]): string {
  const termId = newId();
  withBlocks(() => store.write('terms', termId, { spaceId, name, start, end }));
  for (const { courseId, mode } of carry) {
    const c = store.get('courses', courseId);
    if (!c) continue;
    if (mode === 'continue') {
      store.write('courses', c.id, { termIds: [...(c.termIds ?? []), termId] });
      syncCourseMeetings(c.id);
      continue;
    }
    const copyId = newId();
    store.write('courses', copyId, { spaceId: c.spaceId, name: c.name, alias: c.alias, termIds: [termId] });
    for (const m of store.all('events').filter((e) => e.courseId === c.id)) {
      store.write('events', newId(), {
        spaceId: m.spaceId, courseId: copyId, kind: m.kind, title: m.title, location: m.location,
        start: m.start, end: m.end, rrule: m.rrule ? weeklyRule(ruleWeekdays(m.rrule)) : undefined,
      });
    }
    syncCourseMeetings(copyId);
  }
  return termId;
}

/** Delete a term. Its classes lose it; one left with no term keeps its meetings as they are. */
export function deleteTerm(termId: string) {
  withBlocks(() => store.remove('terms', termId));
  for (const c of store.all('courses')) {
    if (!c.termIds?.includes(termId)) continue;
    store.write('courses', c.id, { termIds: c.termIds.filter((x) => x !== termId) });
    syncCourseMeetings(c.id);
  }
}

/** Courses that quick add and the pickers offer: not finished, current terms first (so a repeated alias means this term's class). */
export function activeCourses(courses: Course[], today: string): Course[] {
  const rank = (c: Course) => {
    const terms = (c.termIds ?? []).map((id) => store.get('terms', id)).filter((t): t is NonNullable<typeof t> => !!t);
    if (!terms.length) return 2;
    if (terms.some((t) => t.start <= today && t.end >= today)) return 0;
    if (terms.some((t) => t.start > today)) return 1;
    return 3; // every term over
  };
  return courses.filter((c) => !c.archived).map((c) => ({ c, r: rank(c) })).filter((x) => x.r < 3).sort((a, b) => a.r - b.r).map((x) => x.c);
}
