// Time-tracking summaries for the Stats views.
import type { Course, Space, Task, TimeEntry } from '../data/types';
import { addDays } from './dates';

const dur = (e: TimeEntry, at: Date) => Math.max(0, (e.end ? new Date(e.end).getTime() : at.getTime()) - new Date(e.start).getTime());

/** Tracked time in each of the `weeks` weeks ending with the one starting `thisWeek` (oldest first). */
export function weeklyTotals(entries: TimeEntry[], thisWeek: string, weeks: number, at: Date): { start: string; ms: number }[] {
  const out = Array.from({ length: weeks }, (_, i) => ({ start: addDays(thisWeek, -7 * (weeks - 1 - i)), ms: 0 }));
  const first = out[0].start;
  const end = addDays(thisWeek, 7);
  for (const e of entries) {
    const d = e.start.slice(0, 10);
    if (d < first || d >= end) continue;
    const i = Math.floor((Date.parse(d) - Date.parse(first)) / (7 * 86400000));
    if (out[i]) out[i].ms += dur(e, at);
  }
  return out;
}

export interface ClassTotal { key: string; label: string; color?: string; ms: number }

/** Tracked time between two dates (inclusive), by class; tasks without a class count under their space. */
export function totalsByClass(entries: TimeEntry[], tasks: Task[], courses: Course[], spaces: Space[], from: string, to: string, at: Date): ClassTotal[] {
  const taskMap = new Map(tasks.map((t) => [t.id, t]));
  const courseMap = new Map(courses.map((c) => [c.id, c]));
  const spaceMap = new Map(spaces.map((s) => [s.id, s]));
  const totals = new Map<string, ClassTotal>();
  for (const e of entries) {
    const d = e.start.slice(0, 10);
    if (d < from || d > to) continue;
    const t = e.taskId ? taskMap.get(e.taskId) : undefined;
    // Time from the Timer section can be on a class or a space with no task.
    const courseId = t ? t.courseId : e.courseId;
    const c = courseId ? courseMap.get(courseId) : undefined;
    const s = spaceMap.get(c?.spaceId ?? (t ? t.spaceId : e.spaceId) ?? '');
    const key = c ? `c:${c.id}` : s ? `s:${s.id}` : 'none';
    const label = c?.name ?? (s ? `${s.name} (no class)` : 'No class');
    const cur = totals.get(key) ?? { key, label, color: s?.color, ms: 0 };
    cur.ms += dur(e, at);
    totals.set(key, cur);
  }
  return [...totals.values()].filter((x) => x.ms >= 60000).sort((a, b) => b.ms - a.ms);
}
