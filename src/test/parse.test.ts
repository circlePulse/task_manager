import { describe, expect, it } from 'vitest';
import { parseQuickAdd, type ParseCtx } from '../lib/parse';

// Fri Jan 15, 2027, like the mockups.
const ctx: ParseCtx = {
  today: '2027-01-15',
  defaultBlockMinutes: 60,
  spaces: [
    { id: 'uci', name: 'UCI' },
    { id: 'iok', name: 'Institute of Knowledge, Year 2' },
    { id: 'me', name: 'Personal' },
  ],
  courses: [
    { id: 'wr39b', alias: 'wr39b', spaceId: 'uci', name: 'Writing 39B' },
    { id: 'ics33', alias: 'ics33', spaceId: 'uci', name: 'ICS 33' },
  ],
};

describe('quick add', () => {
  it('acceptance: draft intro wr39b due mon', () => {
    expect(parseQuickAdd('draft intro wr39b due mon', ctx)).toEqual({
      title: 'Draft intro', courseId: 'wr39b', spaceId: 'uci', dueAt: '2027-01-18',
    });
  });
  it('due and do together', () => {
    const p = parseQuickAdd('read ch 3 wr39b due wed do sun', ctx);
    expect(p).toMatchObject({ title: 'Read ch 3', dueAt: '2027-01-20', doDate: '2027-01-17', courseId: 'wr39b' });
    expect(p.block).toBeUndefined();
  });
  it('due with month and time', () => {
    expect(parseQuickAdd('essay due jan 19', ctx).dueAt).toBe('2027-01-19');
    expect(parseQuickAdd('essay due fri 11:59pm', ctx).dueAt).toBe('2027-01-15T23:59');
    expect(parseQuickAdd('essay due 1/20 5 pm', ctx).dueAt).toBe('2027-01-20T17:00');
  });
  it('bare day + time makes a block', () => {
    const p = parseQuickAdd('call home fri 7:30pm', ctx);
    expect(p).toMatchObject({ title: 'Call home', doDate: '2027-01-15', block: { start: '2027-01-15T19:30', end: '2027-01-15T20:30' } });
  });
  it('do with time and length', () => {
    const p = parseQuickAdd('lab prep do tomorrow 9am for 30m', ctx);
    expect(p.block).toEqual({ start: '2027-01-16T09:00', end: '2027-01-16T09:30' });
  });
  it('space tags', () => {
    expect(parseQuickAdd('buy dates #personal', ctx).spaceId).toBe('me');
    expect(parseQuickAdd('review #iok', ctx).spaceId).toBe('iok');
  });
  it('keeps words that only look like dates in the title', () => {
    expect(parseQuickAdd('monday meeting notes', ctx)).toEqual({ title: 'Monday meeting notes' });
    expect(parseQuickAdd('do laundry', ctx).title).toBe('Do laundry');
  });
  it('month-day well in the past rolls to next year', () => {
    expect(parseQuickAdd('x due nov 3', ctx).dueAt).toBe('2027-11-03');
    expect(parseQuickAdd('x due dec 20', { ...ctx, today: '2027-01-15' }).dueAt).toBe('2027-12-20');
  });
  it('capitalizes past ʿ and ʾ, and keeps transliteration intact', () => {
    expect(parseQuickAdd('ʿaqīdah review due fri', ctx)).toEqual({ title: 'ʿAqīdah review', dueAt: '2027-01-15' });
    expect(parseQuickAdd('ʾijāza notes', ctx).title).toBe('ʾIjāza notes');
    expect(parseQuickAdd('ḥadīth: ṣaḥīḥ al-bukhārī ch 2', ctx).title).toBe('Ḥadīth: ṣaḥīḥ al-bukhārī ch 2');
    expect(parseQuickAdd('‘umar biography', ctx).title).toBe('‘Umar biography');
  });
});
