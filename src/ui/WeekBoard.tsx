import { focusOnDate, now, trackedMs, updateTask, useSettings, useStore } from '../data/app';
import { addDays, dayName, fmtDuration, startOfWeek, ymd, parseLocal, dueLabel, toMinutes } from '../lib/dates';
import { useRef } from 'react';
import { DayColumn, HourLabels, spanOf, useDayData, useRange, type Frame } from './Calendar';
import { ZoomControl, useAvailableHeight, useHourHeight, useWheelZoom } from './zoom';
import { startDrag, endDrag } from './drag';
import { sc } from './common';
import { setUI, useUI } from './state';
import { groupTasks } from '../lib/group';
import { isMultiDay, onDoDay, spanDay } from '../lib/span';

export function WeekBoard() {
  const { date, filter, showFocus } = useUI();
  const settings = useSettings();
  const start = startOfWeek(date, settings.weekStart);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const data = useDayData(days[0], days[6]);
  const scroller = useRef<HTMLDivElement>(null);
  const range = useRange(spanOf(data, days));
  // Fit the hours between the sticky day headers and the totals row.
  const headH = scroller.current?.querySelector<HTMLElement>('.week-head')?.offsetHeight ?? 70;
  const footH = scroller.current?.querySelector<HTMLElement>('.week-foot')?.offsetHeight ?? 46;
  const hourH = useHourHeight(useAvailableHeight(scroller), (range.endMin - range.startMin) / 60, headH + footH + 10 + 4, 24);
  const frame: Frame = { ...range, hourH };
  useWheelZoom(scroller, hourH, '.week-col .col');
  const focusMins = useStore((st) => days.map((d) => focusOnDate(d, st).reduce((a, r) => a + toMinutes(r.end) - toMinutes(r.start), 0)));
  const tasks = useStore((s) => s.all('tasks'));
  const spaces = useStore((s) => s.all('spaces'));
  const today = ymd(now());
  const needs = groupTasks(tasks, today, filter);
  const tray = [...needs.needsDay, ...needs.inbox];
  const spaceColor = (id?: string) => spaces.find((s) => s.id === id)?.color;

  const dropOnDay = (e: React.DragEvent, d: string) => {
    const id = e.dataTransfer.getData('text/task-id');
    if (!id) return;
    e.preventDefault();
    updateTask(id, { doDate: d });
  };

  return (
    <section className="week-board" aria-label="Week board">
      <div className="week-scroll dotted" ref={scroller}>
        <div className="week-grid">
          <div className="week-head week-corner" style={{ borderLeft: 'none' }}><ZoomControl current={hourH} className="zoom-mini" /></div>
          {days.map((d) => {
            const due = tasks.filter((t) => t.status === 'open' && t.dueAt?.startsWith(d) && (!filter || t.spaceId === filter));
            const spans = tasks.filter((t) => t.status === 'open' && !t.deletedAt && isMultiDay(t) && onDoDay(t, d) && (!filter || t.spaceId === filter));
            return (
              <div key={d} className={`week-head${d === today ? ' today' : ''}`}
                onDragOver={(e) => { if (e.dataTransfer.types.includes('text/task-id')) e.preventDefault(); }}
                onDrop={(e) => dropOnDay(e, d)}>
                <div className="wd">{dayName(d)}</div>
                <button className="dn" style={{ border: 'none', background: 'none', padding: 0, font: 'inherit', fontWeight: 800, fontSize: 20, color: 'inherit' }}
                  onClick={() => setUI({ date: d, view: 'day' })} aria-label={`Open ${d}`}>{parseLocal(d).getDate()}</button>
                {spans.map((t) => {
                  const s = spanDay(t, d)!;
                  return (
                    <span key={t.id} className={`span-chip${s.n === 1 ? ' first' : ''}${s.n === s.of ? ' last' : ''}`} style={sc(spaceColor(t.spaceId))}
                      onClick={() => setUI({ openTask: t.id })} title={`${t.title}: day ${s.n} of ${s.of}`}>{s.n === 1 || d === days[0] ? t.title : `${t.title} · ${s.n}/${s.of}`}</span>
                  );
                })}
                {due.map((t) => (
                  <span key={t.id} className="due-chip" onClick={() => setUI({ openTask: t.id })} title={`${dueLabel(t.dueAt!, today)}: ${t.title}`}>Due: {t.title}</span>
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
      <div className="tray" aria-label="Needs a day">
        <b style={{ whiteSpace: 'nowrap' }}>Needs a day</b>
        <span className="muted" style={{ whiteSpace: 'nowrap', fontSize: 'var(--text-sm)' }}>drag onto a day or a time</span>
        {tray.length === 0 && <span className="muted">Nothing waiting.</span>}
        {tray.map(({ task: t }) => (
          <span key={t.id} className="tray-item" draggable
            onDragStart={(e) => { e.dataTransfer.setData('text/task-id', t.id); startDrag({ taskId: t.id }); }}
            onDragEnd={endDrag}
            onClick={() => setUI({ openTask: t.id })} style={sc(spaceColor(t.spaceId))}>
            <i className="dot" /> <span dir="auto">{t.title}</span>
            {t.dueAt ? <span className="due">· {dayName(t.dueAt)} {parseLocal(t.dueAt).getDate()}</span> : <span className="muted">· no due</span>}
          </span>
        ))}
      </div>
    </section>
  );
}
