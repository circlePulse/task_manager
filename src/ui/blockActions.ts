// What you can do to a time block on the calendar without opening its task: start the timer,
// tick it off, remove it, move it to tomorrow, duplicate it. Each shows a toast with Undo.
import { getTimer, moveBlock, newId, now, setDayDone, store, subtasksOf, updateTask } from '../data/app';
import { setBlockDone } from '../data/blocks';
import { isRunning, pauseTimer, resumeTimer, startTimer } from '../data/timer';
import type { TimeBlock } from '../data/types';
import { addDays, dayName, fmtLongDate, fmtMonthDay, fmtRange, fmtTime, fromMinutes, minutesOf, ymd } from '../lib/dates';
import { dayBlocksDone } from '../lib/blocks';
import { doneDaysOf, hasDayMarks, isCyclic, isDoneOn } from '../lib/occur';
import { toast } from './state';
import { completeWithUndo } from './TaskCard';

export const blockTime = (b: TimeBlock) => fmtRange(b.start.slice(11, 16), b.end.slice(11, 16));

/**
 * A block dragged on the calendar: to another time or day (its task's day can follow: moveBlock),
 * or by its top or bottom edge, which changes only its times.
 */
export function changeBlock(b: TimeBlock, start: string, end: string) {
  const t = store.get('tasks', b.taskId);
  const was = { start: b.start, end: b.end }, doDate = t?.doDate;
  if (!t || (start === was.start.slice(0, 16) && end === was.end.slice(0, 16))) return;
  const len = (x: { start: string; end: string }) => minutesOf(x.end) - minutesOf(x.start);
  const day = start.slice(0, 10), moved = len(was) === len({ start, end });
  if (moved) moveBlock(b.id, start, end); else store.write('blocks', b.id, { start, end });
  const text = moved ? `Moved ${t.title} to ${day === was.start.slice(0, 10) ? '' : `${fmtLongDate(day)}, `}${fmtTime(start.slice(11, 16))}` : `${t.title} is now ${fmtRange(start.slice(11, 16), end.slice(11, 16))}`;
  toast(text, () => {
    store.write('blocks', b.id, was);
    if (store.get('tasks', t.id)?.doDate !== doDate) updateTask(t.id, { doDate }, { keepBlocks: true });
  }, undefined, { through: true });
}

/** ▶: start the task's plain timer (it counts up), or pause / resume it if it's this task's. */
export function toggleBlockTimer(taskId: string) {
  const t = getTimer();
  if (t.mode !== 'idle' && t.taskId === taskId) { if (isRunning(t)) pauseTimer(); else resumeTimer(); }
  else startTimer(taskId, 'stopwatch');
}

/** The stopwatch icon: a pomodoro on the task. */
export const startPomodoro = (taskId: string) => startTimer(taskId, 'pomodoro');

/**
 * Tick a block off. The last of the task's blocks that day rolls up, at once, with Undo in the
 * toast: a repeating or multi-day task (or a part of one) is done for that day; anything else is
 * finished, unless it has subtasks still open: then it stays open, and the toast offers to finish.
 */
export async function tickBlock(b: TimeBlock, { log = true } = {}) {
  const t = store.get('tasks', b.taskId);
  if (!t) return;
  const undo = setBlockDone(b.id, true, { log });
  const day = b.start.slice(0, 10);
  toast(`Done: ${t.title} ${blockTime(b)}`, undo);
  if (t.status === 'done' || !dayBlocksDone(store.all('blocks'), t.id, day)) return;
  // The day's last block: roll up.
  const parent = t.parentId ? store.get('tasks', t.parentId) : undefined;
  const today = ymd(now());
  const when = day === today ? 'today' : `${dayName(day)} ${fmtMonthDay(day)}`;
  if (isCyclic(t, parent) || hasDayMarks(t)) {
    // A repeating or multi-day task, or a part of one: that day.
    if (isDoneOn(t, day, parent)) return;
    await completeWithUndo(store.get('tasks', t.id)!, { day, asked: true, forDay: true, say: { text: `${t.title} done for ${when}`, sub: `Its last block ${day === today ? 'today' : 'that day'}` } });
    return;
  }
  const open = subtasksOf(t.id).filter((k) => k.status === 'open').length;
  // Subtasks still open: nothing is finished behind your back.
  if (open) {
    toast(`${t.title} kept open`, () => { completeWithUndo(store.get('tasks', t.id)!, { finish: true, asked: true }); }, 'Finish anyway',
      { sub: `${open === 1 ? '1 subtask' : `${open} subtasks`} still open`, sticky: false });
    return;
  }
  await completeWithUndo(store.get('tasks', t.id)!, { finish: true, asked: true, say: { text: `Finished ${t.title}`, sub: 'That was its last block' } });
}

/** Untick a block (and the day it completed, for a task on more than one day). */
export function untickBlock(b: TimeBlock) {
  const t = store.get('tasks', b.taskId);
  const day = b.start.slice(0, 10);
  // Unticking a block unticks its day (a repeating or multi-day task, or a part of one).
  const wasDay = !!t && (isCyclic(t, t.parentId ? store.get('tasks', t.parentId) : undefined) || hasDayMarks(t)) && doneDaysOf(t).has(day);
  const undo = setBlockDone(b.id, false);
  if (wasDay && t) setDayDone(t.id, day, false);
  toast(`Not done: ${t?.title ?? 'block'} ${blockTime(b)}`, () => { undo(); if (wasDay && t) setDayDone(t.id, day, true); });
}

export function removeBlock(b: TimeBlock) {
  store.remove('blocks', b.id);
  toast(`Removed the ${blockTime(b)} block`, () => store.write('blocks', b.id, { deletedAt: undefined }));
}

/** Same time tomorrow (the task's do day follows if it's the only block). */
export function blockToTomorrow(b: TimeBlock) {
  const t = store.get('tasks', b.taskId);
  const before = { start: b.start, end: b.end, doDate: t?.doDate, doEnd: t?.doEnd };
  moveBlock(b.id, addDays(b.start.slice(0, 10), 1) + b.start.slice(10), addDays(b.end.slice(0, 10), 1) + b.end.slice(10));
  toast(`Moved to tomorrow, ${blockTime(b)}`, () => {
    store.write('blocks', b.id, { start: before.start, end: before.end });
    if (t) store.write('tasks', t.id, { doDate: before.doDate, doEnd: before.doEnd });
  });
}

/** Another block of the same length right after this one. */
export function duplicateBlock(b: TimeBlock) {
  const len = minutesOf(b.end) - minutesOf(b.start);
  const s = minutesOf(b.end), e = Math.min(s + len, 1439);
  if (e <= s) return;
  const id = newId();
  const day = b.start.slice(0, 10);
  store.write('blocks', id, { taskId: b.taskId, start: `${day}T${fromMinutes(s)}`, end: `${day}T${fromMinutes(e)}` });
  toast(`Added ${fmtRange(fromMinutes(s), fromMinutes(e))}`, () => store.remove('blocks', id));
}

