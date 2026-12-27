// Where a calendar item's top and bottom edges can be caught to change its times. Each edge's
// strip reaches a little outside the item as well as inside it, so it doesn't take a perfect aim;
// it hardly touches the next item, and the middle of even the shortest item is left for moving it.

/** An item as drawn: pixels down its column, and its share of the width (0 to 1). */
export interface EdgeBox { top: number; bottom: number; left: number; right: number }
/** A strip down the column, in pixels. */
export interface Strip { from: number; to: number }

/** The gap drawn under an item, before the next one starts. */
const GAP = 2;
/** Back to back, the first one's end wins a little way into the next: a hand going for a bottom edge
 * tends to overshoot it. */
const OVER = 2;

/**
 * The strips that catch each item's start and end. `quarter`: a quarter hour's height, since
 * outside the item they may take only a small part of the empty quarter next to it (pressing the
 * rest of that quarter still adds something new there).
 */
export function edgeStrips(boxes: EdgeBox[], quarter: number): { start: Strip; end: Strip }[] {
  const reach = Math.min(4, quarter * 0.3);
  const beside = (b: EdgeBox, o: EdgeBox) => o !== b && o.right > b.left + 0.001 && o.left < b.right - 0.001;
  const ends = boxes.map((b) => {
    const floor = Math.min(...boxes.filter((o) => beside(b, o) && o.top > b.top).map((o) => o.top));
    // A very short item is drawn taller than its time, and the next one can cover its foot.
    const foot = Math.min(b.bottom, floor);
    return { from: foot - Math.min(10, (foot - b.top) * 0.3), to: Math.min(foot + GAP + reach, b.bottom > floor ? floor : floor + OVER), foot };
  });
  return boxes.map((b, i) => {
    const above = Math.max(...boxes.map((o, j) => (beside(b, o) && o.top < b.top ? ends[j].to : -Infinity)));
    const from = Math.max(b.top - reach, Math.min(above, b.top + OVER));
    return { start: { from, to: Math.max(from + 4, b.top + Math.min(8, (ends[i].foot - b.top) * 0.2)) }, end: { from: ends[i].from, to: ends[i].to } };
  });
}

/**
 * An edge dragged to minute `at` (where the pointer is, less how far from the edge it was
 * pressed): on a quarter hour, at least 15 minutes from the other edge, within the day.
 */
export function dragEdge(cur: { s: number; e: number }, edge: 'start' | 'end', at: number): { s: number; e: number } {
  const m = Math.round(at / 15) * 15;
  if (edge === 'end') return { s: cur.s, e: Math.min(Math.max(m, cur.s + 15), 1439) };
  return { s: Math.max(Math.min(m, cur.e - 15), 0), e: cur.e };
}

/**
 * Where something `len` minutes long starts when it's dropped at minute `m` (a quarter hour): it
 * keeps its length, so near midnight it starts at the last quarter it fits in. `odd`: its own
 * minutes past the quarter, kept when ⌥ is held.
 */
export function dropStart(m: number, len: number, odd = 0): number {
  const last = Math.max(0, Math.floor((1440 - len) / 15) * 15);
  const s = Math.max(0, Math.min(m, last));
  return s + odd + len <= 1439 ? s + odd : s;
}

/**
 * A selection moved together: `by` minutes, held back so every item stays on one day with its
 * length (an item can't run past midnight).
 */
export function groupShift(items: { s: number; e: number }[], by: number): number {
  const up = Math.min(...items.map((i) => i.s)), down = Math.min(...items.map((i) => 1439 - i.e));
  // A minute's grace at midnight: 10:00 PM–11:00 PM can still go to 11:00 PM–11:59 PM.
  if (by > down + 1) return Math.floor((down + 1) / 15) * 15;
  if (by < -up) return -Math.floor(up / 15) * 15;
  return by;
}
