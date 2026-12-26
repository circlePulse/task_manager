import { describe, expect, test } from 'vitest';
import { dayBlocksDone, gaps, settlePlan, trackedIn, workedOn } from '../lib/blocks';

const blk = (id: string, start: string, end: string, doneAt?: string) => ({ id, taskId: 't', start, end, doneAt });

describe('time blocks as sessions', () => {
  test('time tracked inside a block, a running entry counting up to now', () => {
    const b = { start: '2026-12-04T13:00', end: '2026-12-04T14:00' };
    expect(trackedIn(b, [{ start: '2026-12-04T12:50:00', end: '2026-12-04T13:30:00' }], '2026-12-04T15:00:00')).toBe(30 * 60000);
    expect(trackedIn(b, [{ start: '2026-12-04T13:40:00' }], '2026-12-04T13:50:00')).toBe(10 * 60000);
  });
  test('the parts of a window no entry covers', () => {
    const t = (hm: string) => new Date(`2026-12-04T${hm}`).getTime();
    expect(gaps(t('12:00'), t('13:00'), [{ start: '2026-12-04T12:15:00', end: '2026-12-04T12:30:00' }], '2026-12-04T15:00:00'))
      .toEqual([[t('12:00'), t('12:15')], [t('12:30'), t('13:00')]]);
    expect(gaps(t('12:00'), t('13:00'), [{ start: '2026-12-04T11:00:00', end: '2026-12-04T14:00:00' }], '2026-12-04T15:00:00')).toEqual([]);
  });
  test('a day is done when all of its blocks are', () => {
    const blocks = [blk('a', '2026-12-04T09:00', '2026-12-04T10:00', '2026-12-04T10:00'), blk('b', '2026-12-04T11:00', '2026-12-04T12:00')];
    expect(dayBlocksDone(blocks, 't', '2026-12-04')).toBe(false);
    blocks[1].doneAt = '2026-12-04T12:00';
    expect(dayBlocksDone(blocks, 't', '2026-12-04')).toBe(true);
    expect(dayBlocksDone(blocks, 't', '2026-12-05')).toBe(false);
  });
  test('finishing early ticks blocks under way and drops the rest', () => {
    const blocks = [
      blk('past', '2026-12-04T09:00', '2026-12-04T10:00'), blk('now', '2026-12-04T14:30', '2026-12-04T15:30'),
      blk('later', '2026-12-04T17:00', '2026-12-04T18:00'), blk('tomorrow', '2026-12-05T09:00', '2026-12-05T10:00'),
    ];
    expect(settlePlan(blocks, 't', { day: '2026-12-04' }, '2026-12-04T15:00')).toEqual({ tick: ['past', 'now'], remove: ['later'] });
    expect(settlePlan(blocks, 't', 'task', '2026-12-04T15:00')).toEqual({ tick: ['past', 'now'], remove: ['later', 'tomorrow'] });
  });
  test('finishing the task also ticks blocks from earlier days left unticked', () => {
    const blocks = [blk('yesterday', '2026-12-03T09:00', '2026-12-03T10:00'), blk('now', '2026-12-04T14:30', '2026-12-04T15:30')];
    expect(settlePlan(blocks, 't', 'task', '2026-12-04T15:00').tick).toEqual(['yesterday', 'now']);
    // Done for one day: that day's blocks only.
    expect(settlePlan(blocks, 't', { day: '2026-12-04' }, '2026-12-04T15:00').tick).toEqual(['now']);
  });
  test('time tracked on a day: its own or its family\'s, a running entry too, and one past midnight', () => {
    const e = [{ taskId: 't', start: '2026-12-03T23:30:00', end: '2026-12-04T00:20:00' }, { taskId: 'kid', start: '2026-12-05T14:00:00' }];
    expect(workedOn(e, ['t'], '2026-12-04', '2026-12-05T15:00')).toBe(true);
    expect(workedOn(e, ['t'], '2026-12-05', '2026-12-05T15:00')).toBe(false);
    expect(workedOn(e, ['t', 'kid'], '2026-12-05', '2026-12-05T15:00')).toBe(true);
  });
});
