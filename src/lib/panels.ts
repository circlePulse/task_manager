// Logic for the Deadlines and Up next panels (kept apart from the UI so it can be tested).
import { addDays, minutesOf, toMinutes } from './dates';

interface T { id: string; title: string; status: string; dueAt?: string; doDate?: string; doEnd?: string; spaceId?: string; deletedAt?: string }

/** Open tasks due in the next `days` days (and any overdue), grouped by due day, soonest first. */
export function deadlines<X extends T>(tasks: X[], today: string, days = 14, space?: string): { day: string | 'overdue'; tasks: X[] }[] {
  const last = addDays(today, days - 1);
  const due = tasks.filter((t) => !t.deletedAt && t.status === 'open' && t.dueAt && t.dueAt.slice(0, 10) <= last && (!space || t.spaceId === space))
    .sort((a, b) => a.dueAt!.localeCompare(b.dueAt!) || a.title.localeCompare(b.title));
  const groups = new Map<string, X[]>();
  for (const t of due) {
    const d = t.dueAt!.slice(0, 10);
    const key = d < today ? 'overdue' : d;
    groups.set(key, [...(groups.get(key) ?? []), t]);
  }
  return [...groups].map(([day, ts]) => ({ day, tasks: ts }));
}

/** How a deadline is planned: on a do day before it's due, too late, or not at all. */
export function planState(t: T): 'planned' | 'late' | 'none' {
  if (!t.doDate) return 'none';
  return (t.doEnd ?? t.doDate) > t.dueAt!.slice(0, 10) ? 'late' : 'planned';
}

export interface NextItem { key: string; start: number; end?: number; title: string; kind: 'event' | 'class' | 'block' | 'focus'; taskId?: string; now?: boolean }

/**
 * What's left of today from `nowMin` on: events and time blocks that haven't ended, and the
 * moments focus hours start or end. Something under way is marked `now`.
 */
export function upNext(
  occ: { event: { id: string; title: string; kind: string }; date: string; start: string; end: string }[],
  blocks: { id: string; taskId: string; start: string; end: string }[],
  tasks: Map<string, T>,
  focus: { start: string; end: string }[],
  today: string, nowMin: number,
): NextItem[] {
  const out: NextItem[] = [];
  for (const o of occ) {
    if (o.date !== today) continue;
    const s = minutesOf(o.start), e = minutesOf(o.end);
    if (e <= nowMin) continue;
    out.push({ key: `e${o.event.id}${o.date}`, start: s, end: e, title: o.event.title, kind: o.event.kind === 'class' ? 'class' : 'event', now: s <= nowMin });
  }
  for (const b of blocks) {
    if (b.start.slice(0, 10) !== today) continue;
    const t = tasks.get(b.taskId);
    if (!t || t.deletedAt || t.status !== 'open') continue;
    const s = minutesOf(b.start), e = minutesOf(b.end);
    if (e <= nowMin) continue;
    out.push({ key: `b${b.id}`, start: s, end: e, title: t.title, kind: 'block', taskId: t.id, now: s <= nowMin });
  }
  for (const r of focus) {
    const s = toMinutes(r.start), e = toMinutes(r.end);
    if (s > nowMin) out.push({ key: `fs${r.start}`, start: s, title: 'Focus hours start', kind: 'focus' });
    if (e > nowMin) out.push({ key: `fe${r.end}`, start: e, title: 'Focus hours end', kind: 'focus' });
  }
  // Under way first, then by time; a focus change sorts after something starting at the same minute.
  return out.sort((a, b) => Number(!!b.now) - Number(!!a.now) || a.start - b.start || Number(a.kind === 'focus') - Number(b.kind === 'focus'));
}
