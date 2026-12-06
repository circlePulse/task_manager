import { expect, it } from 'vitest';
import type { Task } from '../data/types';
import { leftToday } from '../lib/group';

const today = '2026-12-05';
let n = 0;
const task = (p: Partial<Task>): Task => ({ id: `t${n++}`, title: 'x', status: 'open', order: n, createdAt: '2026-12-01T09:00', updatedAt: '2026-12-01T09:00', ...p } as Task);
const blocksFor = (...ids: string[]) => new Map(ids.map((id) => [id, [{ start: `${today}T13:00` }]]));

it('a day like Dec 5: Scheduled counts, Anki counts once, Quran and Final Paper do not', () => {
  const quran = task({ title: 'Quran', doDate: today, recurrence: 'FREQ=DAILY' });
  const front2 = task({ parentId: quran.id, title: 'Front 2' });
  const anki = task({ title: 'Anki', doDate: today, recurrence: 'FREQ=DAILY' });
  const ankiParts = Array.from({ length: 8 }, (_, k) => task({ parentId: anki.id, title: `Deck ${k}` }));
  const paper = task({ title: 'Final Paper', doDate: today, doEnd: '2026-12-08' });
  // Today's three parts are scheduled; the other five are on the paper's later days.
  const paperToday = ['Choose thesis', 'Skeleton outline', 'Compile sources'].map((title) => task({ parentId: paper.id, title, partDay: 0 }));
  const paperLater = Array.from({ length: 5 }, (_, k) => task({ parentId: paper.id, title: `Later ${k}`, partDay: 1 + (k % 3) }));
  const workout = task({ title: 'Workout', doDate: today });
  const workoutParts = Array.from({ length: 4 }, (_, k) => task({ parentId: workout.id, title: `Set ${k}` }));
  const doneToday = task({ title: 'Prepare for Final', doDate: today, status: 'done', completedAt: `${today}T09:00` });
  const tasks = [quran, front2, anki, ...ankiParts, paper, ...paperToday, ...paperLater, workout, ...workoutParts, doneToday];
  const blocks = blocksFor(front2.id, ...paperToday.map((p) => p.id), workout.id);
  // Scheduled: Front 2, the paper's three parts, Workout = 5; plus Anki = 6.
  expect(leftToday(tasks, today, blocks)).toEqual({ left: 6, done: 1 });
});

it('a plain task counts once, in Today or in Scheduled', () => {
  const a = task({ doDate: today }), b = task({ doDate: today });
  expect(leftToday([a, b], today, blocksFor(b.id)).left).toBe(2);
});

it('a task whose parts are all ticked is left out (nothing left of it that day), its ticked parts counted done', () => {
  const q = task({ title: 'Quran', doDate: today });
  expect(leftToday([q, task({ parentId: q.id, status: 'done', completedAt: `${today}T09:00` })], today, new Map())).toEqual({ left: 0, done: 1 });
});

it('a part kept to another weekday does not count today', () => {
  const q = task({ title: 'Quran', doDate: today });
  // Dec 5 2026 is a Saturday (6); this part is Fridays only, so Quran has no parts today.
  expect(leftToday([q, task({ parentId: q.id, partWeekdays: [5] })], today, new Map()).left).toBe(1);
});

it('a multi-day task with some parts scheduled today and some not counts only the scheduled ones', () => {
  const paper = task({ title: 'Final Paper', doDate: today, doEnd: '2026-12-08' });
  const parts = Array.from({ length: 8 }, (_, k) => task({ parentId: paper.id, title: `Part ${k}` }));
  expect(leftToday([paper, ...parts], today, blocksFor(parts[0].id, parts[1].id, parts[2].id)).left).toBe(3);
});

import { groupTasks } from '../lib/group';

it('a part with its own days is listed in Later on its next day; on the day it is under its parent', () => {
  const quran = task({ title: 'Quran', doDate: today, recurrence: 'FREQ=DAILY' });
  const kahf = task({ parentId: quran.id, title: 'Kahf', partWeekdays: [5] }); // Fridays
  const front = task({ parentId: quran.id, title: 'Front 2' }); // every day: never in Later
  const later = groupTasks([quran, kahf, front], today).later;
  expect(later.map((i) => [i.task.title, i.on])).toEqual([['Kahf', '2026-12-11']]);
  // On Friday it's under Quran, not in Later.
  const fri = '2026-12-11';
  expect(groupTasks([{ ...quran, doDate: fri }, kahf, front], fri).later).toEqual([]);
});

it('a part pinned to a later day of a multi-day task is in Later on that day', () => {
  const paper = task({ title: 'Paper', doDate: today, doEnd: '2026-12-08' });
  const d3 = task({ parentId: paper.id, title: 'Draft', partDay: 2 });
  expect(groupTasks([paper, d3], today).later.map((i) => i.on)).toEqual(['2026-12-07']);
});
