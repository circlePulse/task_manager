// The buttons for turning an event into a task and back (spec/SCHEDULE.md decision 4).
import { eventToTask, routineBlocker, taskToRoutine } from '../data/convert';
import type { CalEvent, Task } from '../data/types';
import { setUI, toast } from './state';

export function makeTaskOf(ev: CalEvent) {
  const r = eventToTask(ev);
  toast(`"${ev.title}" is a task now${ev.rrule ? ', at the same time on the same days' : ''}`, r.undo, 'Undo');
  setUI({ openTask: r.id });
}

export function makeRoutineOf(t: Task) {
  const why = routineBlocker(t);
  if (why) { toast(why); return; }
  const r = taskToRoutine(t);
  if (!r) { toast('Add a space in Settings first.'); return; }
  setUI({ openTask: undefined });
  toast(`"${t.title}" is a routine now: on the calendar, nothing to tick`, r.undo, 'Undo');
}
