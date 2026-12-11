import { useEffect } from 'react';
import { courseById, spaceById, store, useStore } from '../data/app';
import { WEEKDAY_SHORT, dayName, fmtLongDate, fmtMonthDay, fmtRange } from '../lib/dates';
import { ruleUntil, ruleWeekdays } from '../lib/recur';
import { sc, useDialogFocus } from './common';
import { Bell, Clock, MapPin, Pencil, Repeat, SkipForward, Trash2, X, ic } from './icons';
import { RemindEditor, remindSummary } from './Remind';
import { setUI, toast, useUI } from './state';
import { askConfirm } from './dialog';
import { makeTaskOf } from './convertActions';

/** Details for one calendar event, with the common actions. Full editing lives in Settings. */
export function EventPopover() {
  const { eventPop } = useUI();
  return eventPop ? <EventPopoverBody /> : null;
}

function EventPopoverBody() {
  const dialog = useDialogFocus<HTMLDivElement>();
  const { eventPop } = useUI();
  const ev = useStore((s) => (eventPop ? s.get('events', eventPop.id) : undefined));
  const close = () => setUI({ eventPop: undefined });
  useEffect(() => {
    if (!eventPop) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [eventPop]);
  if (!eventPop || !ev) return null;

  const date = eventPop.date;
  const space = spaceById(ev.spaceId);
  const course = courseById(ev.courseId);
  const days = ruleWeekdays(ev.rrule);
  const until = ruleUntil(ev.rrule);
  const repeat = !ev.rrule ? 'Does not repeat'
    : /FREQ=DAILY/.test(ev.rrule) || days.length === 7 ? 'Every day'
    : `Every ${days.map((d) => WEEKDAY_SHORT[d]).join(', ')}`;
  const skipped = date && ev.exdates?.includes(date);

  return (
    <div className="scrim pop-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div ref={dialog} className="pop" role="dialog" aria-modal="true" aria-label={ev.title} style={sc(space?.color)}>
        <div className="row" style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>
          <i className="dot" style={{ marginTop: 8 }} />
          <h2 dir="auto" style={{ flex: 1 }}>{ev.title}</h2>
          <button className="iconbtn" aria-label="Close" onClick={close}><X {...ic} size={18} /></button>
        </div>
        <ul className="pop-facts">
          <li><Clock {...ic} />{date ? `${fmtLongDate(date)} · ` : ''}{fmtRange(ev.start.slice(11, 16), ev.end.slice(11, 16))}</li>
          <li><Repeat {...ic} />{repeat}{ev.rrule && until ? ` until ${fmtMonthDay(until)}` : ''}{ev.exdates?.length ? ` · ${ev.exdates.length} skipped` : ''}</li>
          {ev.location && <li><MapPin {...ic} /><span dir="auto">{ev.location}</span></li>}
          <li className="muted"><span className="dot" />{space?.name ?? 'No space'}{course ? ` › ${course.name}` : ''}</li>
          <li><Bell {...ic} /><span>Remind me: {remindSummary(ev.remind, 'event')}</span></li>
        </ul>
        <details className="pop-remind">
          <summary>Change reminder</summary>
          <RemindEditor value={ev.remind} what="event" onChange={(v) => store.write('events', ev.id, { remind: v })} />
        </details>
        <div className="row">
          {ev.rrule && date && !skipped && (
            <button className="btn" onClick={() => {
              store.write('events', ev.id, { exdates: [...(ev.exdates ?? []), date] });
              toast(`Skipped ${dayName(date)} ${fmtMonthDay(date)}`, () => store.write('events', ev.id, { exdates: (store.get('events', ev.id)?.exdates ?? []).filter((d) => d !== date) }));
              close();
            }}><SkipForward {...ic} /> Skip this date</button>
          )}
          <button className="btn" onClick={() => setUI({ eventPop: undefined, settings: `event:${ev.id}${date ? `:${date}` : ''}` })}><Pencil {...ic} /> Edit</button>
          {!ev.courseId && <button className="btn" title="Something to tick off rather than attend: it becomes a task with the same days and time" onClick={() => { makeTaskOf(ev); close(); }}>Make it a task</button>}
          <button className="btn danger" onClick={async () => {
            if (ev.rrule && !await askConfirm({ title: `Delete every "${ev.title}"?`, body: 'Every date it repeats on is removed. To remove just one, use Skip this date.', ok: 'Delete all', danger: true })) return;
            store.remove('events', ev.id);
            toast(`Deleted "${ev.title}"`, () => store.write('events', ev.id, { deletedAt: undefined }));
            close();
          }}><Trash2 {...ic} /> {ev.rrule ? 'Delete all' : 'Delete'}</button>
        </div>
      </div>
    </div>
  );
}
