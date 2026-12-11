// Turning an event into a task and back, and adding an event from quick add (spec/SCHEDULE.md
// decisions 4 and 7). Tick it off = task; show up = event. Each keeps the title, space, days and
// time; each returns Undo.
import { addTask, getSettings, newId, now, store, subtasksOf } from './app';
import type { CalEvent, Task } from './types';
import type { Parsed } from '../lib/parse';
import { fromMinutes, minutesOf, parseLocal, toMinutes, ymd } from '../lib/dates';
import { firstOccurrence } from '../lib/repeat';
import { setUsual } from './usual';

const pickSpace = (prefer?: string) => {
  const spaces = store.all('spaces');
  return (prefer && spaces.find((s) => s.id === prefer)) || spaces.find((s) => /personal/i.test(s.name)) || spaces[0];
};
const lengthOf = (ev: Pick<CalEvent, 'start' | 'end'>) => Math.max(5, Math.round((parseLocal(ev.end).getTime() - parseLocal(ev.start).getTime()) / 60000));
/** A task's rule without an end (a task ends by being finished). */
const taskRule = (rrule: string) => rrule.split(';').filter((p) => !/^(UNTIL|COUNT)=/.test(p)).join(';');

/** Can this repeating task become a routine? Not one counted from when it's done, nor a parent. */
export function routineBlocker(t: Task): string | undefined {
  if (t.repeatAfter) return 'It repeats counted from when it\'s done; a routine needs fixed days.';
  if (!t.recurrence) return 'It doesn\'t repeat.';
  if (subtasksOf(t.id).length) return 'It has subtasks; a routine can\'t hold them.';
}

/** Quick add with "@": an event at the time typed (a routine when it repeats). Returns its id. */
export function addEventFromParsed(p: Parsed): { id: string; undo: () => void } | undefined {
  const space = pickSpace(p.spaceId);
  if (!space || !p.title) return undefined;
  const today = ymd(now());
  const len = p.estimate || getSettings().defaultBlockMinutes;
  const day = p.recurrence ? firstOccurrence(p.recurrence, undefined, p.doDate ?? today) : p.block?.start.slice(0, 10) ?? p.doDate ?? today;
  const s = p.block ? minutesOf(p.block.start) : p.usualAt ? toMinutes(p.usualAt) : 9 * 60;
  const e = p.block ? minutesOf(p.block.end) : Math.min(s + len, 1439);
  const id = newId();
  store.write('events', id, {
    spaceId: space.id, courseId: p.courseId, kind: p.recurrence ? 'recurring' : 'custom', title: p.title,
    start: `${day}T${fromMinutes(s)}`, end: `${day}T${fromMinutes(e)}`, rrule: p.recurrence,
  });
  return { id, undo: () => store.remove('events', id) };
}

/** Make it a task: a routine becomes a repeating task with that usual time; a one-off event, a task with a block. */
export function eventToTask(ev: CalEvent): { id: string; undo: () => void } {
  const today = ymd(now());
  const len = lengthOf(ev);
  const date = ev.start.slice(0, 10);
  let id: string;
  if (ev.rrule) {
    const recurrence = taskRule(ev.rrule);
    id = addTask({ title: ev.title, spaceId: ev.spaceId, courseId: ev.courseId, recurrence, doDate: firstOccurrence(recurrence, undefined, date > today ? date : today), estimate: len });
    const skip = (ev.exdates ?? []).filter((d) => d >= today);
    if (skip.length) store.write('tasks', id, { skipDays: skip });
    setUsual(id, ev.start.slice(11, 16), len);
  } else {
    id = addTask({ title: ev.title, spaceId: ev.spaceId, courseId: ev.courseId, doDate: date, estimate: len, block: { start: ev.start.slice(0, 16), end: ev.end.slice(0, 16) } });
  }
  store.remove('events', ev.id);
  return {
    id,
    undo: () => {
      store.write('events', ev.id, { deletedAt: undefined });
      for (const b of store.all('blocks')) if (b.taskId === id) store.remove('blocks', b.id);
      store.remove('tasks', id);
    },
  };
}

/** Make it a routine: a repeating task (fixed days, no subtasks) becomes a weekly event, no checkbox. */
export function taskToRoutine(t: Task): { id: string; undo: () => void } | undefined {
  if (routineBlocker(t)) return undefined;
  const space = pickSpace(t.spaceId);
  if (!space) return undefined;
  const today = ymd(now());
  const len = t.estimate || getSettings().defaultBlockMinutes;
  const s = t.usualAt ? toMinutes(t.usualAt) : 9 * 60;
  const day = firstOccurrence(t.recurrence, undefined, t.doDate && t.doDate > today ? t.doDate : today);
  const id = newId();
  store.write('events', id, {
    spaceId: space.id, courseId: t.courseId, kind: 'recurring', title: t.title,
    start: `${day}T${fromMinutes(s)}`, end: `${day}T${fromMinutes(Math.min(s + len, 1439))}`, rrule: t.recurrence,
    exdates: (t.skipDays ?? []).filter((d) => d >= today),
  });
  // Its blocks from today on go (the routine is on the calendar now); the past stays in its history.
  const gone = store.all('blocks').filter((b) => b.taskId === t.id && !b.doneAt && b.start.slice(0, 10) >= today).map((b) => b.id);
  for (const b of gone) store.remove('blocks', b);
  store.remove('tasks', t.id);
  return {
    id,
    undo: () => {
      store.write('tasks', t.id, { deletedAt: undefined });
      for (const b of gone) store.write('blocks', b, { deletedAt: undefined });
      store.remove('events', id);
    },
  };
}

