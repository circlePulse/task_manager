import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { MIN_BLOCK, moveEventOccurrence, moveEventSeries, addTask, blockLength, byTask, focusOnDate, spaceById, getSettings, lengthToPlace, moveBlock, newId, now, store, updateTask, useNow, useSettings, useStore, useTimer } from '../data/app';
import type { CalEvent, Range, Task, TimeBlock, TimeEntry } from '../data/types';
import { expandEvents, weeklyRule, type Occurrence } from '../lib/recur';
import { weekday, addDays, dayName, fmtDuration, fmtMinutes, fmtRange, fmtTime, fromMinutes, localDT, minutesOf, parseLocal, startOfWeek, toMinutes, ymd, hasTime, fmtTimeFull } from '../lib/dates';
import { firstBlockOn, isPart, unscheduledOn } from '../lib/group';
import { dayLists, kindOf } from '../lib/occur';
import { placeDueLabel, type Rect } from '../lib/duePlace';
import { freeFocusMinutes } from '../lib/focus';
import { isRepeating } from '../lib/repeat';
import { Check, Repeat, ic } from './icons';
import { BlockCard, BlockToolbar, useLongPress } from './BlockTools';
import { removeBlock, startPomodoro, tickBlock, toggleBlockTimer, untickBlock } from './blockActions';
import { doneOnDay, isMultiDay, onDoDay, spanDay } from '../lib/span';
import { sc, useMedia } from './common';
import { trackSegments } from '../lib/track';
import { RunTag } from './RunTag';
import { drag, endDrag, startDrag } from './drag';
import { getUI, setUI, toast, useUI, justDismissed } from './state';
import { dropEvent } from './eventMove';
import { useDismiss } from './DatePicker';
import { parseQuickAdd } from '../lib/parse';
import { ensureUsualBlocks } from '../data/usual';
import { ZoomControl, useAvailableHeight, useHourHeight, useWheelZoom } from './zoom';

export interface Frame {
  startMin: number;
  endMin: number;
  hourH: number;
}
export const y = (f: Frame, min: number) => ((min - f.startMin) / 60) * f.hourH;

/** The day's hours from settings, widened to the hour to fit anything scheduled outside them. */
export function useFrame(hourH: number, span?: { min: number; max: number } | null): Frame {
  return { ...useRange(span), hourH };
}

/** The day's hours from settings, widened to fit anything scheduled outside them. */
export function useRange(span?: { min: number; max: number } | null): { startMin: number; endMin: number } {
  const s = useSettings();
  let a = toMinutes(s.dayStart);
  let b = Math.max(a + 60, toMinutes(s.dayEnd));
  if (span) {
    a = Math.min(a, Math.floor(span.min / 60) * 60);
    b = Math.max(b, Math.min(24 * 60, Math.ceil(span.max / 60) * 60));
  }
  return { startMin: a, endMin: b };
}

export function HourLabels({ frame }: { frame: Frame }) {
  const hours: number[] = [];
  for (let m = Math.ceil(frame.startMin / 60) * 60; m <= frame.endMin; m += 60) hours.push(m);
  return (
    <div className="hours" style={{ height: y(frame, frame.endMin) }} aria-hidden>
      {hours.map((m) => <div key={m} style={{ top: y(frame, m) }}>{fmtTime(fromMinutes(m % 1440))}</div>)}
    </div>
  );
}

interface Placed<T> { item: T; s: number; e: number; lane: number; lanes: number }

/** Side-by-side lanes for overlapping items. */
function layout<T>(items: { item: T; s: number; e: number }[]): Placed<T>[] {
  const sorted = [...items].sort((a, b) => a.s - b.s || b.e - a.e);
  const out: Placed<T>[] = [];
  let cluster: Placed<T>[] = [];
  let laneEnds: number[] = [];
  let clusterEnd = -1;
  const close = () => { const n = laneEnds.length; cluster.forEach((p) => (p.lanes = n)); cluster = []; laneEnds = []; };
  for (const it of sorted) {
    if (it.s >= clusterEnd) { close(); clusterEnd = -1; }
    let lane = laneEnds.findIndex((end) => end <= it.s);
    if (lane < 0) { lane = laneEnds.length; laneEnds.push(it.e); } else laneEnds[lane] = it.e;
    const p = { ...it, lane, lanes: 1 };
    cluster.push(p);
    out.push(p);
    clusterEnd = Math.max(clusterEnd, it.e);
  }
  close();
  return out;
}

export function useDayData(from: string, to: string) {
  const events = useStore((s) => s.all('events'));
  const blocks = useStore((s) => s.all('blocks'));
  const tasks = useStore((s) => s.all('tasks'));
  const entries = useStore((s) => s.all('entries'));
  const occ = useMemo(() => expandEvents(events, from, to), [events, from, to]);
  const taskMap = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);
  // Repeating tasks with a usual time: their blocks for the days ahead and the days on show.
  useEffect(() => {
    const id = setTimeout(() => { ensureUsualBlocks(); if (from <= addDays(ymd(now()), 366)) ensureUsualBlocks(from, to); }, 300);
    return () => clearTimeout(id);
  }, [from, to, tasks]);
  return { occ, blocks, taskMap, entries };
}
type DayData = ReturnType<typeof useDayData>;

/** Earliest start and latest end of events and blocks on these dates. */
/**
 * The days whose events and blocks set the calendar's hours: the week shown, and the weeks either
 * side, so moving a day or a week (arrows, swipe) keeps every hour where it was instead of
 * refitting to each day's own items.
 */
export function hoursWindow(date: string, weekStart: 0 | 1): string[] {
  const first = addDays(startOfWeek(date, weekStart), -7);
  return Array.from({ length: 21 }, (_, i) => addDays(first, i));
}

export function spanOf(data: DayData, dates: string[]): { min: number; max: number } | null {
  let min = Infinity, max = -Infinity;
  for (const o of data.occ) if (dates.includes(o.date)) { min = Math.min(min, minutesOf(o.start)); max = Math.max(max, minutesOf(o.end)); }
  for (const b of data.blocks) if (dates.includes(b.start.slice(0, 10)) && data.taskMap.has(b.taskId)) { min = Math.min(min, minutesOf(b.start)); max = Math.max(max, minutesOf(b.end)); }
  // A due time outside the day's hours widens them too, with room for its label.
  for (const t of store.all('tasks')) {
    if (t.status !== 'open' || t.deletedAt || !t.dueAt || !hasTime(t.dueAt) || !dates.includes(t.dueAt.slice(0, 10))) continue;
    const m = minutesOf(t.dueAt);
    min = Math.min(min, Math.max(0, m - 30)); max = Math.max(max, Math.min(24 * 60, m + 30));
  }
  return min === Infinity ? null : { min, max };
}

/** Free focus minutes left in the focus stretch that contains `s`, if the block [s, e] is added. */
export function focusLeft(ranges: Range[], busy: [number, number][], s: number, e: number): number | null {
  const r = ranges.find((x) => s >= toMinutes(x.start) && s < toMinutes(x.end));
  if (!r) return null;
  const a = toMinutes(r.start), b = toMinutes(r.end);
  const iv = [...busy, [s, e] as [number, number]]
    .map(([x, z]) => [Math.max(a, x), Math.min(b, z)] as [number, number])
    .filter(([x, z]) => z > x)
    .sort((p, q) => p[0] - q[0]);
  let used = 0, cur: [number, number] | null = null;
  for (const v of iv) {
    if (cur && v[0] <= cur[1]) cur[1] = Math.max(cur[1], v[1]);
    else { if (cur) used += cur[1] - cur[0]; cur = [...v]; }
  }
  if (cur) used += cur[1] - cur[0];
  return b - a - used;
}

type Item = { kind: 'event'; occ: Occurrence } | { kind: 'block'; block: TimeBlock };

const SNAP = 15;

/** While a ⇧-click selection is dragged: how far it's moved (ms), for every column to draw its
 * items' outlines where they'd land, whichever day that is. */
/** Dragging a selection: no picture of the item follows the pointer; only the outlines move. */
const blank = typeof Image !== 'undefined' ? Object.assign(new Image(), { src: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7' }) : null;
function hideIfGroup(e: React.DragEvent, key: string) {
  const sel = getUI().calSel ?? [];
  if (blank && sel.length > 1 && sel.includes(key)) e.dataTransfer.setDragImage(blank, 0, 0);
}

const groupMove = { delta: null as number | null, subs: new Set<() => void>() };
function setGroupDelta(d: number | null) {
  if (groupMove.delta === d) return;
  groupMove.delta = d;
  groupMove.subs.forEach((f) => f());
}
const useGroupDelta = () => useSyncExternalStore((f) => { groupMove.subs.add(f); return () => groupMove.subs.delete(f); }, () => groupMove.delta);

export function DayColumn({ date, frame, compact, data, showFocus = true }: { date: string; frame: Frame; compact?: boolean; data: DayData; showFocus?: boolean }) {
  const { filter, calSel } = useUI();
  const groupDelta = useGroupDelta();
  // Esc lets go of a ⇧-click selection.
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && getUI().calSel?.length) setUI({ calSel: undefined }); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
  const focusRanges = useStore((s) => focusOnDate(date, s));
  const timer = useTimer();
  const at = useNow(30000);
  const ref = useRef<HTMLDivElement>(null);
  const [ghost, setGhost] = useState<{ s: number; e: number } | null>(null);
  const [resize, setResize] = useState<{ id: string; s: number; e: number } | null>(null);
  /** Clicking an empty slot opens a small box to add a task or event there. */
  const [create, setCreate] = useState<number | null>(null);
  /** Drag to make a block: the dragged range (minutes), while dragging and then for the add box. */
  const [span, setSpan] = useState<{ a: number; b: number } | null>(null);
  const press = useRef<{ y: number; m: number } | null>(null);
  // Touch screens move blocks by editing their time on the task page, so blocks are only
  // draggable and resizable with a mouse or trackpad.
  const coarse = useMedia('(pointer: coarse)');
  // While the pointer is on a block's edge, the block isn't draggable, so pressing the edge
  // resizes it instead of moving it (Safari starts a move otherwise).
  const [onEdge, setOnEdge] = useState<string | null>(null);
  const resizing = useRef(false);
  // The click that ends a resize, move or drop isn't a click on an empty slot.
  const lastDrag = useRef(0);
  // Hovering a block: its toolbar shows after a short pause (so passing over the calendar doesn't
  // flash toolbars), above it, or below it near the top. ⋯ or a right-click opens its card.
  const [tools, setTools] = useState<{ id: string; below: boolean } | null>(null);
  const [card, setCard] = useState<{ id: string; x: number; y: number } | null>(null);
  const hovered = useRef<string | null>(null);
  const cardOpen = useRef(false);
  const longPress = useLongPress((id, x, y) => { setTools(null); setCard({ id, x, y }); });
  cardOpen.current = !!card;
  const showT = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const hideT = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const enterBlock = (id: string, el: HTMLElement) => {
    hovered.current = id;
    clearTimeout(hideT.current);
    clearTimeout(showT.current);
    if (tools?.id === id) return;
    showT.current = setTimeout(() => {
      if (cardOpen.current || drag.blockId || drag.taskId || resizing.current || hovered.current !== id) return;
      let top = 0;
      for (let p = el.parentElement; p; p = p.parentElement) if (/(auto|scroll)/.test(getComputedStyle(p).overflowY)) { top = p.getBoundingClientRect().top; break; }
      setTools({ id, below: el.getBoundingClientRect().top - 40 < top });
    }, 250);
  };
  const leaveBlock = () => {
    hovered.current = null;
    clearTimeout(showT.current);
    clearTimeout(hideT.current);
    hideT.current = setTimeout(() => setTools(null), 180);
  };
  const keepTools = () => clearTimeout(hideT.current);
  useEffect(() => () => { clearTimeout(showT.current); clearTimeout(hideT.current); }, []);
  // While hovering a block: S starts its timer, P a pomodoro, D ticks it off, Backspace removes it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const id = hovered.current;
      if (!id || e.metaKey || e.ctrlKey || e.altKey) return;
      if ((e.target as HTMLElement).closest('input, textarea, select, [contenteditable="true"]') || document.querySelector('.scrim')) return;
      const b = store.get('blocks', id);
      if (!b) return;
      const k = e.key.toLowerCase();
      if (k === 's') { e.preventDefault(); toggleBlockTimer(b.taskId); }
      else if (k === 'p') { e.preventDefault(); startPomodoro(b.taskId); }
      else if (k === 'd') { e.preventDefault(); if (b.doneAt) untickBlock(b); else tickBlock(b); }
      else if (k === 'backspace' || k === 'delete') { e.preventDefault(); hovered.current = null; setTools(null); removeBlock(b); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const spaceOf = (spaceId?: string) => (spaceId ? store.get('spaces', spaceId) : undefined);
  const items: { item: Item; s: number; e: number }[] = [];
  for (const o of data.occ) if (o.date === date) items.push({ item: { kind: 'event', occ: o }, s: minutesOf(o.start), e: Math.max(minutesOf(o.end), minutesOf(o.start) + 15) });
  const dayBlocks = data.blocks.filter((b) => b.start.slice(0, 10) === date && data.taskMap.has(b.taskId));
  for (const b of dayBlocks) {
    const s = resize?.id === b.id ? resize.s : minutesOf(b.start);
    const e = resize?.id === b.id ? resize.e : Math.max(minutesOf(b.end), s + 10);
    items.push({ item: { kind: 'block', block: b }, s, e });
  }
  const placed = layout(items);

  const minAt = (clientY: number) => {
    const r = ref.current!.getBoundingClientRect();
    const m = frame.startMin + ((clientY - r.top) / frame.hourH) * 60;
    return Math.max(frame.startMin, Math.min(frame.endMin - SNAP, Math.round(m / SNAP) * SNAP));
  };
  /** Where a dragged block or event lands: on a quarter hour, or with ⌥ held, at its own odd
   * minutes (1:32 stays :32 past a quarter, so 1:32 moved an hour on is 2:32). */
  const dropAt = (clientY: number, alt: boolean) => {
    const m = minAt(clientY);
    if (!alt) return m;
    const orig = drag.blockId ? store.get('blocks', drag.blockId)?.start : drag.eventId ? store.get('events', drag.eventId)?.start : undefined;
    return orig ? Math.min(m + (minutesOf(orig) % SNAP), 1439 - MIN_BLOCK) : m;
  };
  /** ⇧-click: add an item to the selection (or take it out) instead of opening it. A plain click
   * opens it as ever and clears the selection. */
  const pick = (e: React.MouseEvent, key: string): boolean => {
    const sel = getUI().calSel ?? [];
    if (e.shiftKey) { e.preventDefault(); setUI({ calSel: sel.includes(key) ? sel.filter((k) => k !== key) : [...sel, key] }); return true; }
    if (sel.length) setUI({ calSel: undefined });
    return false;
  };
  /** A selected item dropped: every selected one moves by the same amount (days too). A repeating
   * event moves just that time. One Undo for all. */
  const moveGroup = (newStart: string): boolean => {
    const sel = getUI().calSel ?? [];
    if (!drag.key || !drag.from || sel.length < 2 || !sel.includes(drag.key)) return false;
    const delta = parseLocal(newStart).getTime() - parseLocal(drag.from.slice(0, 16)).getTime();
    const shift = (dt: string) => localDT(new Date(parseLocal(dt.slice(0, 16)).getTime() + delta));
    const undos: (() => void)[] = [];
    for (const k of sel) {
      const [kind, id, orig, s0, e0] = k.split('|');
      if (kind === 'b') {
        const b = store.get('blocks', id);
        if (!b) continue;
        const before = { start: b.start, end: b.end };
        moveBlock(id, shift(b.start), shift(b.end));
        undos.push(() => store.write('blocks', id, before));
      } else if (kind === 'e') {
        const ev = store.get('events', id);
        if (!ev) continue;
        undos.push(ev.rrule ? moveEventOccurrence(id, orig, shift(s0), shift(e0)) : moveEventSeries(id, orig, shift(s0), shift(e0)));
      }
    }
    setUI({ calSel: undefined });
    toast(`Moved ${undos.length} items`, () => undos.forEach((u) => u()));
    return true;
  };

  /** The block a task dragged here would make: its length on this day (what's left of it that day). */
  const dragLen = () => (drag.taskId && !drag.blockId ? blockLength(drag.taskId, date) : drag.minutes ?? getSettings().defaultBlockMinutes);
  const dragging = (e: React.DragEvent) => e.dataTransfer.types.includes('text/task-id') || e.dataTransfer.types.includes('text/block-id') || e.dataTransfer.types.includes('text/event-id');

  const onDragOver = (e: React.DragEvent) => {
    if (!dragging(e)) return;
    e.preventDefault();
    const len = dragLen();
    const s = dropAt(e.clientY - (drag.grabOffset ?? 0), e.altKey);
    const end = Math.min(s + len, 24 * 60 - 1);
    // A selection being dragged: every item's outline, in whichever column it lands.
    const sel = getUI().calSel ?? [];
    if (drag.key && drag.from && sel.length > 1 && sel.includes(drag.key)) {
      setGroupDelta(parseLocal(`${date}T${fromMinutes(s)}`).getTime() - parseLocal(drag.from.slice(0, 16)).getTime());
      if (ghost) setGhost(null);
      return;
    }
    if (!ghost || ghost.s !== s || ghost.e !== end) setGhost({ s, e: end });
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setGhost(null);
    setGroupDelta(null);
    lastDrag.current = Date.now();
    const taskId = e.dataTransfer.getData('text/task-id');
    const blockId = e.dataTransfer.getData('text/block-id');
    const eventId = e.dataTransfer.getData('text/event-id');
    const m = dropAt(e.clientY - (drag.grabOffset ?? 0), e.altKey);
    const moving = { orig: drag.orig, minutes: drag.minutes ?? 60 };
    if (moveGroup(`${date}T${fromMinutes(m)}`)) { endDrag(); return; }
    endDrag();
    if (eventId && moving.orig) {
      // An event: one-off moves; a class meeting, just that one; a repeating one asks (ui/eventMove.ts).
      dropEvent(eventId, moving.orig, `${date}T${fromMinutes(m)}`, `${date}T${fromMinutes(Math.min(m + moving.minutes, 1439))}`);
    } else if (taskId) {
      const len = blockLength(taskId, date);
      store.write('blocks', newId(), { taskId, start: `${date}T${fromMinutes(m)}`, end: `${date}T${fromMinutes(Math.min(m + len, 1439))}` });
      const t = store.get('tasks', taskId);
      // The first block plans the task for that day. If it already has a block on its do day,
      // this one just adds time, and the do day stays.
      const planned = t && (byTask('blocks').get(taskId) ?? []).some((b) => b.start.slice(0, 10) !== date && onDoDay(t, b.start.slice(0, 10)));
      // A repeating task's days never move with its blocks (lib/occur.ts): a block just sits on
      // whichever of its days it's on.
      const ahead = t && (t.recurrence || t.repeatAfter);
      // A part follows its parent's days: blocking it never gives it a day of its own.
      // A multi-day task's range never moves with a block (spec/RULES.md §9).
      if (t && !isPart(t) && !isMultiDay(t) && !onDoDay(t, date) && !planned && !ahead) updateTask(taskId, { doDate: date }, { keepBlocks: true });
      // Time added on the day after a one-day task's blocks (no gap): offer to make it span those
      // days. Nothing changes unless you press it (spec/RULES.md §9).
      else if (t && planned && kindOf(t) === 'oneoff' && !isPart(t) && t.doDate && date > t.doDate) {
        const has = new Set((byTask('blocks').get(taskId) ?? []).map((b) => b.start.slice(0, 10)));
        let d = addDays(t.doDate, 1), gap = false;
        for (; d < date; d = addDays(d, 1)) if (!has.has(d)) gap = true;
        if (!gap) {
          const from = t.doDate;
          toast(`Added a block on ${dayName(date)}`, () => updateTask(taskId, { doDate: from, doEnd: date }, { keepBlocks: true }), `Make it ${dayName(from)}–${dayName(date)}`, { sticky: false });
        }
      }
    } else if (blockId) {
      const b = store.get('blocks', blockId);
      if (!b) return;
      const len = (new Date(b.end).getTime() - new Date(b.start).getTime()) / 60000;
      moveBlock(blockId, `${date}T${fromMinutes(m)}`, `${date}T${fromMinutes(Math.min(m + len, 1439))}`);
    }
  };

  /** Drag an event's bottom edge to change when it ends (this one, or all of them: ui/eventMove.ts). */
  const [eResize, setEResize] = useState<{ key: string; e: number } | null>(null);
  const startEventResize = (ev: React.PointerEvent, o: Occurrence) => {
    ev.stopPropagation();
    ev.preventDefault();
    resizing.current = true;
    const orig = o.orig ?? o.date, key = `${o.event.id}-${orig}`, s0 = minutesOf(o.start);
    const at = (y: number) => Math.max(s0 + SNAP, minAt(y));
    const move = (e: PointerEvent) => setEResize({ key, e: at(e.clientY) });
    const up = (e: PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      const end = at(e.clientY);
      setEResize(null);
      resizing.current = false;
      lastDrag.current = Date.now();
      if (end !== minutesOf(o.end)) dropEvent(o.event.id, orig, o.start, `${o.date}T${fromMinutes(Math.min(end, 1439))}`);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  /** Drag a block's bottom edge to change its end, or its top edge to change its start. */
  const startResize = (ev: React.PointerEvent, b: TimeBlock, edge: 'start' | 'end') => {
    ev.stopPropagation();
    ev.preventDefault();
    resizing.current = true;
    setTools(null);
    const s0 = minutesOf(b.start), e0 = minutesOf(b.end);
    const at = (y: number) => (edge === 'end' ? { s: s0, e: Math.max(s0 + SNAP, minAt(y)) } : { s: Math.min(e0 - SNAP, minAt(y)), e: e0 });
    const move = (e: PointerEvent) => setResize({ id: b.id, ...at(e.clientY) });
    const up = (e: PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      const { s, e: end } = at(e.clientY);
      store.write('blocks', b.id, edge === 'end' ? { end: `${date}T${fromMinutes(Math.min(end, 1439))}` } : { start: `${date}T${fromMinutes(s)}` });
      setResize(null);
      resizing.current = false;
      lastDrag.current = Date.now();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const todayStr = ymd(at);
  const nowMin = at.getHours() * 60 + at.getMinutes();
  const dayEntries = data.entries.filter((e) => e.start.slice(0, 10) === date);
  /** The space a session counts toward: its task's, its class's, or its own. */
  const entrySpace = (en: TimeEntry) => {
    const id = en.taskId ? data.taskMap.get(en.taskId)?.spaceId ?? store.get('tasks', en.taskId)?.spaceId
      : en.courseId ? store.get('courses', en.courseId)?.spaceId : en.spaceId;
    return id ? store.get('spaces', id) : undefined;
  };

  const posStyle = (s: number, e: number): CSSProperties => {
    const top = y(frame, Math.max(s, frame.startMin));
    const bottom = y(frame, Math.min(e, frame.endMin));
    return { top, height: Math.max(compact ? 16 : 20, bottom - top - 2) };
  };

  let ghostNote = '';
  if (ghost) {
    const busy = dayBlocks.filter((b) => b.id !== drag.blockId).map((b) => [minutesOf(b.start), minutesOf(b.end)] as [number, number]);
    const left = focusLeft(focusRanges, busy, ghost.s, ghost.e);
    if (left !== null) ghostNote = left > 0 ? `${fmtDuration(left * 60000)} focus left here` : 'Fills this focus stretch';
  }

  return (
    <div
      ref={ref}
      className={`col${ghost ? ' dropping' : ''}`}
      style={{ height: y(frame, frame.endMin) }}
      onDragOver={onDragOver}
      onDragLeave={(e) => { if (!ref.current?.contains(e.relatedTarget as Node)) setGhost(null); }}
      onDrop={onDrop}
      onPointerDown={(e) => {
        const t = e.target as HTMLElement;
        if (e.button !== 0 || (t !== e.currentTarget && !t.classList.contains('gridline')) || create !== null) return;
        const r = e.currentTarget.getBoundingClientRect();
        press.current = { y: e.clientY, m: frame.startMin + ((e.clientY - r.top) / frame.hourH) * 60 };
      }}
      onPointerMove={(e) => {
        const p0 = press.current;
        if (!p0 || (!span && Math.abs(e.clientY - p0.y) < 6)) return;
        if (!span) e.currentTarget.setPointerCapture(e.pointerId);
        const r = e.currentTarget.getBoundingClientRect();
        const m = frame.startMin + ((e.clientY - r.top) / frame.hourH) * 60;
        const snap = (x: number) => Math.max(frame.startMin, Math.min(frame.endMin, Math.round(x / SNAP) * SNAP));
        const a = snap(Math.min(p0.m, m)), b = snap(Math.max(p0.m, m));
        setSpan({ a, b: Math.max(b, a + SNAP) });
      }}
      onPointerUp={() => {
        press.current = null;
        if (!span) return;
        lastDrag.current = Date.now();
        setCreate(span.a);
      }}
      onClick={(e) => {
        const t = e.target as HTMLElement;
        if (t !== e.currentTarget && !t.classList.contains('gridline')) return;
        if (Date.now() - lastDrag.current < 400 || justDismissed()) return;
        // A selection: a click on an empty spot just clears it.
        if (getUI().calSel?.length) { setUI({ calSel: undefined }); return; }
        // With the add box open, a click elsewhere just closes it.
        if (create !== null) { setCreate(null); setSpan(null); return; }
        // The 15-minute slot under the pointer.
        const r = e.currentTarget.getBoundingClientRect();
        const m = frame.startMin + ((e.clientY - r.top) / frame.hourH) * 60;
        setCreate(Math.max(frame.startMin, Math.min(frame.endMin - SNAP, Math.floor(m / SNAP) * SNAP)));
      }}
      aria-label={`Calendar for ${date}`}
    >
      {Array.from({ length: Math.floor((frame.endMin - frame.startMin) / 60) + 1 }, (_, i) => (
        <div key={i} className="gridline" style={{ top: y(frame, Math.ceil(frame.startMin / 60) * 60 + i * 60) }} />
      ))}
      {showFocus && focusRanges.map((r) => {
        const s = Math.max(toMinutes(r.start), frame.startMin), e = Math.min(toMinutes(r.end), frame.endMin);
        if (e <= s) return null;
        return (
          <div key={r.start} className="focus-band" style={{ top: y(frame, s), height: y(frame, e) - y(frame, s) }} aria-hidden>
            {!compact && !placed.some((p) => p.s < e && p.e > e - 25) && <span>Focus</span>}
          </div>
        );
      })}
      {placed.map(({ item, s, e, lane, lanes }) => {
        const inset = compact ? 2 : 14;
        const width = `calc((100% - ${inset * 2}px) / ${lanes} - 2px)`;
        const left = `calc(${inset}px + (100% - ${inset * 2}px) * ${lane / lanes})`;
        const base = { ...posStyle(s, e), left, width };
        // Show the time on its own line whenever the item is tall enough (zooming in reveals it).
        const showTime = ((e - s) / 60) * frame.hourH >= (compact ? 40 : 36);
        if (item.kind === 'event') {
          const ev: CalEvent = item.occ.event;
          const space = spaceOf(ev.spaceId);
          const dim = filter && ev.spaceId !== filter;
          const time = fmtRange(item.occ.start.slice(11), item.occ.end.slice(11));
          const orig = item.occ.orig ?? item.occ.date;
          const evKey = `e|${ev.id}|${orig}|${item.occ.start.slice(0, 16)}|${item.occ.end.slice(0, 16)}`;
          return (
            <div key={`${ev.id}-${item.occ.date}`} className={`item ${ev.kind}${dim ? ' dim' : ''}${calSel?.includes(evKey) ? ' picked' : ''}${eResize?.key === `${ev.id}-${orig}` ? ' resizing' : ''}`} style={{ ...base, ...sc(space?.color), ...(eResize?.key === `${ev.id}-${orig}` ? posStyle(s, eResize.e) : {}) }}
              role="button" tabIndex={0}
              // Drag to move it (with a mouse or trackpad); its bottom edge changes when it ends.
              draggable={!coarse && onEdge !== `${ev.id}-${orig}`}
              onDragStart={(d) => {
                const rect = d.currentTarget.getBoundingClientRect();
                d.dataTransfer.setData('text/event-id', ev.id);
                hideIfGroup(d, evKey);
                startDrag({ eventId: ev.id, orig, minutes: minutesOf(item.occ.end) - minutesOf(item.occ.start), grabOffset: d.clientY - rect.top, from: item.occ.start, key: evKey });
              }}
              onDragEnd={() => { endDrag(); setGhost(null); setGroupDelta(null); lastDrag.current = Date.now(); }}
              onClick={(c) => { if (pick(c, evKey)) return; setUI({ eventPop: { id: ev.id, date: item.occ.date } }); }}
              onKeyDown={(k) => { if (k.key === 'Enter') setUI({ eventPop: { id: ev.id, date: item.occ.date } }); }}
              title={`${ev.title} ${time}`}>
              {/* An event (not a class): a dot in its space's colour. */}
              <b dir="auto">{ev.kind !== 'class' && <i className="dot" />}{ev.title}{!compact && !showTime && <small className="inline"> {time.replace(/ [AP]M$/, '')}</small>}</b>
              {showTime && <small>{time.replace(/ [AP]M$/, '')}{ev.location ? ` · ${ev.location}` : ''}</small>}
              {!coarse && <div className="resize end" aria-hidden title="Drag to change the end"
                onPointerEnter={() => setOnEdge(`${ev.id}-${orig}`)} onPointerLeave={() => { if (!resizing.current) setOnEdge(null); }}
                onPointerDown={(p) => startEventResize(p, item.occ)} onClick={(c) => c.stopPropagation()} />}
            </div>
          );
        }
        const b = item.block;
        const t = data.taskMap.get(b.taskId)!;
        const space = spaceOf(t.spaceId);
        const dim = filter && t.spaceId !== filter;
        const live = timer.mode !== 'idle' && timer.taskId === t.id && date === todayStr;
        const time = fmtRange(fromMinutes(s), fromMinutes(e));
        const parentTitle = t.parentId && isPart(t) ? store.get('tasks', t.parentId)?.title : undefined;
        const roomy = ((e - s) / 60) * frame.hourH >= 58;
        return (
          <div key={b.id} className={`item block${calSel?.includes(`b|${b.id}`) ? ' picked' : ''}${live ? ' live' : ''}${dim ? ' dim' : ''}${t.status === 'done' ? ' done' : ''}${b.doneAt ? ' bdone' : ''}${drag.blockId === b.id && ghost ? ' moving' : ''}`} style={{ ...base, ...sc(space?.color) }}
            data-block-id={b.id}
            draggable={!coarse && onEdge !== b.id}
            onMouseEnter={(ev) => { if (!coarse) enterBlock(b.id, ev.currentTarget); }}
            onMouseLeave={leaveBlock}
            {...(coarse ? longPress.bind(b.id) : {
              onContextMenu: (ev: React.MouseEvent) => { ev.preventDefault(); clearTimeout(showT.current); setTools(null); setCard({ id: b.id, x: ev.clientX + 4, y: ev.clientY + 4 }); },
            })}
            onDragStart={(ev) => {
              setTools(null);
              if (resizing.current) { ev.preventDefault(); return; }
              const rect = ev.currentTarget.getBoundingClientRect();
              ev.dataTransfer.setData('text/block-id', b.id);
              hideIfGroup(ev, `b|${b.id}`);
              startDrag({ blockId: b.id, minutes: minutesOf(b.end) - minutesOf(b.start), grabOffset: ev.clientY - rect.top, from: b.start, key: `b|${b.id}` });
            }}
            onDragEnd={() => { endDrag(); setGhost(null); setGroupDelta(null); lastDrag.current = Date.now(); }}
            onClick={(c) => { if (pick(c, `b|${b.id}`)) return; setUI({ openTask: t.id }); }} title={`${t.title} ${time}`}>
            {/* A part names its parent: on its own line when the block has room for three lines, else inline before the title. */}
            {parentTitle && roomy && <span className="bparent" dir="auto">{parentTitle} ›</span>}
            <b dir="auto">{b.doneAt && <Check {...ic} size={11} className="bdone-ck" />}{parentTitle && !roomy && <span className="bparent-in">{parentTitle} › </span>}{t.title}{!compact && !showTime && <small className="inline"> {time.replace(/ [AP]M$/, '')}</small>}</b>
            {showTime && <small>{live && <RunTag className="run-time" />}{live && ' · '}{time.replace(/ [AP]M$/, '')}</small>}
            {/* No resize handle on touch screens: taps get "adjusted" onto it and start a resize. */}
            {!coarse && (['start', 'end'] as const).map((edge) => (
              <div key={edge} className={`resize ${edge}`} aria-hidden title={edge === 'start' ? 'Drag to change the start' : 'Drag to change the end'}
                onPointerEnter={() => setOnEdge(b.id)} onPointerLeave={() => { if (!resizing.current) setOnEdge(null); }}
                onPointerDown={(ev) => startResize(ev, b, edge)} onClick={(ev) => ev.stopPropagation()} />
            ))}
          </div>
        );
      })}
      {tools && !card && (() => {
        const p = placed.find((x) => x.item.kind === 'block' && x.item.block.id === tools.id);
        const b = p && p.item.kind === 'block' ? p.item.block : undefined;
        if (!p || !b) return null;
        const inset = compact ? 2 : 14;
        const pos = posStyle(p.s, p.e);
        const style: CSSProperties = {
          top: tools.below ? (pos.top as number) + (pos.height as number) + 4 : (pos.top as number) - 34,
          left: `calc(${inset}px + (100% - ${inset * 2}px) * ${p.lane / p.lanes})`, width: `calc((100% - ${inset * 2}px) / ${p.lanes} - 2px)`,
        };
        return <BlockToolbar b={b} compact={!!compact} style={style} onEnter={keepTools} onLeave={leaveBlock}
          onMore={(x, y) => { setTools(null); setCard({ id: b.id, x: x - 240, y: y + 6 }); }} />;
      })()}
      {card && <BlockCard blockId={card.id} x={card.x} y={card.y} onClose={() => setCard(null)} />}
      {span && create === null && (
        <div className="item block ghost" style={{ top: y(frame, span.a), height: Math.max(20, y(frame, span.b) - y(frame, span.a) - 2), left: compact ? 2 : 14, right: compact ? 2 : 14 }} aria-hidden>
          <b>{fmtRange(fromMinutes(span.a), fromMinutes(span.b))}</b> · {fmtMinutes(span.b - span.a)}
        </div>
      )}
      {create !== null && (
        <QuickCreate date={date} start={create} until={span?.b} frame={frame} compact={compact} onClose={() => { setCreate(null); setSpan(null); }} />
      )}
      {groupDelta !== null && (calSel ?? []).map((k) => {
        // Each selected item where it would land, if that's this day.
        const [kind, id, , s0, e0] = k.split('|');
        const b = kind === 'b' ? store.get('blocks', id) : undefined;
        const from = b?.start ?? s0, to = b?.end ?? e0;
        if (!from || !to) return null;
        const ns = localDT(new Date(parseLocal(from.slice(0, 16)).getTime() + groupDelta));
        const ne = localDT(new Date(parseLocal(to.slice(0, 16)).getTime() + groupDelta));
        if (ns.slice(0, 10) !== date) return null;
        const title = b ? store.get('tasks', b.taskId)?.title : store.get('events', id)?.title;
        return (
          <div key={`g-${k}`} className="item block ghost" style={{ ...posStyle(minutesOf(ns), minutesOf(ne)), left: compact ? 2 : 14, right: compact ? 2 : 14 }} aria-hidden>
            <b dir="auto">{title}</b>
            <small>{fmtRange(ns.slice(11, 16), ne.slice(11, 16))}</small>
          </div>
        );
      })}
      {ghost && (
        <div className="item block ghost" style={{ ...posStyle(ghost.s, ghost.e), left: compact ? 2 : 14, right: compact ? 2 : 14 }} aria-hidden>
          <b>{fmtRange(fromMinutes(ghost.s), fromMinutes(ghost.e))}</b>
          {ghostNote && <small>{ghostNote}</small>}
        </div>
      )}
      {/* Tracked time: a bar per session in its space's colour; close sessions join (lib/track). */}
      {trackSegments(dayEntries.map((en) => {
        const sp = entrySpace(en);
        return { id: en.id, s: minutesOf(en.start), e: en.end ? minutesOf(en.end) : date === todayStr ? nowMin : minutesOf(en.start), key: sp?.id ?? '', color: sp?.color };
      })).map((g) => {
        if (g.e <= frame.startMin || g.s >= frame.endMin) return null;
        const top = y(frame, Math.max(g.s, frame.startMin));
        const h = y(frame, Math.min(g.e, frame.endMin)) - top - (g.flatBottom ? 0 : 2);
        return <div key={g.id} className={`stripe${g.flatTop ? ' ft' : ''}${g.flatBottom ? ' fb' : ''}`} style={{ top, height: Math.max(3, h), ...sc(g.color) }} aria-hidden />;
      })}
      <DueMarks date={date} frame={frame} compact={compact} placed={placed} nowMin={date === todayStr && nowMin >= frame.startMin && nowMin <= frame.endMin ? nowMin : undefined} />
      {date === todayStr && nowMin >= frame.startMin && nowMin <= frame.endMin && (
        <div className="nowline" style={{ top: y(frame, nowMin) }} aria-label={`Now ${localDT(at).slice(11)}`}>{!compact && <span>{fmtTime(localDT(at).slice(11), false)}</span>}</div>
      )}
    </div>
  );
}

/**
 * Tasks due at a time on this day: a dashed red line at that time with "⚑ Title due 2:00" beside
 * it, placed where it covers no block or event words, the now line or another label (see
 * lib/duePlace). Several due at the same minute share one mark ("⚑ 2 due"). Click to open.
 */
function DueMarks({ date, frame, compact, placed, nowMin }: {
  date: string; frame: Frame; compact?: boolean; nowMin?: number;
  placed: { item: Item; s: number; e: number; lane: number; lanes: number }[];
}) {
  const { filter } = useUI();
  const tasks = useStore((st) => st.all('tasks'));
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [list, setList] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.offsetWidth));
    ro.observe(el);
    setWidth(el.offsetWidth);
    return () => ro.disconnect();
  }, []);
  const due = tasks.filter((t) => t.status === 'open' && !t.deletedAt && t.dueAt?.slice(0, 10) === date && hasTime(t.dueAt) && (!filter || t.spaceId === filter));
  const byMin = new Map<number, Task[]>();
  for (const t of due) {
    const m = minutesOf(t.dueAt!);
    if (m < frame.startMin || m > frame.endMin) continue;
    byMin.set(m, [...(byMin.get(m) ?? []), t]);
  }
  // What a label mustn't cover: each block's and event's words, and the now line with its time.
  const inset = compact ? 2 : 14;
  const avoid: Rect[] = width ? placed.map(({ item, s, e, lane, lanes }) => {
    const colW = (width - inset * 2) / lanes;
    const title = item.kind === 'event' ? item.occ.event.title : store.get('tasks', item.block.taskId)?.title ?? '';
    const tall = ((e - s) / 60) * frame.hourH;
    return { x: inset + colW * lane, y: y(frame, s), w: Math.min(colW, 24 + Math.max(title.length * 7, 70)), h: Math.min(tall, tall >= 36 ? 34 : 18) };
  }) : [];
  if (nowMin !== undefined) avoid.push({ x: 0, y: y(frame, nowMin) - 8, w: width, h: 16 }, { x: width - 56, y: y(frame, nowMin) - 20, w: 56, h: 14 });
  const marks = [...byMin.entries()].sort((a, b) => a[0] - b[0]).map(([m, ts]) => {
    const time = fmtTimeFull(fromMinutes(m)).replace(/ [AP]M$/, ''); // "8:00"
    const title = ts.length > 1 ? `${ts.length} due` : ts[0].title;
    const fullW = 30 + (ts.length > 1 ? title.length * 7 + time.length * 7 : title.length * 7 + 24 + time.length * 7);
    const shortTitle = ts.length > 1 ? title : `${ts[0].title.slice(0, 6)}${ts[0].title.length > 6 ? '…' : ''}`;
    const shortW = 30 + shortTitle.length * 7 + time.length * 7;
    const at = width ? placeDueLabel({ lineY: y(frame, m), width, full: compact ? shortW : fullW, short: shortW, avoid }) : { x: 6, y: y(frame, m) - 18, short: true };
    const short = compact || at.short;
    avoid.push({ x: at.x, y: at.y, w: short ? shortW : fullW, h: 16 });
    return { m, ts, at, short, time, title, shortTitle };
  });
  return (
    <div ref={ref} className="due-marks" aria-hidden={!marks.length}>
      {marks.map(({ m, ts, at, short, time, title, shortTitle }) => (
        <div key={m}>
          <div className="due-line" style={{ top: y(frame, m) }} />
          <button type="button" className="due-label" style={{ left: at.x, top: at.y }}
            title={ts.map((t) => `${t.title} · due ${fmtTime(fromMinutes(m))}`).join('\n')}
            onClick={(ev) => { ev.stopPropagation(); if (ts.length > 1) setList(list === m ? null : m); else setUI({ openTask: ts[0].id }); }}>
            ⚑ {short ? <><small>{time}</small> <b>{shortTitle}</b></> : ts.length > 1 ? <><b>{title}</b> <small>{time}</small></> : <><b>{title}</b> due <small>{time}</small></>}
          </button>
          {list === m && (
            <div className="due-list" style={{ left: at.x, top: at.y + 18 }}>
              {ts.map((t) => <button key={t.id} type="button" onClick={(ev) => { ev.stopPropagation(); setList(null); setUI({ openTask: t.id }); }}>{t.title}</button>)}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

/** Add a task (with a block) or a one-off event at a clicked time. */
function QuickCreate({ date, start, until: dragged, frame, compact, onClose }: { date: string; start: number; until?: number; frame: Frame; compact?: boolean; onClose: () => void }) {
  const [text, setText] = useState('');
  // A click anywhere outside closes it (and that click does nothing else).
  const box = useRef<HTMLFormElement>(null);
  useDismiss(box, onClose);
  const { filter } = useUI();
  const len = getSettings().defaultBlockMinutes;
  const end = dragged ?? Math.min(start + len, 24 * 60 - 1);
  const at = `${date}T${fromMinutes(start)}`;
  const until = `${date}T${fromMinutes(end)}`;
  const addTaskHere = () => {
    if (!text.trim()) return;
    const courses = store.all('courses').filter((c) => !c.archived);
    const spaces = store.all('spaces');
    const p = parseQuickAdd(text, { today: date, courses, spaces, defaultBlockMinutes: len });
    if (!p.title) return;
    if (!p.spaceId && filter) p.spaceId = filter;
    // The clicked slot is the block unless the text gave its own time ("for 2h" sets its length).
    if (!p.block) { p.doDate = date; p.block = { start: at, end: p.estimate && dragged === undefined ? `${date}T${fromMinutes(Math.min(start + p.estimate, 24 * 60 - 1))}` : until }; }
    addTask(p);
    toast(`Added "${p.title}" at ${fmtTime(p.block.start.slice(11))}`);
    onClose();
  };
  const addEventHere = (weekly = false) => {
    if (!text.trim()) return;
    const spaces = store.all('spaces');
    const space = (filter && spaces.find((s) => s.id === filter)) ?? spaces.find((s) => /personal/i.test(s.name)) ?? spaces[0];
    if (!space) { toast('Add a space in Settings first.'); return; }
    const id = newId();
    store.write('events', id, { spaceId: space.id, kind: weekly ? 'recurring' : 'custom', title: text.trim(), start: at, end: until, rrule: weekly ? weeklyRule([weekday(date)]) : undefined });
    toast(weekly ? `Added routine "${text.trim()}": every ${dayName(date)}` : `Added event "${text.trim()}"`, () => store.remove('events', id));
    onClose();
  };
  return (
    <>
      <div className="item block ghost" style={{ top: y(frame, start), height: Math.max(20, y(frame, end) - y(frame, start) - 2), left: compact ? 2 : 14, right: compact ? 2 : 14 }} aria-hidden>
        <b>{fmtRange(fromMinutes(start), fromMinutes(end))}</b>
      </div>
      <form ref={box} className="quick-create" style={{ top: y(frame, end) + 4 }} onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => { e.preventDefault(); addTaskHere(); }}>
        <input autoFocus dir="auto" value={text} placeholder={`New at ${fmtTime(fromMinutes(start))}…`} aria-label="Title"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}
          onBlur={(e) => { if (!e.currentTarget.form?.contains(e.relatedTarget as Node)) setTimeout(onClose, 120); }} />
        <div className="row">
          <button className="btn small primary" disabled={!text.trim()}>Task</button>
          <button type="button" className="btn small" disabled={!text.trim()} onClick={() => addEventHere()}>Event</button>
          <button type="button" className="btn small" disabled={!text.trim()} title={`Every ${dayName(date)} at this time`} onClick={() => addEventHere(true)}>Routine</button>
        </div>
      </form>
    </>
  );
}

/**
 * The top of the Day view: the date; how much of the day's untimed work is left to place
 * against the free time in focus hours; multi-day tasks; the untimed tasks themselves (drag
 * one onto a time); and what's due.
 */
function DayHeader({ date, data, hourH, summary }: { date: string; data: DayData; hourH: number; summary: string }) {
  const { filter } = useUI();
  const at = useNow(60000);
  const today = ymd(at);
  const tasks = useStore((s) => s.all('tasks'));
  const blocksByTask = useStore((s) => byTask('blocks', s));
  const focus = useStore((s) => focusOnDate(date, s));
  const defaultLen = getSettings().defaultBlockMinutes;
  // The day's list (spec/RULES.md §10): what's covered or on the calendar isn't here.
  const todo = unscheduledOn(tasks, blocksByTask, date, today, filter);
  // To place: everything in the day's list, multi-day tasks too (by their subtasks not yet planned).
  const listed = dayLists(tasks, blocksByTask, date, today, { spaceFilter: filter }).todo.map((i) => i.task);
  const spans = tasks.filter((t) => t.status === 'open' && !t.deletedAt && isMultiDay(t) && onDoDay(t, date) && (!filter || t.spaceId === filter) && !firstBlockOn(t.id, date, blocksByTask));
  const due = tasks.filter((t) => t.status === 'open' && !t.deletedAt && t.dueAt?.slice(0, 10) === date && (!filter || t.spaceId === filter));
  // Tasks without an estimate count at the default block length (what dragging one makes).
  // A parent sized by its parts counts only the parts still to place (nothing once all are blocked).
  // A multi-day task counts only its subtasks not yet planned that day (its own estimate is for
  // the whole range).
  const span = (t: Task) => isMultiDay(t);
  const lenOf = (t: Task) => (span(t) ? lengthToPlace({ ...t, estimate: undefined }, date) ?? 0 : lengthToPlace(t, date));
  const toPlace = listed.reduce((a, t) => a + (lenOf(t) ?? defaultLen), 0);
  const unestimated = listed.filter((t) => lenOf(t) === undefined).length;
  // Free focus time: what's left of today's focus hours (all of them on another day), minus
  // anything already on the calendar.
  const busy: [number, number][] = [
    ...data.occ.filter((o) => o.date === date).map((o) => [minutesOf(o.start), minutesOf(o.end)] as [number, number]),
    ...data.blocks.filter((b) => b.start.slice(0, 10) === date && data.taskMap.has(b.taskId)).map((b) => [minutesOf(b.start), minutesOf(b.end)] as [number, number]),
  ];
  const past = date < today;
  const free = past ? 0 : freeFocusMinutes(focus, busy, date === today ? at.getHours() * 60 + at.getMinutes() : 0);
  const over = toPlace > free && free > 0;
  const rel = date === today ? 'Today' : date === addDays(today, -1) ? 'Yesterday' : date === addDays(today, 1) ? 'Tomorrow' : '';
  return (
    <div className="day-head">
      <div className={`dh-date${date === today ? ' today' : ''}`} title={summary}>
        <span className="wd">{dayName(date)}</span>
        <b>{+date.slice(8)}</b>
        {rel && <span className="tag">{rel}</span>}
      </div>
      <div className="dh-body">
        <div className="dh-plan">
          {/* What this strip is, as on the iPhone; then what's left to place against free focus time. */}
          {todo.length > 0
            ? <span className="dh-label">No time yet · {todo.length}</span>
            : <span className="dh-label">{spans.length || due.length ? 'Nothing else to place' : 'Nothing left to place'}</span>}
          <span className="grow" />
          <span className={`dh-nums${over ? ' over' : ''}`} title={over ? `${fmtMinutes(toPlace - free)} more than the free focus time` : unestimated ? `${unestimated} task${unestimated > 1 ? 's' : ''} without an estimate counted at ${fmtMinutes(defaultLen)}` : undefined}>
            {[toPlace > 0 ? `${fmtMinutes(toPlace)} to place` : '', !past && focus.length > 0 ? `${fmtMinutes(free)} free in focus hours` : ''].filter(Boolean).join(' · ')}
          </span>
          <ZoomControl current={hourH} />
        </div>
        {spans.map((t) => {
          const sd = spanDay(t, date)!;
          const ok = doneOnDay(t, date), missed = !ok && date < today;
          return (
            <button key={t.id} className={`dh-span${ok ? ' done' : ''}${missed ? ' missed' : ''}`} style={sc(spaceById(t.spaceId)?.color)} onClick={() => setUI({ openTask: t.id })}
              draggable onDragStart={(e) => { e.dataTransfer.setData('text/task-id', t.id); startDrag({ taskId: t.id, minutes: blockLength(t.id) }); }} onDragEnd={endDrag}>
              <span dir="auto">{t.title}</span><small>{ok ? '✓ done' : missed ? 'missed' : `day ${sd.n} of ${sd.of}`}</small>
            </button>
          );
        })}
        {todo.length > 0 && (
          <div className="dh-chips">
            {todo.map((t) => (
              <button key={t.id} className="dh-chip" style={sc(spaceById(t.spaceId)?.color)} title={`${t.title}: drag onto a time to block it`}
                onClick={() => setUI({ openTask: t.id })}
                draggable onDragStart={(e) => { e.dataTransfer.setData('text/task-id', t.id); e.dataTransfer.effectAllowed = 'copyMove'; startDrag({ taskId: t.id, minutes: blockLength(t.id) }); }} onDragEnd={endDrag}>
                <span dir="auto">{t.title}</span><small>{lenOf(t) === 0 ? 'parts placed' : fmtMinutes(lenOf(t) ?? defaultLen)}</small>{isRepeating(t) && <Repeat {...ic} size={11} />}
              </button>
            ))}
          </div>
        )}
        {due.length > 0 && (
          <div className="dh-due">
            {due.map((t) => <button key={t.id} onClick={() => setUI({ openTask: t.id })}>Due{t.dueAt!.length > 10 ? ` ${fmtTime(t.dueAt!.slice(11, 16))}` : ''}: <span dir="auto">{t.title}</span></button>)}
          </div>
        )}
      </div>
    </div>
  );
}

/** Height of a child element (by selector), kept up to date as it changes. */
function useElementHeight(root: React.RefObject<HTMLElement | null>, selector: string): number {
  const [h, setH] = useState(41);
  useLayoutEffect(() => {
    const el = root.current?.querySelector<HTMLElement>(selector);
    if (!el) return;
    const ro = new ResizeObserver(() => setH(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, [root, selector]);
  return h;
}

export function DayView() {
  const { date } = useUI();
  const data = useDayData(date, date);
  const scroller = useRef<HTMLDivElement>(null);
  const wide = hoursWindow(date, useSettings().weekStart);
  const wideData = useDayData(wide[0], wide[20]);
  const range = useRange(spanOf(wideData, wide));
  // The header grows with its contents: fit the hours below whatever it takes.
  const headH = useElementHeight(scroller, '.day-head');
  const PAD = 14 + 30 + headH; // .cal-inner padding plus the sticky header
  const hourH = useHourHeight(useAvailableHeight(scroller), (range.endMin - range.startMin) / 60, PAD);
  const frame: Frame = { ...range, hourH };
  useWheelZoom(scroller, hourH, '.col');
  const dayBlocks = data.blocks.filter((b) => b.start.startsWith(date) && data.taskMap.has(b.taskId));
  const hasAnything = data.occ.length || dayBlocks.length;
  const blockedMin = dayBlocks.reduce((a, b) => a + minutesOf(b.end) - minutesOf(b.start), 0);
  const count = data.occ.length + dayBlocks.length;
  const summary = count ? `${count} item${count > 1 ? 's' : ''}${blockedMin ? ` · ${fmtDuration(blockedMin * 60000)} blocked` : ''}` : 'Nothing scheduled';
  useEffect(() => {
    // Scroll so the current hour is in view, when the calendar opens; moving a day keeps the
    // scroll where it is, so the hours stay put.
    const el = scroller.current;
    if (!el) return;
    const n = now();
    const m = n.getHours() * 60 + n.getMinutes();
    el.scrollTop = Math.max(0, y(frame, m) - el.clientHeight / 3);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <section className="cal dotted" ref={scroller} aria-label="Day calendar">
      <DayHeader date={date} data={data} hourH={hourH} summary={summary} />
      {!hasAnything && <div className="cal-empty">Drag a task here to block time for it.</div>}
      <div className="cal-inner">
        <HourLabels frame={frame} />
        <DayColumn date={date} frame={frame} data={data} />
      </div>
    </section>
  );
}
