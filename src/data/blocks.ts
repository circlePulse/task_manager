// Ticking time blocks off, and tidying a task's blocks when a day or the task is finished early.
// Each change returns a function that undoes it.
import { getSettings, newId, now, store, subtasksOf } from './app';
import type { TimeBlock } from './types';
import { localDT, localDTs } from '../lib/dates';
import { gaps, settlePlan, workedOn } from '../lib/blocks';

/**
 * Tick a block done (or not). With `log` (and the setting on), the part of the block that has
 * passed and no timer covered is logged as tracked time on the task.
 */
export function setBlockDone(id: string, done: boolean, { log = true } = {}): () => void {
  const b = store.get('blocks', id);
  if (!b) return () => {};
  const before = b.doneAt;
  if (!done) {
    const logged = store.all('entries').filter((e) => e.blockId === id);
    store.write('blocks', id, { doneAt: undefined });
    for (const e of logged) store.remove('entries', e.id);
    return () => {
      store.write('blocks', id, { doneAt: before });
      for (const e of logged) store.write('entries', e.id, { deletedAt: undefined });
    };
  }
  const at = now();
  store.write('blocks', id, { doneAt: localDT(at) });
  const added: string[] = [];
  if (log && getSettings().logBlockTime) {
    const from = new Date(b.start).getTime(), to = Math.min(new Date(b.end).getTime(), at.getTime());
    for (const [s, e] of to > from ? gaps(from, to, store.all('entries'), localDTs(at)) : []) {
      const eid = newId();
      store.write('entries', eid, { taskId: b.taskId, start: localDTs(new Date(s)), end: localDTs(new Date(e)), source: 'manual', blockId: id });
      added.push(eid);
    }
  }
  return () => {
    store.write('blocks', id, { doneAt: before });
    for (const eid of added) store.remove('entries', eid);
  };
}

/**
 * A day (of a multi-day task) or the whole task is done early: tick its blocks already under
 * way, drop the ones still to come. With time tracked on it that day (on it, its parent or its
 * subtasks), a day done ahead of its blocks keeps the first, ticked (lib/blocks.ts settlePlan).
 */
export function settleBlocks(taskId: string, scope: { day: string } | 'task'): () => void {
  const at = localDT(now());
  const family = [taskId, store.get('tasks', taskId)?.parentId, ...subtasksOf(taskId).map((k) => k.id)].filter((x): x is string => !!x);
  const worked = workedOn(store.all('entries'), family, scope === 'task' ? at.slice(0, 10) : scope.day, at);
  const { tick, remove } = settlePlan(store.all('blocks'), taskId, scope, at, worked);
  const removed: TimeBlock[] = remove.map((id) => store.get('blocks', id)).filter((b): b is TimeBlock => !!b);
  for (const id of tick) store.write('blocks', id, { doneAt: at });
  for (const b of removed) store.remove('blocks', b.id);
  return () => {
    for (const id of tick) store.write('blocks', id, { doneAt: undefined });
    for (const b of removed) store.write('blocks', b.id, { deletedAt: undefined });
  };
}
