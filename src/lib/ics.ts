// Read calendar events from an iCalendar (.ics) file, for importing class schedules.
// Times become local wall-clock times: a UTC time is converted to this device's zone; a time
// with a TZID (or none) is taken as written, which is right when the file is for where you are.

export interface IcsEvent {
  uid: string;
  title: string;
  location?: string;
  start: string; // YYYY-MM-DDTHH:MM local
  end: string;
  rrule?: string; // without DTSTART, e.g. FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20270320T235959Z
  exdates: string[]; // YYYY-MM-DD
  allDay: boolean;
}

const pad = (n: number) => String(n).padStart(2, '0');

function unescape(v: string) {
  return v.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').trim();
}

/** "20270105T100000", "20270105T180000Z" or "20270105" → local "YYYY-MM-DDTHH:MM". */
export function icsTime(value: string, params: string): { at: string; allDay: boolean } {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(value.trim());
  if (!m) throw new Error(`Unreadable time "${value}"`);
  const [, y, mo, d, h, mi, , z] = m;
  if (!h || /VALUE=DATE(?!-)/.test(params)) return { at: `${y}-${mo}-${d}T00:00`, allDay: true };
  if (z) {
    const t = new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi));
    return { at: `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}T${pad(t.getHours())}:${pad(t.getMinutes())}`, allDay: false };
  }
  return { at: `${y}-${mo}-${d}T${h}:${mi}`, allDay: false };
}

export function parseIcs(text: string): IcsEvent[] {
  // Unfold continuation lines (a line starting with a space or tab continues the previous one).
  const lines = text.replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '').split('\n');
  const out: IcsEvent[] = [];
  let cur: Partial<IcsEvent> & { exdates?: string[] } | null = null;
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') { cur = { exdates: [] }; continue; }
    if (line === 'END:VEVENT') {
      if (cur?.start && cur.title) {
        if (!cur.end) cur.end = cur.start;
        out.push({ uid: cur.uid ?? `${cur.title}-${cur.start}`, title: cur.title, location: cur.location, start: cur.start, end: cur.end, rrule: cur.rrule, exdates: cur.exdates ?? [], allDay: !!cur.allDay });
      }
      cur = null;
      continue;
    }
    if (!cur) continue;
    const i = line.indexOf(':');
    if (i < 0) continue;
    const head = line.slice(0, i);
    const value = line.slice(i + 1);
    const [name, ...rest] = head.split(';');
    const params = rest.join(';');
    switch (name.toUpperCase()) {
      case 'UID': cur.uid = value.trim(); break;
      case 'SUMMARY': cur.title = unescape(value); break;
      case 'LOCATION': cur.location = unescape(value) || undefined; break;
      case 'DTSTART': { const t = icsTime(value, params); cur.start = t.at; cur.allDay = t.allDay; break; }
      case 'DTEND': cur.end = icsTime(value, params).at; break;
      case 'RRULE': cur.rrule = value.trim(); break;
      case 'EXDATE': for (const v of value.split(',')) cur.exdates!.push(icsTime(v, params).at.slice(0, 10)); break;
    }
  }
  return out;
}

/** Group repeating meetings by title: one class per course, possibly with several meeting patterns. */
export function groupByTitle(events: IcsEvent[]): { title: string; meetings: IcsEvent[] }[] {
  const map = new Map<string, IcsEvent[]>();
  for (const e of events) {
    if (e.allDay) continue;
    map.set(e.title, [...(map.get(e.title) ?? []), e]);
  }
  return [...map].map(([title, meetings]) => ({ title, meetings })).sort((a, b) => a.title.localeCompare(b.title));
}
