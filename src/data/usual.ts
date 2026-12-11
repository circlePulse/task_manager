// A repeating task's usual time (spec/SCHEDULE.md, decision 3): each of its days from today on
// gets a real block at that time, so every app (the iPhone too) shows, moves and ticks it like any
// other. Each has a fixed id per task and day, so two devices make the same record, and it's made
// with the oldest stamp, so a change anyone has made to it wins. Deleting one leaves that day
// without a block (its record stays deleted). Changing the usual time moves the days ahead whose
// block is still where the old time put it; clearing it removes those.
import { store, getSettings, now } from './app';
import type { Task } from './types';
import { addDays, fromMinutes, toMinutes, ymd } from '../lib/dates';
import { isDoneOn, kindOf, occursOn } from '../lib/occur';

const OLDEST = '1970-01-01T00:00:00.000Z';
/** Days ahead (from today) that get their block. */
export const USUAL_DAYS = 21;

export const usualId = (taskId: string, day: string) => `usual-${taskId}-${day}`;

/** The block's times on `day` for a usual time and length. */
function at(day: string, usualAt: string, len: number) {
  const s = toMinutes(usualAt), e = Math.min(s + Math.max(len, 5), 1439);
  return { start: `${day}T${fromMinutes(s)}`, end: `${day}T${fromMinutes(e)}` };
}
const lengthOf = (t: Pick<Task, 'estimate'>) => t.estimate || getSettings().defaultBlockMinutes;
const hasUsual = (t: Task) => !t.deletedAt && t.status === 'open' && !!t.usualAt && kindOf(t) === 'repeat';

/** Make the missing blocks for days `from`..`to` (today on), and drop untouched ones off its days. */
export function ensureUsualBlocks(from?: string, to?: string) {
  const today = ymd(now());
  const a = !from || from < today ? today : from;
  const b = to ?? addDays(today, USUAL_DAYS - 1);
  if (b < a) return;
  const tasks = store.all('tasks').filter(hasUsual);
  if (!tasks.length) return;
  const blocks = store.all('blocks');
  for (const t of tasks) {
    const own = blocks.filter((x) => x.taskId === t.id);
    for (const x of own) {
      const day = x.start.slice(0, 10);
      // A day it's no longer on (the rule changed, or the day was skipped): its untouched block goes.
      if (x.id.startsWith(`usual-${t.id}-`) && day >= today && !x.doneAt && !occursOn(t, day, today) && sameTimes(x, at(day, t.usualAt!, lengthOf(t)))) store.remove('blocks', x.id);
    }
    for (let d = a; d <= b; d = addDays(d, 1)) {
      if (!occursOn(t, d, today) || isDoneOn(t, d)) continue;
      if (store.peek('blocks', usualId(t.id, d)) || own.some((x) => x.start.startsWith(d))) continue;
      store.write('blocks', usualId(t.id, d), { taskId: t.id, ...at(d, t.usualAt!, lengthOf(t)) }, { at: OLDEST });
    }
  }
}

const sameTimes = (x: { start: string; end: string }, y: { start: string; end: string }) => x.start === y.start && x.end === y.end;

/**
 * Set (or clear) a task's usual time and length. The days ahead follow: blocks still at the old
 * time move, the rest stay; setting one again brings back the days cleared. Returns Undo.
 */
export function setUsual(taskId: string, usualAt: string | undefined, len?: number): () => void {
  const t = store.get('tasks', taskId);
  if (!t) return () => {};
  const before = { usualAt: t.usualAt, estimate: t.estimate };
  const saved = store.all('blocks').filter((x) => x.taskId === taskId).map((x) => ({ ...x }));
  const today = ymd(now());
  const oldLen = lengthOf(t), newLen = len ?? oldLen;
  store.write('tasks', taskId, { usualAt, estimate: usualAt ? newLen : t.estimate });
  for (const x of store.all('blocks').filter((x) => x.taskId === taskId && x.id.startsWith(`usual-${taskId}-`))) {
    const day = x.start.slice(0, 10);
    if (day < today || x.doneAt || !t.usualAt || !sameTimes(x, at(day, t.usualAt, oldLen))) continue;
    if (usualAt) store.write('blocks', x.id, at(day, usualAt, newLen));
    else store.remove('blocks', x.id);
  }
  // Newly set: the days ahead that were cleared get their block back.
  if (usualAt && !t.usualAt) {
    for (let d = today; d < addDays(today, USUAL_DAYS); d = addDays(d, 1)) {
      const r = store.peek('blocks', usualId(taskId, d));
      if (r?.deletedAt && r.taskId === taskId && occursOn(t, d, today) && !isDoneOn(t, d)) store.write('blocks', r.id, { deletedAt: undefined, ...at(d, usualAt, newLen) } as never);
    }
  }
  ensureUsualBlocks();
  return () => {
    store.write('tasks', taskId, before);
    const keep = new Set(saved.map((x) => x.id));
    for (const x of saved) store.write('blocks', x.id, { start: x.start, end: x.end, deletedAt: undefined } as never);
    for (const x of store.all('blocks')) if (x.taskId === taskId && !keep.has(x.id)) store.remove('blocks', x.id);
  };
}
