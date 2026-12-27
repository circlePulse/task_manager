// Dropping an event on the calendar (dragged, or its end edge stretched): a one-off event moves;
// a class meeting moves just that meeting (a class's schedule changes in Settings → Classes); a
// repeating event always asks whether it's just this one or all of them. Undo in the toast.
import { moveEventOccurrence, moveEventSeries, store } from '../data/app';
import { fmtLongDate, fmtRange, fmtTime } from '../lib/dates';
import { askChoice } from './dialog';
import { toast } from './state';

/** `orig`: the occurrence's original date (its key in `moved`); `start`/`end`: where it goes.
 * `how`: a drag of the whole event, or of its top or bottom edge. */
export async function dropEvent(id: string, orig: string, start: string, end: string, how: 'move' | 'resize' = 'move') {
  const ev = store.get('events', id);
  if (!ev) return;
  const from = (ev.moved?.[orig]?.start ?? orig).slice(0, 10);
  let undo: () => void;
  if (!ev.rrule) undo = moveEventSeries(id, orig, start, end);
  else if (ev.kind === 'class') undo = moveEventOccurrence(id, orig, start, end);
  else {
    const pick = await askChoice({ title: how === 'resize' ? `Change ${ev.title}?` : `Move ${ev.title}?`, body: `It repeats. ${how === 'resize' ? 'Change' : 'Move'} just this one, or every time it meets?`, choices: ['Just this one', 'All of them'] });
    if (pick === null) return;
    undo = pick === 0 ? moveEventOccurrence(id, orig, start, end) : moveEventSeries(id, orig, start, end);
  }
  const day = start.slice(0, 10);
  if (how === 'resize') { toast(`${ev.title} is now ${fmtRange(start.slice(11, 16), end.slice(11, 16))}`, undo, undefined, { through: true }); return; }
  toast(`Moved ${ev.title} to ${day === from ? '' : `${fmtLongDate(day)}, `}${fmtTime(start.slice(11, 16))}`, undo, undefined, { through: true });
}
