// Adding to the calendar by clicking or dragging (docs/handoff/mockups/calendar-add-flow.png):
// the pure parts. A draft is a time range on one day that isn't saved yet; the UI is in
// ui/AddDraft.tsx.

import { parseQuickAdd, readTime, readTimeRange, type Parsed, type ParseCtx } from './parse';
import { minutesOf, toMinutes } from './dates';

export const DRAFT_KINDS = ['task', 'event', 'routine'] as const;
export type DraftKind = (typeof DRAFT_KINDS)[number];

/** Shortest a draft can be (spec/RULES.md §13). */
export const MIN_LEN = 15;
const DAY_END = 24 * 60 - 1;

/** The next kind for Tab (Shift+Tab goes back). */
export function nextKind(k: DraftKind, back = false): DraftKind {
  const i = DRAFT_KINDS.indexOf(k);
  return DRAFT_KINDS[(i + (back ? DRAFT_KINDS.length - 1 : 1)) % DRAFT_KINDS.length];
}

/** A range kept on the day and at least 15 minutes long, its length kept when it's pushed back in. */
export function clampRange(s: number, e: number, lo = 0, hi = DAY_END): { s: number; e: number } {
  let len = Math.max(MIN_LEN, e - s);
  len = Math.min(len, hi - lo);
  let a = Math.max(lo, Math.min(s, hi - len));
  a = Math.round(a);
  return { s: a, e: a + len };
}

/**
 * The range for a drag on empty time, pressed at minute `from` and now at `at` (unrounded). The
 * quarter hour that was pressed is always in it, however low in it the pointer was: dragging down
 * starts at that quarter and ends at the line nearest the pointer; dragging up ends with that
 * quarter and starts at the one under the pointer.
 */
export function dragRange(from: number, at: number, lo = 0, hi = DAY_END): { s: number; e: number } {
  const slot = (m: number) => Math.max(lo, Math.min(hi - MIN_LEN, Math.floor(m / MIN_LEN) * MIN_LEN));
  const pressed = slot(from);
  if (at < from) return { s: slot(at), e: pressed + MIN_LEN };
  return { s: pressed, e: Math.max(pressed + MIN_LEN, Math.min(hi, Math.round(at / MIN_LEN) * MIN_LEN)) };
}

/** Moved by `delta` minutes, staying on the day. */
export function shiftRange(s: number, e: number, delta: number, lo = 0, hi = DAY_END) {
  return clampRange(s + delta, e + delta, lo, hi);
}

/** Its end moved by `delta` minutes, never shorter than 15 minutes. */
export function stretchRange(s: number, e: number, delta: number, hi = DAY_END) {
  return { s, e: Math.min(hi, Math.max(s + MIN_LEN, e + delta)) };
}

/**
 * The times the typed text gives, if any: "2-3pm" moves the draft there; "2pm" moves its start
 * and keeps its length (or takes "for 1h"); "for 1h" alone changes its length. Days in the text
 * don't move it: it stays on the day it was made on. Undefined: the text says nothing about time.
 */
export function timesFromText(p: Parsed | null, cur: { s: number; e: number }): { s: number; e: number } | undefined {
  if (!p) return undefined;
  if (p.block) {
    const s = minutesOf(p.block.start), e = minutesOf(p.block.end);
    return clampRange(s, e > s ? e : s + (cur.e - cur.s));
  }
  if (p.usualAt) {
    const s = toMinutes(p.usualAt);
    return clampRange(s, s + (p.estimate ?? cur.e - cur.s));
  }
  if (p.estimate) return clampRange(cur.s, cur.s + p.estimate);
  return undefined;
}

/**
 * The draft's text read as quick add. A time with no day ("call 2pm") counts on the draft's day, not
 * today. One quick add leaves in the title (no am or pm: "call 14:00") is read again after "today".
 */
export function parseDraft(text: string, ctx: ParseCtx): Parsed | null {
  if (!text.trim()) return null;
  const p = parseQuickAdd(text, ctx);
  if (p.assumedToday) return { ...p, doDate: undefined, assumedToday: undefined };
  if (p.block || p.usualAt) return p;
  const tokens = text.trim().split(/\s+/);
  const i = tokens.findIndex((_, k) => k > 0 && (readTimeRange(tokens, k) || readTime(tokens, k)));
  if (i < 0) return p;
  const q = parseQuickAdd([...tokens.slice(0, i), 'today', ...tokens.slice(i)].join(' '), ctx);
  return q.block ? { ...q, doDate: p.doDate, dueAt: p.dueAt, assumedToday: undefined } : p;
}

/** What in the text sets the draft's times, as one string: it changes only when those words do. */
export function timeKey(p: Parsed | null): string {
  if (!p) return '';
  return [p.block?.start.slice(11), p.block?.end.slice(11), p.usualAt, p.estimate].join('|');
}

export interface Rect { left: number; top: number; right: number; bottom: number }

/**
 * Where the card goes beside the draft: to its right if there's room inside `bounds`, else to its
 * left, else over it on the side with more room. Top-aligned with the draft a little above, and
 * kept inside `bounds` (so near the bottom of the day it opens upward).
 */
export function placeCard(draft: Rect, card: { w: number; h: number }, bounds: Rect, gap = 8): { left: number; top: number; side: 'right' | 'left' | 'over' } {
  let left: number, side: 'right' | 'left' | 'over';
  if (draft.right + gap + card.w <= bounds.right - gap) { left = draft.right + gap; side = 'right'; }
  else if (draft.left - gap - card.w >= bounds.left + gap) { left = draft.left - gap - card.w; side = 'left'; }
  else { side = 'over'; left = Math.max(bounds.left + gap, Math.min(bounds.right - gap - card.w, draft.right - card.w)); }
  const top = Math.max(bounds.top + gap, Math.min(bounds.bottom - gap - card.h, draft.top - 10));
  return { left, top, side };
}
