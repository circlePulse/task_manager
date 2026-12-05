import { describe, expect, test } from 'vitest';
import { parseWithMarks, spaceTag } from '../lib/parse';
import { applySuggestion, suggest } from '../lib/suggest';
import { readDay, readWhen } from '../lib/when';

const today = '2026-12-04'; // a Friday
const spaces = [{ id: 'u', name: 'UCI', color: '#6ea8fe' }, { id: 'i', name: 'Institute of Knowledge, Year 2' }, { id: 'p', name: 'Personal' }];
const courses = [
  { id: 'c1', alias: 'wr39', name: 'WR 39C', spaceId: 'u' },
  { id: 'c2', alias: 'wr', name: 'Writing 50', spaceId: 'u' },
  { id: 'c3', alias: 'fiqh', name: 'Fiqh: Ṭahārah', spaceId: 'i' },
];
const ctx = { today, courses, spaces, defaultBlockMinutes: 60 };

describe('marks: what each part of the text was read as', () => {
  const kinds = (text: string) => parseWithMarks(text, ctx).marks.map((m) => `${text.slice(m.from, m.to)}:${m.kind}`);
  test('keywords, values, class', () => {
    expect(kinds('Read chapter 3 do fri for 1h wr39')).toEqual(['do:key', 'fri:when', 'for:key', '1h:length', 'wr39:class']);
  });
  test('due with a time, repeats, a space', () => {
    expect(kinds('essay due tue 5pm every mon wed #personal')).toEqual(['due:key', 'tue:due', '5pm:due', 'every:key', 'mon:repeat', 'wed:repeat', '#personal:space']);
  });
  test('quoted words stay title; offsets point into the original text', () => {
    const text = '  "Weekly review" fri 7pm';
    expect(kinds(text)).toEqual(['"Weekly review":quote', 'fri:when', '7pm:when']);
    expect(parseWithMarks(text, ctx).parsed.title).toBe('Weekly review');
  });
  test('a title alone has no marks', () => {
    expect(kinds('call home')).toEqual([]);
  });
});

describe('suggestions for the word at the cursor', () => {
  const at = (text: string) => suggest(text, text.length, ctx);
  test('class aliases by alias or name, aliases that start with the word first', () => {
    expect(at('read wr')?.items.map((i) => i.insert)).toEqual(['wr', 'wr39']);
    expect(at('notes tah')?.items.map((i) => i.insert)).toEqual(['fiqh', 'Fiqh: Ṭahārah']);
  });
  test('a word that already is the only alias offers nothing', () => {
    expect(at('notes fiqh')).toBeNull();
  });
  test('spaces after #', () => {
    expect(at('x #')?.items.map((i) => i.insert)).toEqual(['#uci', '#institute', '#personal']);
    expect(at('x #pe')?.items.map((i) => i.insert)).toEqual(['#personal']);
  });
  test('days after do or due, with the date', () => {
    const s = at('essay due tu');
    expect(s?.items[0]).toMatchObject({ insert: 'tue', detail: 'Tue, Dec 8' });
    expect(at('x do ')?.items.slice(0, 2).map((i) => i.insert)).toEqual(['today', 'tomorrow']);
  });
  test('schedules after every, lengths after for', () => {
    expect(at('anki every 3')?.items.map((i) => i.insert)).toEqual(['3 days']);
    expect(at('read for 1')?.items.map((i) => i.insert)).toEqual(['15m', '1h', '1.5h']);
  });
  test('nothing inside quotes', () => {
    expect(at('"read wr')).toBeNull();
  });
  test('taking one replaces the word and adds a space', () => {
    const text = 'read wr due fri';
    const s = suggest(text, 7, ctx)!;
    expect(applySuggestion(text, s, s.items[1])).toEqual({ text: 'read wr39 due fri', caret: 10 });
  });
  test('space tags', () => {
    expect(spaceTag('Institute of Knowledge, Year 2')).toBe('institute');
    expect(spaceTag('UCI')).toBe('uci');
  });
});

describe('reading days and meeting times', () => {
  test('days', () => {
    expect(readDay('next mon', today)).toBe('2026-12-07');
    expect(readDay('dec 25', today)).toBe('2026-12-25');
    expect(readDay('3/14', today)).toBe('2027-03-14');
    expect(readDay('blah', today)).toBeUndefined();
  });
  test('weekly meetings', () => {
    expect(readWhen('mon wed 10am-11:20', today)).toMatchObject({ days: [1, 3], weekly: true, start: '10:00', end: '11:20' });
    expect(readWhen('tue/thu 2-3:20pm', today)).toMatchObject({ days: [2, 4], start: '14:00', end: '15:20' });
    expect(readWhen('every fri 12:30pm-1:30', today)).toMatchObject({ days: [5], weekly: true, start: '12:30', end: '13:30' });
  });
  test('one-offs', () => {
    expect(readWhen('dec 12 3-5pm', today)).toMatchObject({ date: '2026-12-12', weekly: false, start: '15:00', end: '17:00' });
    expect(readWhen('fri 7pm', today)).toMatchObject({ date: '2026-12-04', weekly: false, start: '19:00', end: '20:00' });
  });
  test('needs a day and a time', () => {
    expect(readWhen('mon wed', today)).toBeNull();
    expect(readWhen('7pm', today)).toBeNull();
  });
});

describe('classes by their full name', () => {
  const ctx2 = { ...ctx, courses: [...courses, { id: 'c4', alias: '33', name: 'Intermediate Programming', spaceId: 'u' }] };
  const at = (text: string) => suggest(text, text.length, ctx2);
  test('a word of the name offers the alias and the full name', () => {
    expect(at('asdf prog')?.items.map((i) => i.insert)).toEqual(['33', 'Intermediate Programming']);
  });
  test('a name typed over several words is replaced whole', () => {
    const text = 'asdf intermediate pro';
    const s = at(text)!;
    expect(s.items.map((i) => i.insert)).toEqual(['Intermediate Programming']);
    expect(applySuggestion(text, s, s.items[0]).text).toBe('asdf Intermediate Programming ');
  });
  test('an alias that starts with a digit is offered; other numbers are not', () => {
    expect(at('asdf 3')?.items[0].insert).toBe('33');
    expect(at('read 4')).toBeNull();
    expect(at('asdf 9')).toBeNull();
  });
  test('the full name is read as the class', () => {
    const p = parseWithMarks('asdf Intermediate Programming do tue', ctx2);
    expect(p.parsed).toMatchObject({ title: 'Asdf', courseId: 'c4', spaceId: 'u' });
    expect(p.marks.filter((m) => m.kind === 'class').length).toBe(2);
  });
});
