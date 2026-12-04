import { describe, expect, it } from 'vitest';
import { overridePresets } from '../ui/RoutineView';

const get = (today: string, weekStart: 0 | 1 = 1) => Object.fromEntries(overridePresets(today, weekStart).map((p) => [p.label, [p.from, p.to]]));

describe('ready-made dates for date-specific hours', () => {
  it('on a Friday, weeks starting Monday', () => {
    expect(get('2027-01-15')).toEqual({
      Today: ['2027-01-15', '2027-01-15'],
      Tomorrow: ['2027-01-16', '2027-01-16'],
      'This week': ['2027-01-15', '2027-01-17'],
      'Next week': ['2027-01-18', '2027-01-24'],
      'This weekend': ['2027-01-16', '2027-01-17'],
    });
  });
  it('weeks starting Sunday', () => {
    expect(get('2027-01-15', 0)['Next week']).toEqual(['2027-01-17', '2027-01-23']);
  });
  it('on Saturday and Sunday, this weekend is the current one', () => {
    expect(get('2027-01-16')['This weekend']).toEqual(['2027-01-16', '2027-01-17']);
    expect(get('2027-01-17')['This weekend']).toEqual(['2027-01-17', '2027-01-17']);
  });
});
