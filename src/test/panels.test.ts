import { describe, expect, it } from 'vitest';
import { deadlines, planState, upNext } from '../lib/panels';

const T = (id: string, p: object) => ({ id, title: id, status: 'open', ...p });
const today = '2027-01-15';

describe('Deadlines panel', () => {
  const tasks = [
    T('late', { dueAt: '2027-01-13' }),
    T('a', { dueAt: '2027-01-18T23:59', doDate: '2027-01-16' }),
    T('b', { dueAt: '2027-01-18', doDate: '2027-01-19' }),
    T('far', { dueAt: '2027-02-10' }),
    T('done', { dueAt: '2027-01-16', status: 'done' }),
    T('other', { dueAt: '2027-01-16', spaceId: 'iok' }),
  ];
  it('groups the next two weeks by day, overdue first, leaving out done and far-off tasks', () => {
    expect(deadlines(tasks, today).map((g) => [g.day, g.tasks.map((t) => t.id)])).toEqual([
      ['overdue', ['late']], ['2027-01-16', ['other']], ['2027-01-18', ['b', 'a']],
    ]);
    expect(deadlines(tasks, today, 14, 'iok').map((g) => g.day)).toEqual(['2027-01-16']);
  });
  it('says whether each is planned in time', () => {
    expect([planState(tasks[1]), planState(tasks[2]), planState(tasks[0])]).toEqual(['planned', 'late', 'none']);
  });
});

describe('Up next panel', () => {
  it('lists what is left today, the current item first, with focus changes', () => {
    const occ = [{ event: { id: 'e1', title: 'ICS 33 lecture', kind: 'class' }, date: today, start: `${today}T10:00`, end: `${today}T10:50` },
      { event: { id: 'e2', title: 'Jumuah', kind: 'recurring' }, date: today, start: `${today}T12:30`, end: `${today}T13:30` }];
    const blocks = [{ id: 'b1', taskId: 't', start: `${today}T14:00`, end: `${today}T15:30` }, { id: 'b2', taskId: 'd', start: `${today}T19:30`, end: `${today}T20:30` }];
    const tasks = new Map([['t', T('t', {})], ['d', T('d', { status: 'done' })]]);
    const items = upNext(occ, blocks, tasks, [{ start: '14:00', end: '16:30' }], today, 15 * 60 + 10);
    expect(items.map((i) => [i.title, i.now ?? false])).toEqual([['t', true], ['Focus hours end', false]]);
  });
});
