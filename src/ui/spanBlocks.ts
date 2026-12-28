// Blocking time for a task without picking the time by hand: the next free time on a day, and a
// multi-day task's other days in one go (spec/RULES.md §9, §13).
import { blockLength, focusOnDate, newId, now, spanLeft, spanOpenDays, store, updateTask } from '../data/app';
import type { Task } from '../data/types';
import { dayName, fmtMinutes, fmtRange, fmtTime, fromMinutes, minutesOf, ymd } from '../lib/dates';
import { isPart } from '../lib/group';
import { isRepeating } from '../lib/repeat';
import { freeSlot } from '../lib/slots';
import { isMultiDay } from '../lib/span';
import { busyOn, hoursOn } from './eventActions';
import { toast } from './state';

/** "Wed, Fri and Sat"; past three, "5 other days". */
const dayList = (days: string[]) => (days.length > 3 ? `${days.length} other days` : days.map(dayName).join(', ').replace(/, (?=[^,]*$)/, ' and '));

/** Where a block of this task would go on `day`: at `want` or the free time nearest it, else the next free time. */
export function slotOn(t: Task, day: string, want?: number): { s: number; e: number } | undefined {
  const len = blockLength(t.id, day), { from, to } = hoursOn(day);
  // Dropped outside the day's hours: that time counts too, unless it has gone by.
  const early = want !== undefined && day !== ymd(now()) ? Math.min(from, want) : from;
  const s = freeSlot({ len, busy: busyOn(day), focus: focusOnDate(day), from: early, to: Math.max(to, want === undefined ? 0 : Math.min(want + len, 1439)), want });
  return s === undefined ? undefined : { s, e: s + len };
}

/** A multi-day task's days still without time that have room for a block: the ones worth offering. */
export const daysWithRoom = (t: Task) => spanOpenDays(t).filter((d) => slotOn(t, d));

const addBlock = (t: Task, day: string, s: number, e: number) => {
  const id = newId();
  store.write('blocks', id, { taskId: t.id, start: `${day}T${fromMinutes(s)}`, end: `${day}T${fromMinutes(e)}` });
  return id;
};

/** "Block time today": the next free time on `day`. A one-day task with no blocks yet gets that day, as when it's dragged there. */
export function blockNextFree(t: Task, day: string) {
  const at = slotOn(t, day);
  if (!at) return;
  const doDate = t.doDate, first = !store.all('blocks').some((b) => b.taskId === t.id);
  const id = addBlock(t, day, at.s, at.e);
  const moves = first && !isPart(t) && !isMultiDay(t) && !isRepeating(t) && doDate !== day;
  if (moves) updateTask(t.id, { doDate: day }, { keepBlocks: true });
  toast(`Blocked ${t.title}, ${dayName(day)} ${fmtRange(fromMinutes(at.s), fromMinutes(at.e))}`, () => {
    store.remove('blocks', id);
    if (moves) updateTask(t.id, { doDate }, { keepBlocks: true });
  });
}

/** A block on each of these days, at the same time (`want`) or the free time nearest it. */
export function blockDays(t: Task, days: string[], want?: number) {
  const ids: string[] = [], full: string[] = [], at = new Map<number, string[]>();
  for (const day of days) {
    const slot = slotOn(t, day, want);
    if (!slot) { full.push(day); continue; }
    ids.push(addBlock(t, day, slot.s, slot.e));
    at.set(slot.s, [...(at.get(slot.s) ?? []), day]);
    want ??= slot.s; // the first one found sets the time for the rest
  }
  const when = [...at].map(([s, ds]) => `${ds.map(dayName).join(', ')} ${fmtTime(fromMinutes(s))}`).join(' · ');
  const none = full.length ? `No room on ${dayList(full)}` : '';
  if (!ids.length) { toast(none); return; }
  toast(`Blocked ${t.title} on ${ids.length === 1 ? dayName(days.find((d) => !full.includes(d))!) : `${ids.length} days`}`, () => ids.forEach((id) => store.remove('blocks', id)), undefined, { sub: [when, none].filter(Boolean).join(' · ') });
}

/** After a multi-day task is dropped on a day: say so, and offer its other days without time yet, at the same time. */
export function offerOtherDays(t: Task, blockId: string) {
  const b = store.get('blocks', blockId)!;
  const start = b.start.slice(11, 16), others = daysWithRoom(t), left = spanLeft(t);
  const offer = others.length > 0 && left !== 0;
  toast(`Blocked ${t.title}, ${dayName(b.start)} ${fmtRange(start, b.end.slice(11, 16))}`, () => store.remove('blocks', blockId), undefined, {
    through: true,
    sub: offer ? `${left ? `${fmtMinutes(left)} still to place` : 'No time yet'} on ${dayList(others)}` : undefined,
    more: offer ? { label: others.length === 1 ? `Block ${dayName(others[0])} too` : 'Block those too', run: () => blockDays(t, others, minutesOf(b.start)) } : undefined,
  });
}
