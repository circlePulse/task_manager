import { describe, expect, it } from 'vitest';
import { cellsToRanges, downtimeLines, exactLines, rangesToCells, weeklyMinutes } from '../lib/focus';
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
