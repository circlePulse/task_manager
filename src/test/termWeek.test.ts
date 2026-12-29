// How My week fits the terms (lib/termWeek.ts), and a term's focus hours moving with it (data/terms.ts).
import { describe, expect, it } from 'vitest';
import type { CalEvent, FocusOverride, Term } from '../data/types';
import { store } from '../data/app';
import { editTerm } from '../data/terms';
import { hoursBetween, hoursOfTerm, runsText, sideBySide, termOfHours, termPlaces, typicalWeek } from '../lib/termWeek';
import { EMPTY_FOCUS } from '../data/types';

const term = (id: string, spaceId: string, name: string, start: string, end: string): Term => ({ id, spaceId, name, start, end, updatedAt: '' });
const fall = term('f', 'uci', 'Fall 2026', '2026-09-24', '2026-12-11');
const winter = term('w', 'uci', 'Winter 2027', '2027-01-04', '2027-03-19');
const sem2 = term('s', 'iok', 'Semester 2', '2027-02-01', '2027-06-18');
const all = [winter, sem2, fall];
const hours = (id: string, label: string, from: string, to: string): FocusOverride => ({ id, label, from, to, ranges: EMPTY_FOCUS, updatedAt: '' });
const ev = (title: string, start: string, rrule: string, p: Partial<CalEvent> = {}): CalEvent =>
  ({ id: title, spaceId: 'uci', kind: 'recurring', title, start: `${start}T10:00`, end: `${start}T11:00`, rrule, updatedAt: '', ...p });
const inTerms = (title: string, rule: string, ...ts: Term[]) => ev(title, ts[0].start, `${rule};UNTIL=${ts[ts.length - 1].end.replace(/-/g, '')}T235959Z`,
  { kind: 'class', courseId: title, spaceId: ts[0].spaceId, within: ts.map((t) => ({ from: t.start, to: t.end })) });
const titles = (events: CalEvent[], from: string, to: string) => [...new Set(typicalWeek(events, from, to).map((x) => x.ev.title))];

describe('which terms are running and next', () => {
  it('in a break, on the first and last day, and in each space on its own', () => {
    const uci = (d: string) => termPlaces(all, d).find((p) => p.spaceId === 'uci')!;
    expect([uci('2026-12-11').running?.id, uci('2026-12-12').running?.id, uci('2027-01-03').running?.id, uci('2027-01-04').running?.id]).toEqual(['f', undefined, undefined, 'w']);
    expect(uci('2026-12-20')).toMatchObject({ next: winter, last: fall });
    expect(uci('2027-03-20')).toMatchObject({ running: undefined, next: undefined, last: winter });
    expect(termPlaces(all, '2026-12-20').find((p) => p.spaceId === 'iok')).toMatchObject({ next: sem2, last: undefined });
  });
});

describe('a typical week', () => {
  const yearLong = inTerms('Year-long', 'FREQ=WEEKLY;BYDAY=MO', fall, winter);
  const nahw = inTerms('Nahw', 'FREQ=WEEKLY;BYDAY=TU', sem2);
  const gym = ev('Gym', '2026-11-02', 'FREQ=WEEKLY;BYDAY=MO,WE');
  it('leaves a year-long class out during the break, and brings it back with the next term', () => {
    expect(titles([yearLong, gym], '2026-12-20', '2026-12-26')).toEqual(['Gym']);
    expect(titles([yearLong, gym], '2026-12-29', '2027-01-04')).toEqual(['Year-long', 'Gym']);
  });
  it("shows what starts later in a term, or ends before it does, and says when", () => {
    const xs = typicalWeek([nahw, gym, ev('Club', '2026-11-02', 'FREQ=WEEKLY;BYDAY=TH;UNTIL=20270128T235959Z')], winter.start, winter.end);
    const part = (title: string) => { const x = xs.find((y) => y.ev.title === title)!; return [x.from, x.until]; };
    expect(part('Nahw')).toEqual(['2027-02-01', undefined]);
    expect(part('Club')).toEqual([undefined, '2027-01-28']);
    expect(part('Gym')).toEqual([undefined, undefined]);
  });
  it('one-off and monthly events are not on it; a weekly rule with no weekday is on its first one', () => {
    expect(titles([ev('Rent', '2026-11-02', 'FREQ=MONTHLY'), { ...gym, title: 'Once', rrule: undefined }], winter.start, winter.end)).toEqual([]);
    expect(typicalWeek([ev('Plain', '2026-11-04', 'FREQ=WEEKLY')], winter.start, winter.end).map((x) => x.day)).toEqual([3]);
  });
  it('puts things at the same time side by side', () => {
    const a = { day: 1, start: 600, end: 700 }, b = { day: 1, start: 630, end: 660 }, c = { day: 1, start: 700, end: 760 }, d = { day: 2, start: 600, end: 700 };
    const m = sideBySide([a, b, c, d]);
    expect([a, b, c, d].map((x) => m.get(x))).toEqual([{ col: 0, cols: 2 }, { col: 1, cols: 2 }, { col: 0, cols: 1 }, { col: 0, cols: 1 }]);
  });
});

describe('whose focus hours', () => {
  const ramadan = hours('r', 'Ramadan', '2027-02-08', '2027-03-09'), own = hours('o', 'Winter 2027', winter.start, winter.end);
  it('every week, then the term, then Ramadan inside it, then the term again', () => {
    expect(hoursBetween('2026-12-20', '2027-04-01', [ramadan, own]).map((x) => [x.from, x.to, x.hours?.id])).toEqual([
      ['2026-12-20', '2027-01-03', undefined], ['2027-01-04', '2027-02-07', 'o'], ['2027-02-08', '2027-03-09', 'r'], ['2027-03-10', '2027-03-19', 'o'], ['2027-03-20', '2027-04-01', undefined],
    ]);
    expect(hoursBetween('2027-01-10', '2027-01-20', [])).toEqual([{ from: '2027-01-10', to: '2027-01-20' }]);
  });
  it("knows a term's hours from other dates", () => {
    expect(hoursOfTerm(winter, [ramadan, own])?.id).toBe('o');
    expect(hoursOfTerm(fall, [ramadan, own])).toBeUndefined();
    expect(termOfHours(own, all)?.id).toBe('w');
    expect(termOfHours(ramadan, all)).toBeUndefined();
  });
});

describe('when something runs, said against the terms', () => {
  const say = (e: CalEvent, mine: Term[] = [], today = '2026-12-20') => runsText(e, mine, all, today);
  it('classes', () => {
    expect(say(inTerms('A', 'FREQ=WEEKLY;BYDAY=MO', winter), [winter])).toBe('Meets only in Winter 2027 (Jan 4 – Mar 19), not in breaks.');
    expect(say(inTerms('A', 'FREQ=WEEKLY;BYDAY=MO', fall, winter), [winter, fall])).toBe('Meets in Fall 2026 and Winter 2027, not in the breaks between them.');
    expect(say(ev('A', '2026-11-02', 'FREQ=WEEKLY;BYDAY=MO', { courseId: 'c' }))).toBe('Not in a term, so it meets in breaks too.');
    expect(say(ev('A', '2026-11-02', 'FREQ=WEEKLY;BYDAY=MO', { courseId: 'c', spaceId: 'me' }))).toBeUndefined();
  });
  it('routines', () => {
    expect(say(ev('Gym', '2026-11-02', 'FREQ=WEEKLY;BYDAY=MO'))).toBe('Runs in terms and breaks alike.');
    expect(say(ev('Gym', '2027-01-04', 'FREQ=WEEKLY;BYDAY=MO;UNTIL=20270319T235959Z'))).toBe('Runs in terms and breaks alike, from Jan 4, when Winter 2027 starts, and until Mar 19, when Winter 2027 ends.');
    expect(runsText(ev('Gym', '2026-11-02', 'FREQ=WEEKLY;BYDAY=MO'), [], [], '2026-12-20')).toBeUndefined();
  });
});

describe('changing a term', () => {
  it('takes its own focus hours with it, name and dates, and leaves other dates alone', () => {
    store.write('terms', 'T', { spaceId: 'uci', name: 'Winter', start: '2027-01-04', end: '2027-03-19' });
    store.write('overrides', 'own', { label: 'Winter', from: '2027-01-04', to: '2027-03-19', ranges: EMPTY_FOCUS });
    store.write('overrides', 'ram', { label: 'Ramadan', from: '2027-02-08', to: '2027-03-09', ranges: EMPTY_FOCUS });
    editTerm('T', { start: '2027-01-06' }); editTerm('T', { end: '2027-03-26' }); editTerm('T', { name: 'Winter 2027' });
    expect(store.get('terms', 'T')).toMatchObject({ name: 'Winter 2027', start: '2027-01-06', end: '2027-03-26' });
    expect(store.get('overrides', 'own')).toMatchObject({ label: 'Winter 2027', from: '2027-01-06', to: '2027-03-26' });
    expect(store.get('overrides', 'ram')).toMatchObject({ label: 'Ramadan', from: '2027-02-08', to: '2027-03-09' });
  });
});
