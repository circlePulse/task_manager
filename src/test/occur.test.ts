// The day model against the shared cases (spec/fixtures/days.json); the iPhone app checks the same.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { addDays } from '../lib/dates';
import { dayLists, doneDaysOf, isDoneOn, leftOn, nextOpenDay, occursOn, type DayItem } from '../lib/occur';
import type { Task } from '../data/types';

const fx = JSON.parse(readFileSync('spec/fixtures/days.json', 'utf8'));
const build = (patch: Record<string, Partial<Task>> = {}) => {
  const tasks: Task[] = fx.tasks.map((t: Partial<Task>, i: number) => ({ status: 'open', order: i, createdAt: '2027-01-01T00:00', updatedAt: '', ...t, ...patch[t.id!] }));
  const blocks = new Map<string, { start: string; doneAt?: string }[]>();
  for (const b of fx.blocks) blocks.set(b.taskId, [...(blocks.get(b.taskId) ?? []), b]);
  return { tasks, blocks };
};
const show = (xs: DayItem[]) => xs.map((i) => i.task.id + (i.on ? `@${i.on.slice(5)}` : '') + (i.rolledFrom ? `<${i.rolledFrom.slice(5)}` : '') + (i.at ? `@${i.at.slice(11)}` : ''));

// The multi-day cases (parts done once, carried, placed on any day), in the same format.
const spans = JSON.parse(readFileSync('spec/fixtures/spans.json', 'utf8'));
describe('multi-day parts (shared cases)', () => {
  for (const c of spans.cases) {
    it(c.name, () => {
      const tasks: Task[] = spans.tasks.map((t: Partial<Task>, i: number) => ({ status: 'open', order: i, createdAt: '2027-01-01T00:00', updatedAt: '', ...t }));
      const blocks = new Map<string, { start: string; doneAt?: string }[]>();
      for (const b of spans.blocks) blocks.set(b.taskId, [...(blocks.get(b.taskId) ?? []), b]);
      const L = dayLists(tasks, blocks, c.day, spans.today);
      expect({ calendar: show(L.calendar), todo: show(L.todo), done: show(L.done), comingUp: show(L.comingUp), inbox: show(L.inbox), routines: show(L.routines) })
        .toEqual({ calendar: c.calendar, todo: c.todo, done: c.done, comingUp: c.comingUp, inbox: c.inbox, routines: c.routines });
      expect(leftOn(tasks, blocks, c.day, spans.today)).toEqual({ left: c.left, done: c.doneCount });
    });
  }
});

for (const [name, file] of [['the rules', 'rules'], ['a block on a day outside its days', 'extra-day']]) describe(`${name} (shared cases)`, () => {
  const rules = JSON.parse(readFileSync(`spec/fixtures/${file}.json`, 'utf8'));
  for (const c of rules.cases) {
    it(c.name, () => {
      const tasks: Task[] = rules.tasks.map((t: Partial<Task>, i: number) => ({ status: 'open', order: i, createdAt: '2027-01-01T00:00', updatedAt: '', ...t }));
      const blocks = new Map<string, { start: string; doneAt?: string }[]>();
      for (const b of rules.blocks) blocks.set(b.taskId, [...(blocks.get(b.taskId) ?? []), b]);
      const L = dayLists(tasks, blocks, c.day, rules.today);
      expect({ calendar: show(L.calendar), todo: show(L.todo), done: show(L.done), comingUp: show(L.comingUp), inbox: show(L.inbox), routines: show(L.routines), planned: show(L.planned) })
        .toEqual({ calendar: c.calendar, todo: c.todo, done: c.done, comingUp: c.comingUp, inbox: c.inbox, routines: c.routines, planned: c.planned });
      expect(leftOn(tasks, blocks, c.day, rules.today)).toEqual({ left: c.left, done: c.doneCount });
    });
  }
});

describe('day model (shared cases)', () => {
  for (const c of fx.cases) {
    it(c.name, () => {
      const { tasks, blocks } = build(c.patch);
      const L = dayLists(tasks, blocks, c.day, fx.today);
      expect({ calendar: show(L.calendar), todo: show(L.todo), done: show(L.done), comingUp: show(L.comingUp), inbox: show(L.inbox), routines: show(L.routines) })
        .toEqual({ calendar: c.calendar, todo: c.todo, done: c.done, comingUp: c.comingUp, inbox: c.inbox, routines: c.routines });
      if (c.planned) expect(show(L.planned)).toEqual(c.planned);
      expect(leftOn(tasks, blocks, c.day, fx.today)).toEqual({ left: c.left, done: c.doneCount });
    });
  }
});

describe('day model', () => {
  const { tasks } = build();
  const t = (id: string) => tasks.find((x) => x.id === id)!;
  it('a skipped day is not a day; a moved day is on its new day only', () => {
    expect(occursOn(t('gym'), '2027-01-13', fx.today)).toBe(false);
    expect(occursOn(t('review'), '2027-01-13', fx.today)).toBe(false);
    expect(occursOn(t('review'), '2027-01-14', fx.today)).toBe(true);
  });
  it('a missed day stays missed: the next open day is ahead', () => {
    expect(nextOpenDay(t('mondays'), fx.today, fx.today)).toBe('2027-01-18');
  });
  it('a part follows its parent, narrowed to its own days', () => {
    expect(occursOn(t('kahf'), '2027-01-15', fx.today, t('quran'))).toBe(true);
    expect(occursOn(t('kahf'), '2027-01-14', fx.today, t('quran'))).toBe(false);
  });
});

describe('a repeating task\'s first day', () => {
  it('counts only if the rule gives it', () => {
    // Sun, Mon, Fri, Sat, first day a Tuesday (2027-01-12): not on that Tuesday, on the Friday.
    const t = { id: 'w', title: 'Workout', status: 'open', createdAt: '', updatedAt: '', order: 0, doDate: '2027-01-12', recurrence: 'FREQ=WEEKLY;BYDAY=SU,MO,FR,SA' } as Task;
    expect(occursOn(t, '2027-01-12', '2027-01-11')).toBe(false);
    expect(occursOn(t, '2027-01-15', '2027-01-11')).toBe(true);
  });
});

describe('a task whose subtasks have days of their own', () => {
  // ALEKS, Tue–Wed; two subtasks with their own days (Tue, Wed), each blocked.
  const T = (p: Partial<Task>) => ({ status: 'open', createdAt: '', updatedAt: '', order: 0, ...p }) as Task;
  const tasks = [
    T({ id: 'aleks', title: 'ALEKS', doDate: '2027-01-12', doEnd: '2027-01-13' }),
    T({ id: 'u1', title: 'Units', parentId: 'aleks', doDate: '2027-01-12' }),
    T({ id: 'u2', title: 'Units', parentId: 'aleks', doDate: '2027-01-13' }),
    T({ id: 'rep', title: 'Workout', doDate: '2027-01-01', recurrence: 'FREQ=DAILY' }),
    T({ id: 'w1', title: 'Pull-ups', parentId: 'rep' }),
  ];
  const blocks = new Map([['w1', [{ start: '2027-01-12T06:00' }]], ['u1', [{ start: '2027-01-12T16:15' }]], ['u2', [{ start: '2027-01-13T12:30' }]]]);
  const ids = (xs: DayItem[]) => xs.map((i) => i.task.id);
  it('covered with a day still to come: Planned (nothing left to plan)', () => {
    const L = dayLists(tasks, blocks, '2027-01-12', '2027-01-12');
    expect(ids(L.todo)).not.toContain('aleks');
    expect(ids(L.comingUp)).not.toContain('aleks');
    expect(ids(L.planned)).toEqual(['aleks']);
  });
  it('covered on its last day: Planned', () => {
    const L = dayLists(tasks, blocks, '2027-01-13', '2027-01-12');
    expect(ids(L.todo)).not.toContain('aleks');
    expect(ids(L.planned)).toContain('aleks');
  });
  it('uncovered ahead: Coming up', () => {
    // No subtasks and no block: still to plan.
    const L = dayLists(tasks.filter((t) => t.parentId !== 'aleks'), new Map(), '2027-01-11', '2027-01-11');
    expect(L.comingUp.find((i) => i.task.id === 'aleks')?.on).toBe('2027-01-12');
  });
  it('a covered repeating task waits in Routines, never Planned', () => {
    const L = dayLists(tasks, blocks, '2027-01-12', '2027-01-12');
    expect(ids(L.routines)).toContain('rep');
    expect(ids(L.planned)).not.toContain('rep');
  });
});

describe('due soon, with no day (spec/RULES.md §5)', () => {
  const T = (p: Partial<Task>) => ({ id: 'x', title: 'x', status: 'open', createdAt: '', updatedAt: '', order: 0, ...p }) as Task;
  it('flags an Inbox task due within the window, or overdue; not one with a day, done, or further out', async () => {
    const { isDueSoon } = await import('../lib/occur');
    const today = '2027-01-13';
    expect(isDueSoon(T({ dueAt: '2027-01-16' }), today, 3)).toBe(true);
    expect(isDueSoon(T({ dueAt: '2027-01-10' }), today, 3)).toBe(true);
    expect(isDueSoon(T({ dueAt: '2027-01-17T09:00' }), today, 3)).toBe(false);
    expect(isDueSoon(T({ dueAt: '2027-01-14', doDate: '2027-01-14' }), today, 3)).toBe(false);
    expect(isDueSoon(T({ dueAt: '2027-01-14', status: 'done' }), today, 3)).toBe(false);
    expect(isDueSoon(T({ dueAt: '2027-01-13' }), today, 0)).toBe(true);
  });
});

describe('nextOpenDay goes from one of the rule\'s days to the next', () => {
  // The day-by-day search it replaced: the two must always agree.
  const slow = (x: Task, from: string, today: string, parent?: Task) => {
    for (let d = from, k = 0; k < (parent ? 400 : 800); k++, d = addDays(d, 1)) if (occursOn(x, d, today, parent) && (parent ? !isDoneOn(x, d, parent) : !doneDaysOf(x).has(d))) return d;
    return undefined;
  };
  it('agrees with looking at every day', () => {
    let seed = 11;
    const r = (n: number) => (seed = (seed * 16807) % 2147483647) % n;
    const today = '2027-01-15', D = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
    for (let i = 0; i < 150; i++) {
      const doDate = addDays(today, r(200) - 150), some = (n: number) => Array.from({ length: r(n) }, () => addDays(today, r(60) - 20));
      const rule = [`FREQ=DAILY;INTERVAL=${1 + r(3)}`, `FREQ=WEEKLY;BYDAY=${D[r(7)]},${D[r(7)]}`, `FREQ=WEEKLY;INTERVAL=2;BYDAY=${D[r(7)]}`, `FREQ=MONTHLY;BYMONTHDAY=${1 + r(31)}`, 'FREQ=YEARLY'][r(5)]
        + ['', '', `;UNTIL=${addDays(today, r(80) - 40).replace(/-/g, '')}T235959Z`, `;COUNT=${1 + r(30)}`][r(4)];
      const p = { id: 'p', updatedAt: '', title: 'p', status: 'open', order: 0, createdAt: '', doDate, recurrence: rule, doneDays: some(12), skipDays: some(5), movedDays: Object.fromEntries(some(4).map((d) => [d, addDays(d, r(9) - 4)])) } as Task;
      const k = { id: 'k', updatedAt: '', title: 'k', status: 'open', order: 0, createdAt: '', parentId: 'p', doneDays: some(6), partWeekdays: r(2) ? [r(7), r(7)] : undefined } as Task;
      const from = addDays(today, r(40) - 10), say = JSON.stringify({ p, k, from });
      expect(nextOpenDay(p, from, today), say).toBe(slow(p, from, today));
      expect(nextOpenDay(k, from, today, p), say).toBe(slow(k, from, today, p));
    }
  });
});
