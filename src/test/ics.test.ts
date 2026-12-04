import { describe, expect, it } from 'vitest';
import { groupByTitle, parseIcs } from '../lib/ics';

const ICS = [
  'BEGIN:VCALENDAR', 'VERSION:2.0',
  'BEGIN:VEVENT', 'UID:a1', 'SUMMARY:ICS 33 Lecture', 'LOCATION:SSL 270',
  'DTSTART;TZID=America/Los_Angeles:20270104T100000', 'DTEND;TZID=America/Los_Angeles:20270104T105000',
  'RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR;UNTIL=20270319T235959Z', 'EXDATE;TZID=America/Los_Angeles:20270118T100000', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:a2', 'SUMMARY:Writing 39B', 'DTSTART:20270105T093000', 'DTEND:20270105T105000',
  'RRULE:FREQ=WEEKLY;BYDAY=TU,TH', 'DESCRIPTION:A long', '  continued line', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:a3', 'SUMMARY:Holiday', 'DTSTART;VALUE=DATE:20270118', 'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');

describe('ics import', () => {
  it('reads repeating class meetings with skips and places', () => {
    const ev = parseIcs(ICS);
    expect(ev[0]).toMatchObject({ title: 'ICS 33 Lecture', location: 'SSL 270', start: '2027-01-04T10:00', end: '2027-01-04T10:50', rrule: 'FREQ=WEEKLY;BYDAY=MO,WE,FR;UNTIL=20270319T235959Z', exdates: ['2027-01-18'], allDay: false });
    expect(ev[1]).toMatchObject({ title: 'Writing 39B', start: '2027-01-05T09:30', rrule: 'FREQ=WEEKLY;BYDAY=TU,TH' });
    expect(ev[2].allDay).toBe(true);
  });
  it('groups meetings by title and leaves out all-day items', () => {
    expect(groupByTitle(parseIcs(ICS)).map((g) => g.title)).toEqual(['ICS 33 Lecture', 'Writing 39B']);
  });
});
