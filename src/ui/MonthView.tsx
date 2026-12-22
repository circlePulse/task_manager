// Month view (docs/handoff/mockups/calendar-views.html, "Month"): one row per week, scrolling on
// from month to month. What a day shows, and what folds into "+N more", is in lib/month.ts.
// Only the weeks near the screen are drawn.
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { byTask, moveBlock, snapshotBlocks, spaceById, store, updateTask, useNow, useSettings, useSpaces, useStore } from '../data/app';
import type { Space, TimeBlock } from '../data/types';
import { ensureUsualBlocks, usualId } from '../data/usual';
import { WEEKDAY_SHORT, addDays, daysBetween, fmtLongDate, fmtTime, startOfWeek, weekday, ymd } from '../lib/dates';
import { placeCard, type Rect } from '../lib/draft';
import { isPart, kindOf } from '../lib/occur';
import { MONTHS, barsOf, foldLines, hijri, lanesOf, linesOn, monthOfTopWeek, occurrencesByDay, type Bar, type Line, type MonthData } from '../lib/month';
import { tickBlock, untickBlock } from './blockActions';
import { sc, shortSpace } from './common';
import { DayAdd, type DayAddAt } from './DayAdd';
import { useDismiss } from './DatePicker';
import { endDrag, startDrag } from './drag';
import { dropEvent } from './eventMove';
import { Check, Flag, Plus, ic } from './icons';
import { toggleDock } from './Panels';
import { getUI, pickDay, setUI, toast, useUI } from './state';
import { completeWithUndo } from './TaskCard';
import { moveRepeatDay, taskToDay } from './TaskTools';
import { useAvailableHeight } from './zoom';

/** Weeks either side of this one that can be scrolled to: ten years. */
const REACH = 520;
const LINE = 17, BAR = 18, HEAD = 28;

/** Everything the Month and Year views read, kept the same object until something in it changes. */
export function useMonthData(): MonthData {
  const tasks = useStore((s) => s.all('tasks'));
  const blocks = useStore((s) => byTask('blocks', s));
  const events = useStore((s) => s.all('events'));
  const allTerms = useStore((s) => s.all('terms'));
  const spaces = useStore((s) => s.all('spaces'));
  const overrides = useStore((s) => s.all('overrides'));
  const blockRecs = useStore((s) => s.all('blocks'));
  return useMemo(() => {
    const shown = new Set(spaces.filter((s) => !s.archived).map((s) => s.id));
    return {
      tasks, blocks, events, overrides, terms: allTerms.filter((t) => shown.has(t.spaceId)),
      cleared: (id, day) => !!store.peek('blocks', usualId(id, day))?.deletedAt,
    };
    // `blocks` is regrouped on every change to anything; its records change only when a block does.
  }, [tasks, blockRecs, events, allTerms, spaces, overrides]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** What a line opens. */
function openLine(l: Line) {
  if (l.occ) setUI({ eventPop: { id: l.occ.event.id, date: l.occ.date } });
  else if (l.task) setUI({ openTask: l.task.id });
  else if (l.kind === 'term') setUI({ routine: true, routineTab: 'classes', routineFocus: undefined });
}
export function openBar(b: Bar) {
  if (b.task) setUI({ openTask: b.task.id });
  else if (b.override) setUI({ routine: true, routineTab: 'grid', routineSel: b.override.id });
}

/** The checkbox on a task's line: its block that day (which rolls up, as on the calendar), else the task on that day. */
function tickLine(l: Line, day: string) {
  const t = l.task!;
  const open = (l.blocks ?? []).filter((b) => !b.doneAt), ticked = (l.blocks ?? []).filter((b) => b.doneAt);
  if (l.done && ticked.length && t.status !== 'done') { ticked.forEach(untickBlock); return; }
  if (!l.done && open.length && (open.length === 1 || kindOf(t) === 'span' || isPart(t))) { open.forEach((b) => void tickBlock(b)); return; }
  void completeWithUndo(t, { day });
}

// ---------- moving to another day ----------

let moving: { line: Line; day: string } | null = null;

const sameTime = (b: TimeBlock, day: string) => {
  const by = daysBetween(b.start.slice(0, 10), day);
  return [addDays(b.start.slice(0, 10), by) + b.start.slice(10), addDays(b.end.slice(0, 10), by) + b.end.slice(10)] as const;
};

/** A line dropped on another day, by the same rules as Week view (spec/RULES.md §9); its times stay. */
export function moveLine({ line: l, day: from }: { line: Line; day: string }, to: string) {
  if (from === to) return;
  if (l.occ) {
    const o = l.occ;
    void dropEvent(o.event.id, o.orig ?? o.date, to + o.start.slice(10), to + o.end.slice(10));
    return;
  }
  const t = l.task && store.get('tasks', l.task.id);
  if (!t || moveRepeatDay(t, to, from)) return;
  // On the task's own day: the task moves, its blocks with it. Otherwise only that day's blocks do
  // (a part, a multi-day task, or time added on another day).
  if (kindOf(t) === 'oneoff' && !isPart(t) && (!l.blocks?.length || t.doDate === from)) { taskToDay(t, to); return; }
  if (!l.blocks?.length) return;
  const restore = snapshotBlocks(t.id), before = t.doDate;
  for (const b of l.blocks) moveBlock(b.id, ...sameTime(b, to));
  toast(`Moved to ${fmtLongDate(to)}: ${t.title}`, () => { if (store.get('tasks', t.id)?.doDate !== before) updateTask(t.id, { doDate: before }, { keepBlocks: true }); restore(); });
}

/** A task dropped from a list onto a day. */
function dropTask(id: string, day: string, fromDay?: string) {
  const t = store.get('tasks', id);
  // A part follows its parent's days; it takes time on the day's hours instead (Day and Week view).
  if (!t || isPart(t)) return;
  if (!moveRepeatDay(t, day, fromDay)) taskToDay(t, day);
}

const canMove = (l: Line) => (l.kind === 'event' || (l.kind === 'task' && !l.done)) && !(l.task && kindOf(l.task) === 'span' && !l.blocks);

// ---------- a day in focus ----------

let opening: ReturnType<typeof setTimeout> | undefined;

/** A click on a date: its tasks in the Tasks panel, as in Week view. */
function showDay(day: string) {
  pickDay(day);
  clearTimeout(opening);
  // A closed panel opens a moment later: the calendar makes room for it, which would move the date
  // away under a double-click.
  if (!getUI().dock.left.includes('tasks')) opening = setTimeout(() => { if (getUI().view === 'month' && !getUI().dock.left.includes('tasks')) toggleDock('tasks'); }, 280);
}
function openDay(day: string) { clearTimeout(opening); setUI({ date: day, view: 'day' }); }

// ---------- a line, and the bars ----------

/** "9a", "2:30p": short, so the title keeps the room. */
const short = (hm: string) => fmtTime(hm).replace(/ ([AP])M$/, (_, x: string) => x.toLowerCase());

function LineRow({ l, day, color, full }: { l: Line; day: string; color?: string; full?: boolean }) {
  const fmt = full ? fmtTime : short;
  const time = l.kind === 'due' ? `due${l.time ? ` ${fmt(l.time)}` : ''}` : l.time ? fmt(l.time) : '';
  const note = l.kind === 'event' || l.kind === 'term' ? '' : l.parent ? ` (part of ${l.parent})` : '';
  return (
    <div className={`mv-line is-${l.kind}${l.repeats ? ' rep' : ''}${l.done ? ' done' : ''}`} style={sc(color)} role="button" tabIndex={full ? 0 : -1}
      title={`${l.title}${note}${time ? ` · ${time}` : ''}`}
      draggable={!full && canMove(l)}
      onDragStart={(e) => {
        moving = { line: l, day };
        e.dataTransfer.effectAllowed = 'copyMove';
        // The other calendars' types too, so a drop anywhere else does what it does from Week view.
        if (l.occ) { e.dataTransfer.setData('text/event-id', l.occ.event.id); startDrag({ eventId: l.occ.event.id, orig: l.occ.orig ?? l.occ.date }); }
        else { e.dataTransfer.setData('text/task-id', l.task!.id); e.dataTransfer.setData('text/from-day', day); startDrag({ taskId: l.task!.id }); }
      }}
      onDragEnd={() => { moving = null; endDrag(); }}
      onDoubleClick={(e) => e.stopPropagation()}
      onClick={(e) => { e.stopPropagation(); openLine(l); }}
      onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) openLine(l); }}>
      {l.kind === 'due' ? <Flag size={11} strokeWidth={2.5} fill="currentColor" aria-hidden />
        : l.kind === 'task'
          ? <button type="button" className="mv-ck" role="checkbox" tabIndex={full ? 0 : -1} aria-checked={!!l.done} aria-label={`${l.title} done`} onClick={(e) => { e.stopPropagation(); tickLine(l, day); }}>{l.done && <Check size={9} strokeWidth={4} aria-hidden />}</button>
          : <u aria-hidden />}
      <span dir="auto">{l.parent && <i className="mv-parent">{l.parent} › </i>}{l.title}</span>
      {time && <em>{time}</em>}
    </div>
  );
}

interface WeekProps {
  start: string; top: number; height: number; data: MonthData; bars: Bar[]; spaces: Space[];
  today: string; focus: string; filter?: string; repeats: boolean; islamic: boolean;
  onAdd: (day: string, cell: HTMLElement) => void; onMore: (day: string, cell: HTMLElement) => void;
}

const Week = memo(function Week({ start, top, height, data, bars, spaces, today, focus, filter, repeats, islamic, onAdd, onMore }: WeekProps) {
  const end = addDays(start, 6);
  const occ = useMemo(() => occurrencesByDay(data.events, start, end), [data.events, start, end]);
  const lanes = useMemo(() => lanesOf(bars, start, end), [bars, start, end]);
  const color = (id?: string) => spaces.find((s) => s.id === id)?.color;
  const room = Math.floor((height - HEAD - 2) / LINE);
  // As many bars as leave room for a few lines; more fold into "+N more".
  const maxLanes = Math.max(1, Math.min(3, room - 3));
  return (
    <div className="mv-week" style={{ transform: `translateY(${top}px)`, height }} data-week={start} role="row">
      {lanes.filter((x) => x.lane < maxLanes).map(({ bar: b, lane }) => {
        const from = b.from < start ? start : b.from, to = b.to > end ? end : b.to;
        const first = b.from >= start, last = b.to <= end;
        const l = first ? 4 : 0, r = last ? 4 : 0;
        return (
          <button key={b.key} type="button" className={`mv-bar${b.to < today || b.done ? ' past' : ''}${b.done ? ' done' : ''}${first ? ' first' : ''}${last ? ' last' : ''}`} tabIndex={-1}
            style={{ ...sc(color(b.spaceId)), top: HEAD + 1 + lane * BAR, left: `calc(${daysBetween(start, from)} / 7 * 100% + ${l}px)`, width: `calc(${daysBetween(from, to) + 1} / 7 * 100% - ${l + r}px)` }}
            title={`${b.title}: ${fmtLongDate(b.from)} – ${fmtLongDate(b.to)}`} onClick={() => openBar(b)}><span dir="auto">{b.title}</span></button>
        );
      })}
      {Array.from({ length: 7 }, (_, i) => {
        const d = addDays(start, i), n = +d.slice(8), h = islamic ? hijri(d) : undefined;
        const here = lanes.filter((x) => x.bar.from <= d && x.bar.to >= d);
        const rows = Math.max(0, ...here.filter((x) => x.lane < maxLanes).map((x) => x.lane + 1));
        const over = here.filter((x) => x.lane >= maxLanes).length;
        const lines = linesOn(data, d, occ.get(d) ?? [], { today, filter, repeats });
        const space = Math.floor((height - HEAD - 2 - rows * BAR) / LINE);
        const { shown, hidden: more } = foldLines(lines, space, over);
        const wd = weekday(d);
        return (
          <div key={d} role="gridcell" data-day={d} aria-label={`${fmtLongDate(d)}${lines.length ? `, ${lines.length} item${lines.length > 1 ? 's' : ''}` : ''}`}
            className={`mv-day${wd === 0 || wd === 6 ? ' we' : ''}${d < today ? ' past' : ''}${d === today ? ' today' : ''}${d === focus && d !== today ? ' focus' : ''}${n === 1 && i ? ' step' : ''}${n < 8 ? ' stept' : ''}`}
            onDoubleClick={(e) => { if (!(e.target as HTMLElement).closest('button')) onAdd(d, e.currentTarget); }}
            onDragOver={(e) => {
              const types = e.dataTransfer.types;
              if (!moving && !types.includes('text/task-id')) return;
              e.preventDefault();
              e.currentTarget.classList.add('drop');
            }}
            onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) e.currentTarget.classList.remove('drop'); }}
            onDrop={(e) => {
              e.preventDefault();
              e.currentTarget.classList.remove('drop');
              const id = e.dataTransfer.getData('text/task-id'), from = e.dataTransfer.getData('text/from-day') || undefined;
              const m = moving;
              moving = null;
              endDrag();
              if (m) moveLine(m, d); else if (id) dropTask(id, d, from);
            }}>
            {h && <span className={`mv-hijri${h.day === 1 ? ' first' : ''}`}>{h.day === 1 ? `${h.month} 1` : h.day}</span>}
            <button type="button" className="mv-n" aria-pressed={d === focus} onClick={() => showDay(d)} onDoubleClick={(e) => { e.stopPropagation(); openDay(d); }}
              aria-label={`Show the tasks of ${fmtLongDate(d)}`} title="Show this day's tasks (double-click to open the day)">{n === 1 ? `${MONTHS[+d.slice(5, 7) - 1].slice(0, 3)} ` : ''}{n}</button>
            <div className="mv-lines" style={{ marginTop: rows * BAR }}>
              {shown.map((l) => <LineRow key={l.key} l={l} day={d} color={color(l.spaceId)} />)}
              {more > 0 && <button type="button" className="mv-more" onClick={(e) => onMore(d, e.currentTarget.closest<HTMLElement>('.mv-day')!)}>+{more} more</button>}
            </div>
            <button type="button" className="mv-add" tabIndex={-1} aria-label={`Add on ${fmtLongDate(d)}`} title="Add on this day" onClick={(e) => onAdd(d, e.currentTarget.closest<HTMLElement>('.mv-day')!)}><Plus {...ic} size={13} /></button>
          </div>
        );
      })}
    </div>
  );
});

// ---------- a whole day, from "+N more" ----------

function DayCard({ day, rect, bounds, data, bars, today, filter, repeats, onClose, onAdd }: {
  day: string; rect: Rect; bounds: () => Rect; data: MonthData; bars: Bar[]; today: string; filter?: string; repeats: boolean; onClose: () => void; onAdd: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(ref, onClose);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const lines = linesOn(data, day, occurrencesByDay(data.events, day, day).get(day) ?? [], { today, filter, repeats });
  const here = bars.filter((b) => b.from <= day && b.to >= day);
  useLayoutEffect(() => {
    const c = ref.current;
    if (!c) return;
    const to = placeCard(rect, { w: c.offsetWidth, h: c.offsetHeight }, bounds());
    setPos((o) => (o && o.left === to.left && o.top === to.top ? o : { left: to.left, top: to.top }));
  });
  return createPortal(
    <div ref={ref} className="day-card" role="dialog" aria-label={fmtLongDate(day)} style={{ left: pos?.left ?? -9999, top: pos?.top ?? -9999 }}>
      <header><b>{fmtLongDate(day)}</b><button type="button" className="iconbtn" aria-label="Add on this day" title="Add on this day" onClick={onAdd}><Plus {...ic} size={14} /></button></header>
      <div className="day-card-list">
        {here.map((b) => (
          <button key={b.key} type="button" className={`mv-bar first last${b.done ? ' done' : ''}`} style={sc(spaceById(b.spaceId)?.color)} onClick={() => openBar(b)}><span dir="auto">{b.title}</span></button>
        ))}
        {lines.map((l) => <LineRow key={l.key} l={l} day={day} color={spaceById(l.spaceId)?.color} full />)}
      </div>
      <button type="button" className="day-card-open" onClick={() => setUI({ date: day, view: 'day' })}>Open in Day view</button>
    </div>, document.body);
}

// ---------- the view ----------

export function MonthView() {
  const { date, goTo, goN, filter, showRepeats, showHijri } = useUI();
  const { weekStart } = useSettings();
  const today = ymd(useNow(60000));
  const spaces = useSpaces();
  const data = useMonthData();
  const bars = useMemo(() => barsOf(data, filter), [data, filter]);
  const scroller = useRef<HTMLDivElement>(null);
  const avail = useAvailableHeight(scroller);
  // Five weeks fill the screen, six (a whole month, whatever its shape) on a tall one.
  const height = Math.max(104, Math.ceil(avail / (avail >= 860 ? 6 : 5)) || 0);
  const [origin] = useState(today);
  const firstWeek = useMemo(() => addDays(startOfWeek(origin, weekStart), -7 * REACH), [origin, weekStart]);
  const weekAt = (i: number) => addDays(firstWeek, i * 7);
  const total = REACH * 2 + 1;
  /** The week to put at the top for a day: its own, or an earlier one if the month shown wouldn't be the day's. */
  const indexFor = (day: string) => {
    let w = startOfWeek(day, weekStart);
    for (let k = 0; k < 2 && monthOfTopWeek(w) !== day.slice(0, 7); k++) w = addDays(w, -7);
    return Math.max(0, Math.min(total - 1, Math.round(daysBetween(firstWeek, w) / 7)));
  };
  const [top, setTop] = useState(() => indexFor(goTo || date));
  // Where a jump is headed: until it gets there, the title keeps the month asked for.
  const heading = useRef<{ y: number; until: number } | null>(null);
  const at = useRef({ row: top, height: 0, goN });

  const onScroll = () => {
    const el = scroller.current;
    if (!el || !height) return;
    setTop(Math.floor(el.scrollTop / height));
    at.current.row = el.scrollTop / height;
    if (heading.current) {
      if (Math.abs(el.scrollTop - heading.current.y) > 1.5 && performance.now() < heading.current.until) return;
      heading.current = null;
    }
    const month = monthOfTopWeek(weekAt(Math.min(total - 1, Math.round(el.scrollTop / height))));
    if (month !== getUI().monthAt) setUI({ monthAt: month });
  };

  // The first draw, a resize, or a jump (Today, an arrow, a date picked).
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el || !avail) return;
    const was = at.current;
    const jump = was.goN !== goN || !was.height;
    if (!jump && was.height === height) return;
    const row = jump ? indexFor(goTo || date) : was.row;
    const y = row * height;
    // Nearby, it glides there; further, it would only blur past.
    const smooth = jump && was.height === height && Math.abs(el.scrollTop - y) < height * 14 && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    at.current = { row, height, goN };
    heading.current = { y, until: performance.now() + (smooth ? 900 : 100) };
    el.scrollTo({ top: y, behavior: smooth ? 'smooth' : 'instant' });
    if (!smooth) setTop(Math.floor(row));
  }, [goN, height, avail, weekStart]); // eslint-disable-line react-hooks/exhaustive-deps

  // Repeating tasks with a usual time have their real blocks for the days just ahead.
  useEffect(() => { const id = setTimeout(() => ensureUsualBlocks(), 300); return () => clearTimeout(id); }, [data.tasks]);

  const [adding, setAdding] = useState<DayAddAt | null>(null);
  const [card, setCard] = useState<{ day: string; rect: Rect } | null>(null);
  const bounds = useCallback((): Rect => {
    const r = scroller.current!.getBoundingClientRect();
    return { left: Math.max(0, r.left), top: Math.max(0, r.top), right: Math.min(innerWidth, r.right), bottom: Math.min(innerHeight, r.bottom) };
  }, []);
  const rectOf = (el: HTMLElement): Rect => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; };
  const onAdd = useCallback((day: string, cell: HTMLElement) => { setCard(null); setAdding({ from: day, to: day, rect: rectOf(cell) }); }, []);
  const onMore = useCallback((day: string, cell: HTMLElement) => setCard({ day, rect: rectOf(cell) }), []);
  const closeAdd = useCallback(() => setAdding(null), []);
  const closeCard = useCallback(() => setCard(null), []);

  const from = Math.max(0, top - 2), to = Math.min(total - 1, top + Math.ceil((avail || 750) / (height || 150)) + 2);
  const legend = filter ? spaces.filter((s) => s.id === filter) : spaces;
  return (
    <section className="month-view" aria-label="Month">
      <div className="mv-head" aria-hidden>
        {Array.from({ length: 7 }, (_, i) => { const d = (i + weekStart) % 7; return <span key={d} className={d === weekday(today) ? 'on' : ''}>{WEEKDAY_SHORT[d]}</span>; })}
      </div>
      <div className="mv-scroll" ref={scroller} role="grid" aria-label="Weeks" tabIndex={-1}
        onScroll={() => { onScroll(); if (card) setCard(null); }} onWheel={() => { heading.current = null; }}>
        <div style={{ height: total * (height || 150), position: 'relative' }}>
          {avail > 0 && Array.from({ length: to - from + 1 }, (_, k) => from + k).map((i) => (
            <Week key={weekAt(i)} start={weekAt(i)} top={i * height} height={height} data={data} bars={bars} spaces={spaces}
              today={today} focus={date} filter={filter} repeats={showRepeats} islamic={showHijri} onAdd={onAdd} onMore={onMore} />
          ))}
        </div>
      </div>
      <div className="mv-foot">
        <div className="mv-legend">{legend.map((s) => <span key={s.id} style={sc(s.color)}><i className="dot" />{shortSpace(s)}</span>)}</div>
        <span className="grow" />
        <div className="mv-legend"><span className="k-due"><Flag size={11} strokeWidth={2.5} fill="currentColor" aria-hidden />Due</span><span><i className="mv-ck" />Task</span></div>
        <div className="mv-show"><span>Show</span>
          <button type="button" aria-pressed={showRepeats} title="Classes, routines and repeating tasks" onClick={() => setUI({ showRepeats: !showRepeats })}>Classes &amp; routines</button>
          <button type="button" aria-pressed={showHijri} onClick={() => setUI({ showHijri: !showHijri })}>Islamic dates</button>
        </div>
      </div>
      {adding && <DayAdd key={adding.from + adding.to} at={adding} bounds={bounds} onClose={closeAdd} />}
      {card && <DayCard {...card} bounds={bounds} data={data} bars={bars} today={today} filter={filter} repeats={showRepeats} onClose={closeCard}
        onAdd={() => { setAdding({ from: card.day, to: card.day, rect: card.rect }); setCard(null); }} />}
    </section>
  );
}
