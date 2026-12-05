import { expect, it } from 'vitest';
import type { Task } from '../data/types';
import { leftToday } from '../lib/group';

const today = '2026-12-05';
let n = 0;
const task = (p: Partial<Task>): Task => ({ id: `t${n++}`, title: 'x', status: 'open', order: n, createdAt: '2026-12-01T09:00', updatedAt: '2026-12-01T09:00', ...p } as Task);

it('counts each task once, and a task with open parts as its parts', () => {
  const paper = task({ title: 'Final Paper', doDate: today, doEnd: '2026-12-08' });
  const tasks = [
    task({ title: 'Anki', doDate: today }),
    paper,
    task({ parentId: paper.id, title: 'Choose thesis' }),
    task({ parentId: paper.id, title: 'Skeleton outline' }),
    task({ parentId: paper.id, title: 'Done part', status: 'done', completedAt: `${today}T10:00` }),
    task({ title: 'Later', doDate: '2026-12-09' }),
    task({ title: 'Ticked', doDate: today, status: 'done', completedAt: `${today}T08:00` }),
  ];
  expect(leftToday(tasks, today)).toEqual({ left: 3, done: 2 });
});

it('a task whose parts are all ticked counts once until it is finished', () => {
  const q = task({ title: 'Quran', doDate: today });
  expect(leftToday([q, task({ parentId: q.id, status: 'done', completedAt: `${today}T09:00` })], today)).toEqual({ left: 1, done: 1 });
});

it('a part kept to another weekday does not count today', () => {
  const q = task({ title: 'Quran', doDate: today });
  // Dec 5 2026 is a Saturday (6); this part is Fridays only.
  expect(leftToday([q, task({ parentId: q.id, partWeekdays: [5] })], today).left).toBe(1);
});
