// Month and Year views: what a day shows, what folds, bars, school years, Islamic dates (lib/month.ts).
import { describe, expect, it } from 'vitest';
import type { CalEvent, FocusOverride, Task, Term, TimeBlock } from '../data/types';
import {
  aboutDay, barsOf, daysOfMonth, foldLines, hijri, lanesOf, linesOn, monthOfTopWeek, monthTitle, occurrencesByDay, schoolMonths, schoolYearOf, stepMonth, tasksNear, termOn, yearDays,
  type Line, type MonthData,
} from '../lib/month';
import { addDays } from '../lib/dates';
import { dayLists } from '../lib/occur';

const today = '2027-01-20'; // a Wednesday
let n = 0;
const task = (p: Partial<Task>): Task => ({ id: `t${++n}`, title: 'Task', status: 'open', createdAt: '2027-01-01T09:00', order: n, ...p } as Task);
const block = (taskId: string, day: string, from: string, to: string, p: Partial<TimeBlock> = {}): TimeBlock => ({ id: `b${++n}`, taskId, start: `${day}T${from}`, end: `${day}T${to}`, ...p } as TimeBlock);
const event = (p: Partial<CalEvent>): CalEvent => ({ id: `e${++n}`, spaceId: 'uci', kind: 'custom', title: 'Event', start: '2027-01-20T09:00', end: '2027-01-20T10:00', ...p } as CalEvent);
const data = (p: { tasks?: Task[]; blocks?: TimeBlock[]; events?: CalEvent[]; terms?: Term[]; overrides?: FocusOverride[] }): MonthData => {
  const blocks = new Map<string, TimeBlock[]>();
  for (const b of p.blocks ?? []) blocks.set(b.taskId, [...(blocks.get(b.taskId) ?? []), b]);
  return { tasks: p.tasks ?? [], blocks, events: p.events ?? [], terms: p.terms ?? [], overrides: p.overrides ?? [] };
};
const on = (d: MonthData, day: string, o: { filter?: string; repeats?: boolean } = {}) => linesOn(d, day, occurrencesByDay(d.events, day, day).get(day) ?? [], { today, ...o });
const names = (ls: Line[]) => ls.map((l) => l.title);

describe('a day in Month view', () => {
  it('lists terms and due dates, then timed things by time, then tasks with no time', () => {
    const essay = task({ title: 'Essay', doDate: today }), read = task({ title: 'Read', doDate: today }), lab = task({ title: 'Lab report', dueAt: `${today}T23:59` });
    const d = data({
      tasks: [read, essay, lab], blocks: [block(essay.id, today, '14:00', '15:00')],
      events: [event({ title: 'Dentist', start: `${today}T09:30`, end: `${today}T10:00` })],
      terms: [{ id: 'w', spaceId: 'uci', name: 'Winter', start: '2027-01-04', end: today, updatedAt: '' }],
    });
    const ls = on(d, today);
    expect(names(ls)).toEqual(['Winter ends', 'Lab report', 'Dentist', 'Essay', 'Read']);
    expect(ls.map((l) => l.time)).toEqual([undefined, '23:59', '09:30', '14:00', undefined]);
  });

  it('gives a task one line for all its blocks that day, at the first', () => {
    const t = task({ title: 'Study', doDate: today });
    const ls = on(data({ tasks: [t], blocks: [block(t.id, today, '16:00', '17:00'), block(t.id, today, '08:00', '09:00'), block(t.id, '2027-01-21', '08:00', '09:00')] }), today);
    expect(ls).toHaveLength(1);
    expect(ls[0].time).toBe('08:00');
    expect(ls[0].blocks).toHaveLength(2);
  });

  it('shows a task due on its own day once, with its flag', () => {
    const t = task({ title: 'Quiz', doDate: today, dueAt: today });
    expect(on(data({ tasks: [t] }), today).map((l) => l.kind)).toEqual(['due']);
  });

  it('marks classes, routines and repeating tasks as repeating, and can leave them out', () => {
    const gym = task({ title: 'Gym', doDate: '2027-01-04', recurrence: 'FREQ=DAILY' }), one = task({ title: 'Call', doDate: today });
    const d = data({ tasks: [gym, one], events: [event({ title: 'Lecture', kind: 'class', start: '2027-01-04T10:00', end: '2027-01-04T11:00', rrule: 'FREQ=WEEKLY;BYDAY=MO,WE' })] });
    expect(on(d, today).map((l) => [l.title, !!l.repeats])).toEqual([['Lecture', true], ['Gym', true], ['Call', false]]);
    expect(names(on(d, today, { repeats: false }))).toEqual(['Call']);
    // Ahead, a repeating task shows only with Show on days ahead, as in Week view.
    expect(names(on(d, '2027-01-25'))).toEqual(['Lecture']);
    expect(names(on(data({ tasks: [{ ...gym, showAhead: true }] }), '2027-01-25'))).toEqual(['Gym']);
  });

  it('shows a repeating task at its usual time ahead, unless that day was cleared', () => {
    const t = task({ title: 'Run', doDate: '2027-01-04', recurrence: 'FREQ=DAILY', usualAt: '07:00' });
    const d = data({ tasks: [t] });
    expect(on(d, '2027-04-20').map((l) => [l.title, l.time, l.repeats])).toEqual([['Run', '07:00', true]]);
    expect(on({ ...d, cleared: (id, day) => id === t.id && day === '2027-04-20' }, '2027-04-20')).toEqual([]);
  });

  it('gets the same day from the tasks near it as from all of them', () => {
    const tasks: Task[] = [], blocks: TimeBlock[] = [];
    // Every mix of kinds, dates, done and blocked, spread over a few weeks.
    for (let i = 0; i < 240; i++) {
      const day = addDays('2027-01-06', (i * 7) % 29), done = i % 4 === 1;
      const parent = i % 6 === 5 ? tasks[i - 1 - (i % 5)] : undefined;
      const t = task({
        title: `T${i}`, doDate: i % 11 === 0 ? undefined : day, doEnd: i % 9 === 2 ? addDays(day, 3) : undefined,
        recurrence: !parent && i % 10 === 3 ? 'FREQ=WEEKLY;BYDAY=MO,WE' : undefined, parentId: parent?.id, spaceId: parent ? undefined : i % 2 ? 'uci' : 'me',
        ...(done ? { status: 'done', completedAt: `${addDays(day, i % 3)}T10:00` } : {}), doneDays: i % 10 === 3 ? [addDays(day, 2)] : undefined,
      });
      tasks.push(t);
      if (i % 3 === 0) blocks.push(block(t.id, addDays(day, i % 5), '10:00', '11:00', i % 7 ? {} : { doneAt: `${day}T11:00` }));
    }
    const d = data({ tasks, blocks });
    for (let k = 0; k < 40; k++) for (const spaceFilter of [undefined, 'uci']) {
      const day = addDays('2027-01-03', k), pick = (all: Task[]) => { const L = dayLists(all, d.blocks, day, today, { spaceFilter, dayOnly: true }); return [L.todo, L.done, L.calendar].map((l) => l.map((x) => x.task.id)); };
      expect([day, pick(tasksNear(d, day, today))]).toEqual([day, pick(tasks)]);
    }
  });

  it('names a subtask\'s parent and follows the space filter', () => {
    const p = task({ title: 'Paper', doDate: today, spaceId: 'uci' }), k = task({ title: 'Outline', parentId: p.id });
    const d = data({ tasks: [p, k, task({ title: 'Groceries', doDate: today, spaceId: 'me' })], blocks: [block(k.id, today, '10:00', '11:00')] });
    const ls = on(d, today, { filter: 'uci' });
    expect(names(ls)).toEqual(['Outline']); // its parent is settled: every part is placed
    expect(ls[0].parent).toBe('Paper');
    expect(ls[0].spaceId).toBe('uci');
  });

  it('keeps finished tasks on the day they were finished, marked done', () => {
    const t = task({ title: 'Email', doDate: '2027-01-18', status: 'done', completedAt: '2027-01-19T10:00' });
    expect(on(data({ tasks: [t] }), '2027-01-18')).toEqual([]);
    expect(on(data({ tasks: [t] }), '2027-01-19').map((l) => [l.title, l.done])).toEqual([['Email', true]]);
  });
});

describe('folding into "+N more"', () => {
  const l = (title: string, p: Partial<Line> = {}): Line => ({ key: title, kind: 'event', title, ...p });
  it('shows everything that fits', () => {
    expect(foldLines([l('a'), l('b')], 2)).toEqual({ shown: [l('a'), l('b')], hidden: 0 });
  });
  it('folds repeating things first, then finished ones, then the end of the day', () => {
    const ls = [l('due', { kind: 'due' }), l('class', { repeats: true }), l('trip'), l('gym', { repeats: true }), l('old', { done: true }), l('call')];
    expect(names(foldLines(ls, 5).shown)).toEqual(['due', 'trip', 'old', 'call']);
    expect(foldLines(ls, 5).hidden).toBe(2);
    expect(names(foldLines(ls, 4).shown)).toEqual(['due', 'trip', 'call']);
    expect(names(foldLines(ls, 3).shown)).toEqual(['due', 'trip']);
    // A hidden bar needs the "+N more" line too.
    expect(foldLines([l('a'), l('b')], 3, 1)).toEqual({ shown: [l('a'), l('b')], hidden: 1 });
    expect(foldLines([l('a'), l('b')], 2, 1)).toEqual({ shown: [l('a')], hidden: 2 });
    expect(foldLines(ls, 0)).toEqual({ shown: [], hidden: 6 });
  });
});

describe('bars', () => {
  it('covers multi-day tasks and date ranges; one finished early stops that day', () => {
    const a = task({ title: 'Project', doDate: '2027-01-18', doEnd: '2027-01-22' });
    const b = task({ title: 'Move', doDate: '2027-01-18', doEnd: '2027-01-29', status: 'done', completedAt: '2027-01-20T12:00' });
    const o = { id: 'o1', label: 'Ramadan', from: '2027-02-08', to: '2027-03-09', ranges: {} } as unknown as FocusOverride;
    expect(barsOf({ tasks: [a, b, task({ doDate: today })], overrides: [o], terms: [] }).map((x) => [x.title, x.from, x.to])).toEqual([
      ['Project', '2027-01-18', '2027-01-22'], ['Move', '2027-01-18', '2027-01-20'], ['Ramadan', '2027-02-08', '2027-03-09'],
    ]);
  });
  it("leaves out a term's own focus hours: the term already shows", () => {
    const term = { id: 'w', spaceId: 'uci', name: 'Winter 2027', start: '2027-01-03', end: '2027-03-12', updatedAt: '' } as Term;
    const hours = (label: string, from: string, to: string) => ({ id: `o${++n}`, label, from, to, ranges: {} } as unknown as FocusOverride);
    const left = (o: FocusOverride) => barsOf({ tasks: [], overrides: [o], terms: [term] }).length;
    expect(left(hours('Winter 2027', '2027-01-03', '2027-03-12'))).toBe(0);
    expect(left(hours('Early mornings', '2027-01-03', '2027-03-12'))).toBe(0); // renamed
    expect(left(hours('Winter 2027', '2027-01-04', '2027-03-19'))).toBe(0); // the term's dates changed since
    expect(left(hours('Finals', '2027-03-06', '2027-03-12'))).toBe(1); // part of a term says something new
    expect(left(hours('Ramadan', '2027-02-08', '2027-03-09'))).toBe(1);
  });
  it('gives overlapping bars rows of their own and reuses a free row', () => {
    const bar = (key: string, from: string, to: string) => ({ key, title: key, from, to });
    const lanes = lanesOf([bar('a', '2027-01-17', '2027-01-19'), bar('b', '2027-01-18', '2027-01-23'), bar('c', '2027-01-20', '2027-01-21'), bar('z', '2027-02-01', '2027-02-02')], '2027-01-17', '2027-01-23');
    expect(lanes.map((x) => [x.bar.key, x.lane])).toEqual([['a', 0], ['b', 1], ['c', 0]]);
  });
});

describe('the Year grid', () => {
  const winter: Term = { id: 'w', spaceId: 'uci', name: 'Winter', start: '2027-01-04', end: '2027-03-19', finals: '2027-03-15', updatedAt: '' };
  it('shades a day with the shortest thing on it and lists what is due', () => {
    const long = task({ title: 'Thesis', doDate: '2027-01-01', doEnd: '2027-03-01' }), short = task({ title: 'Trip', doDate: '2027-01-15', doEnd: '2027-01-18' });
    const y = yearDays({ tasks: [long, short, task({ title: 'Form', dueAt: '2027-01-16' })], overrides: [], terms: [] }, '2026-08-01', '2027-07-31');
    expect([y.get('2027-01-14')?.bar?.title, y.get('2027-01-16')?.bar?.title, y.get('2027-01-19')?.bar?.title]).toEqual(['Thesis', 'Trip', 'Thesis']);
    expect(y.get('2027-01-16')?.due.map((t) => t.title)).toEqual(['Form']);
  });
  it('finds the term on a day and its finals', () => {
    expect(termOn([winter], 'uci', '2027-03-14')?.finals).toBe(false);
    expect(termOn([winter], 'uci', '2027-03-15')?.finals).toBe(true);
    expect(termOn([winter], 'uci', '2027-03-20')).toBeUndefined();
    expect(termOn([{ ...winter, finals: undefined }], 'uci', '2027-03-19')?.finals).toBe(false);
  });
  it('says what a day is about, leaving out what repeats', () => {
    const d = data({
      tasks: [task({ title: 'Trip', doDate: '2027-03-14', doEnd: '2027-03-16' }), task({ title: 'Gym', doDate: '2027-01-04', recurrence: 'FREQ=DAILY', showAhead: true }), task({ title: 'Form', dueAt: '2027-03-15T17:00' })],
      events: [event({ title: 'Dentist', start: '2027-03-15T09:00', end: '2027-03-15T10:00' }), event({ title: 'Lecture', rrule: 'FREQ=DAILY', start: '2027-01-04T10:00', end: '2027-01-04T11:00' })],
      terms: [winter],
    });
    expect(aboutDay(d, '2027-03-15', { today }).map((r) => [r.title, r.note])).toEqual([['Form', 'due 5 PM'], ['Trip', 'day 2 of 3'], ['Dentist', '09:00'], ['Winter', 'finals']]);
  });
});

describe('months and school years', () => {
  it('steps months across years', () => {
    expect([stepMonth('2026-12', 1), stepMonth('2027-01', -1), stepMonth('2027-01', 12)]).toEqual(['2027-01', '2026-12', '2028-01']);
    expect(monthTitle('2027-01')).toBe('January 2027');
    expect(daysOfMonth('2028-02')).toHaveLength(29);
  });
  it('runs a school year August to July', () => {
    expect([schoolYearOf('2026-07-31'), schoolYearOf('2026-08-01'), schoolYearOf('2027-07-31')]).toEqual([2025, 2026, 2026]);
    const m = schoolMonths(2026);
    expect([m[0], m[5], m[11]]).toEqual(['2026-08', '2027-01', '2027-07']);
  });
  it('takes the month from the second week on screen', () => {
    expect(monthOfTopWeek('2026-12-21')).toBe('2026-12');
    expect(monthOfTopWeek('2026-12-28')).toBe('2027-01');
  });
});

describe('Islamic dates', () => {
  it('uses the civil calendar', () => {
    expect(hijri('2026-12-11')).toEqual({ day: 1, month: 'Rajab' });
    expect(hijri('2027-01-10')).toEqual({ day: 1, month: 'Sha’ban' });
  });
});
