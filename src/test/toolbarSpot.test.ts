import { describe, expect, it } from 'vitest';
import { BODY, GAP, toolbarSpot, WORDS, type Box, type Cover } from '../lib/toolbarSpot';

const box = (left: number, top: number, right: number, bottom: number): Box => ({ left, top, right, bottom });
const view = box(0, 0, 1000, 600), size = { width: 160, height: 34 };
const block = box(400, 300, 540, 340);
const words = (left: number, top: number, right: number, bottom: number): Cover => ({ ...box(left, top, right, bottom), weight: WORDS });
const body = (b: Box): Cover => ({ ...b, weight: BODY });

describe('where a block\'s hover toolbar goes', () => {
  it('above, level with its right edge, when nothing is in the way', () => {
    expect(toolbarSpot(block, size, view, [])).toEqual({ side: 'above', left: 380, top: 300 - GAP - 34, anchor: 'right' });
  });
  it('stays above over the plain part of a block', () => {
    expect(toolbarSpot(block, size, view, [body(box(400, 200, 540, 298)), words(407, 204, 500, 235)])?.side).toBe('above');
  });
  it('goes below when above would hide a title', () => {
    expect(toolbarSpot(block, size, view, [words(407, 270, 520, 285)])).toMatchObject({ side: 'below', top: 340 + GAP });
  });
  it('goes beside it, level with its top, between two titles', () => {
    const stack = [words(407, 270, 520, 285), words(407, 346, 520, 361)];
    expect(toolbarSpot(block, size, view, stack)).toMatchObject({ side: 'right', left: 540 + GAP, top: 300 });
    expect(toolbarSpot(block, size, view, [...stack, words(550, 300, 700, 330)])).toMatchObject({ side: 'left', left: 400 - GAP - 160 });
  });
  it('is never cut off at the sides', () => {
    expect(toolbarSpot(box(60, 300, 120, 330), size, view, [])!.left).toBeGreaterThanOrEqual(0);
    const right = toolbarSpot(box(950, 300, 1000, 330), size, view, [])!;
    expect(right.left + size.width).toBeLessThanOrEqual(1000);
  });
  it('keeps off the hour labels when there is room past them', () => {
    const s = toolbarSpot(box(60, 300, 120, 330), size, view, [words(20, 250, 54, 262), words(20, 294, 54, 306)])!;
    expect(s.left).toBeGreaterThanOrEqual(54);
  });
  it('goes below at the top of the view, and above at its foot', () => {
    expect(toolbarSpot(box(400, 10, 540, 50), size, view, [])?.side).toBe('below');
    expect(toolbarSpot(box(400, 550, 540, 596), size, view, [])?.side).toBe('above');
  });
  it('a block taller than the view has it beside, or inside when it is as wide too', () => {
    expect(toolbarSpot(box(400, -200, 540, 900), size, view, [])).toMatchObject({ side: 'right', top: 4 });
    expect(toolbarSpot(box(20, -200, 990, 900), size, view, [])).toMatchObject({ side: 'inside', top: 4 });
  });
  it('none for a block out of view', () => expect(toolbarSpot(box(400, -80, 540, -20), size, view, [])).toBeNull());
});
