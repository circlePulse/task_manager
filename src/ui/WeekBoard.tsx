import type { Task } from '../data/types';
import { byTask, focusOnDate, now, store, trackedMs, updateTask, useSettings, useStore, blockLength } from '../data/app';
import { addDays, dayName, fmtDuration, startOfWeek, ymd, parseLocal, dueLabel, toMinutes } from '../lib/dates';
import { useRef } from 'react';
import { DayColumn, HourLabels, hoursWindow, spanOf, useDayData, useRange, type Frame } from './Calendar';
import { ZoomControl, useAvailableHeight, useHourHeight, useWheelZoom } from './zoom';
import { startDrag, endDrag } from './drag';
import { BAR_TYPE, stripBar, stripItem } from './StripTools';
import { sc } from './common';
import { Check, ic } from './icons';
import { setUI, useUI } from './state';
import { moveRepeatDay } from './TaskTools';
import { groupTasks, isPart, unscheduledOn } from '../lib/group';
import { doneOnDay, isMultiDay, onDoDay, spanDay } from '../lib/span';

/** Tasks shown at the top of a day before "+N more": everything, unless one day would swallow the hours. */
const MAX_TOP = 8;

export function WeekBoard() {
  const { date, filter, showFocus } = useUI();
  const settings = useSettings();
  const start = startOfWeek(date, settings.weekStart);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const data = useDayData(days[0], days[6]);
  const scroller = useRef<HTMLDivElement>(null);
  // The hours fit this week and the weeks either side, so they stay put from week to week.
  const wide = hoursWindow(date, settings.weekStart);
  const wideData = useDayData(wide[0], wide[20]);
  const range = useRange(spanOf(wideData, wide));
  // Fit the hours between the sticky day headers and the totals row.
  const headH = scroller.current?.querySelector<HTMLElement>('.week-head')?.offsetHeight ?? 70;
  const footH = scroller.current?.querySelector<HTMLElement>('.week-foot')?.offsetHeight ?? 46;
  const hourH = useHourHeight(useAvailableHeight(scroller), (range.endMin - range.startMin) / 60, headH + footH + 10 + 4, 24);
  const frame: Frame = { ...range, hourH };
  useWheelZoom(scroller, hourH, '.week-col .col');
  const focusMins = useStore((st) => days.map((d) => focusOnDate(d, st).reduce((a, r) => a + toMinutes(r.end) - toMinutes(r.start), 0)));
  const tasks = useStore((s) => s.all('tasks'));
  const blocksByTask = useStore((s) => byTask('blocks', s));
  const spaces = useStore((s) => s.all('spaces'));
  const today = ymd(now());
  const focusDay = date || today;
  const needs = groupTasks(tasks, today, filter);
  const tray = [...needs.needsDay, ...needs.inbox];
  const spaceColor = (id?: string) => spaces.find((s) => s.id === id)?.color;

  // Multi-day bars this week, each in its own row (lane): the first row free over its days.
  const weekSpans: { t: Task; lane: number }[] = [];
  {
    const ends: string[] = [];
    const shown = tasks.filter((t) => t.status === 'open' && !t.deletedAt && isMultiDay(t) && t.doDate! <= days[6] && t.doEnd! >= days[0] && (!filter || t.spaceId === filter))
      .sort((a, b) => a.doDate!.localeCompare(b.doDate!) || a.id.localeCompare(b.id));
    for (const t of shown) {
      let lane = ends.findIndex((e) => e < t.doDate!);
      if (lane < 0) { lane = ends.length; ends.push(t.doEnd!); } else ends[lane] = t.doEnd!;
      weekSpans.push({ t, lane });
    }
  }

  const dropOnDay = (e: React.DragEvent, d: string) => {
    const id = e.dataTransfer.getData('text/task-id');
    // A multi-day bar let go of up here is just let go of: its days change by its task's page or menu.
    if (!id || e.dataTransfer.types.includes(BAR_TYPE)) return;
    e.preventDefault();
    // A part follows its parent's days; give it time on the day's calendar instead.
    const t = store.get('tasks', id);
    if (t && isPart(t)) return;
    // A repeating task moves just that day (the one dragged, else its next one); the series stays.
    if (t && moveRepeatDay(t, d, e.dataTransfer.getData('text/from-day') || undefined)) return;
    updateTask(id, { doDate: d });
  };

  return (
    <section className="week-board" aria-label="Week board">
      <div className="week-scroll" ref={scroller}>
        <div className="week-grid dotted">
          <div className="week-head week-corner" style={{ borderLeft: 'none' }}><ZoomControl current={hourH} className="zoom-mini" /></div>
          {days.map((d) => {
            const due = tasks.filter((t) => t.status === 'open' && t.dueAt?.startsWith(d) && (!filter || t.spaceId === filter));
            // A multi-day task's bar runs across every one of its days, even one with a time block
            // (else the bar would break off there), in the same order each day so the pieces line up.
            // Each bar keeps one row (lane) for the whole week; a row with no bar that day is left
            // empty, so bars further down stay level with their pieces on the other days.
            const here = weekSpans.filter((s) => onDoDay(s.t, d));
            const rows = here.length ? Math.max(...here.map((s) => s.lane)) + 1 : 0;
            const spans = Array.from({ length: rows }, (_, i) => here.find((s) => s.lane === i)?.t);
            // As the Day header: a task whose parts are all placed or done has nothing left to place here.
            const todo = unscheduledOn(tasks, blocksByTask, d, today, filter);
            return (
              <div key={d} className={`week-head${d === today ? ' today' : ''}`}
                onDragOver={(e) => { if (e.dataTransfer.types.includes('text/task-id') && !e.dataTransfer.types.includes(BAR_TYPE)) e.preventDefault(); }}
                onDrop={(e) => dropOnDay(e, d)}>
                <div className="wd">{dayName(d)}</div>
                {/* The date puts the day in focus (the task lists follow it); double-click opens it. */}
                <button className={`dn${d === focusDay ? ' focus' : ''}`} style={{ border: 'none', padding: 0, font: 'inherit', fontWeight: 800, fontSize: 20 }} aria-pressed={d === focusDay}
                  onDoubleClick={() => setUI({ date: d, view: 'day' })}
                  onClick={() => setUI({ date: d })} aria-label={`Show ${d}'s tasks`}>{parseLocal(d).getDate()}</button>
                {spans.map((t, i) => {
                  if (!t) return <span key={`gap${i}`} className="span-chip gap" aria-hidden>&nbsp;</span>;
                  const s = spanDay(t, d)!;
                  // Each day ticks off separately; a past day that wasn't is marked missed.
                  const ok = doneOnDay(t, d), missed = !ok && d < today;
                  return (
                    <span key={t.id} className={`span-chip${s.n === 1 ? ' first' : ''}${s.n === s.of ? ' last' : ''}${ok ? ' done' : ''}${missed ? ' missed' : ''}`} style={sc(spaceColor(t.spaceId))}
                      onClick={() => setUI({ openTask: t.id })} {...stripItem(t, d, 'span')} {...stripBar(t, d)} title={`${t.title}: day ${s.n} of ${s.of}${ok ? ', done' : missed ? ', missed' : ''}`}>
                      {ok && <Check {...ic} size={11} />}{/* The first piece in view names it; every piece says which day of it this is. */}
                      {s.n === 1 || d === days[0] ? `${t.title} · ${s.n}/${s.of}` : <span className="span-n">{s.n}/{s.of}</span>}
                    </span>
                  );
                })}
                {todo.length > 0 && <span className="day-cap">No time · {todo.length}</span>}
                {todo.slice(0, todo.length > MAX_TOP ? MAX_TOP - 1 : MAX_TOP).map((t) => (
                  <span key={t.id} {...stripItem(t, d, 'todo')} className="day-chip" style={sc(spaceColor(t.spaceId))} draggable role="button" tabIndex={0}
                    title={`${t.title}: drag onto a time to block it`}
                    onClick={() => setUI({ openTask: t.id })} onKeyDown={(e) => { if (e.key === 'Enter') setUI({ openTask: t.id }); }}
                    onDragStart={(e) => { e.dataTransfer.setData('text/task-id', t.id); e.dataTransfer.setData('text/from-day', d); e.dataTransfer.effectAllowed = 'copyMove'; startDrag({ taskId: t.id, minutes: blockLength(t.id) }); }}
                    onDragEnd={endDrag}>
                    <span dir="auto">{t.title}</span>
                  </span>
                ))}
                {todo.length > MAX_TOP && (
                  <button className="day-more" onClick={() => setUI({ date: d, view: 'day' })}>+{todo.length - MAX_TOP + 1} more</button>
                )}
                {due.map((t) => (
                  <span key={t.id} {...stripItem(t, d, 'due')} className="due-chip" onClick={() => setUI({ openTask: t.id })} title={`${dueLabel(t.dueAt!, today)}: ${t.title}`}>Due: {t.title}</span>
                ))}
              </div>
            );
          })}
          <div style={{ paddingTop: 10 }}><HourLabels frame={frame} /></div>
          {days.map((d) => (
            <div key={d} className="week-col" style={{ paddingTop: 10 }}>
              <DayColumn date={d} frame={frame} data={data} compact showFocus={showFocus} />
            </div>
          ))}
          <div />
          {days.map((d, i) => {
            const fm = focusMins[i];
            const tr = trackedMs(undefined, now(), data.entries, d);
            return (
              <div key={d} className="week-foot">
                <div>Focus <b>{fm ? fmtDuration(fm * 60000) : '—'}</b></div>
                <div>Tracked <b>{tr > 30000 ? fmtDuration(tr) : '—'}</b></div>
              </div>
            );
          })}
        </div>
      </div>
      {/* Only when something waits: an empty tray would just take room from the hours. */}
      {tray.length > 0 && (
        <div className="tray" aria-label="Needs a day">
          <b style={{ whiteSpace: 'nowrap' }}>Needs a day</b>
          <span className="muted" style={{ whiteSpace: 'nowrap', fontSize: 'var(--text-sm)' }}>drag onto a day or a time</span>
          {tray.map(({ task: t }) => (
            <span key={t.id} className="tray-item" draggable
              onDragStart={(e) => { e.dataTransfer.setData('text/task-id', t.id); startDrag({ taskId: t.id, minutes: blockLength(t.id) }); }}
              onDragEnd={endDrag}
              onClick={() => setUI({ openTask: t.id })} style={sc(spaceColor(t.spaceId))}>
              <i className="dot" /> <span dir="auto">{t.title}</span>
              {t.dueAt ? <span className="due">· {dayName(t.dueAt)} {parseLocal(t.dueAt).getDate()}</span> : <span className="muted">· no due</span>}
            </span>
          ))}
        </div>
      )}
    </section>
  );
}
