import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentProps, type CSSProperties } from 'react';
import { moveEventOccurrence, moveEventSeries, blockLength, byTask, focusOnDate, focusStretches, spaceById, getSettings, lengthToPlace, moveBlock, newId, now, spanLeft, store, updateTask, useNow, useSettings, useStore, useTimer } from '../data/app';
import type { CalEvent, Range, Task, TimeBlock, TimeEntry } from '../data/types';
import { expandEvents, type Occurrence } from '../lib/recur';
import { addDays, dayName, fmtDuration, fmtMinutes, fmtRange, fmtTime, fromMinutes, localDT, minutesOf, startOfWeek, toMinutes, ymd, daysBetween, hasTime, fmtTimeFull } from '../lib/dates';
import { isPart, spansOn, unscheduledOn } from '../lib/group';
import { dayLists, kindOf } from '../lib/occur';
import { placeDueLabel, type Rect } from '../lib/duePlace';
import { freeFocusMinutes, noteRoom } from '../lib/focus';
import { isRepeating } from '../lib/repeat';
import { Check, Repeat, ic } from './icons';
import { BlockCard, BlockToolbar, useLongPress } from './BlockTools';
import { changeBlock, removeBlock, startPomodoro, tickBlock, toggleBlockTimer, untickBlock } from './blockActions';
import { doneOnDay, isMultiDay, onDoDay, spanDay } from '../lib/span';
import { sc, useMedia } from './common';
import { trackSegments } from '../lib/track';
import { RunTag } from './RunTag';
import { dragRange } from '../lib/draft';
import { CARD_W, DraftBlock, mayStartNew, openDraft, useDraft } from './AddDraft';
import { drag, endDrag, startDrag } from './drag';
import { Live, useMoving } from './moving';
import { followPointer, isFollowing } from './pointerDrag';
import { dragEdge, dropStart, edgeStrips, groupShift } from '../lib/edges';
import { getUI, setUI, toast, useUI, justDismissed } from './state';
import { dropEvent } from './eventMove';
import { offerOtherDays } from './spanBlocks';
import { stripBar, stripItem } from './StripTools';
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
  const today = ymd(now());
  const occ = useMemo(() => expandEvents(events, from, to), [events, from, to]);
  const taskMap = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);
  // Repeating tasks with a usual time: their blocks for the days ahead and the days on show.
  useEffect(() => {
    const id = setTimeout(() => { ensureUsualBlocks(); if (from <= addDays(ymd(now()), 366)) ensureUsualBlocks(from, to); }, 300);
    return () => clearTimeout(id);
  }, [from, to, tasks, blocks, today]);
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
/** When something last scrolled: blocks passing under a still pointer aren't being hovered. */
let scrolledAt = -Infinity;
const SCROLL_REST = 150;
/** Closes the hover toolbar last opened, in whichever day's column: only one shows at a time. */
let closeTools: ((id: null) => void) | null = null;
if (typeof window !== 'undefined') window.addEventListener('scroll', () => { scrolledAt = performance.now(); }, { capture: true, passive: true });

/** While a ⇧-click selection is dragged: how far it's moved (ms), for every column to draw its
 * items' outlines where they'd land, whichever day that is. */
/** Dragging a selection: no picture of the item follows the pointer; only the outlines move. */
const blank = typeof Image !== 'undefined' ? Object.assign(new Image(), { src: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7' }) : null;
function hideIfGroup(e: React.DragEvent, key: string): { picture?: null } {
  const sel = getUI().calSel ?? [];
  if (sel.length < 2 || !sel.includes(key)) return {};
  if (blank) e.dataTransfer.setDragImage(blank, 0, 0);
  return { picture: null };
}

/** How far the selection has moved: whole days, and minutes within the day. */
interface Shift { days: number; min: number }
const groupMove = { by: null as Shift | null, subs: new Set<() => void>() };
function setGroupShift(by: Shift | null) {
  const cur = groupMove.by;
  if (cur === by || (cur && by && cur.days === by.days && cur.min === by.min)) return;
  groupMove.by = by;
  groupMove.subs.forEach((f) => f());
}
const useGroupShift = () => useSyncExternalStore((f) => { groupMove.subs.add(f); return () => groupMove.subs.delete(f); }, () => groupMove.by);

/** A selected item's times now: a block's from the store, an event's from its key. */
function selTimes(key: string): { start: string; end: string } | null {
  const [kind, id, , s0, e0] = key.split('|');
  if (kind === 'b') { const b = store.get('blocks', id); return b ? { start: b.start, end: b.end } : null; }
  return s0 && e0 ? { start: s0, end: e0 } : null;
}
/** How far a selection moves when the item grabbed (it was at `from`) goes to minute `m` of
 * `date`: held back so none of them runs past midnight (lib/edges). */
function groupTo(sel: string[], from: string, date: string, m: number): Shift {
  const items = sel.map(selTimes).filter((x) => x !== null).map((x) => ({ s: minutesOf(x.start), e: minutesOf(x.end) }));
  return { days: daysBetween(from.slice(0, 10), date), min: groupShift(items, m - minutesOf(from)) };
}
const shifted = (dt: string, by: Shift) => `${addDays(dt.slice(0, 10), by.days)}T${fromMinutes(Math.max(0, Math.min(1439, minutesOf(dt) + by.min)))}`;

/** A range in a narrow place: "11:30–12:45". */
const tight = (range: string) => range.replace(/ [AP]M/g, '');

interface Slot { s: number; e: number }

/** The draft being added, if it's on this day. (Typing in it or dragging it redraws only the draft.) */
function DraftHere({ date, ...rest }: { date: string } & Omit<ComponentProps<typeof DraftBlock>, 'draft'>) {
  const draft = useDraft();
  return draft?.date === date ? <DraftBlock draft={draft} {...rest} /> : null;
}

export function DayColumn({ date, frame, compact, data, showFocus = true }: { date: string; frame: Frame; compact?: boolean; data: DayData; showFocus?: boolean }) {
  const { filter, calSel } = useUI();
  const groupBy = useGroupShift();
  // Esc lets go of a ⇧-click selection.
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && getUI().calSel?.length) setUI({ calSel: undefined }); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
  const focusRanges = useStore((s) => focusOnDate(date, s));
  const focusShown = useStore((s) => focusStretches(date, s));
  const timer = useTimer();
  const at = useNow(30000);
  const ref = useRef<HTMLDivElement>(null);
  // What moves with the pointer draws itself (ui/moving.tsx), so the day isn't drawn again at every
  // quarter hour.
  /** Where a drop here would land; the column itself only knows whether there is one. */
  const ghost = useMoving<Slot>();
  const [dropping, setDropping] = useState(false);
  const setGhost = (g: Slot | null) => { ghost.set(g); setDropping(!!g); };
  /** The item whose top or bottom edge is being dragged, at its new times. */
  const resize = useMoving<Slot & { key: string; edge: 'start' | 'end' }>();
  /** Click or drag on empty time to add something there: the dragged range (minutes) while
   * dragging; then a draft (ui/AddDraft.tsx). */
  const span = useMoving<Slot>();
  /** The quarter hour under the pointer on empty time, shown faintly with its time. */
  const hover = useMoving<number>();
  // Touch screens move blocks by editing their time on the task page, so blocks are only
  // draggable and resizable with a mouse or trackpad.
  const coarse = useMedia('(pointer: coarse)');
  // Hovering a block: its toolbar shows at once, on the side with the most room (lib/toolbarSpot).
  // ⋯ or a right-click opens its card.
  const [tools, setTools] = useState<string | null>(null);
  const [card, setCard] = useState<{ id: string; x: number; y: number } | null>(null);
  const hovered = useRef<string | null>(null);
  const cardOpen = useRef(false);
  const longPress = useLongPress((id, x, y) => { setTools(null); setCard({ id, x, y }); });
  cardOpen.current = !!card;
  const showT = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const hideT = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const enterBlock = (id: string) => {
    hovered.current = id;
    clearTimeout(hideT.current);
    clearTimeout(showT.current);
    if (tools === id) return;
    const show = () => {
      // Scrolling: wait until it rests, then show it for the block that ended up under the pointer.
      if (performance.now() - scrolledAt < SCROLL_REST) { showT.current = setTimeout(show, SCROLL_REST); return; }
      if (cardOpen.current || drag.blockId || drag.taskId || isFollowing() || hovered.current !== id) return;
      if (closeTools !== setTools) closeTools?.(null);
      closeTools = setTools;
      setTools(id);
    };
    show();
  };
  const leaveBlock = () => {
    hovered.current = null;
    clearTimeout(showT.current);
    clearTimeout(hideT.current);
    hideT.current = setTimeout(() => setTools(null), 260);
  };
  /** On a block's edge: the pointer is there to drag it, so no toolbar opens; one already open for
   * this block stays (the way to it crosses the edge). */
  const enterEdge = (id: string) => {
    hovered.current = id;
    clearTimeout(showT.current);
    if (tools === id) clearTimeout(hideT.current);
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
    const s = minutesOf(b.start), e = Math.max(minutesOf(b.end), s + 10);
    items.push({ item: { kind: 'block', block: b }, s, e });
  }
  const placed = layout(items);
  // Focus hours as drawn: in their space's colour, with their note (or the space's name) in the top
  // corner, unless something on the calendar is there.
  const bands = !showFocus ? [] : focusShown.flatMap((r) => {
    const s = Math.max(toMinutes(r.start), frame.startMin), e = Math.min(toMinutes(r.end), frame.endMin);
    if (e <= s) return [];
    const space = r.spaceId ? spaceById(r.spaceId) : undefined;
    return [{ s, e, space, label: r.note ?? space?.name, room: noteRoom(s, e, (20 / frame.hourH) * 60, placed) }];
  });

  /** The minute at a pointer height, unrounded. */
  const rawAt = (clientY: number) => frame.startMin + ((clientY - ref.current!.getBoundingClientRect().top) / frame.hourH) * 60;
  const minAt = (clientY: number) => {
    const m = rawAt(clientY);
    return Math.max(frame.startMin, Math.min(frame.endMin - SNAP, Math.round(m / SNAP) * SNAP));
  };
  /** Where a dragged block or event lands: on a quarter hour, or with ⌥ held, at its own odd
   * minutes (1:32 stays :32 past a quarter, so 1:32 moved an hour on is 2:32). It keeps its
   * length: near midnight it stops at the last quarter it fits in. */
  const dropAt = (clientY: number, alt: boolean, len: number) => {
    const orig = !alt ? undefined : drag.blockId ? store.get('blocks', drag.blockId)?.start : drag.eventId ? drag.from ?? store.get('events', drag.eventId)?.start : undefined;
    return dropStart(minAt(clientY), len, orig ? minutesOf(orig) % SNAP : 0);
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
  const moveGroup = (m: number): boolean => {
    const sel = getUI().calSel ?? [];
    if (!drag.key || !drag.from || sel.length < 2 || !sel.includes(drag.key)) return false;
    const by = groupTo(sel, drag.from, date, m);
    const shift = (dt: string) => shifted(dt, by);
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
    toast(`Moved ${undos.length} items`, () => undos.forEach((u) => u()), undefined, { through: true });
    return true;
  };

  /** The block a task dragged here would make: its length on this day (what's left of it that day). */
  const dragLen = () => (drag.taskId && !drag.blockId ? blockLength(drag.taskId, date) : drag.minutes ?? getSettings().defaultBlockMinutes);
  const dragging = (e: React.DragEvent) => e.dataTransfer.types.includes('text/task-id') || e.dataTransfer.types.includes('text/block-id') || e.dataTransfer.types.includes('text/event-id');

  const onDragOver = (e: React.DragEvent) => {
    if (!dragging(e)) return;
    e.preventDefault();
    const len = dragLen();
    const s = dropAt(e.clientY - (drag.grabOffset ?? 0), e.altKey, len);
    const end = Math.min(s + len, 24 * 60 - 1);
    // A selection being dragged: every item's outline, in whichever column it lands.
    const sel = getUI().calSel ?? [];
    if (drag.key && drag.from && sel.length > 1 && sel.includes(drag.key)) {
      setGroupShift(groupTo(sel, drag.from, date, s));
      if (ghost.now) setGhost(null);
      return;
    }
    setGhost({ s, e: end });
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setGhost(null);
    setGroupShift(null);
    const taskId = e.dataTransfer.getData('text/task-id');
    const blockId = e.dataTransfer.getData('text/block-id');
    const eventId = e.dataTransfer.getData('text/event-id');
    const m = dropAt(e.clientY - (drag.grabOffset ?? 0), e.altKey, dragLen());
    const moving = { orig: drag.orig, minutes: drag.minutes ?? 60 };
    if (moveGroup(m)) { endDrag(); return; }
    endDrag();
    if (eventId && moving.orig) {
      // An event: one-off moves; a class meeting, just that one; a repeating one asks (ui/eventMove.ts).
      dropEvent(eventId, moving.orig, `${date}T${fromMinutes(m)}`, `${date}T${fromMinutes(Math.min(m + moving.minutes, 1439))}`);
    } else if (taskId) {
      const len = blockLength(taskId, date), id = newId();
      store.write('blocks', id, { taskId, start: `${date}T${fromMinutes(m)}`, end: `${date}T${fromMinutes(Math.min(m + len, 1439))}` });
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
      // A multi-day task: one block a drop, then its other days on offer (spec/RULES.md §9).
      else if (t && isMultiDay(t)) offerOtherDays(t, id);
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
      const len = minutesOf(b.end) - minutesOf(b.start);
      changeBlock(b, `${date}T${fromMinutes(m)}`, `${date}T${fromMinutes(Math.min(m + len, 1439))}`);
    }
  };

  /** Drag an item's bottom edge to change its end, or its top edge to change its start. The edge
   * moves as far as the pointer does, wherever on it the press was. A press that doesn't move is a
   * click on the item (the handle's own onClick). It can go past the hours shown, which then widen. */
  const startResize = (ev: React.PointerEvent<HTMLElement>, key: string, cur: { s: number; e: number }, edge: 'start' | 'end', save: (s: number, e: number) => void) => {
    if (ev.button !== 0) return;
    ev.stopPropagation();
    const grab = rawAt(ev.clientY) - (edge === 'end' ? cur.e : cur.s);
    let to = cur;
    followPointer(ev, {
      el: ref.current!, cursor: 'ns-resize',
      onMove: (_, cy) => { setTools(null); to = dragEdge(cur, edge, rawAt(cy) - grab); resize.set({ key, edge, ...to }); },
      onEnd: () => { resize.set(null); if (to.s !== cur.s || to.e !== cur.e) save(to.s, to.e); },
      onCancel: () => resize.set(null),
    });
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

  const quarter = (SNAP / 60) * frame.hourH;
  const posStyle = (s: number, e: number, beyond = false): CSSProperties => {
    const top = y(frame, beyond ? s : Math.max(s, frame.startMin));
    const bottom = y(frame, beyond ? e : Math.min(e, frame.endMin));
    return { top, height: Math.max(compact ? 16 : 20, bottom - top - 2) };
  };

  const inset = compact ? 2 : 14;
  // Where each item's edges can be caught (lib/edges).
  const strips = coarse ? [] : edgeStrips(placed.map(({ s, e, lane, lanes }) => {
    const { top, height } = posStyle(s, e) as { top: number; height: number };
    return { top, bottom: top + height, left: lane / lanes, right: (lane + 1) / lanes };
  }), quarter);
  /** The two edges of an item, over it and a little beyond: drag to change its times; a plain click
   * is a click on the item. */
  const edgesOf = (i: number, pulled: 'start' | 'end' | undefined, h: { key: string; color?: string; save: (s: number, e: number) => void; onClick: (e: React.MouseEvent) => void; onEnter?: () => void; onLeave?: () => void; onContextMenu?: (e: React.MouseEvent) => void }) => {
    if (coarse) return null;
    const { s, e, lane, lanes } = placed[i];
    const { top, height } = posStyle(s, e) as { top: number; height: number };
    return (['start', 'end'] as const).map((edge) => {
      const { from, to } = strips[i][edge];
      return (
        <div key={edge} className={`edge ${edge}${height < 26 ? ' small' : ''}${pulled === edge ? ' on' : ''}`} aria-hidden data-edge={edge}
          title={edge === 'start' ? 'Drag to change the start' : 'Drag to change the end'}
          style={{ top: from, height: to - from, left: `calc(${inset}px + (100% - ${inset * 2}px) * ${lane / lanes})`, width: `calc((100% - ${inset * 2}px) / ${lanes} - 2px)`, '--at': `${(edge === 'start' ? top : top + height) - from}px`, ...sc(h.color) } as CSSProperties}
          onPointerDown={(ev) => startResize(ev, h.key, { s, e }, edge, h.save)} onMouseDown={(ev) => ev.preventDefault()}
          onClick={h.onClick} onContextMenu={h.onContextMenu} onMouseEnter={h.onEnter} onMouseLeave={h.onLeave} />
      );
    });
  };

  /** What the preview says under its time: how much focus time, or of a multi-day task, is left. */
  const ghostNote = (g: Slot) => {
    const busy = dayBlocks.filter((b) => b.id !== drag.blockId).map((b) => [minutesOf(b.start), minutesOf(b.end)] as [number, number]);
    const left = focusLeft(focusRanges, busy, g.s, g.e);
    const of = drag.taskId && !drag.blockId ? store.get('tasks', drag.taskId) : undefined, toDo = of && isMultiDay(of) ? spanLeft(of) : undefined;
    if (toDo) return `${fmtMinutes(g.e - g.s)} of ${fmtMinutes(toDo)} left`;
    if (left === null) return '';
    return left > 0 ? `${fmtDuration(left * 60000)} focus left here` : 'Fills this focus stretch';
  };

  return (
    <div
      ref={ref}
      className={`col${dropping ? ' dropping' : ''}`}
      style={{ height: y(frame, frame.endMin) }}
      onDragOver={onDragOver}
      onDragLeave={(e) => { if (!ref.current?.contains(e.relatedTarget as Node)) setGhost(null); }}
      onDrop={onDrop}
      data-date={date}
      onPointerDown={(e) => {
        const t = e.target as HTMLElement;
        if (e.button !== 0 || (t !== e.currentTarget && !t.classList.contains('gridline'))) return;
        // A ⇧-click selection: a press on an empty spot just lets go of it.
        if (getUI().calSel?.length) { setUI({ calSel: undefined }); return; }
        // A draft with a title stays (its card shakes); an empty one gives way to this one.
        if (!mayStartNew()) return;
        const from = rawAt(e.clientY);
        let range: { s: number; e: number } | null = null;
        hover.set(null);
        followPointer(e, {
          el: ref.current!, cursor: 'ns-resize', slip: 6,
          onMove: (_, cy) => { range = dragRange(from, rawAt(cy), frame.startMin, frame.endMin); span.set(range); },
          onEnd: () => {
            span.set(null);
            // The press that closed a popup (a block's card, a menu) does only that.
            if (justDismissed()) return;
            if (range) openDraft(date, range.s, range.e);
            else openDraft(date, Math.max(frame.startMin, Math.min(frame.endMin - SNAP, Math.floor(from / SNAP) * SNAP)));
          },
          onCancel: () => span.set(null),
        });
      }}
      onPointerMove={(e) => {
        if (isFollowing() || e.buttons) return;
        // Over empty time (not a block, an event or the draft): the slot it would start at.
        const t = e.target as HTMLElement;
        const empty = (t === e.currentTarget || t.classList.contains('gridline')) && !drag.blockId && !drag.taskId && !drag.eventId;
        hover.set(empty ? Math.max(frame.startMin, Math.min(frame.endMin - SNAP, Math.floor(rawAt(e.clientY) / SNAP) * SNAP)) : null);
      }}
      onPointerLeave={() => hover.set(null)}
      aria-label={`Calendar for ${date}`}
    >
      {Array.from({ length: Math.floor((frame.endMin - frame.startMin) / 60) + 1 }, (_, i) => (
        <div key={i} className="gridline" style={{ top: y(frame, Math.ceil(frame.startMin / 60) * 60 + i * 60) }} />
      ))}
      {bands.map(({ s, e, space, label, room }) => (
        <div key={s} className={`focus-band${space ? ' of-space' : ''}`} style={{ ...sc(space?.color), top: y(frame, s), height: y(frame, e) - y(frame, s) }} aria-hidden>
          {label ? room > 0 && <b dir="auto" className={room < 1 ? 'part' : undefined} style={{ maxWidth: `calc(${room * 100}% - 12px)` }}>{label}</b>
            : !compact && !placed.some((p) => p.s < e && p.e > e - 25) && <span>Focus</span>}
        </div>
      ))}
      {placed.map(({ item, s: s0, e: e0, lane, lanes }, i) => {
        const width = `calc((100% - ${inset * 2}px) / ${lanes} - 2px)`;
        const left = `calc(${inset}px + (100% - ${inset * 2}px) * ${lane / lanes})`;
        // An edge being dragged: this item alone changes, on top of its neighbours, which stay put.
        const itemKey = item.kind === 'event' ? `e|${item.occ.event.id}|${item.occ.orig ?? item.occ.date}` : `b|${item.block.id}`;
        return (
        <Live key={itemKey} of={resize} when={(r) => r.key === itemKey} always>{(pulled) => {
        const s = pulled?.s ?? s0, e = pulled?.e ?? e0;
        const base = { ...posStyle(s, e, !!pulled), left, width };
        // Show the time on its own line whenever the item is tall enough (zooming in reveals it).
        const showTime = ((e - s) / 60) * frame.hourH >= (compact ? 40 : 36);
        if (item.kind === 'event') {
          const ev: CalEvent = item.occ.event;
          const space = spaceOf(ev.spaceId);
          const dim = filter && ev.spaceId !== filter;
          const time = pulled ? fmtRange(fromMinutes(s), fromMinutes(e)) : fmtRange(item.occ.start.slice(11), item.occ.end.slice(11));
          const orig = item.occ.orig ?? item.occ.date;
          const evKey = `e|${ev.id}|${orig}|${item.occ.start.slice(0, 16)}|${item.occ.end.slice(0, 16)}`;
          const open = (c: React.MouseEvent) => { if (!pick(c, evKey)) setUI({ eventPop: { id: ev.id, date: item.occ.date } }); };
          const menu = (c: React.MouseEvent) => { c.preventDefault(); setUI({ eventMenu: { id: ev.id, orig, start: item.occ.start, end: item.occ.end, x: c.clientX + 4, y: c.clientY + 4 } }); };
          return (
            <Fragment>
            <div className={`item ${ev.kind}${dim ? ' dim' : ''}${calSel?.includes(evKey) ? ' picked' : ''}${pulled ? ' resizing' : ''}`} style={{ ...base, ...sc(space?.color) }}
              role="button" tabIndex={0}
              // Drag to move it (with a mouse or trackpad); its edges change when it starts and ends.
              draggable={!coarse}
              onDragStart={(d) => {
                const rect = d.currentTarget.getBoundingClientRect();
                d.dataTransfer.setData('text/event-id', ev.id);
                startDrag({ ...hideIfGroup(d, evKey), eventId: ev.id, orig, minutes: minutesOf(item.occ.end) - minutesOf(item.occ.start), grabOffset: d.clientY - rect.top, from: item.occ.start, key: evKey });
              }}
              onDragEnd={() => { endDrag(); setGhost(null); setGroupShift(null); }}
              onClick={open} onContextMenu={menu}
              onKeyDown={(k) => { if (k.key === 'Enter') setUI({ eventPop: { id: ev.id, date: item.occ.date } }); }}
              title={`${ev.title} ${time}`}>
              {/* An event (not a class): a dot in its space's colour. */}
              <b dir="auto">{ev.kind !== 'class' && <i className="dot" />}{ev.title}{!compact && !showTime && <small className="inline"> {time.replace(/ [AP]M$/, '')}</small>}</b>
              {showTime && <small>{compact ? tight(time) : time.replace(/ [AP]M$/, '')}{ev.location ? ` · ${ev.location}` : ''}</small>}
            </div>
            {edgesOf(i, pulled?.edge, {
              key: itemKey, color: space?.color, onClick: open, onContextMenu: menu,
              save: (a, z) => void dropEvent(ev.id, orig, `${date}T${fromMinutes(a)}`, `${date}T${fromMinutes(z)}`, 'resize'),
            })}
            </Fragment>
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
        const open = (c: React.MouseEvent) => { if (!pick(c, `b|${b.id}`)) setUI({ openTask: t.id }); };
        const menu = (ev: React.MouseEvent) => { ev.preventDefault(); clearTimeout(showT.current); setTools(null); setCard({ id: b.id, x: ev.clientX + 4, y: ev.clientY + 4 }); };
        return (
          <Fragment>
          <div className={`item block${pulled ? ' resizing' : ''}${calSel?.includes(`b|${b.id}`) ? ' picked' : ''}${live ? ' live' : ''}${dim ? ' dim' : ''}${t.status === 'done' ? ' done' : ''}${b.doneAt ? ' bdone' : ''}${drag.blockId === b.id && dropping ? ' moving' : ''}`} style={{ ...base, ...sc(space?.color) }}
            data-block-id={b.id}
            draggable={!coarse}
            onMouseEnter={() => { if (!coarse) enterBlock(b.id); }}
            onMouseLeave={leaveBlock}
            {...(coarse ? longPress.bind(b.id) : {
              onContextMenu: menu,
            })}
            onDragStart={(ev) => {
              setTools(null);
              const rect = ev.currentTarget.getBoundingClientRect();
              ev.dataTransfer.setData('text/block-id', b.id);
              startDrag({ ...hideIfGroup(ev, `b|${b.id}`), blockId: b.id, minutes: minutesOf(b.end) - minutesOf(b.start), grabOffset: ev.clientY - rect.top, from: b.start, key: `b|${b.id}` });
            }}
            onDragEnd={() => { endDrag(); setGhost(null); setGroupShift(null); }}
            onClick={open} title={`${t.title} ${time}`}>
            {/* A part names its parent: on its own line when the block has room for three lines, else inline before the title. */}
            {parentTitle && roomy && <span className="bparent" dir="auto">{parentTitle} ›</span>}
            <b dir="auto">{b.doneAt && <Check {...ic} size={11} className="bdone-ck" />}{parentTitle && !roomy && <span className="bparent-in">{parentTitle} › </span>}{t.title}{!compact && !showTime && <small className="inline"> {time.replace(/ [AP]M$/, '')}</small>}</b>
            {showTime && <small>{live && <RunTag className="run-time" />}{live && ' · '}{compact ? tight(time) : time.replace(/ [AP]M$/, '')}</small>}
          </div>
          {/* No edges to drag on touch screens: taps get "adjusted" onto them. */}
          {edgesOf(i, pulled?.edge, {
            key: itemKey, color: space?.color, onClick: open, onContextMenu: menu, onEnter: () => enterEdge(b.id), onLeave: leaveBlock,
            save: (a, z) => changeBlock(b, `${date}T${fromMinutes(a)}`, `${date}T${fromMinutes(z)}`),
          })}
          </Fragment>
        );
        }}</Live>
        );
      })}
      {tools && !card && (() => {
        const p = placed.find((x) => x.item.kind === 'block' && x.item.block.id === tools);
        if (p?.item.kind !== 'block') return null;
        const b = p.item.block;
        return <BlockToolbar key={b.id} b={b} compact={!!compact} col={ref} placeKey={[p.s, p.e, p.lane, p.lanes, frame.hourH].join()} onEnter={keepTools} onLeave={leaveBlock}
          onMore={(x, y) => { setTools(null); setCard({ id: b.id, x: x - 240, y: y + 6 }); }} />;
      })()}
      {card && <BlockCard blockId={card.id} x={card.x} y={card.y} onClose={() => setCard(null)} />}
      <Live of={resize}>{(r) => {
        if (!r) return null;
        // The time the edge is at, beside it (a short item has no room for its own).
        const end = r.edge === 'end';
        const p = placed.find((x) => r.key === (x.item.kind === 'event' ? `e|${x.item.occ.event.id}|${x.item.occ.orig ?? x.item.occ.date}` : `b|${x.item.block.id}`));
        if (!p) return null;
        const { top, height } = posStyle(r.s, r.e, true) as { top: number; height: number };
        return (
          <div className={`edge-time ${r.edge}`} style={{ top: end ? top + height : top, left: `calc(${inset}px + (100% - ${inset * 2}px) * ${(p.lane + 0.5) / p.lanes})` }} aria-hidden>
            {fmtTimeFull(fromMinutes(end ? r.e : r.s)).replace(/ [AP]M$/, '')} · {fmtMinutes(r.e - r.s)}
          </div>
        );
      }}</Live>
      <Live of={hover}>{(at) => at !== null && (
        <div className="slot-hint" style={{ top: y(frame, at), height: Math.max(12, y(frame, at + SNAP) - y(frame, at)), left: compact ? 2 : 14, right: compact ? 2 : 14 }} aria-hidden>
          <i>{fmtTimeFull(fromMinutes(at)).replace(/ [AP]M$/, '')}</i>
        </div>
      )}</Live>
      {/* A note with an event in its corner, or too long for a week's day, shows under the pointer instead. */}
      <Live of={hover}>{(at) => {
        const b = at === null ? undefined : bands.find((x) => at >= x.s && at < x.e);
        return b?.label && (b.room < 1 || (compact && b.label.length > 14)) && (
          <div className="slot-note" dir="auto" style={{ top: y(frame, at! + SNAP) + 5 }} aria-hidden>{b.label}</div>
        );
      }}</Live>
      <Live of={span}>{(sp) => {
        if (!sp) return null;
        // While dragging: the range, its length, and how it sits in focus hours.
        const busy = dayBlocks.map((b) => [minutesOf(b.start), minutesOf(b.end)] as [number, number]);
        const left = focusLeft(focusRanges, busy, sp.s, sp.e);
        const note = left === null ? '' : left > 0 ? `${fmtDuration(left * 60000)} focus left here` : 'Fills this focus stretch';
        return (
          <div className="item span-ghost" style={{ top: y(frame, sp.s), height: Math.max(20, y(frame, sp.e) - y(frame, sp.s) - 2), left: compact ? 2 : 14, right: compact ? 2 : 14 }} aria-hidden>
            {/* Week view's days are narrow: the length goes under the times, or beside the start when
                there's room for one line only. */}
            {!compact ? <b>{fmtRange(fromMinutes(sp.s), fromMinutes(sp.e)).replace(/ [AP]M$/, '')} · {fmtMinutes(sp.e - sp.s)}</b>
              : y(frame, sp.e) - y(frame, sp.s) >= 36 ? <><b>{tight(fmtRange(fromMinutes(sp.s), fromMinutes(sp.e)))}</b><small>{fmtMinutes(sp.e - sp.s)}</small></>
                : <b>{tight(fmtTimeFull(fromMinutes(sp.s)))} · {fmtMinutes(sp.e - sp.s)}</b>}
            {note && !compact && <small>{note}</small>}
          </div>
        );
      }}</Live>
      <DraftHere date={date} y={(m) => y(frame, m)} startMin={frame.startMin} endMin={frame.endMin} compact={compact}
        minuteAt={(cy, col) => frame.startMin + ((cy - col.getBoundingClientRect().top) / frame.hourH) * 60}
        roomRight={!compact && (ref.current?.offsetWidth ?? 0) > CARD_W + 220 ? CARD_W + 16 : 0} />
      {groupBy !== null && (calSel ?? []).map((k) => {
        // Each selected item where it would land, if that's this day.
        const [kind, id] = k.split('|');
        const b = kind === 'b' ? store.get('blocks', id) : undefined;
        const cur = selTimes(k);
        if (!cur) return null;
        const ns = shifted(cur.start, groupBy), ne = shifted(cur.end, groupBy);
        if (ns.slice(0, 10) !== date) return null;
        const title = b ? store.get('tasks', b.taskId)?.title : store.get('events', id)?.title;
        return (
          <div key={`g-${k}`} className="item block ghost" style={{ ...posStyle(minutesOf(ns), minutesOf(ne)), left: compact ? 2 : 14, right: compact ? 2 : 14 }} aria-hidden>
            <b dir="auto">{title}</b>
            <small>{compact ? tight(fmtRange(ns.slice(11, 16), ne.slice(11, 16))) : fmtRange(ns.slice(11, 16), ne.slice(11, 16))}</small>
          </div>
        );
      })}
      <Live of={ghost}>{(g) => {
        if (!g) return null;
        const time = fmtRange(fromMinutes(g.s), fromMinutes(g.e)), note = ghostNote(g);
        return (
          <div className="item block ghost" style={{ ...posStyle(g.s, g.e), left: compact ? 2 : 14, right: compact ? 2 : 14 }} aria-hidden>
            <b>{compact ? tight(time) : time}</b>
            {note && <small>{note}</small>}
          </div>
        );
      }}</Live>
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
  const listed = dayLists(tasks, blocksByTask, date, today, { spaceFilter: filter, dayOnly: true }).todo.map((i) => i.task);
  const spans = spansOn(tasks, date, filter);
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
  return (
    <div className="day-head">
      <div className={`dh-date${date === today ? ' today' : ''}`} title={summary}>
        <span className="wd">{dayName(date)}</span>
        <b>{+date.slice(8)}</b>
      </div>
      <div className="dh-body">
        <div className="dh-plan">
          {/* What this strip is, as on the iPhone; then what's left to place against free focus time. */}
          {todo.length > 0
            ? <span className="dh-label">No time yet · {todo.length}</span>
            : <span className="dh-label">{spans.length || due.length ? 'Nothing else to place' : 'Nothing left to place'}</span>}
          <span className="grow" />
          <span className={`dh-nums${over ? ' over' : ''}`} title={over ? `${fmtMinutes(toPlace - free)} more than the free focus time` : unestimated ? `${unestimated} task${unestimated > 1 ? 's' : ''} without an estimate counted at ${fmtMinutes(defaultLen)}` : undefined}>
            {toPlace > 0 && `${fmtMinutes(toPlace)} to place`}
            {toPlace > 0 && !past && focus.length > 0 && ' · '}
            {!past && focus.length > 0 && <>{fmtMinutes(free)} free<span className="dh-long"> in focus hours</span></>}
          </span>
          <ZoomControl current={hourH} />
        </div>
        {spans.map((t) => {
          const sd = spanDay(t, date)!;
          const ok = doneOnDay(t, date), missed = !ok && date < today;
          return (
            <button key={t.id} className={`dh-span${ok ? ' done' : ''}${missed ? ' missed' : ''}`} style={sc(spaceById(t.spaceId)?.color)} onClick={() => setUI({ openTask: t.id })}
              {...stripItem(t, date, 'span')} {...stripBar(t, date)}>
              <span dir="auto">{t.title}</span><small>{ok ? '✓ done' : missed ? 'missed' : `day ${sd.n} of ${sd.of}`}</small>
            </button>
          );
        })}
        {todo.length > 0 && (
          <div className="dh-chips">
            {todo.map((t) => (
              <button key={t.id} className="dh-chip" style={sc(spaceById(t.spaceId)?.color)} title={`${t.title}: drag onto a time to block it`}
                onClick={() => setUI({ openTask: t.id })} {...stripItem(t, date, 'todo')}
                draggable onDragStart={(e) => { e.dataTransfer.setData('text/task-id', t.id); e.dataTransfer.effectAllowed = 'copyMove'; startDrag({ taskId: t.id, minutes: blockLength(t.id, date) }); }} onDragEnd={endDrag}>
                <span dir="auto">{t.title}</span><small>{lenOf(t) === 0 ? 'parts placed' : fmtMinutes(lenOf(t) ?? defaultLen)}</small>{isRepeating(t) && <Repeat {...ic} size={11} />}
              </button>
            ))}
          </div>
        )}
        {due.length > 0 && (
          <div className="dh-due">
            {due.map((t) => <button key={t.id} {...stripItem(t, date, 'due')} onClick={() => setUI({ openTask: t.id })}>Due{t.dueAt!.length > 10 ? ` ${fmtTime(t.dueAt!.slice(11, 16))}` : ''}: <span dir="auto">{t.title}</span></button>)}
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
  const { date, newDayN } = useUI();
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
    // Scroll so the current hour is in view, when the calendar opens or a new day has
    // come; moving a day keeps the scroll where it is, so the hours stay put.
    const el = scroller.current;
    if (!el) return;
    const n = now();
    const m = n.getHours() * 60 + n.getMinutes();
    el.scrollTop = Math.max(0, y(frame, m) - el.clientHeight / 3);
  }, [newDayN]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <section className="cal" ref={scroller} aria-label="Day calendar">
      <DayHeader date={date} data={data} hourH={hourH} summary={summary} />
      {!hasAnything && <div className="cal-empty">Drag a task here to block time for it.</div>}
      <div className="cal-inner dotted">
        <HourLabels frame={frame} />
        <DayColumn date={date} frame={frame} data={data} />
      </div>
    </section>
  );
}
