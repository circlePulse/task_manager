// Where a due mark's label goes on the calendar: beside its dashed line, in the first spot that
// covers nothing that matters (a block's or event's title and time, the now line, another due
// label). Crossing a block's empty middle is fine. If no spot is clear, the label shortens and
// takes the spot that covers least. All in px within the day column.

export interface Rect { x: number; y: number; w: number; h: number }
export interface Placement { x: number; y: number; short: boolean }

const hits = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/**
 * `lineY`: the line's height in the column; `width`: the column's width; `full` / `short`: the
 * label's widths; `avoid`: what it mustn't cover. Tries above-left, above-right, below-left,
 * below-right, then the shortened label in the same order.
 */
export function placeDueLabel({ lineY, width, full, short, h = 16, pad = 6, avoid }: {
  lineY: number; width: number; full: number; short: number; h?: number; pad?: number; avoid: Rect[];
}): Placement {
  const spots = (w: number) => [
    { x: pad, y: lineY - h - 2 }, { x: width - w - pad, y: lineY - h - 2 },
    { x: pad, y: lineY + 3 }, { x: width - w - pad, y: lineY + 3 },
  ].map((s) => ({ ...s, x: Math.max(0, s.x), y: Math.max(0, s.y) }));
  const cost = (r: Rect) => avoid.reduce((n, a) => n + (hits(r, a) ? 1 : 0), 0);
  for (const s of spots(full)) if (!cost({ ...s, w: full, h })) return { ...s, short: false };
  const shortSpots = spots(short).map((s) => ({ s, c: cost({ ...s, w: short, h }) }));
  const best = shortSpots.reduce((a, b) => (b.c < a.c ? b : a));
  return { ...best.s, short: true };
}
