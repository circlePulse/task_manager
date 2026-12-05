import { describe, expect, it } from 'vitest';
import { placeDueLabel } from '../lib/duePlace';

const base = { lineY: 100, width: 400, full: 130, short: 80 };
describe('due label placement', () => {
  it('sits above the line at the left when nothing is in the way', () => {
    expect(placeDueLabel({ ...base, avoid: [] })).toEqual({ x: 6, y: 82, short: false });
  });
  it("slides right when a block's words are above the line at the left", () => {
    expect(placeDueLabel({ ...base, avoid: [{ x: 14, y: 70, w: 100, h: 32 }] })).toEqual({ x: 264, y: 82, short: false });
  });
  it('goes below when the now line is just above', () => {
    expect(placeDueLabel({ ...base, avoid: [{ x: 0, y: 86, w: 400, h: 12 }] })).toEqual({ x: 6, y: 103, short: false });
  });
  it('shortens when nothing is clear for the full label', () => {
    const avoid = [{ x: 0, y: 70, w: 300, h: 30 }, { x: 0, y: 101, w: 300, h: 30 }];
    expect(placeDueLabel({ ...base, avoid })).toEqual({ x: 314, y: 82, short: true });
  });
});
