import { describe, expect, it } from 'vitest';
import { cellsToRanges, downtimeLines, exactLines, rangesToCells, weeklyMinutes, freeFocusMinutes } from '../lib/focus';
import sample from '../dev/sample-data.json';
import type { FocusTemplate } from '../data/types';

const tpl = sample.focusTemplate.ranges as unknown as FocusTemplate['ranges'];

describe('focus hours text', () => {
  it('groups identical days, like the editor mockup', () => {
    expect(exactLines(tpl, 1)).toEqual([
      { label: 'Mon, Wed', text: '3:00 PM–5:30 PM, 7:30 PM–9:30 PM' },
      { label: 'Tue, Thu', text: '4:00 PM–6:00 PM, 8:00 PM–9:30 PM' },
      { label: 'Fri', text: '2:00 PM–4:30 PM, 7:30 PM–9:00 PM' },
      { label: 'Sat', text: '11:30 AM–1:30 PM' },
      { label: 'Sun', text: '7:00 PM–9:00 PM' },
    ]);
    expect(downtimeLines(tpl, 1)[0]).toEqual({ label: 'Mon, Wed', text: '3:00 PM–9:30 PM' });
    expect(weeklyMinutes(tpl) / 60).toBe(24);
  });
  it('cells round-trip', () => {
    expect(cellsToRanges(rangesToCells(tpl[1]))).toEqual(tpl[1]);
  });
});

describe('date overrides', () => {
  const base = { updatedAt: '', ranges: { 0: [], 1: [], 2: [], 3: [], 4: [], 5: [{ start: '09:00', end: '12:00' }], 6: [] } };
  const finals = { ...base, id: 'f', label: 'Finals', from: '2027-03-15', to: '2027-03-19' };
  const day = { ...base, id: 'd', label: 'Trip', from: '2027-03-19', to: '2027-03-19', ranges: { ...base.ranges, 5: [] } };
  it('uses the weekly hours outside any override', async () => {
    const { focusOn } = await import('../lib/focus');
    expect(focusOn('2027-01-15', tpl, [finals])).toEqual(tpl[5]);
  });
  it('an override replaces the weekly hours on its dates, the most specific wins', async () => {
    const { focusOn, overrideOn } = await import('../lib/focus');
    expect(focusOn('2027-03-19', tpl, [finals])).toEqual([{ start: '09:00', end: '12:00' }]);
    expect(overrideOn('2027-03-19', [finals, day])?.id).toBe('d');
    expect(focusOn('2027-03-19', tpl, [finals, day])).toEqual([]);
    expect(focusOn('2027-03-20', tpl, [finals, day])).toEqual(tpl[6]);
  });
});

describe('free focus time', () => {
  it('counts focus minutes not taken, from now on', () => {
    const ranges = [{ start: '14:00', end: '16:30' }, { start: '19:30', end: '21:00' }];
    const busy: [number, number][] = [[14 * 60, 15 * 60 + 30], [19 * 60 + 30, 20 * 60 + 30], [20 * 60 + 15, 21 * 60]];
    expect(freeFocusMinutes(ranges, busy)).toBe(60);
    expect(freeFocusMinutes(ranges, busy, 16 * 60)).toBe(30);
    expect(freeFocusMinutes(ranges, [], 22 * 60)).toBe(0);
  });
});
