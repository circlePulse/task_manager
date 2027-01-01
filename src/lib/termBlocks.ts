// My week's line of blocks (spec/SCHEDULE.md §7): one per mix of terms running ("UCI", then "UCI +
// Seminary", then "Break"), each with focus hours of its own. Pure: no store, no clock.
import type { FocusOverride, FocusTemplate, Term } from '../data/types';
import { addDays, daysBetween } from './dates';
import { overrideOn } from './focus';
import { isHoursOf } from './termWeek';
import { rangesFor } from './terms';

export interface TermBlock {
  /** From the ids of its terms, so it stays the same block when their dates change. */
  key: string;
  /** The spaces with a term running, in their order; none in a break. */
  spaces: string[];
  terms: string[];
  /** Inclusive. An open end has no term before or after it: a year before, two after. */
  from: string;
  to: string;
  open?: 'start' | 'end' | 'both';
  /** Its first day before shorter stretches were folded into it. */
  core: string;
}

/** Shorter than this, a stretch joins the block beside it: a weekend between terms isn't a break. */
export const SHORTEST_BLOCK = 5;
/** The only block when there are no terms: the weekly hours themselves. */
export const ALL_KEY = 'all';

interface Piece { terms: Term[]; from: string; to: string; core: string; open?: 'start' | 'end' }
const has = (p: Piece, q: Piece) => q.terms.every((t) => p.terms.includes(t));

/** Every block, in order, from before the first term to after the last. */
export function termBlocks(all: Term[], spaceOrder: string[]): TermBlock[] {
  const runs = all.filter((t) => !t.deletedAt && t.start && t.end && t.start <= t.end).flatMap((t) => rangesFor([t]).map((r) => ({ t, ...r })));
  if (!runs.length) return [{ key: ALL_KEY, spaces: [], terms: [], from: '2000-01-01', to: '2099-12-31', open: 'both', core: '2000-01-01' }];
  const cuts = [...new Set(runs.flatMap((r) => [r.from, addDays(r.to, 1)]))].sort();
  const first = cuts[0], after = cuts[cuts.length - 1];
  const pieces: Piece[] = [
    { terms: [], from: addDays(first, -365), to: addDays(first, -1), core: addDays(first, -365), open: 'start' },
    ...cuts.slice(0, -1).map((from, i) => {
      const to = addDays(cuts[i + 1], -1);
      return { terms: runs.filter((r) => r.from <= from && r.to >= to).map((r) => r.t), from, to, core: from };
    }),
    { terms: [], from: after, to: addDays(after, 730), core: after, open: 'end' },
  ];
  // Short ones join a neighbour: the next if everything running here runs there too, else the one before.
  const out: Piece[] = [];
  let early: string | undefined;
  pieces.forEach((p, i) => {
    const next = pieces[i + 1], last = out[out.length - 1];
    if (!p.open && daysBetween(p.from, p.to) + 1 < SHORTEST_BLOCK) {
      if (has(next, p) && !next.open) early ??= p.from; else { last.to = p.to; early = undefined; }
      return;
    }
    const from = early ?? p.from;
    early = undefined;
    if (last && !last.open && !p.open && has(last, p) && has(p, last)) last.to = p.to;
    else out.push({ ...p, from });
  });
  const seen = new Map<string, number>();
  let before = 'start';
  return out.map((p) => {
    const ids = p.terms.map((t) => t.id).sort();
    const base = ids.length ? ids.join('_') : `after_${before}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    const key = n > 1 ? `${base}_${n}` : base;
    before = key;
    const on = new Set(p.terms.map((t) => t.spaceId));
    const spaces = [...spaceOrder.filter((s) => on.has(s)), ...[...on].filter((s) => !spaceOrder.includes(s))];
    return { key, spaces, terms: p.terms.map((t) => t.id), from: p.from, to: p.to, core: p.core, ...(p.open ? { open: p.open } : {}) };
  });
}

/** The block a date is in (the nearest, past either end). */
export const blockOn = (date: string, blocks: TermBlock[]): TermBlock =>
  blocks.find((b) => date <= b.to) ?? blocks[blocks.length - 1];

/** A block's own hours, once it's been painted or started as a copy. */
export const rowOf = (b: TermBlock, overrides: FocusOverride[]): FocusOverride | undefined =>
  overrides.find((o) => !o.deletedAt && o.block === b.key);

/** Focus hours an older version made for one term. */
export const oldTermHours = (overrides: FocusOverride[], terms: Term[]): FocusOverride[] =>
  overrides.filter((o) => !o.deletedAt && !o.block && terms.some((t) => !t.deletedAt && isHoursOf(o, t)));

/** Custom days: dates with hours of their own inside the blocks (Ramadan, finals, a one-off day). */
export const customDays = (overrides: FocusOverride[], terms: Term[]): FocusOverride[] => {
  const old = new Set(oldTermHours(overrides, terms).map((o) => o.id));
  return overrides.filter((o) => !o.deletedAt && !o.block && !old.has(o.id)).sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to));
};

/** A block's focus hours, custom days aside: its own, else its term's from an older version, else the weekly ones. */
export const blockHours = (b: TermBlock, weekly: FocusTemplate['ranges'], overrides: FocusOverride[], terms: Term[]): FocusTemplate['ranges'] =>
  (rowOf(b, overrides) ?? overrideOn(b.core, oldTermHours(overrides, terms)))?.ranges ?? weekly;

/**
 * What a change to the terms does to the blocks' hours. A block keeps its own and they move to its
 * new dates. A block that wasn't there before starts as a copy: of the block it replaces (the same
 * spaces, overlapping dates), else of the last one before it with the same spaces.
 */
export function refit(before: TermBlock[], blocks: TermBlock[], overrides: FocusOverride[]): { move: { row: FocusOverride; to: TermBlock }[]; copy: { row: FocusOverride; to: TermBlock }[]; drop: FocusOverride[] } {
  const rows = overrides.filter((o) => !o.deletedAt && o.block);
  const same = (a: TermBlock, b: TermBlock) => a.spaces.join() === b.spaces.join();
  const had = new Map(before.map((b) => [b.key, b]));
  const own = new Map<string, FocusOverride>();
  for (const b of blocks) { const r = rows.find((o) => o.block === b.key); if (r) own.set(b.key, r); }
  const move = blocks.flatMap((to) => { const row = own.get(to.key); return row && (row.from !== to.from || row.to !== to.to) ? [{ row, to }] : []; });
  const drop = rows.filter((r) => !blocks.some((b) => b.key === r.block));
  const overlap = (r: FocusOverride, b: TermBlock) => daysBetween(r.from > b.from ? r.from : b.from, r.to < b.to ? r.to : b.to) + 1;
  const copy: { row: FocusOverride; to: TermBlock }[] = [];
  blocks.forEach((b, i) => {
    if (own.has(b.key) || had.has(b.key)) return;
    const replaced = drop.filter((r) => { const was = had.get(r.block!); return was && same(was, b) && overlap(r, b) > 0; }).sort((x, y) => overlap(y, b) - overlap(x, b))[0];
    const earlier = [...blocks.slice(0, i)].reverse().find((x) => same(x, b));
    const row = replaced ?? (earlier && own.get(earlier.key));
    if (row) { copy.push({ row, to: b }); own.set(b.key, row); }
  });
  return { move, copy, drop };
}
