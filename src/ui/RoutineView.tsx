// The routine view: only the repeating week — classes, routines and focus hours — with tasks
// left out. Focus hours are painted straight onto the week, and date overrides (finals,
// Ramadan, travel) get their own painted week that replaces the usual hours on those dates.
import { newId, now, saveFocus, spaceById, store, useFocus, useOverrides, useStore } from '../data/app';
import { EMPTY_FOCUS, type CalEvent, type FocusOverride, type Weekday } from '../data/types';
import { WEEKDAY_SHORT, addDays, daysBetween, fmtMonthDay, fmtRange, minutesOf, parseLocal, weekday, ymd } from '../lib/dates';
import { expandEvents, ruleUntil, ruleWeekdays, weeklyRule } from '../lib/recur';
import { sc } from './common';
import { FocusEditor, type Overlay } from './FocusEditor';
import { CalendarRange, ChevronLeft, Plus, Trash2, ic } from './icons';
import { setUI, useUI } from './state';
import { ZoomControl, useZoom } from './zoom';
import { askConfirm } from './dialog';

/** Weekly and daily events that are still running, placed on their weekdays. */
function weeklyOverlays(events: CalEvent[], today: string): { ev: CalEvent; day: Weekday; start: number; end: number }[] {
  const out: { ev: CalEvent; day: Weekday; start: number; end: number }[] = [];
  for (const ev of events) {
    if (!ev.rrule) continue;
    const until = ruleUntil(ev.rrule);
    if (until && until < today) continue;
    const days = /FREQ=DAILY/.test(ev.rrule) ? [0, 1, 2, 3, 4, 5, 6] : ruleWeekdays(ev.rrule);
    for (const d of days) out.push({ ev, day: d as Weekday, start: minutesOf(ev.start), end: minutesOf(ev.end) });
  }
  return out;
}

const fmtSpan = (o: FocusOverride) => (o.from === o.to ? fmtMonthDay(o.from) : `${fmtMonthDay(o.from)} – ${fmtMonthDay(o.to)}`);

export function RoutineView({ onBack }: { onBack?: () => void }) {
  const { routineSel } = useUI();
  const template = useFocus();
  const overrides = useOverrides();
  const events = useStore((s) => s.all('events'));
  const today = ymd(now());
  const sel = overrides.find((o) => o.id === routineSel);
  const zoom = useZoom();

  const placed = sel
    ? expandEvents(events, sel.from, daysBetween(sel.from, sel.to) > 6 ? addDays(sel.from, 6) : sel.to)
      .map((o) => ({ ev: o.event, day: weekday(o.date) as Weekday, start: minutesOf(o.start), end: minutesOf(o.end) }))
    : weeklyOverlays(events, today);
  const overlays: Overlay[] = placed.map(({ ev, day, start, end }) => ({
    key: `${ev.id}-${day}`, day, start, end,
    className: `item ${ev.kind}`,
    style: sc(spaceById(ev.spaceId)?.color),
    title: `${ev.title} · ${fmtRange(ev.start.slice(11, 16), ev.end.slice(11, 16))}`,
    onClick: () => setUI({ eventPop: { id: ev.id } }),
    node: <><b dir="auto">{ev.title}</b>{end - start >= 45 && <small>{fmtRange(ev.start.slice(11, 16), ev.end.slice(11, 16)).replace(/ [AP]M$/, '')}</small>}</>,
  }));

  // A short override covers only some weekdays; the rest of its grid can't be painted.
  let enabled: Set<Weekday> | undefined;
  let dayLabel: ((d: Weekday) => string) | undefined;
  if (sel && daysBetween(sel.from, sel.to) < 6) {
    const dates = Array.from({ length: daysBetween(sel.from, sel.to) + 1 }, (_, i) => addDays(sel.from, i));
    enabled = new Set(dates.map((d) => weekday(d) as Weekday));
    dayLabel = (wd) => {
      const hit = dates.find((x) => weekday(x) === wd);
      return hit ? `${WEEKDAY_SHORT[wd]} ${parseLocal(hit).getDate()}` : WEEKDAY_SHORT[wd];
    };
  }

  const addOverride = () => {
    const id = newId();
    const from = addDays(today, 1);
    store.write('overrides', id, { label: 'Special dates', from, to: addDays(from, 6), ranges: template ?? EMPTY_FOCUS });
    setUI({ routineSel: id });
  };
  const addRoutine = () => {
    const space = store.all('spaces').find((s) => /personal/i.test(s.name)) ?? store.all('spaces')[0];
    if (!space) { setUI({ settings: 'spaces' }); return; }
    const id = newId();
    store.write('events', id, { spaceId: space.id, kind: 'recurring', title: 'New routine', start: `${today}T12:00`, end: `${today}T13:00`, rrule: weeklyRule([weekday(today)]) });
    setUI({ settings: `event:${id}` });
  };

  return (
    <section className="routine" aria-label="Weekly routine">
      <div className="routine-head">
        {onBack && <button className="iconbtn" onClick={onBack} aria-label="Back"><ChevronLeft {...ic} size={20} /></button>}
        <div>
          {onBack && <h2>Weekly routine</h2>}
          <p className="muted">Classes, routines and focus hours, without tasks. Drag on the grid to paint focus hours; click an event to change it.</p>
        </div>
      </div>
      <div className="routine-tabs" role="tablist" aria-label="Which hours">
        <button role="tab" className="chip" aria-pressed={!sel} aria-selected={!sel} onClick={() => setUI({ routineSel: 'weekly' })}>Every week</button>
        {overrides.map((o) => (
          <button key={o.id} role="tab" className="chip" aria-pressed={sel?.id === o.id} aria-selected={sel?.id === o.id} onClick={() => setUI({ routineSel: o.id })}
            style={o.to < today ? { opacity: 0.55 } : undefined} title={o.to < today ? 'Past' : undefined}>
            <CalendarRange {...ic} size={14} /> <span dir="auto">{o.label}</span> <span className="muted">· {fmtSpan(o)}</span>
          </button>
        ))}
        <button className="chip" onClick={addOverride}><Plus {...ic} size={14} /> Hours for specific dates</button>
        <span style={{ flex: 1 }} />
        <ZoomControl current={zoom ?? 36} />
      </div>
      {sel && (
        <div className="subcard row">
          <input className="input" style={{ flex: 1, minWidth: 140 }} value={sel.label} dir="auto" aria-label="Name" onChange={(e) => store.write('overrides', sel.id, { label: e.target.value })} />
          <label className="row muted">From <input className="input" type="date" style={{ width: 'auto' }} value={sel.from} onChange={(e) => e.target.value && store.write('overrides', sel.id, { from: e.target.value, to: e.target.value > sel.to ? e.target.value : sel.to })} /></label>
          <label className="row muted">to <input className="input" type="date" style={{ width: 'auto' }} value={sel.to} min={sel.from} onChange={(e) => e.target.value && store.write('overrides', sel.id, { to: e.target.value < sel.from ? sel.from : e.target.value })} /></label>
          <button className="btn small danger" onClick={async () => { if (await askConfirm({ title: `Delete "${sel.label}"?`, body: 'Your weekly focus hours apply again on these dates.', ok: 'Delete', danger: true })) { store.remove('overrides', sel.id); setUI({ routineSel: 'weekly' }); } }}><Trash2 {...ic} size={14} /> Delete</button>
          <p className="muted" style={{ margin: 0, flexBasis: '100%' }}>These hours replace the weekly focus hours from {fmtMonthDay(sel.from)} to {fmtMonthDay(sel.to)}.</p>
        </div>
      )}
      <FocusEditor
        key={sel?.id ?? 'weekly'}
        ranges={sel ? sel.ranges : template}
        onCommit={(r) => (sel ? store.write('overrides', sel.id, { ranges: r }) : saveFocus(r))}
        cellH={zoom === null ? 18 : Math.max(10, Math.round(zoom / 2))}
        overlays={overlays}
        enabled={enabled}
        dayLabel={dayLabel}
        title={sel ? `For Screen Time · ${sel.label}` : 'For Screen Time'}
      />
      <div className="row" style={{ marginTop: 12 }}>
        <button className="btn" onClick={addRoutine}><Plus {...ic} /> Weekly event</button>
        <button className="btn" onClick={() => setUI({ settings: 'classes' })}>Classes and meeting times</button>
      </div>
    </section>
  );
}
