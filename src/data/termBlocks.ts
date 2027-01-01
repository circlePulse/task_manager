// The blocks on My week's line and their focus hours, in the store (rules: src/lib/termBlocks.ts).
import { getFocus, saveFocus, store, useStore } from './app';
import type { FocusTemplate } from './types';
import type { Store } from './store';
import { ALL_KEY, blockHours, blockOn, oldTermHours, refit, rowOf, termBlocks, type TermBlock } from '../lib/termBlocks';
import { sameWeek } from '../lib/focus';

type Ranges = FocusTemplate['ranges'];

export const getBlocks = (s: Store = store): TermBlock[] =>
  termBlocks(s.all('terms'), [...s.all('spaces')].sort((a, b) => a.order - b.order).map((x) => x.id));
export const useTermBlocks = () => useStore(getBlocks);

const shortName = (id: string) => { const s = store.get('spaces', id); return s ? s.short?.trim() || s.name.split(/[\s,]+/)[0] : 'Term'; };
/** "UCI + Seminary", or "Break" where no term runs. Without any terms: "Your week". */
export const blockName = (b: TermBlock) => (b.key === ALL_KEY ? 'Your week' : b.spaces.length ? b.spaces.map(shortName).join(' + ') : 'Break');

export const hoursOfBlock = (b: TermBlock, s: Store = store): Ranges => blockHours(b, getFocus(s), s.all('overrides'), s.all('terms'));
/** The hours a date would have without custom days. */
export const blockHoursOn = (date: string): Ranges => hoursOfBlock(blockOn(date, getBlocks()));

// One id per block, so two devices painting the same one don't make two.
const write = (b: TermBlock, ranges: Ranges) =>
  store.write('overrides', `block-${b.key}`, { label: blockName(b), from: b.from, to: b.to, ranges, block: b.key, deletedAt: undefined });

/** An older version kept focus hours by term. They become their blocks' own, so each can change alone. */
function adoptTermHours(blocks: TermBlock[]) {
  const overrides = store.all('overrides'), old = oldTermHours(overrides, store.all('terms'));
  if (!old.length) return;
  for (const b of blocks) {
    if (rowOf(b, overrides)) continue;
    const r = hoursOfBlock(b);
    if (!sameWeek(r, getFocus())) write(b, r);
  }
  for (const o of old) store.remove('overrides', o.id);
}

/** Paint a block. Only this block changes; the others keep the hours they show. */
export function saveBlockHours(b: TermBlock, ranges: Ranges) {
  if (b.key === ALL_KEY) { saveFocus(ranges); return; }
  adoptTermHours(getBlocks());
  write(b, ranges);
}

/** Change terms with `change`, and bring the blocks' focus hours along. */
export function withBlocks<T>(change: () => T): T {
  const before = getBlocks();
  const out = change();
  const { move, copy, drop } = refit(before, getBlocks(), store.all('overrides'));
  for (const { row, to } of move) store.write('overrides', row.id, { from: to.from, to: to.to });
  for (const { row, to } of copy) write(to, row.ranges);
  for (const row of drop) store.remove('overrides', row.id);
  return out;
}
