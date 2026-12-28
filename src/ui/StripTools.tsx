// The strip above the calendar (Day view's header, the top of each Week view day): hovering
// something in it shows the same small toolbar time blocks have, on the side that hides the least
// (lib/toolbarSpot); ⋯ or a right-click opens its menu; a multi-day bar can be dragged onto the
// hours. While hovering, S starts its timer, P a pomodoro, D ticks it and Backspace deletes it.
// One host, rendered once by the app, serves both views.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { blockLength, now, skipOccurrence, spanOpenDays, store, updateTask, useStore } from '../data/app';
import type { Task } from '../data/types';
import { addDays, dayName, fmtLongDate, fmtMinutes, fmtMonthDay, fmtRange, fromMinutes, ymd } from '../lib/dates';
import { isPart } from '../lib/group';
import { isRepeating } from '../lib/repeat';
import { doneOnDay, isMultiDay } from '../lib/span';
import { toolbarSpot } from '../lib/toolbarSpot';
import { startPomodoro, toggleBlockTimer } from './blockActions';
import { barView, coversIn, scrollerOf } from './BlockTools';
import { drag, endDrag, startDrag } from './drag';
import { ArrowRight, ArrowUpRight, CalendarDays, CalendarRange, Check, Flag, Inbox, RotateCcw, SkipForward, TimerIcon, Trash2, ic } from './icons';
import { DateField } from './Pickers';
import { MenuRow, MenuSep, PlainMenu } from './PlainMenu';
import { isFollowing } from './pointerDrag';
import { blockDays, blockNextFree, slotOn } from './spanBlocks';
import { setUI, toast, useUI } from './state';
import { completeWithUndo } from './TaskCard';
import { deleteWithUndo, taskToDay, taskToTomorrow, useTaskTimerLabel } from './TaskTools';

/** What was pointed at: a multi-day bar, a task with no time, or something due that day. */
export type StripKind = 'span' | 'todo' | 'due';
export interface StripMenuAt { id: string; day: string; kind: StripKind; x: number; y: number }

// ---------- what's hovered ----------

/** The item pointed at (or whose toolbar is): what the toolbar and the keys act on. */
interface Hover { id: string; day: string; kind: StripKind; el: HTMLElement }
let hover: Hover | null = null;
let hideT: ReturnType<typeof setTimeout> | undefined;
const subs = new Set<() => void>();
const setHover = (h: Hover | null) => { clearTimeout(hideT); if (hover?.el === h?.el && hover?.id === h?.id) return; hover = h; subs.forEach((f) => f()); };
const leave = () => { clearTimeout(hideT); hideT = setTimeout(() => setHover(null), 260); };

/** An item in the strip: its hover toolbar and right-click menu. */
export function stripItem(t: Task, day: string, kind: StripKind) {
  return {
    onMouseEnter: (e: React.MouseEvent<HTMLElement>) => {
      if (drag.taskId || drag.blockId || drag.eventId || isFollowing() || matchMedia('(pointer: coarse)').matches) return;
      setHover({ id: t.id, day, kind, el: e.currentTarget });
    },
    onMouseLeave: leave,
    onContextMenu: (e: React.MouseEvent) => { e.preventDefault(); setHover(null); setUI({ stripMenu: { id: t.id, day, kind, x: e.clientX + 4, y: e.clientY + 4 } }); },
  };
}

/** Marks a multi-day bar being dragged, so a day's name doesn't take it as a move of the whole range. */
export const BAR_TYPE = 'text/span-bar';

/** Drag a multi-day bar onto the hours to block time for it. */
export function stripBar(t: Task, day: string) {
  return {
    draggable: true,
    onDragStart: (e: React.DragEvent<HTMLElement>) => {
      setHover(null);
      e.dataTransfer.setData('text/task-id', t.id);
      e.dataTransfer.setData(BAR_TYPE, '1');
      e.dataTransfer.effectAllowed = 'copyMove';
      // Its name follows the pointer, not a day's piece of the bar.
      const tag = Object.assign(document.createElement('div'), { className: 'bar-drag', textContent: t.title, dir: 'auto' });
      tag.style.borderColor = getComputedStyle(e.currentTarget).getPropertyValue('--sc') || '';
      document.body.append(tag);
      e.dataTransfer.setDragImage(tag, -10, -6);
      setTimeout(() => tag.remove());
      startDrag({ taskId: t.id, minutes: blockLength(t.id, day) });
    },
    onDragEnd: endDrag,
  };
}

// ---------- ticking ----------

/** What ticking does from here: a multi-day bar's day is done, or on its last day the task; nothing on a day still to come. */
function ticking(t: Task, day: string, kind: StripKind): { label: string; undo?: boolean; run: () => void } | undefined {
  const today = ymd(now()), when = day === today ? 'today' : dayName(day);
  if (kind === 'span') {
    if (day > today) return undefined;
    if (doneOnDay(t, day)) return { label: `Not done ${day === today ? 'today' : `on ${when}`}`, undo: true, run: () => void completeWithUndo(t, { day, forDay: true }) };
    if (day === t.doEnd) return { label: 'Finish task', run: () => void completeWithUndo(t, { finish: true }) };
    return { label: `Done for ${when}`, run: () => void completeWithUndo(t, { day, forDay: true }) };
  }
  if (isRepeating(t)) return { label: `Done for ${when}`, run: () => void completeWithUndo(t, { day }) };
  return { label: 'Done', run: () => void completeWithUndo(t, { day }) };
}

/** → Tomorrow, where it means something: not for a part (it follows its parent) or what's on tomorrow already. */
const movable = (t: Task, kind: StripKind) => !isPart(t) && t.status === 'open' && !(kind === 'due' && !t.doDate);
const tomorrowLabel = (t: Task) => (isMultiDay(t) ? 'Push back a day' : t.doDate === addDays(ymd(now()), 1) ? undefined : 'Move to tomorrow');

// ---------- the toolbar ----------

function StripToolbar({ h, t }: { h: Hover; t: Task }) {
  const { label, Icon } = useTaskTimerLabel(t.id);
  // As on blocks: for a moment it lets the pointer through, so sweeping down the list reaches each one.
  const [ready, setReady] = useState(false);
  useEffect(() => { const id = setTimeout(() => setReady(true), 150); return () => clearTimeout(id); }, []);
  const bar = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<CSSProperties | null>(null);
  const tick = ticking(t, h.day, h.kind), next = movable(t, h.kind) ? tomorrowLabel(t) : undefined;
  useLayoutEffect(() => {
    const scroller = scrollerOf(h.el), el = bar.current;
    if (!scroller || !el || !h.el.isConnected) { setHover(null); return; }
    const spot = toolbarSpot(h.el.getBoundingClientRect(), { width: el.offsetWidth, height: el.offsetHeight }, barView(scroller, false), coversIn(scroller, h.el));
    setStyle(spot ? { left: spot.left, top: spot.top } : null);
    const gone = () => setHover(null);
    window.addEventListener('scroll', gone, { capture: true, passive: true });
    window.addEventListener('resize', gone);
    return () => { window.removeEventListener('scroll', gone, { capture: true }); window.removeEventListener('resize', gone); };
  }, [h, label, tick?.label]);
  const btn = (text: string, icon: React.ReactNode, run: (e: React.MouseEvent) => void, cls = '') => (
    <button type="button" className={cls} title={text} aria-label={`${text}: ${t.title}`} onMouseDown={(e) => e.preventDefault()} onClick={run}>{icon}</button>
  );
  return createPortal(
    <div className="btools strip-tools" style={style ?? { visibility: 'hidden', left: 0, top: 0 }} role="toolbar" aria-label="Task actions" onMouseEnter={() => clearTimeout(hideT)} onMouseLeave={leave}>
      <div ref={bar} className="btools-bar" style={ready ? undefined : { pointerEvents: 'none' }}>
        {btn(label === 'Start' ? 'Start timer' : label, <Icon {...ic} size={13} fill={label === 'Pause' ? 'none' : 'currentColor'} />, () => toggleBlockTimer(t.id), 'go')}
        {label === 'Start' && btn('Start a pomodoro', <TimerIcon {...ic} size={13} />, () => startPomodoro(t.id), 'go')}
        {tick && btn(tick.label, tick.undo ? <RotateCcw {...ic} size={13} /> : <Check {...ic} size={13} />, () => { setHover(null); tick.run(); })}
        {next && btn(next, <ArrowRight {...ic} size={13} />, () => { setHover(null); taskToTomorrow(t); })}
        <span className="sep" />
        {btn('More', '⋯', (e) => { const r = e.currentTarget.getBoundingClientRect(); setHover(null); setUI({ stripMenu: { id: t.id, day: h.day, kind: h.kind, x: r.right - 200, y: r.bottom + 6 } }); })}
      </div>
    </div>, document.body);
}

// ---------- the menu ----------

function StripMenu({ id, day, kind, x, y }: StripMenuAt) {
  const t = useStore((s) => s.get('tasks', id));
  const { label, Icon } = useTaskTimerLabel(id);
  const close = useCallback(() => setUI({ stripMenu: undefined }), []);
  if (!t || t.deletedAt) return null;
  const today = ymd(now()), multi = isMultiDay(t), open = t.status === 'open';
  const act = (run: () => void) => () => { close(); run(); };
  const tick = ticking(t, day, kind);
  // Something due is blocked today, not on the day it's due.
  const on = kind === 'due' || day < today ? today : day;
  const slot = open ? slotOn(t, on) : undefined;
  const left = multi ? spanOpenDays(t) : [];
  const next = movable(t, kind) ? tomorrowLabel(t) : undefined;
  const pick = !isPart(t) && !multi;
  return (
    <PlainMenu label={t.title} x={x} y={y} onClose={close}>
      <MenuRow Icon={Icon} text={label === 'Start' ? 'Start timer' : `${label} timer`} kbd="S" onClick={act(() => toggleBlockTimer(id))} />
      {label === 'Start' && <MenuRow Icon={TimerIcon} text="Start a pomodoro" kbd="P" onClick={act(() => startPomodoro(id))} />}
      <MenuSep />
      {tick && <MenuRow Icon={tick.undo ? RotateCcw : Check} text={tick.label} kbd="D" onClick={act(tick.run)} />}
      {multi && tick?.label !== 'Finish task' && kind === 'span' && <MenuRow Icon={Check} text="Finish task" onClick={act(() => void completeWithUndo(t, { finish: true }))} />}
      {(slot || left.length > 1) && <MenuSep />}
      {slot && <MenuRow Icon={CalendarDays} text={`Block time ${on === today ? 'today' : `${dayName(on)} ${+on.slice(8)}`}`} small={fmtRange(fromMinutes(slot.s), fromMinutes(slot.e))} onClick={act(() => blockNextFree(t, on))} />}
      {left.length > 1 && <MenuRow Icon={CalendarRange} text="Block each day left" small={`${left.length} days, ${fmtMinutes(blockLength(id, left[0]))} each`} onClick={act(() => blockDays(t, left))} />}
      <MenuSep />
      {pick && kind === 'due' && t.doDate !== today && !isRepeating(t) && <MenuRow Icon={CalendarRange} text="Do today" onClick={act(() => taskToDay(t, today))} />}
      {next && <MenuRow Icon={ArrowRight} text={next} onClick={act(() => taskToTomorrow(t))} />}
      {pick && <span className="pmenu-pick"><DateField className="" value={t.doDate} min={today} ariaLabel={`Pick a day for ${t.title}`} onChange={(d) => { close(); taskToDay(t, d); }}>
        <CalendarRange {...ic} size={13} /><span className="pmenu-t">{kind === 'due' ? 'Pick a day to do it…' : 'Pick a day…'}</span>
      </DateField></span>}
      {multi && <MenuRow Icon={CalendarRange} text="Change its days…" small={`${dayName(t.doDate!)}–${dayName(t.doEnd!)}`} onClick={act(() => setUI({ openTask: id }))} />}
      {kind === 'due' && t.dueAt && <span className="pmenu-pick"><DateField className="" value={t.dueAt.slice(0, 10)} ariaLabel={`Change when ${t.title} is due`} onChange={(d) => {
        const was = t.dueAt!;
        close();
        updateTask(id, { dueAt: d + was.slice(10) });
        toast(`${t.title} is due ${dayName(d)} ${fmtMonthDay(d)}`, () => updateTask(id, { dueAt: was }));
      }}><Flag {...ic} size={13} /><span className="pmenu-t">Change due date…</span></DateField></span>}
      {open && isRepeating(t) && <MenuRow Icon={SkipForward} text="Skip this one" onClick={act(() => { const r = skipOccurrence(id); if (r) toast(`Skipped ${fmtLongDate(r.skipped)}${r.next ? `; next ${fmtLongDate(r.next)}` : ''}`, r.undo); })} />}
      {kind === 'todo' && pick && t.doDate && !isRepeating(t) && <MenuRow Icon={Inbox} text="Remove its day" small="to Inbox" onClick={act(() => {
        const before = { doDate: t.doDate, doEnd: t.doEnd };
        updateTask(id, { doDate: undefined, doEnd: undefined });
        toast(`Back to Inbox: ${t.title}`, () => updateTask(id, before));
      })} />}
      <MenuRow Icon={ArrowUpRight} text="Open task" onClick={act(() => setUI({ openTask: id }))} />
      <MenuSep />
      <MenuRow Icon={Trash2} danger text="Delete task" kbd="⌫" onClick={act(() => deleteWithUndo(t))} />
    </PlainMenu>
  );
}

export function StripHost() {
  const { stripMenu, view, date } = useUI();
  const h = useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => hover);
  const t = useStore((s) => (h ? s.get('tasks', h.id) : undefined));
  useEffect(() => { setHover(null); }, [view, date]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const at = hover;
      if (!at || !at.el.isConnected || e.metaKey || e.ctrlKey || e.altKey) return;
      if ((e.target as HTMLElement).closest('input, textarea, select, [contenteditable="true"]') || document.querySelector('.scrim, .bcard')) return;
      const x = store.get('tasks', at.id);
      if (!x || x.deletedAt) return;
      const k = e.key.toLowerCase(), tick = k === 'd' ? ticking(x, at.day, at.kind) : undefined;
      if (k === 's') { e.preventDefault(); toggleBlockTimer(x.id); }
      else if (k === 'p') { e.preventDefault(); startPomodoro(x.id); }
      else if (tick) { e.preventDefault(); setHover(null); tick.run(); }
      else if (k === 'backspace' || k === 'delete') { e.preventDefault(); setHover(null); deleteWithUndo(x); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return <>
    {h && t && !t.deletedAt && !stripMenu && <StripToolbar key={`${h.id}|${h.day}|${h.kind}`} h={h} t={t} />}
    {stripMenu && <StripMenu key={`${stripMenu.id}|${stripMenu.x}|${stripMenu.y}`} {...stripMenu} />}
  </>;
}
