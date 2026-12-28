// Where a calendar block's hover toolbar goes: touching distance from its block, always wholly in
// view, on whichever side hides the least writing. Above it unless that hides words another side
// wouldn't, so it doesn't hop around for nothing.

export interface Box { left: number; top: number; right: number; bottom: number }
/** Something the toolbar could cover. `weight`: how bad, per square pixel (words 1, a block's plain body little). */
export interface Cover extends Box { weight: number }
export const WORDS = 1, BODY = 0.04;

export interface Spot { left: number; top: number; side: 'above' | 'below' | 'right' | 'left' | 'inside'; /** The edge that stays put when the toolbar's width changes. */ anchor: 'left' | 'right' }

/** The gap between a block and its toolbar, the same on every side. */
export const GAP = 4;
/** Kept clear between the toolbar and the sides of the view. */
const MARGIN = 4;
/** What each side costs before anything is covered: about the area of a word or two. */
const COST = { above: 0, below: 250, right: 500, left: 600, inside: 4000 };

const overlap = (a: Box, b: Box) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

/** `block` and `view` share one set of coordinates; null when none of the block is in view. */
export function toolbarSpot(block: Box, size: { width: number; height: number }, view: Box, covers: Cover[]): Spot | null {
  const { width: w, height: h } = size;
  // Only what shows of a block counts: a long one scrolled half away still gets its toolbar in view.
  const b = { left: Math.max(block.left, view.left), right: Math.min(block.right, view.right), top: Math.max(block.top, view.top), bottom: Math.min(block.bottom, view.bottom) };
  if (b.right <= b.left || b.bottom <= b.top) return null;
  const holdX = (x: number) => Math.max(view.left + MARGIN, Math.min(x, view.right - MARGIN - w));
  const holdY = (y: number) => Math.max(view.top + MARGIN, Math.min(y, view.bottom - MARGIN - h));
  const beside = holdY(b.bottom - b.top < h ? (b.top + b.bottom - h) / 2 : b.top);
  const spots: (Spot & { extra?: number })[] = [];
  for (const [side, top] of [['above', b.top - GAP - h], ['below', b.bottom + GAP]] as const) {
    if (top < view.top || top + h > view.bottom) continue;
    spots.push({ side, top, left: holdX(b.right - w), anchor: 'right' }, { side, top, left: holdX(b.left), anchor: 'left', extra: 60 });
  }
  if (b.right + GAP + w <= view.right - MARGIN) spots.push({ side: 'right', top: beside, left: b.right + GAP, anchor: 'left' });
  if (b.left - GAP - w >= view.left + MARGIN) spots.push({ side: 'left', top: beside, left: b.left - GAP - w, anchor: 'right' });
  spots.push({ side: 'inside', top: holdY(b.top + GAP), left: holdX(b.right - GAP - w), anchor: 'right' });
  let best: Spot | null = null, least = Infinity;
  for (const { extra = 0, ...s } of spots) {
    const at = { left: s.left, top: s.top, right: s.left + w, bottom: s.top + h };
    const cost = COST[s.side] + extra + covers.reduce((n, c) => n + c.weight * overlap(at, c), 0);
    if (cost < least) { least = cost; best = s; }
  }
  return best;
}
