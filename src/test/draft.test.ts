import { describe, expect, it } from 'vitest';
import { clampRange, dragRange, nextKind, parseDraft, placeCard, shiftRange, stretchRange, timeKey, timesFromText } from '../lib/draft';
import { minutesOf } from '../lib/dates';
import fixtures from '../../spec/fixtures/draft-times.json';

const ctx = { today: '2027-01-13', courses: [], spaces: [], defaultBlockMinutes: 60 };
const p = (t: string) => parseDraft(t, ctx);

describe('calendar draft', () => {
  it('a time with no day is on the draft\'s day, not today', () => {
    expect(p('call 2pm')).toMatchObject({ title: 'Call', block: { start: '2027-01-13T14:00' } });
    expect(p('call 2pm')?.doDate).toBeUndefined();
    expect(p('call 2pm')?.assumedToday).toBeUndefined();
  });
  it('Tab goes Task → Event → Routine → Task, and back with Shift', () => {
    expect([nextKind('task'), nextKind('event'), nextKind('routine')]).toEqual(['event', 'routine', 'task']);
    expect(nextKind('task', true)).toBe('routine');
  });
  it('a range is at least 15 minutes and stays on the day, keeping its length', () => {
    expect(clampRange(600, 605)).toEqual({ s: 600, e: 615 });
    expect(clampRange(1400, 1460)).toEqual({ s: 1379, e: 1439 });
    expect(clampRange(-30, 30)).toEqual({ s: 0, e: 60 });
  });
  it('dragging down starts at the quarter hour pressed, however low in it the press was', () => {
    for (const from of [435, 436, 442, 443, 449.9]) expect(dragRange(from, 524)).toEqual({ s: 435, e: 525 });
    expect(dragRange(449, 450)).toEqual({ s: 435, e: 450 });
    expect(dragRange(436, 440)).toEqual({ s: 435, e: 450 });
  });
  it('dragging up keeps the quarter pressed and starts at the one under the pointer', () => {
    for (const from of [510, 524.9]) expect(dragRange(from, 449)).toEqual({ s: 435, e: 525 });
    expect(dragRange(524, 512)).toEqual({ s: 510, e: 525 });
  });
  it('a drag stays inside the hours shown', () => {
    expect(dragRange(1300, 1500, 480, 1320)).toEqual({ s: 1290, e: 1320 });
    expect(dragRange(500, 400, 480, 1320)).toEqual({ s: 480, e: 510 });
    expect(dragRange(1320, 1330, 480, 1320)).toEqual({ s: 1305, e: 1320 });
  });
  it('arrows move it by 15 minutes; shift-arrows change its length, never under 15', () => {
    expect(shiftRange(600, 660, 15)).toEqual({ s: 615, e: 675 });
    expect(shiftRange(0, 60, -15)).toEqual({ s: 0, e: 60 });
    expect(stretchRange(600, 615, -15)).toEqual({ s: 600, e: 615 });
    expect(stretchRange(600, 660, 15)).toEqual({ s: 600, e: 675 });
  });
  it('times in the text move the draft; a length alone changes its length; days do nothing', () => {
    const cur = { s: 9 * 60, e: 10 * 60 };
    expect(timesFromText(p('call 2-3pm'), cur)).toEqual({ s: 14 * 60, e: 15 * 60 });
    expect(timesFromText(p('call 2pm'), cur)).toEqual({ s: 14 * 60, e: 15 * 60 });
    expect(timesFromText(p('call for 90m'), cur)).toEqual({ s: 9 * 60, e: 10 * 60 + 30 });
    expect(timesFromText(p('call fri'), cur)).toBeUndefined();
    expect(timesFromText(p('dentist'), cur)).toBeUndefined();
    expect(timesFromText(null, cur)).toBeUndefined();
  });
  it('a lone time drops out of the title', () => {
    expect(p('call 2pm')?.title).toBe('Call');
    expect(p('dentist')?.title).toBe('Dentist');
  });
  it('the time words are tracked, so editing the title elsewhere leaves a moved draft alone', () => {
    expect(timeKey(p('call 2pm'))).toBe(timeKey(p('call mom 2pm')));
    expect(timeKey(p('call 2pm'))).not.toBe(timeKey(p('call 3pm')));
  });
  it('the card goes to the right with room, else the left, else over; kept inside the bounds', () => {
    const bounds = { left: 0, top: 0, right: 1000, bottom: 800 };
    expect(placeCard({ left: 100, top: 200, right: 300, bottom: 300 }, { w: 280, h: 200 }, bounds)).toMatchObject({ side: 'right', left: 308, top: 190 });
    expect(placeCard({ left: 600, top: 200, right: 900, bottom: 300 }, { w: 280, h: 200 }, bounds)).toMatchObject({ side: 'left', left: 312 });
    expect(placeCard({ left: 10, top: 200, right: 990, bottom: 300 }, { w: 280, h: 200 }, bounds).side).toBe('over');
    // Near the bottom it opens upward.
    expect(placeCard({ left: 100, top: 760, right: 300, bottom: 790 }, { w: 280, h: 200 }, bounds).top).toBe(592);
  });
});

describe('spec/fixtures/draft-times.json', () => {
  for (const c of fixtures.cases as { text: string; start: string; end?: string }[]) {
    it(c.text, () => {
      const got = timesFromText(p(c.text), { s: 9 * 60, e: 10 * 60 });
      expect(got?.s).toBe(minutesOf(`2027-01-13T${c.start}`));
      if (c.end) expect(got?.e).toBe(minutesOf(`2027-01-13T${c.end}`));
    });
  }
});
