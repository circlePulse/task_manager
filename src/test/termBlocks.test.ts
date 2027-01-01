// My week's blocks (lib/termBlocks.ts, shared cases in spec/fixtures/term-blocks.json) and their focus hours in the store.
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { EMPTY_FOCUS, type FocusOverride, type FocusTemplate, type Term } from '../data/types';
import { focusOnDate, saveFocus, store } from '../data/app';
import { blockName, getBlocks, hoursOfBlock, saveBlockHours } from '../data/termBlocks';
import { createTerm, deleteTerm, editTerm } from '../data/terms';
import { blockOn, customDays, termBlocks } from '../lib/termBlocks';
import { overrideOn } from '../lib/focus';
import { dueReminders, withDefaults } from '../lib/reminders';

type Row = [string, string, string, string, [string, string][]?];
const fx = JSON.parse(readFileSync('spec/fixtures/term-blocks.json', 'utf8')) as {
  cases: { name: string; terms: Row[]; blocks: string[][] }[]; hours: { overrides: FocusOverride[]; on: [string, string | null][] };
};
const toTerm = ([id, spaceId, start, end, breaks]: Row): Term => ({ id, spaceId, name: id, start, end, updatedAt: '', ...(breaks ? { breaks: breaks.map(([from, to]) => ({ from, to })) } : {}) });

describe('blocks (shared cases)', () => {
  for (const c of fx.cases) it(c.name, () => {
    const blocks = termBlocks(c.terms.map(toTerm), ['uci', 'sem']);
    expect(blocks.map((b) => [b.key, b.spaces.join('+'), b.from, b.to])).toEqual(c.blocks);
    // No gaps, no overlaps.
    blocks.slice(1).forEach((b, i) => expect(new Date(b.from).getTime() - new Date(blocks[i].to).getTime()).toBe(864e5));
  });
  it('custom days win over a block, even one that starts later; the reminders agree', () => {
    // Each has an hour of its own, so the reminder that comes says whose hours the day has.
    const all = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, 0]));
    const overrides = fx.hours.overrides.map((o, i) => ({ ...o, ranges: Object.fromEntries(Object.keys(all).map((d) => [d, [{ start: `1${i}:00`, end: `1${i}:30` }]])) }));
    const reminded = (date: string) => {
      const r = dueReminders({ tasks: [], blocks: [], overrides, pomodoro: { work: 25, short: 5, long: 15 }, prefs: withDefaults({}) } as never, date, 540, 0, 600).find((x) => x.kind === 'focus');
      return r ? fx.hours.overrides[+r.key.slice(-4, -3)].id : null;
    };
    for (const [date, id] of fx.hours.on) {
      expect([date, overrideOn(date, fx.hours.overrides)?.id ?? null]).toEqual([date, id]);
      expect([date, reminded(date)]).toEqual([date, id]);
    }
  });
});

describe('focus hours by block', () => {
  const week = (start: string, end: string): FocusTemplate['ranges'] => ({ ...EMPTY_FOCUS, 1: [{ start, end }] });
  const usual = week('09:00', '12:00'), other = week('14:00', '16:00');
  const at = (d: string) => blockOn(d, getBlocks());
  const on = (d: string) => focusOnDate(d).map((r) => `${r.start}-${r.end}`).join();
  beforeEach(() => {
    for (const k of ['terms', 'overrides', 'spaces', 'courses', 'events'] as const) for (const x of store.all(k)) store.remove(k, x.id);
    store.write('spaces', 'uci', { name: 'UCI', order: 0, color: '#000000', deletedAt: undefined }); store.write('spaces', 'sem', { name: 'Seminary', order: 1, color: '#000000', deletedAt: undefined });
    for (const t of fx.cases[0].terms.map(toTerm)) { const { id, ...rest } = t; store.write('terms', id, { breaks: undefined, ...rest, deletedAt: undefined }); }
    saveFocus(usual);
  });

  it('each block follows the weekly hours until painted, and painting one changes no other', () => {
    expect(getBlocks().map(blockName)).toEqual(['Break', 'UCI + Seminary', 'UCI', 'UCI + Seminary', 'Seminary', 'UCI + Seminary', 'UCI', 'Break']);
    saveBlockHours(at('2027-01-11'), other);
    expect([on('2027-01-11'), on('2027-03-01'), on('2027-04-05'), on('2026-12-28')]).toEqual(['14:00-16:00', '09:00-12:00', '09:00-12:00', '09:00-12:00']);
    saveBlockHours(at('2027-01-11'), usual);
    expect(store.all('overrides').filter((o) => !o.deletedAt)).toHaveLength(1);
  });
  it('a new block like one that was never painted shows the weekly hours, as that one does', () => {
    saveBlockHours(at('2027-01-11'), { ...EMPTY_FOCUS, 1: [{ start: '08:00', end: '10:00', spaceId: 'uci', note: 'Review reading' }] });
    createTerm('uci', 'Fall', '2027-09-23', '2027-12-10', []); createTerm('sem', 'S3', '2027-09-23', '2027-12-10', []);
    expect(hoursOfBlock(at('2027-10-04'))[1]).toEqual(usual[1]); // the last UCI + Seminary before it is April's, not painted
  });
  it('a new block starts as a copy of the last one with the same spaces, then goes its own way', () => {
    const spring = { ...EMPTY_FOCUS, 1: [{ start: '08:00', end: '10:00', spaceId: 'uci', note: 'Review reading' }] };
    saveBlockHours(at('2027-04-05'), spring);
    createTerm('uci', 'Fall', '2027-09-23', '2027-12-10', []); createTerm('sem', 'S3', '2027-09-23', '2027-12-10', []);
    expect(hoursOfBlock(at('2027-10-04'))[1]).toEqual(spring[1]);
    saveBlockHours(at('2027-04-05'), other);
    expect(hoursOfBlock(at('2027-10-04'))[1]).toEqual(spring[1]);
    expect(on('2027-05-17')).toBe('09:00-12:00'); // and blocks that were already there are left alone
  });
  it("hours move with a term's dates and breaks, and stay when a block is cut in two", () => {
    saveBlockHours(at('2027-01-11'), other);
    editTerm('s2', { breaks: [{ from: '2027-03-01', to: '2027-03-14' }] });
    expect(customDays(store.all('overrides'), store.all('terms'))).toEqual([]);
    expect(store.all('overrides').filter((o) => !o.deletedAt).map((o) => [o.from, o.to])).toEqual([['2027-01-04', '2027-02-28']]);
    editTerm('s2', { breaks: undefined });
    expect([on('2027-01-11'), on('2027-03-15')]).toEqual(['14:00-16:00', '14:00-16:00']);
    // A new break: the part after it starts as a copy.
    editTerm('s2', { breaks: [{ from: '2027-02-01', to: '2027-02-14' }] });
    expect([on('2027-01-11'), on('2027-02-08'), on('2027-02-15')]).toEqual(['14:00-16:00', '09:00-12:00', '14:00-16:00']);
  });
  it('deleting a term: what its block had goes to the one in its place only if the spaces are the same', () => {
    saveBlockHours(at('2027-01-11'), other);
    deleteTerm('s2');
    expect(blockName(at('2027-01-11'))).toBe('UCI');
    expect(on('2027-01-11')).toBe('09:00-12:00');
    expect(store.all('overrides').filter((o) => !o.deletedAt)).toEqual([]);
  });
  it("hours an older version made for a term become its blocks' own the first time one is painted", () => {
    store.write('overrides', 'old', { label: 'w', from: '2027-01-04', to: '2027-03-19', ranges: other, deletedAt: undefined });
    expect([on('2027-01-11'), on('2027-03-01')]).toEqual(['14:00-16:00', '14:00-16:00']);
    saveBlockHours(at('2027-01-11'), week('20:00', '21:00'));
    expect([on('2027-01-11'), on('2027-03-01'), on('2027-04-05')]).toEqual(['20:00-21:00', '14:00-16:00', '09:00-12:00']);
    expect(store.get('overrides', 'old')).toBeUndefined();
  });
  it('without terms, painting changes the weekly hours', () => {
    for (const x of store.all('terms')) store.remove('terms', x.id);
    saveBlockHours(at('2027-01-11'), other);
    expect([on('2027-01-11'), store.all('overrides').length]).toEqual(['14:00-16:00', 0]);
  });
});
