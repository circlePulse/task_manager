// The Routine window: only the repeating week — classes, routines and focus hours — with tasks
// left out. Focus hours are painted straight onto the week, and date overrides (finals,
// Ramadan, travel) get their own painted week that replaces the usual hours on those dates.
import { addTask, newId, now, saveFocus, subtasksOf, useSettings, spaceById, store, useFocus, useOverrides, useStore } from '../data/app';
import { EMPTY_FOCUS, type CalEvent, type FocusOverride, type Weekday } from '../data/types';
import { WEEKDAY_SHORT, doLabel, startOfWeek, addDays, daysBetween, fmtMonthDay, fmtRange, minutesOf, parseLocal, weekday, ymd } from '../lib/dates';
import { expandEvents, ruleUntil, ruleWeekdays, weeklyRule } from '../lib/recur';
import { sc, useDialogFocus, useEscape } from './common';
import { FocusEditor, type Overlay } from './FocusEditor';
import { CalendarRange, ChevronLeft, Plus, Trash2, X, ic } from './icons';
import { noteDismiss, setUI, useUI } from './state';
import { ZoomControl, useZoom } from './zoom';
import { askConfirm } from './dialog';
import { describeRepeat, isRepeating } from '../lib/repeat';
import { ParseChips, useParse } from './QuickAdd';
import { useDismiss } from './DatePicker';
import { useCallback, useRef, useState } from 'react';

/** Ready-made date ranges for date-specific hours, plus "Pick dates…" to set your own. */
export function overridePresets(today: string, weekStart: 0 | 1): { label: string; from: string; to: string; hint: string }[] {
  const ws = startOfWeek(today, weekStart);
  const span = (a: string, b: string) => (a === b ? `${WEEKDAY_SHORT[weekday(a)]} ${fmtMonthDay(a)}` : `${fmtMonthDay(a)} – ${fmtMonthDay(b)}`);
  // This weekend: today if it's already Saturday or Sunday, else the coming one.
  const wd = weekday(today);
  const sat = wd === 6 ? today : wd === 0 ? addDays(today, -1) : addDays(today, 6 - wd);
  const weekendFrom = wd === 0 ? today : sat;
  const list = [
    { label: 'Today', from: today, to: today },
    { label: 'Tomorrow', from: addDays(today, 1), to: addDays(today, 1) },
    { label: 'This week', from: today, to: addDays(ws, 6) },
    { label: 'Next week', from: addDays(ws, 7), to: addDays(ws, 13) },
    { label: 'This weekend', from: weekendFrom, to: addDays(sat, 1) },
  ];
  return list.map((p) => ({ ...p, hint: span(p.from, p.to) }));
}

function AddOverrideMenu({ today, weekStart, onAdd }: { today: string; weekStart: 0 | 1; onAdd: (label: string, from: string, to: string) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  const pick = (label: string, from: string, to: string) => { setOpen(false); onAdd(label, from, to); };
  return (
    <div className="add-override" ref={ref}>
      <button className="chip" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}><Plus {...ic} size={14} /> Hours for specific dates</button>
      {open && <PresetMenu anchor={ref} close={close} today={today} weekStart={weekStart} pick={pick} />}
    </div>
  );
}
function PresetMenu({ anchor, close, today, weekStart, pick }: { anchor: React.RefObject<HTMLDivElement | null>; close: () => void; today: string; weekStart: 0 | 1; pick: (label: string, from: string, to: string) => void }) {
  useDismiss(anchor, close);
  const custom = addDays(today, 1);
  return (
    <div className="menu preset-menu" role="menu">
      {overridePresets(today, weekStart).map((p) => (
        <button key={p.label} role="menuitem" onClick={() => pick(p.label, p.from, p.to)}>{p.label}<small>{p.hint}</small></button>
      ))}
      <button role="menuitem" className="preset-custom" onClick={() => pick('Special dates', custom, addDays(custom, 6))}>Pick dates…<small>set them next</small></button>
    </div>
  );
}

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

/** Repeating tasks: what comes back, on what schedule, and when next. Add one here too. */
function RepeatingTasks() {
  const tasks = useStore((s) => s.all('tasks')).filter((t) => t.status === 'open' && isRepeating(t)).sort((a, b) => (a.doDate ?? '').localeCompare(b.doDate ?? '') || a.title.localeCompare(b.title));
  const [text, setText] = useState('');
  const p = useParse(text);
  const today = ymd(now());
  const add = () => {
    if (!p?.title) return;
    // No schedule typed: every day, from today.
    addTask({ ...p, recurrence: p.recurrence ?? 'FREQ=DAILY', doDate: p.doDate ?? today });
    setText('');
  };
  return (
    <section className="rep-list" aria-label="Repeating tasks">
      <h3>Repeating tasks</h3>
      <p className="muted">Tasks that come back: mark one done and it moves to its next day, with its subtasks unticked and its notes kept.</p>
      {tasks.map((t) => {
        const kids = subtasksOf(t.id).length;
        return (
          <button key={t.id} className="rep-row" onClick={() => setUI({ openTask: t.id, routine: false })} style={sc(spaceById(t.spaceId)?.color)}>
            <i className="dot" />
            <span className="rep-t" dir="auto">{t.title}</span>
            <span className="rep-m">{describeRepeat(t)}{kids ? ` · ${kids} part${kids > 1 ? 's' : ''}` : ''}</span>
            <span className="rep-next">{t.doDate ? (t.doDate <= today ? 'today' : doLabel(t.doDate, today)) : ''}</span>
          </button>
        );
      })}
      <div className="rep-add">
        <input className="input" value={text} dir="auto" placeholder="Add a repeating task: workout every 3 days, anki every day…" aria-label="Add a repeating task"
          onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') add(); if (e.key === 'Escape') setText(''); }} />
        <button className="btn primary" disabled={!p?.title} onClick={add}>Add</button>
      </div>
      {p && <ParseChips p={{ ...p, recurrence: p.recurrence ?? 'FREQ=DAILY', doDate: p.doDate ?? today }} />}
      <p className="hint">Open one to add its parts as subtasks, change its schedule (fixed days, or counted from when it's done), or keep notes that stay from one time to the next.</p>
    </section>
  );
}

/** Desktop: the routine in a window over the calendar. Esc, ✕ or a click outside closes it. */
export function RoutineModal() {
  const dialog = useDialogFocus<HTMLDivElement>();
  const close = useCallback(() => setUI({ routine: false }), []);
  useEscape(close, dialog);
  return (
    <div className="scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) { noteDismiss(); close(); } }}>
      <div ref={dialog} className="modal routine-modal" role="dialog" aria-modal="true" aria-label="Weekly routine">
        <button className="modal-close" aria-label="Close routine" title="Close (Esc)" onClick={close}><X {...ic} size={18} /></button>
        <RoutineView />
      </div>
    </div>
  );
}

export function RoutineView({ onBack }: { onBack?: () => void }) {
  const { routineSel } = useUI();
  const template = useFocus();
  const overrides = useOverrides();
  const events = useStore((s) => s.all('events'));
  const today = ymd(now());
  const sel = overrides.find((o) => o.id === routineSel);
  const zoom = useZoom();
  const { weekStart } = useSettings();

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

  const addOverride = (label: string, from: string, to: string) => {
    const id = newId();
    store.write('overrides', id, { label, from, to, ranges: template ?? EMPTY_FOCUS });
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
          <h2>Weekly routine</h2>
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
        <AddOverrideMenu today={today} weekStart={weekStart} onAdd={addOverride} />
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
      <RepeatingTasks />
    </section>
  );
}
