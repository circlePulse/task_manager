// What you can do to an event from its menu or its details: skip a date, move it a day on,
// duplicate it, delete it. Each has Undo.
import { getSettings, moveEventSeries, newId, now, store } from '../data/app';
import type { CalEvent } from '../data/types';
import { addDays, dayName, fmtMonthDay, fmtRange, fromMinutes, minutesOf, ymd } from '../lib/dates';
import { expandEvents } from '../lib/recur';
import { askConfirm } from './dialog';
import { toast } from './state';

/** `orig`: the date it was meant for (a moved one keeps its own); `date`: the day it shows on. */
export function skipDate(ev: CalEvent, orig: string, date = orig) {
  store.write('events', ev.id, { exdates: [...(ev.exdates ?? []), orig] });
  toast(`Skipped ${ev.title}, ${dayName(date)} ${fmtMonthDay(date)}`, () => store.write('events', ev.id, { exdates: (store.get('events', ev.id)?.exdates ?? []).filter((d) => d !== orig) }));
}

export async function deleteEvent(ev: CalEvent) {
  if (ev.rrule && !await askConfirm({ title: `Delete every "${ev.title}"?`, body: 'Every date it repeats on is removed. To remove just one, use Skip this date.', ok: 'Delete all', danger: true })) return false;
  store.remove('events', ev.id);
  toast(`Deleted "${ev.title}"`, () => store.write('events', ev.id, { deletedAt: undefined }));
  return true;
}

/** A one-off event, the day after, at the same time. */
export function eventToNextDay(ev: CalEvent) {
  const day = ev.start.slice(0, 10), next = addDays(day, 1);
  const undo = moveEventSeries(ev.id, day, `${next}${ev.start.slice(10, 16)}`, `${next}${ev.end.slice(10, 16)}`);
  toast(`Moved ${ev.title} to ${next === addDays(ymd(now()), 1) ? 'tomorrow' : `${dayName(next)} ${fmtMonthDay(next)}`}, same time`, undo);
}

/** Another one right after it, as long as it is (as for a block). */
export function duplicateEvent(ev: CalEvent) {
  const day = ev.start.slice(0, 10), s = minutesOf(ev.end), e = Math.min(s + s - minutesOf(ev.start), 1439);
  if (e - s < 15) { toast('No room after it that day'); return; }
  const id = newId(), { spaceId, courseId, kind, title, location, remind } = ev;
  store.write('events', id, { spaceId, courseId, kind, title, location, remind, start: `${day}T${fromMinutes(s)}`, end: `${day}T${fromMinutes(e)}` });
  toast(`Added ${title}, ${fmtRange(fromMinutes(s), fromMinutes(e))}`, () => store.remove('events', id));
}

/** The busy stretches of a day: its events and every task's blocks, in minutes. */
export function busyOn(day: string): [number, number][] {
  const span = (x: { start: string; end: string }) => [minutesOf(x.start), minutesOf(x.end)] as [number, number];
  return [...expandEvents(store.all('events'), day, day).map(span),
    ...store.all('blocks').filter((b) => b.start.slice(0, 10) === day && !!store.get('tasks', b.taskId) && !store.get('tasks', b.taskId)!.deletedAt).map(span)];
}

/** The hours time can be found in on a day: the day's hours from Settings; today, from now on. */
export function hoursOn(day: string): { from: number; to: number } {
  const { dayStart, dayEnd } = getSettings(), at = now(), from = minutesOf(`${day}T${dayStart}`);
  const to = minutesOf(`${day}T${dayEnd}`);
  return { from: day === ymd(at) ? Math.max(from, at.getHours() * 60 + at.getMinutes()) : from, to: to > from ? to : 1439 };
}
