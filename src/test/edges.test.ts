import { describe, expect, it } from 'vitest';
import cases from '../../spec/fixtures/shares.json';
import { toMinutes } from '../lib/dates';
import { dragEdge, dropStart, edgeStrips, groupShift, type EdgeBox } from '../lib/edges';

const box = (top: number, bottom: number, left = 0, right = 1): EdgeBox => ({ top, bottom, left, right });
const Q = 12; // a quarter hour's height

describe('where an item\'s edges can be caught', () => {
  it('reaches past the item, leaving most of the quarter hour next to it', () => {
    const [{ start, end }] = edgeStrips([box(100, 146)], Q);
    expect(end.to).toBeGreaterThan(148);
    expect(end.to).toBeLessThan(148 + Q / 2);
    expect(end.to - end.from).toBeGreaterThanOrEqual(12);
    expect(start.from).toBeLessThan(100);
    expect(start.to).toBeGreaterThan(104);
  });
  it('back to back, the first one\'s end wins just past the line, without overlapping the next one\'s start', () => {
    const [a, b] = edgeStrips([box(100, 146), box(148, 194)], Q);
    expect(a.end.to).toBe(150);
    expect(b.start.from).toBe(150);
    expect(b.start.to).toBeGreaterThan(155);
  });
  it('items side by side don\'t hold each other back', () => {
    const [a] = edgeStrips([box(100, 146, 0, 0.5), box(120, 194, 0.5, 1)], Q);
    expect(a).toEqual(edgeStrips([box(100, 146, 0, 0.5)], Q)[0]);
  });
  it('leaves the middle of the shortest item for moving it', () => {
    const [{ start, end }] = edgeStrips([box(100, 118)], Q);
    expect(end.from - start.to).toBeGreaterThanOrEqual(8);
  });
  it('a short item partly covered by the next is caught where it can be seen', () => {
    const [a, b] = edgeStrips([box(100, 118), box(108, 130)], 8);
    expect(a.end.to).toBeLessThanOrEqual(108);
    expect(a.end.from).toBeGreaterThan(a.start.to);
    expect(b.start.from).toBe(108);
    expect(edgeStrips([box(100, 118), box(120, 138)], 8)[1].start.to).toBeLessThan(130);
  });
});

describe('dragging an edge', () => {
  // Shared cases: spec/fixtures/shares.json (spec/RULES.md §13).
  for (const c of cases.edges) it(c.name, () => expect(dragEdge({ s: toMinutes(c.from), e: toMinutes(c.to) }, c.edge as 'start' | 'end', c.at)).toEqual({ s: toMinutes(c.start), e: toMinutes(c.end) }));
  it('snaps to quarter hours, at least 15 minutes long, within the day', () => {
    expect(dragEdge({ s: 600, e: 660 }, 'end', 703)).toEqual({ s: 600, e: 705 });
    expect(dragEdge({ s: 600, e: 660 }, 'end', 500)).toEqual({ s: 600, e: 615 });
    expect(dragEdge({ s: 1380, e: 1410 }, 'end', 1500)).toEqual({ s: 1380, e: 1439 });
    expect(dragEdge({ s: 600, e: 660 }, 'start', 640)).toEqual({ s: 645, e: 660 });
    expect(dragEdge({ s: 600, e: 660 }, 'start', -20)).toEqual({ s: 0, e: 660 });
  });
});

describe('dropping near midnight', () => {
  // Shared cases: spec/fixtures/shares.json (spec/RULES.md §13).
  for (const c of cases.drops) it(c.name, () => expect(dropStart(toMinutes(c.at), c.len)).toBe(toMinutes(c.start)));
  it('keeps the length: it starts at the last quarter hour it fits in', () => {
    expect(dropStart(600, 60)).toBe(600);
    expect(dropStart(1410, 120)).toBe(1320);
    expect(dropStart(1425, 15)).toBe(1425);
    expect(dropStart(1410, 50)).toBe(1380);
  });
  it('keeps odd minutes when they fit', () => {
    expect(dropStart(600, 55, 2)).toBe(602);
    expect(dropStart(1410, 60, 2)).toBe(1380);
  });
  it('a selection moves as one, and none of it runs past midnight or before it', () => {
    const items = [{ s: 660, e: 720 }, { s: 1140, e: 1200 }];
    expect(groupShift(items, 60)).toBe(60);
    expect(groupShift(items, 360)).toBe(240);
    expect(groupShift(items, -900)).toBe(-660);
  });
});
