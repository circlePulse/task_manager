// My week (spec/SCHEDULE.md §4): everything that repeats, in one window with four tabs.
// Week grid: classes, routines and focus hours, painted straight onto the week (date overrides
// for finals, Ramadan, travel get their own painted week). Classes & terms: moved from Settings.
// Events: a compact list to find and tidy. Dates: date-specific hours, skipped and moved meetings.
import { addTask, newId, now, saveFocus, subtasksOf, useSettings, spaceById, store, useFocus, useOverrides, useStore } from '../data/app';
import { EMPTY_FOCUS, type CalEvent, type FocusOverride, type Weekday } from '../data/types';
import { WEEKDAY_SHORT, fromMinutes, toMinutes, doLabel, startOfWeek, addDays, daysBetween, fmtMonthDay, fmtRange, minutesOf, parseLocal, weekday, ymd } from '../lib/dates';
import { expandEvents, ruleUntil, ruleWeekdays, weeklyRule } from '../lib/recur';
import { sc, useDialogFocus, useEscape } from './common';
import { FocusEditor, type Overlay } from './FocusEditor';
import { CalendarRange, ChevronLeft, Plus, Trash2, X, ic } from './icons';
import { noteDismiss, setUI, toast, useUI } from './state';
import { ZoomControl, weekZoom } from './zoom';
import { askConfirm } from './dialog';
import { describeRepeat, isRepeating } from '../lib/repeat';
import { nextOpenDay, occursOn } from '../lib/occur';
import { setUsual } from '../data/usual';
import { ParseChips, useParse } from './QuickAdd';
import { useDismiss } from './DatePicker';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { placeCard } from '../lib/draft';
import { ClassesSection } from './ClassesSettings';
import { EventRow, saveSchedule } from './Settings';
import { useAllSpaces } from '../data/app';
import { DateField } from './Pickers';
import { UsualTimeRow } from './UsualTime';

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
      <button className="btn ghost small" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)} title="Different focus hours for some dates: Ramadan, finals, travel"><Plus {...ic} size={14} /> Specific dates</button>
      {open && <PresetMenu anchor={ref} close={close} today={today} weekStart={weekStart} pick={pick} />}
    </div>
  );
}
function PresetMenu({ anchor, close, today, weekStart, pick }: { anchor: React.RefObject<HTMLDivElement | null>; close: () => void; today: string; weekStart: 0 | 1; pick: (label: string, from: string, to: string) => void }) {
  useDismiss(anchor, close);
  const custom = addDays(today, 1);
  // Terms first (the one running and those to come): a term's week, with its classes and focus hours.
  const terms = useStore((s) => s.all('terms')).filter((t) => !t.deletedAt && t.end >= today).sort((a, b) => a.start.localeCompare(b.start));
  return (
    <div className="menu preset-menu" role="menu">
      {terms.length > 0 && <div className="menu-h">Terms</div>}
      {terms.map((t) => (
        <button key={t.id} role="menuitem" className="term-item" style={sc(spaceById(t.spaceId)?.color)} onClick={() => pick(t.name, t.start, t.end)}>
          <span><i className="dot" />{t.name} <span className="term-space">{spaceById(t.spaceId)?.name}</span></span><small>{fmtMonthDay(t.start)} – {fmtMonthDay(t.end)}</small>
        </button>
      ))}
      {terms.length > 0 && <div className="menu-h">Dates</div>}
      {overridePresets(today, weekStart).map((p) => (
        <button key={p.label} role="menuitem" onClick={() => pick(p.label, p.from, p.to)}>{p.label}<small>{p.hint}</small></button>
      ))}
      <button role="menuitem" className="preset-custom" onClick={() => pick('Special dates', custom, addDays(custom, 6))}>Pick dates…<small>set them next</small></button>
    </div>
  );
}

/** Weekly and daily events running this week, placed on their weekdays: "Every week" is the
 * week as it is now. Ones that start later (a class in next term, whose meetings start with the
 * term) or have ended aren't shown. */
export function weeklyOverlays(events: CalEvent[], today: string): { ev: CalEvent; day: Weekday; start: number; end: number }[] {
  const out: { ev: CalEvent; day: Weekday; start: number; end: number }[] = [];
  for (const ev of events) {
    if (!ev.rrule || ev.deletedAt) continue;
    const until = ruleUntil(ev.rrule);
    if (until && until < today) continue;
    if (ev.start.slice(0, 10) > addDays(today, 6)) continue;
    const days = /FREQ=DAILY/.test(ev.rrule) ? [0, 1, 2, 3, 4, 5, 6] : ruleWeekdays(ev.rrule);
    for (const d of days) out.push({ ev, day: d as Weekday, start: minutesOf(ev.start), end: minutesOf(ev.end) });
  }
  return out;
}

const fmtSpan = (o: FocusOverride) => (o.from === o.to ? fmtMonthDay(o.from) : `${fmtMonthDay(o.from)} – ${fmtMonthDay(o.to)}`);

/** Repeating tasks: what comes back, on what schedule, and when next. Add one here too. */
function RepeatingTasks() {
  const tasks = useStore((s) => s.all('tasks')).filter((t) => t.status === 'open' && isRepeating(t)).sort((a, b) => (nextOpenDay(a, ymd(now()), ymd(now())) ?? '9').localeCompare(nextOpenDay(b, ymd(now()), ymd(now())) ?? '9') || a.title.localeCompare(b.title));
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
          <button key={t.id} className="rep-row" onClick={() => setUI({ openTask: t.id })} style={sc(spaceById(t.spaceId)?.color)}>
            <i className="dot" />
            <span className="rep-t" dir="auto">{t.title}</span>
            <span className="rep-m">{describeRepeat(t)}{t.usualAt ? ` · ${fmtRange(t.usualAt, fromMinutes(Math.min(toMinutes(t.usualAt) + (t.estimate || 60), 1439)))}` : ''}{kids ? ` · ${kids} part${kids > 1 ? 's' : ''}` : ''}</span>
            <span className="rep-next">{((n) => (n ? (n === today ? 'today' : doLabel(n, today)) : ''))(nextOpenDay(t, today, today))}</span>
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
      <div ref={dialog} className="modal routine-modal" role="dialog" aria-modal="true" aria-label="My week">
        <button className="modal-close" aria-label="Close My week" title="Close (Esc)" onClick={close}><X {...ic} size={18} /></button>
        <RoutineView />
      </div>
    </div>
  );
}

// "Exceptions" (id 'dates'): focus hours for specific dates, and skipped or moved routines.
const TABS = [['grid', 'Week grid'], ['classes', 'Classes & terms'], ['events', 'Events'], ['tasks', 'Repeating tasks'], ['dates', 'Exceptions']] as const;

export function RoutineView({ onBack }: { onBack?: () => void }) {
  const { routineTab = 'grid', routineFocus } = useUI();
  return (
    <section className={`routine${routineTab === 'grid' ? ' grid-tab' : ''}`} aria-label="My week">
      <div className="routine-head">
        {onBack && <button className="iconbtn" onClick={onBack} aria-label="Back"><ChevronLeft {...ic} size={20} /></button>}
        <div>
          <h2>My week</h2>
          <p className="muted">Everything that repeats. One-off events are on the calendar.</p>
        </div>
      </div>
      <div className="tabbar" role="tablist" aria-label="My week">
        {TABS.map(([k, l]) => <button key={k} role="tab" className="tab" aria-selected={routineTab === k} aria-pressed={routineTab === k} onClick={() => setUI({ routineTab: k, routineFocus: undefined })}>{l}</button>)}
      </div>
      {routineTab === 'grid' && <WeekGrid />}
      {routineTab === 'classes' && <ClassesTab focus={routineFocus} />}
      {routineTab === 'events' && <EventsList focus={routineFocus} />}
      {routineTab === 'tasks' && <div className="week-pane"><RepeatingTasks /></div>}
      {routineTab === 'dates' && <DatesTab />}
    </section>
  );
}

/** Classes & terms: the same view as before, moved from Settings (an Edit from the calendar opens a class here). */
function ClassesTab({ focus }: { focus?: string }) {
  let focusCourse: string | undefined, focusEvent: string | undefined, skipDate: string | undefined;
  if (focus?.startsWith('class:')) focusCourse = focus.slice(6);
  if (focus?.startsWith('event:')) [, focusEvent, skipDate] = focus.split(':');
  return <div className="week-pane"><ClassesSection key={focus ?? 'all'} focusCourse={focusCourse} focusEvent={focusEvent} skipDate={skipDate} /></div>;
}

/** When an event happens, in a few words: its weekdays and time, or its date and time. */
function eventWhen(ev: CalEvent): string {
  const time = fmtRange(ev.start.slice(11, 16), ev.end.slice(11, 16));
  if (!ev.rrule) return `${dayNameOf(ev.start.slice(0, 10))} ${fmtMonthDay(ev.start.slice(0, 10))} · ${time}`;
  const weekly = /^FREQ=WEEKLY;BYDAY/.test(ev.rrule);
  return `${weekly ? ruleWeekdays(ev.rrule).map((d) => WEEKDAY_SHORT[d]).join(', ') : describeRepeat({ recurrence: ev.rrule, doDate: ev.start.slice(0, 10) })} · ${time}`;
}
const dayNameOf = (d: string) => WEEKDAY_SHORT[weekday(d)];

/**
 * Events: one line each, to find and tidy (spec/SCHEDULE.md §4): routines, coming up, and past
 * ones for a month (older ones stay on the calendar only). Click a line to edit it there.
 */
function EventsList({ focus }: { focus?: string }) {
  const all = useStore((s) => s.all('events')).filter((e) => !e.courseId && !e.deletedAt);
  const spaces = useAllSpaces();
  const { filter } = useUI();
  const today = ymd(now());
  const [, focusId, skipDate] = focus?.startsWith('event:') ? focus.split(':') : [];
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | undefined>(focusId);
  const [showPast, setShowPast] = useState(false);
  useEffect(() => { if (focusId) setOpen(focusId); }, [focusId]);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hit = (e: CalEvent) => (!filter || e.spaceId === filter) && words.every((w) => `${e.title} ${e.location ?? ''}`.toLowerCase().includes(w));
  const ended = (e: CalEvent) => (e.rrule ? (ruleUntil(e.rrule) ?? '9999') < today : e.end.slice(0, 10) < today);
  const routines = all.filter((e) => e.rrule && !ended(e) && hit(e)).sort((a, b) => a.title.localeCompare(b.title));
  const coming = all.filter((e) => !e.rrule && !ended(e) && hit(e)).sort((a, b) => a.start.localeCompare(b.start));
  const monthAgo = addDays(today, -31);
  const pastAll = all.filter((e) => ended(e) && hit(e));
  const past = pastAll.filter((e) => (e.rrule ? ruleUntil(e.rrule)! : e.end.slice(0, 10)) >= monthAgo).sort((a, b) => b.start.localeCompare(a.start));
  const add = (title: string, kind: CalEvent['kind'], days: number[]) => {
    const personal = spaces.find((s) => /personal/i.test(s.name)) ?? spaces[0];
    if (!personal) { setUI({ settings: 'spaces' }); return; }
    const id = newId();
    store.write('events', id, { spaceId: filter ?? personal.id, kind, title, start: `${today}T12:00`, end: `${today}T13:00`, rrule: days.length ? weeklyRule(days) : undefined });
    setOpen(id);
  };
  const row = (e: CalEvent) => (
    <div key={e.id}>
      <button className={`ev-row${open === e.id ? ' on' : ''}`} style={sc(spaceById(e.spaceId)?.color)} aria-expanded={open === e.id} onClick={() => setOpen(open === e.id ? undefined : e.id)}>
        <i className="dot" /><span className="ev-t" dir="auto">{e.title}</span><span className="ev-w">{eventWhen(e)}</span><span className="ev-s">{spaceById(e.spaceId)?.name ?? ''}</span>
      </button>
      {open === e.id && <EventRow ev={e} showTitle highlight={e.id === focusId} skipDate={e.id === focusId ? skipDate : undefined} />}
    </div>
  );
  return (
    <div className="week-pane ev-list">
      <div className="row">
        <input className="input" style={{ flex: 1, minWidth: 180 }} value={q} placeholder="Find an event…" aria-label="Find an event" onChange={(e) => setQ(e.target.value)} />
        <button className="btn" onClick={() => add('New routine', 'recurring', [weekday(today)])}><Plus {...ic} /> Routine</button>
        <button className="btn" onClick={() => add('New event', 'custom', [])}><Plus {...ic} /> One-off event</button>
      </div>
      <h3 className="ev-h">Weekly routines <span>{routines.length}</span></h3>
      {routines.length ? routines.map(row) : <p className="hint">None{q ? ' match' : ' yet'}.</p>}
      <h3 className="ev-h">Coming up <span>{coming.length}</span></h3>
      {coming.length ? coming.map(row) : <p className="hint">Nothing{q ? ' matches' : ' planned'}. Add one-off events on the calendar: drag on an empty slot, then <b>New event…</b></p>}
      <button className="ev-h fold" aria-expanded={showPast} onClick={() => setShowPast(!showPast)}>Past <span>{past.length}</span></button>
      {showPast && (past.length ? past.map(row) : <p className="hint">Nothing in the last month.</p>)}
      {showPast && pastAll.length > past.length && <p className="hint">Older ones stay on the calendar.</p>}
      <p className="hint">Classes are under Classes &amp; terms. Routines can also be changed right on the calendar: drag one, and it asks whether to move just that one or all of them.</p>
    </div>
  );
}

/** Dates: date-specific hours (Ramadan, finals, travel), and meetings skipped or moved on given dates. */
function DatesTab() {
  const overrides = useOverrides();
  const template = useFocus();
  const events = useStore((s) => s.all('events')).filter((e) => !e.deletedAt);
  const { weekStart } = useSettings();
  const today = ymd(now());
  const addOverride = (label: string, from: string, to: string) => {
    const same = store.all('overrides').find((o) => !o.deletedAt && o.label === label && o.from === from && o.to === to);
    if (same) { setUI({ routineSel: same.id }); return; }
    const id = newId();
    store.write('overrides', id, { label, from, to, ranges: template ?? EMPTY_FOCUS });
    setUI({ routineSel: id, routineTab: 'grid' });
  };
  const skipped = events.flatMap((e) => (e.exdates ?? []).map((d) => ({ e, d }))).sort((a, b) => b.d.localeCompare(a.d));
  const moved = events.flatMap((e) => Object.entries(e.moved ?? {}).map(([d, m]) => ({ e, d, m }))).sort((a, b) => b.d.localeCompare(a.d));
  return (
    <div className="week-pane dates">
      <h3 className="ev-h">Date-specific hours <span>{overrides.length}</span></h3>
      <p className="hint">These replace your weekly focus hours on their dates.</p>
      {overrides.map((o) => (
        <div key={o.id} className="date-row" style={o.to < today ? { opacity: 0.6 } : undefined}>
          <span><b dir="auto">{o.label}</b><span className="muted"> · {fmtSpan(o)}{o.to < today ? ' · past' : ''}</span></span>
          <button className="btn small" onClick={() => setUI({ routineSel: o.id, routineTab: 'grid' })}>Paint its hours</button>
        </div>
      ))}
      <AddOverrideMenu today={today} weekStart={weekStart} onAdd={addOverride} />
      <h3 className="ev-h">Skipped <span>{skipped.length}</span></h3>
      {skipped.length ? skipped.map(({ e, d }) => (
        <div key={`${e.id}-${d}`} className="date-row" style={sc(spaceById(e.spaceId)?.color)}>
          <span><i className="dot" /> <b dir="auto">{e.title}</b><span className="muted"> · {dayNameOf(d)} {fmtMonthDay(d)}</span></span>
          <button className="btn small" onClick={() => store.write('events', e.id, { exdates: e.exdates!.filter((x) => x !== d) })}>Restore</button>
        </div>
      )) : <p className="hint">Nothing skipped. Skip a meeting from its card on the calendar.</p>}
      <h3 className="ev-h">Moved <span>{moved.length}</span></h3>
      {moved.length ? moved.map(({ e, d, m }) => (
        <div key={`${e.id}-${d}`} className="date-row" style={sc(spaceById(e.spaceId)?.color)}>
          <span><i className="dot" /> <b dir="auto">{e.title}</b><span className="muted"> · {dayNameOf(d)} {fmtMonthDay(d)} moved to {dayNameOf(m.start.slice(0, 10))} {fmtMonthDay(m.start.slice(0, 10))} {fmtRange(m.start.slice(11, 16), m.end.slice(11, 16))}</span></span>
          <button className="btn small" onClick={() => { const x = { ...(e.moved ?? {}) }; delete x[d]; store.write('events', e.id, { moved: Object.keys(x).length ? x : undefined }); }}>Put back</button>
        </div>
      )) : <p className="hint">Nothing moved. Drag a meeting on the calendar to move just that one.</p>}
    </div>
  );
}

/** A repeating task's details in the floating card: its rule, its usual time, and a way to open it. */
function TaskSide({ id }: { id: string }) {
  const t = useStore((s) => s.get('tasks', id));
  if (!t) return null;
  return (
    <>
      <h3 className="gc-title" dir="auto">{t.title}</h3>
      <p className="gc-sub">{describeRepeat(t)}</p>
      <UsualTimeRow task={t} />
      <p className="hint">Each of its days gets a block at this time. Move or tick one on the calendar and only that day changes. Its days are set on its task page.</p>
      <div className="gc-actions"><button className="btn" onClick={() => setUI({ openTask: t.id })}>Open task</button></div>
    </>
  );
}

/**
 * The class, routine or repeating task clicked on the grid, in a card floating beside it (inside
 * the window). Esc, ✕ or a click elsewhere closes it; clicking another item moves it there.
 */
function GridCard({ id, anchorKey, close }: { id: string; anchorKey?: string; close: () => void }) {
  const ev = useStore((s) => (!id.startsWith('task:') ? s.get('events', id) : undefined));
  const course = useStore((s) => (ev?.courseId ? s.get('courses', ev.courseId) : undefined));
  const isTask = id.startsWith('task:');
  const card = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    const place = () => {
      const c = card.current;
      if (!c) return;
      const modal = c.ownerDocument.querySelector('.routine-modal')?.getBoundingClientRect();
      const bounds = modal ? { left: modal.left + 8, top: modal.top + 8, right: modal.right - 8, bottom: modal.bottom - 8 } : { left: 8, top: 8, right: innerWidth - 8, bottom: innerHeight - 8 };
      const a = anchorKey ? document.querySelector(`[data-key="${CSS.escape(anchorKey)}"]`)?.getBoundingClientRect() : undefined;
      const r = a ?? { left: bounds.right - c.offsetWidth - 16, right: bounds.right - 16, top: bounds.top + 80, bottom: bounds.top + 100 };
      const at = placeCard(r, { w: c.offsetWidth, h: c.offsetHeight }, bounds);
      setPos((o) => (o && o.left === at.left && o.top === at.top ? o : { left: at.left, top: at.top }));
    };
    place();
    const raf = requestAnimationFrame(place);
    addEventListener('scroll', place, true);
    addEventListener('resize', place);
    return () => { cancelAnimationFrame(raf); removeEventListener('scroll', place, true); removeEventListener('resize', place); };
  });
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const t = e.target as HTMLElement;
      // Its own popups (time and date pickers) and the grid's items (they move the card) aren't "elsewhere".
      if (t.closest('.grid-card, .ov, .any-chip, .time-list, .datepick, .menu, .scrim.ask-scrim')) return;
      close();
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); close(); } };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('pointerdown', onDown, true); document.removeEventListener('keydown', onKey); };
  }, [close]);

  if (!isTask && (!ev || ev.deletedAt)) return null;
  const kind = isTask ? 'Repeating task' : `${ev!.courseId ? 'Class' : 'Routine'} · ${spaceById(ev!.spaceId)?.name ?? ''}`;
  return createPortal(
    <div ref={card} className={`grid-card${ev && !ev.courseId ? ' wide' : ''}`} role="dialog" aria-label={kind} style={{ left: pos?.left ?? -9999, top: pos?.top ?? -9999 }}>
      <div className="gc-head">
        <span className="kind">{kind}</span>
        <button className="iconbtn" aria-label="Close" onClick={close}><X {...ic} size={14} /></button>
      </div>
      <div className="gc-body">
        {isTask ? <TaskSide id={id.slice(5)} /> : ev!.courseId ? (
          <>
            <h3 className="gc-title" dir="auto">{course?.name ?? ev!.title}</h3>
            <p className="gc-sub">{eventWhen(ev!)}</p>
            <p className="hint">A class meets during its terms; change its meeting times there.</p>
            <div className="gc-actions"><button className="btn" onClick={() => setUI({ routineTab: 'classes', routineFocus: `class:${ev!.courseId}` })}>Open in Classes &amp; terms</button></div>
          </>
        ) : <EventRow ev={ev!} showTitle />}
      </div>
    </div>,
    document.body,
  );
}

/** The week grid: classes, routines and focus hours on one painted week. */
function WeekGrid() {
  const { routineSel } = useUI();
  // Edit (the default): click to open in the side panel, drag routines, drag an empty spot to add
  // one. Paint focus: dragging paints and erases focus hours. Layers switch kinds off.
  const [painting, setPainting] = useState(false);
  // What's switched off under Show, kept between openings (on this device).
  const [hidden, setHidden] = useState<Set<'classes' | 'routines' | 'tasks' | 'focus'>>(() => {
    try { return new Set(JSON.parse(localStorage.getItem('planner.weekLayers') ?? '[]')); } catch { return new Set(); }
  });
  useEffect(() => { try { localStorage.setItem('planner.weekLayers', JSON.stringify([...hidden])); } catch { /* private window */ } }, [hidden]);
  // The item open in the floating card, and the one clicked (the card sits beside it).
  const [selId, setSelId] = useState<string | undefined>();
  const [anchor, setAnchor] = useState<string | undefined>();
  const pick = (id: string, key: string) => { setSelId(id); setAnchor(key); };
  const closeCard = useCallback(() => setSelId(undefined), []);
  const toggleLayer = (k: 'classes' | 'routines' | 'tasks' | 'focus') => setHidden((h) => { const n = new Set(h); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const template = useFocus();
  const overrides = useOverrides();
  const terms = useStore((s) => s.all('terms')).filter((t) => !t.deletedAt);
  const events = useStore((s) => s.all('events'));
  const allTasks = useStore((s) => s.all('tasks'));
  const today = ymd(now());
  const sel = overrides.find((o) => o.id === routineSel);
  const zoom = weekZoom.use();
  const { weekStart } = useSettings();

  const placed = sel
    ? expandEvents(events, sel.from, daysBetween(sel.from, sel.to) > 6 ? addDays(sel.from, 6) : sel.to)
      .map((o) => ({ ev: o.event, day: weekday(o.date) as Weekday, start: minutesOf(o.start), end: minutesOf(o.end) }))
    : weeklyOverlays(events, today);
  const shown = placed.filter(({ ev }) => !hidden.has(ev.courseId ? 'classes' : 'routines'));
  const byKey = new Map(shown.map((p) => [`${p.ev.id}-${p.day}`, p.ev]));
  const overlays: Overlay[] = shown.map(({ ev, day, start, end }) => ({
    key: `${ev.id}-${day}`, day, start, end,
    className: `item ${ev.kind}`,
    style: sc(spaceById(ev.spaceId)?.color),
    title: `${ev.title} · ${fmtRange(ev.start.slice(11, 16), ev.end.slice(11, 16))}`,
    onClick: () => (sel ? setUI({ eventPop: { id: ev.id } }) : pick(ev.id, `${ev.id}-${day}`)),
    movable: !ev.courseId && !sel,
    selected: ev.id === selId,
    node: <><b dir="auto">{ev.title}</b>{end - start >= 45 && <small>{fmtRange(ev.start.slice(11, 16), ev.end.slice(11, 16)).replace(/ [AP]M$/, '')}</small>}</>,
  }));
  // Repeating tasks with a usual time, on their days in the coming week.
  const timed = sel || hidden.has('tasks') ? [] : allTasks.filter((t) => t.status === 'open' && !t.deletedAt && t.usualAt && isRepeating(t));
  // Repeating tasks without a usual time: in the Any time row on their days; drag one into the
  // hours to give it that time.
  const untimed = sel || hidden.has('tasks') ? [] : allTasks.filter((t) => t.status === 'open' && !t.deletedAt && !t.usualAt && !t.parentId && isRepeating(t));
  const taskById = new Map([...timed, ...untimed].map((t) => [t.id, t]));
  for (const t of untimed) {
    const len = t.estimate || 60;
    const days = new Set(Array.from({ length: 7 }, (_, i) => addDays(today, i)).filter((d) => occursOn(t, d, today)).map((d) => weekday(d) as Weekday));
    for (const day of days) overlays.push({
      key: `task:${t.id}-${day}`, day, start: 0, end: len, anytime: true,
      className: 'item block',
      style: sc(spaceById(t.spaceId)?.color),
      title: `${t.title} · ${describeRepeat(t)} · no usual time: drag it into the hours to give it one`,
      onClick: () => pick(`task:${t.id}`, `task:${t.id}-${day}`),
      movable: true,
      selected: selId === `task:${t.id}`,
      node: <b dir="auto">{t.title}</b>,
    });
  }
  for (const t of timed) {
    const s = toMinutes(t.usualAt!), e = Math.min(s + (t.estimate || 60), 1439);
    const days = new Set(Array.from({ length: 7 }, (_, i) => addDays(today, i)).filter((d) => occursOn(t, d, today)).map((d) => weekday(d) as Weekday));
    for (const day of days) overlays.push({
      key: `task:${t.id}-${day}`, day, start: s, end: e,
      className: 'item block',
      style: sc(spaceById(t.spaceId)?.color),
      title: `${t.title} · ${describeRepeat(t)} · ${fmtRange(fromMinutes(s), fromMinutes(e))}`,
      onClick: () => pick(`task:${t.id}`, `task:${t.id}-${day}`),
      movable: true,
      selected: selId === `task:${t.id}`,
      node: <><b dir="auto">{t.title}</b>{e - s >= 45 && <small>{fmtRange(fromMinutes(s), fromMinutes(e)).replace(/ [AP]M$/, '')}</small>}</>,
    });
  }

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

  // A term (or dates) picked again opens the one already there rather than a copy.
  const addOverride = (label: string, from: string, to: string) => {
    const same = store.all('overrides').find((o) => !o.deletedAt && o.label === label && o.from === from && o.to === to);
    if (same) { setUI({ routineSel: same.id }); return; }
    const id = newId();
    store.write('overrides', id, { label, from, to, ranges: template ?? EMPTY_FOCUS });
    setUI({ routineSel: id });
  };


  return (
    <div className="week-pane grid-pane">
      <div className="week-tools">
      <div className="seg" role="tablist" aria-label="Which week">
        <button role="tab" className="seg-b" aria-pressed={!sel} aria-selected={!sel} onClick={() => setUI({ routineSel: 'weekly' })} title="Your week as it is now">Every week <span className="muted">· now</span></button>
        {overrides.map((o) => {
          // A term's week: its space's dot and name; other dates: a calendar icon.
          const term = terms.find((t) => t.name === o.label && t.start === o.from && t.end === o.to);
          const space = term ? spaceById(term.spaceId) : undefined;
          return (
            <button key={o.id} role="tab" className="seg-b" aria-pressed={sel?.id === o.id} aria-selected={sel?.id === o.id} onClick={() => setUI({ routineSel: o.id })}
              style={{ ...sc(space?.color), ...(o.to < today ? { opacity: 0.55 } : {}) }} title={o.to < today ? 'Past' : space ? `${space.name} term` : undefined}>
              {term ? <i className="dot" /> : <CalendarRange {...ic} size={14} />} <span dir="auto">{o.label}</span>{space && <span className="muted"> {space.name}</span>} <span className="muted">· {fmtSpan(o)}</span>
            </button>
          );
        })}
      </div>
        <AddOverrideMenu today={today} weekStart={weekStart} onAdd={addOverride} />
        <span style={{ flex: 1 }} />
        {!sel && (
          <div className="layers" role="group" aria-label="Show">
            {([['classes', 'Classes'], ['routines', 'Routines'], ['tasks', 'Repeating tasks'], ['focus', 'Focus hours']] as const).map(([k, l]) => (
              <label key={k} className={`layer layer-${k}`}><input type="checkbox" checked={!hidden.has(k)} onChange={() => toggleLayer(k)} />{l}</label>
            ))}
          </div>
        )}
        <ZoomControl current={zoom ?? 36} store={weekZoom} />
        {!sel && <button className={`btn${painting ? ' primary' : ''}`} aria-pressed={painting} onClick={() => setPainting(!painting)}>{painting ? 'Done painting' : 'Paint focus'}</button>}
      </div>
      {sel && <p className="muted" style={{ marginTop: 0 }}>Drag on the grid to paint these dates' focus hours.</p>}
      {sel && (
        <div className="subcard row">
          <input className="input" style={{ flex: 1, minWidth: 140 }} value={sel.label} dir="auto" aria-label="Name" onChange={(e) => store.write('overrides', sel.id, { label: e.target.value })} />
          <span className="row muted">From <DateField value={sel.from} ariaLabel="From" onChange={(d) => store.write('overrides', sel.id, { from: d, to: d > sel.to ? d : sel.to })} /></span>
          <span className="row muted">to <DateField value={sel.to} min={sel.from} ariaLabel="To" onChange={(d) => store.write('overrides', sel.id, { to: d < sel.from ? sel.from : d })} /></span>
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
        mode={sel || painting ? 'paint' : 'edit'}
        hideFocus={!sel && hidden.has('focus')}
        onCreate={sel ? undefined : (day, start, end) => {
          const space = store.all('spaces').find((s) => /personal/i.test(s.name)) ?? store.all('spaces')[0];
          if (!space) { setUI({ settings: 'spaces' }); return; }
          const id = newId();
          store.write('events', id, { spaceId: space.id, kind: 'recurring', title: 'New routine', start: `${today}T${fromMinutes(start)}`, end: `${today}T${fromMinutes(Math.min(end, 1439))}`, rrule: weeklyRule([day]) });
          pick(id, `${id}-${day}`);
        }}
        onMove={(o, day, start, end) => {
          if (o.key.startsWith('task:')) {
            // A task's time changes; its days stay as its rule sets them.
            const t = taskById.get(o.key.slice(5, o.key.lastIndexOf('-')));
            if (!t) return;
            const at = fromMinutes(Math.max(0, start)), len = Math.min(end, 1439) - Math.max(0, start);
            const undo = setUsual(t.id, at, len);
            pick(`task:${t.id}`, `task:${t.id}-${o.day}`);
            toast(`${t.title}: ${fmtRange(at, fromMinutes(Math.min(end, 1439)))}${day !== o.day ? ' (its days are set on its task page)' : ''}`, undo);
            return;
          }
          const ev = byKey.get(o.key);
          if (!ev) return;
          const before = { start: ev.start, end: ev.end, rrule: ev.rrule };
          // A daily one stays daily: only its time moves.
          const days = /FREQ=DAILY/.test(ev.rrule ?? '') ? undefined : [...new Set([...ruleWeekdays(ev.rrule).filter((x) => x !== o.day), day])].sort();
          saveSchedule(ev, { days, start: fromMinutes(Math.max(0, start)), end: fromMinutes(Math.min(end, 1439)) });
          pick(ev.id, `${ev.id}-${day}`);
          toast(`${ev.title}: ${days ? `every ${WEEKDAY_SHORT[day]}` : describeRepeat({ recurrence: ev.rrule }).toLowerCase()} ${fmtRange(fromMinutes(start), fromMinutes(Math.min(end, 1439)))}`, () => store.write('events', ev.id, before));
        }}
        aside={sel || painting ? undefined : null}
      />
      {selId && !sel && !painting && <GridCard key={selId} id={selId} anchorKey={anchor} close={closeCard} />}
    </div>
  );
}
