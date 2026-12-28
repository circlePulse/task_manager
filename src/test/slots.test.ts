import 'fake-indexeddb/auto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import cases from '../../spec/fixtures/shares.json';
import { blockLength, spanLeft, spanOpenDays, store } from '../data/app';
import { toMinutes } from '../lib/dates';
import { dayShare, freeSlot, workLeft } from '../lib/slots';
import { daysWithRoom } from '../ui/spanBlocks';

const range = ([a, b]: string[]): [number, number] => [toMinutes(a), toMinutes(b)];

// Shared cases: spec/fixtures/shares.json (spec/RULES.md §13).
describe("a multi-day task's share of a day", () => {
  for (const c of cases.shares) it(c.name, () => expect(dayShare(workLeft(c.estimate, c, c.planned), c.openDays, c.day)).toBe(c.share));
});
describe('finding a free time', () => {
  for (const c of cases.slots) it(c.name, () => {
    const at = freeSlot({ len: c.len, busy: c.busy.map(range), focus: c.focus?.map(([start, end]) => ({ start, end })), from: toMinutes(c.from), to: toMinutes(c.to), want: c.want ? toMinutes(c.want) : undefined });
    expect(at).toBe(c.at === null ? undefined : toMinutes(c.at));
  });
});

describe('from the records', () => {
  beforeAll(async () => {
    vi.useFakeTimers({ now: new Date('2027-01-13T11:20:00'), toFake: ['Date'] });
    await store.init();
    store.write('tasks', 'paper', { title: 'Paper', status: 'open', createdAt: 'x', order: 0, estimate: 600, doDate: '2027-01-11', doEnd: '2027-01-16' });
    store.write('blocks', 'b1', { taskId: 'paper', start: '2027-01-11T13:00', end: '2027-01-11T15:00', doneAt: '2027-01-11T15:00' });
  });
  afterAll(() => vi.useRealTimers());
  it('counts the days still open, today on', () => {
    expect(spanOpenDays(store.get('tasks', 'paper')!)).toEqual(['2027-01-13', '2027-01-14', '2027-01-15', '2027-01-16']);
    expect(blockLength('paper', '2027-01-14')).toBe(120);
  });
  it('a placed day leaves the rest their share; a missed block counts as nothing done', () => {
    store.write('blocks', 'b2', { taskId: 'paper', start: '2027-01-14T16:00', end: '2027-01-14T18:00' });
    store.write('blocks', 'b0', { taskId: 'paper', start: '2027-01-12T16:00', end: '2027-01-12T18:00' });
    const t = store.get('tasks', 'paper')!;
    expect([spanLeft(t), spanOpenDays(t).length, blockLength('paper', '2027-01-15')]).toEqual([360, 3, 120]);
  });
  it('a day with no room left is not offered', () => {
    const t = store.get('tasks', 'paper')!;
    expect(daysWithRoom(t)).toEqual(['2027-01-13', '2027-01-15', '2027-01-16']);
    store.write('events', 'all', { title: 'Trip', kind: 'custom', spaceId: 's', start: '2027-01-15T00:00', end: '2027-01-15T23:59' });
    vi.setSystemTime(new Date('2027-01-13T22:30:00')); // too late for 2 hours today
    expect([spanOpenDays(t).length, daysWithRoom(t)]).toEqual([3, ['2027-01-16']]);
    store.remove('events', 'all'); vi.setSystemTime(new Date('2027-01-13T11:20:00'));
  });
  it('without an estimate, the default length', () => {
    store.write('tasks', 'trip', { title: 'Trip', status: 'open', createdAt: 'x', order: 1, doDate: '2027-01-13', doEnd: '2027-01-15' });
    expect(blockLength('trip', '2027-01-13')).toBe(60);
  });
});
