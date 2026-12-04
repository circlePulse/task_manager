// The task rail groups (spec §3.3). Lists are organised by do day.
import type { Task } from '../data/types';
import { daysBetween } from './dates';
import { lastDoDay } from './span';

export interface RailItem {
  task: Task;
  /** For a task rolled over from a past do day: the original do day. */
  rolledFrom?: string;
}

export interface RailGroups {
  today: RailItem[];
  needsDay: RailItem[];
  later: RailItem[];
  inbox: RailItem[];
}

/** Done tasks stay visible (struck through) until the end of the day they were completed. */
export function visibleToday(t: Task, todayStr: string): boolean {
  if (t.deletedAt) return false;
  if (t.status === 'open') return true;
  return !!t.completedAt && t.completedAt.slice(0, 10) === todayStr;
}

const byOrder = (a: RailItem, b: RailItem) =>
  a.task.order - b.task.order || a.task.createdAt.localeCompare(b.task.createdAt);

export function groupTasks(tasks: Task[], todayStr: string, spaceFilter?: string): RailGroups {
  const g: RailGroups = { today: [], needsDay: [], later: [], inbox: [] };
  for (const t of tasks) {
    if (!visibleToday(t, todayStr)) continue;
    if (spaceFilter && t.spaceId !== spaceFilter) continue;
    // A subtask with no dates lives on its parent's page, not in the Inbox.
    if (t.parentId && !t.doDate && !t.dueAt) continue;
    if (t.doDate) {
      const d = daysBetween(todayStr, t.doDate);
      if (d <= 0) {
        // A done task from an earlier do day only shows if it was completed today. A multi-day
        // task only rolls over once its last day has passed.
        const last = lastDoDay(t)!;
        g.today.push({ task: t, rolledFrom: last < todayStr && t.status === 'open' ? last : undefined });
      } else g.later.push({ task: t });
    } else if (t.dueAt) g.needsDay.push({ task: t });
    else g.inbox.push({ task: t });
  }
  // Open tasks in their order; finished ones sink to the bottom, most recent first.
  g.today.sort((a, b) => {
    const da = a.task.status === 'done', db = b.task.status === 'done';
    if (da !== db) return da ? 1 : -1;
    return da ? (b.task.completedAt ?? '').localeCompare(a.task.completedAt ?? '') : byOrder(a, b);
  });
  g.needsDay.sort((a, b) => a.task.dueAt!.localeCompare(b.task.dueAt!) || byOrder(a, b));
  g.later.sort((a, b) => a.task.doDate!.localeCompare(b.task.doDate!) || byOrder(a, b));
  g.inbox.sort(byOrder);
  return g;
}
