// Adding to the calendar by clicking or dragging on empty time (laptop, Day and Week view;
// docs/handoff/mockups/calendar-add-flow.png). Letting go leaves a draft block there, with the
// cursor in its title; a card beside it says what it will be (task, event or routine), when and
// in which space. Enter adds it; Esc drops it. Nothing is saved until then.
//
// One draft at a time, in a small store of its own (typing doesn't re-render the whole app).
// The pure parts (times from the text, where the card goes) are in lib/draft.ts.

import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { addTask, getSettings, now, store, useSpaces } from '../data/app';
import { addEventFromParsed } from '../data/convert';
import { clampRange, nextKind, parseDraft, placeCard, shiftRange, stretchRange, timeKey, timesFromText, type DraftKind, MIN_LEN } from '../lib/draft';
import { dayName, fmtMinutes, fmtRange, fmtTime, fromMinutes, toMinutes, weekday, ymd } from '../lib/dates';
import { weeklyRule } from '../lib/recur';
import type { Parsed } from '../lib/parse';
import { activeCourses } from '../data/terms';
import { sc } from './common';
import { getUI, toast } from './state';
import { followPointer } from './pointerDrag';
import { TimeField } from './Pickers';
import { SmartInput, useParseCtx } from './SmartInput';

export interface Draft {
  date: string;
  /** Start and end, minutes from midnight. */
  s: number;
  e: number;
  text: string;
  kind: DraftKind;
  /** The space picked on the card (the text's class or space wins for a task). */
  spaceId?: string;
  /** Bumped when a click is turned away (the draft has a title): the card shakes. */
  nudge: number;
}

// ---------- the store ----------

let current: Draft | null = null;
const subs = new Set<() => void>();
const emit = () => { for (const f of subs) f(); };
export const getDraft = () => current;
export const useDraft = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => current);
export function setDraft(next: Draft | null) { current = next; emit(); }
export function patchDraft(p: Partial<Draft>) { if (current) setDraft({ ...current, ...p }); }

const KIND_KEY = 'planner.addKind', SPACE_KEY = 'planner.addSpace';
export const lastKind = (): 'task' | 'event' => (remembered(KIND_KEY) === 'event' ? 'event' : 'task');
/** Keep the kind (and an event's space) for the next one added. */
export function rememberAdd(kind: DraftKind, spaceId?: string) { if (kind !== 'task') remember(SPACE_KEY, spaceId); remember(KIND_KEY, kind === 'task' ? 'task' : 'event'); }
const remembered = (k: string) => { try { return localStorage.getItem(k) ?? undefined; } catch { return undefined; } };
const remember = (k: string, v?: string) => { try { if (v) localStorage.setItem(k, v); } catch { /* private window */ } };

/** Start a draft at a range on a day (a click: the default length from `s`). */
export function openDraft(date: string, s: number, e?: number) {
  const len = getSettings().defaultBlockMinutes;
  const r = clampRange(s, e ?? s + len);
  setDraft({ date, ...r, text: '', kind: lastKind(), nudge: 0 });
}
export const closeDraft = () => setDraft(null);

/**
 * A press on empty calendar time while a draft is open: an empty draft is dropped (so the press
 * starts a new one at once); one with a title stays, and its card shakes. True: go ahead.
 */
export function mayStartNew(): boolean {
  if (!current) return true;
  if (!current.text.trim()) { setDraft(null); return true; }
  patchDraft({ nudge: current.nudge + 1 });
  return false;
}

// ---------- what it will make ----------

function parseCtx() {
  const today = ymd(now());
  return { today, courses: activeCourses(store.all('courses'), today), spaces: store.all('spaces'), defaultBlockMinutes: getSettings().defaultBlockMinutes };
}

/** The space it goes in: for a task, the text's class or space, else the one picked (or none);
 * for an event, the one picked, else the filter, else the last one used, else Personal. */
export function draftSpace(d: Pick<Draft, 'spaceId'>, p: Parsed | null, kind: DraftKind): string | undefined {
  const fromText = p?.spaceId ?? (p?.courseId ? store.get('courses', p.courseId)?.spaceId : undefined);
  if (kind === 'task') return fromText ?? d.spaceId ?? getUI().filter;
  const spaces = store.all('spaces');
  const ok = (id?: string) => (id && spaces.some((s) => s.id === id) ? id : undefined);
  return ok(fromText) ?? ok(d.spaceId) ?? ok(getUI().filter) ?? ok(remembered(SPACE_KEY)) ?? spaces.find((s) => /personal/i.test(s.name))?.id ?? spaces[0]?.id;
}

/** What Enter does, in words: "a task for Sun, blocked 9:30–11:00". */
function makes(d: Draft, p: Parsed | null, kind: DraftKind): string {
  const range = fmtRange(fromMinutes(d.s), fromMinutes(d.e));
  if (kind === 'routine') return `an event every ${dayName(d.date)}, ${range}`;
  if (kind === 'event') return `an event on ${dayName(d.date)}, ${range}`;
  if (p?.recurrence) return `a repeating task, usually at ${fmtTime(fromMinutes(d.s))}`;
  return `a task for ${dayName(d.date)}, blocked ${range}`;
}

/** Add what the draft describes. Returns false when there's nothing to add yet (no title). */
export function saveDraft(): boolean {
  const d = current;
  if (!d) return false;
  const p = parseDraft(d.text, parseCtx());
  if (!p?.title) { patchDraft({ nudge: d.nudge + 1 }); return false; }
  const kind: DraftKind = p.event ? (p.recurrence ? 'routine' : 'event') : d.kind;
  const start = `${d.date}T${fromMinutes(d.s)}`, end = `${d.date}T${fromMinutes(d.e)}`;
  const spaceId = draftSpace(d, p, kind);
  const range = fmtRange(fromMinutes(d.s), fromMinutes(d.e));
  if (kind === 'task') {
    const q: Parsed = { ...p, event: undefined };
    if (!q.spaceId && !q.courseId) q.spaceId = spaceId;
    if (q.recurrence) {
      // A repeating task: the draft's time is its usual time (it makes its own blocks).
      q.doDate ??= d.date; q.usualAt = fromMinutes(d.s); q.estimate = d.e - d.s; q.block = undefined;
    } else {
      q.doDate = d.date; q.doEnd = undefined; q.block = { start, end };
    }
    const id = addTask(q);
    toast(`Added task "${q.title}" · ${q.recurrence ? `usually ${fmtTime(fromMinutes(d.s))}` : range}`, () => {
      for (const b of store.all('blocks')) if (b.taskId === id) store.remove('blocks', b.id);
      store.remove('tasks', id);
    });
  } else {
    const r = addEventFromParsed({
      title: p.title, courseId: p.courseId, spaceId,
      ...(kind === 'routine'
        ? { recurrence: p.recurrence ?? weeklyRule([weekday(d.date)]), doDate: d.date, usualAt: fromMinutes(d.s), estimate: d.e - d.s }
        : { block: { start, end } }),
    });
    if (!r) { toast('Add a space in Settings first.'); return false; }
    toast(kind === 'routine' ? `Added routine "${p.title}": every ${dayName(d.date)} · ${range}` : `Added event "${p.title}" · ${dayName(d.date)} ${range}`, r.undo);
  }
  rememberAdd(kind, spaceId);
  setDraft(null);
  return true;
}

// ---------- the draft block, in its day's column ----------

interface BlockProps {
  draft: Draft;
  /** Minutes from the top of the column. */
  y: (m: number) => number;
  /** Minutes at a pointer height in a column (unsnapped). */
  minuteAt: (clientY: number, col: HTMLElement) => number;
  startMin: number;
  endMin: number;
  /** Day view: room is left at the right for the card. */
  roomRight: number;
  compact?: boolean;
}

const snap = (m: number) => Math.round(m / 15) * 15;

/** The draft, drawn where it is: the title to type in, its times, and edges to drag. */
export function DraftBlock({ draft: d, y, minuteAt, startMin, endMin, roomRight, compact }: BlockProps) {
  const ctx = useParseCtx();
  const spaces = useSpaces();
  const p = useMemo(() => parseDraft(d.text, ctx), [d.text, ctx]);
  const kind: DraftKind = p?.event ? (p.recurrence ? 'routine' : 'event') : d.kind;
  const color = spaces.find((s) => s.id === draftSpace(d, p, kind))?.color;
  const input = useRef<HTMLTextAreaElement | null>(null);
  const el = useRef<HTMLDivElement>(null);

  // Times typed in the title move the draft, once, when those words change.
  const key = timeKey(p);
  const lastKey = useRef(key);
  useEffect(() => {
    if (key === lastKey.current) return;
    lastKey.current = key;
    const t = timesFromText(p, d);
    if (t) patchDraft(t);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  // Drag the draft (or its top or bottom edge): within its day, or onto another day in Week view.
  // The drag is followed on the window, not this element: moving to another day draws the draft
  // in that day's column, and this one goes.
  const onDown = (e: React.PointerEvent, mode: 'move' | 'top' | 'bottom') => {
    if (e.button !== 0) return;
    if (mode === 'move' && (e.target as HTMLElement).closest('textarea, .smart-list')) return;
    e.preventDefault(); e.stopPropagation();
    const col0 = el.current?.closest('.col') as HTMLElement | null;
    if (!col0) return;
    const from = { date: d.date, s: d.s, e: d.e };
    // How far into the draft (or from the edge) the press was: it's kept all the way.
    const grab = minuteAt(e.clientY, col0) - (mode === 'bottom' ? d.e : d.s);
    const move = (cx: number, cy: number) => {
      const cur = getDraft();
      if (!cur) return;
      // The day under the pointer (Week view), else the draft's own; the minute in it.
      const col = (document.elementsFromPoint(cx, cy).find((x) => x.matches('.col[data-date]')) as HTMLElement | undefined)
        ?? (document.querySelector(`.col[data-date="${cur.date}"]`) as HTMLElement | null);
      if (!col) return;
      const m = minuteAt(cy, col) - grab;
      if (mode === 'move') {
        const r = clampRange(snap(m), snap(m) + (cur.e - cur.s), startMin, endMin);
        patchDraft({ ...r, date: col.dataset.date ?? cur.date });
      } else if (mode === 'top') patchDraft({ s: Math.max(startMin, Math.min(cur.e - MIN_LEN, snap(m))) });
      else patchDraft({ e: Math.min(endMin, Math.max(cur.s + MIN_LEN, snap(m))) });
    };
    const refocus = () => requestAnimationFrame(() => (document.getElementById('cal-draft') as HTMLTextAreaElement | null)?.focus());
    followPointer(e, {
      el: col0, cursor: mode === 'move' ? 'grabbing' : 'ns-resize', onMove: move, onEnd: refocus,
      onCancel: () => { patchDraft(from); refocus(); },
    });
  };

  const style: CSSProperties = {
    top: y(d.s), height: Math.max(22, y(d.e) - y(d.s) - 2),
    left: compact ? 2 : 14, right: compact ? 2 : 14 + roomRight,
    ...sc(color),
  };
  return (
    <div ref={el} className={`item draft${color ? '' : ' nospace'}${compact ? ' compact' : ''}`} style={style} data-draft
      onPointerDown={(e) => onDown(e, 'move')} onClick={(e) => e.stopPropagation()}>
      <div className="draft-edge top" onPointerDown={(e) => onDown(e, 'top')} aria-hidden />
      <SmartInput
        value={d.text} onChange={(text) => patchDraft({ text })} autoFocus inputRef={(x) => { input.current = x; }}
        id="cal-draft" className="draft-title" ariaLabel={`New ${kind} at ${fmtTime(fromMinutes(d.s))}`} placeholder={compact ? 'Title' : `New ${kind}…`}
        onEnter={() => { saveDraft(); }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeDraft(); }
          else if (e.key === 'Tab') { e.preventDefault(); patchDraft({ kind: nextKind(kind, e.shiftKey) }); }
          else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            const delta = e.key === 'ArrowUp' ? -15 : 15;
            patchDraft(e.shiftKey ? stretchRange(d.s, d.e, delta, endMin) : shiftRange(d.s, d.e, delta, startMin, endMin));
          }
        }}
      />
      {(y(d.e) - y(d.s) >= 40 || !compact) && <small>{fmtRange(fromMinutes(d.s), fromMinutes(d.e)).replace(/ [AP]M$/, '')}</small>}
      <div className="draft-edge bottom" onPointerDown={(e) => onDown(e, 'bottom')} aria-hidden />
      {createPortal(<DraftCard draft={d} p={p} kind={kind} anchor={el} input={input} />, document.body)}
    </div>
  );
}

// ---------- the card beside it ----------

export const CARD_W = 284;
const KIND_NAMES: Record<DraftKind, string> = { task: 'Task', event: 'Event', routine: 'Routine' };

function DraftCard({ draft: d, p, kind, anchor, input }: { draft: Draft; p: Parsed | null; kind: DraftKind; anchor: React.RefObject<HTMLDivElement | null>; input: React.RefObject<HTMLTextAreaElement | null> }) {
  const spaces = useSpaces();
  const card = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const spaceId = draftSpace(d, p, kind);
  const fromText = kind === 'task' && !!(p?.spaceId || p?.courseId);
  const course = p?.courseId ? store.get('courses', p.courseId) : undefined;

  // Beside the draft, inside the calendar's visible area (flipping up near the bottom).
  useLayoutEffect(() => {
    const place = () => {
      const a = anchor.current, c = card.current;
      if (!a || !c) return;
      let sc: HTMLElement | null = a.parentElement;
      while (sc && !/(auto|scroll)/.test(getComputedStyle(sc).overflowY)) sc = sc.parentElement;
      const r = a.getBoundingClientRect(), b = sc?.getBoundingClientRect();
      const bounds = { left: Math.max(0, b?.left ?? 0), top: Math.max(0, b?.top ?? 0), right: Math.min(innerWidth, b?.right ?? innerWidth), bottom: Math.min(innerHeight, b?.bottom ?? innerHeight) };
      const at = placeCard(r, { w: c.offsetWidth, h: c.offsetHeight }, bounds);
      setPos((o) => (o && o.left === at.left && o.top === at.top ? o : { left: at.left, top: at.top }));
    };
    place();
    // The draft's element is attached after this card's first layout: place it again then.
    const raf = requestAnimationFrame(place);
    addEventListener('scroll', place, true);
    addEventListener('resize', place);
    return () => { cancelAnimationFrame(raf); removeEventListener('scroll', place, true); removeEventListener('resize', place); };
  });

  // A press anywhere else: an empty draft goes; one with a title stays (the card shakes).
  // Presses on the calendar are the column's to handle (it starts a new draft or nudges).
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('.add-card, [data-draft], .col, .time-list, .smart-list')) return;
      if (!getDraft()?.text.trim()) closeDraft();
      else { const cur = getDraft()!; patchDraft({ nudge: cur.nudge + 1 }); }
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !(e.target as HTMLElement).closest('.add-card input')) closeDraft(); };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('pointerdown', onDown, true); document.removeEventListener('keydown', onKey); };
  }, []);

  const refocus = () => requestAnimationFrame(() => input.current?.focus());
  const setTime = (which: 's' | 'e', t: string) => {
    if (!t) return;
    const m = toMinutes(t);
    if (which === 's') patchDraft(clampRange(m, m + (d.e - d.s)));
    else {
      if (m < d.s + MIN_LEN) toast('Ends at least 15 minutes after it starts.');
      patchDraft({ e: Math.min(24 * 60 - 1, Math.max(d.s + MIN_LEN, m)) });
    }
  };
  return (
    <div ref={card} key={d.nudge} className={`add-card${d.nudge ? ' nudge' : ''}`} style={{ width: CARD_W, left: pos?.left ?? -9999, top: pos?.top ?? -9999 }}
      role="dialog" aria-label="New on the calendar" onPointerDown={(e) => e.stopPropagation()}>
      <div className="seg-kind" role="group" aria-label="Kind">
        {(['task', 'event', 'routine'] as const).map((k) => (
          <button key={k} type="button" aria-pressed={kind === k} disabled={!!p?.event && k === 'task'}
            onClick={() => { patchDraft({ kind: k }); refocus(); }}>{KIND_NAMES[k]}</button>
        ))}
      </div>
      <div className="ac-row"><span className="ac-k">When</span>
        <span className="ac-day">{dayName(d.date)} {+d.date.slice(8)}</span>
        <span className="ac-len">· {fmtMinutes(d.e - d.s)}</span>
      </div>
      <div className="ac-row"><span className="ac-k">Time</span>
        <TimeField value={fromMinutes(d.s)} onChange={(t) => setTime('s', t)} ariaLabel="Starts" className="input time-field ac-time" />
        <span className="ac-dash">–</span>
        <TimeField value={fromMinutes(d.e)} onChange={(t) => setTime('e', t)} ariaLabel="Ends" className="input time-field ac-time" />
      </div>
      <div className="ac-row"><span className="ac-k">Space</span>
        {fromText
          ? <span className="ac-space" style={sc(spaces.find((s) => s.id === spaceId)?.color)}><i className="dot" />{course?.name ?? spaces.find((s) => s.id === spaceId)?.name} <small>from the title</small></span>
          : (
            <select className="input ac-select" value={spaceId ?? ''} aria-label="Space"
              onChange={(e) => { patchDraft({ spaceId: e.target.value || undefined }); refocus(); }}>
              {kind === 'task' && <option value="">No space</option>}
              {spaces.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          )}
      </div>
      {kind === 'routine' && <div className="ac-row"><span className="ac-k">Repeat</span><span className="ac-text">{p?.recurrence ? 'as the title says' : `every ${dayName(d.date)}`}</span></div>}
      <div className="ac-row"><span className="ac-k">Makes</span><span className="ac-text">{makes(d, p, kind)}</span></div>
      <div className="ac-foot">
        <span><kbd>Tab</kbd> kind · <kbd>Esc</kbd> drop</span>
        <button type="button" className="btn small primary" disabled={!p?.title} onClick={() => { if (!saveDraft()) refocus(); }}>Add ↵</button>
      </div>
    </div>
  );
}
