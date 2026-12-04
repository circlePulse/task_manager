import { useEffect, useRef, useState } from 'react';
import { now, newId, saveFocus, saveSettings, store, useAllSpaces, useCourses, useFocus, useOverrides, useSettings, useStore } from '../data/app';
import { disablePush, enablePush, notifyPrefs, permission, pushOnHere, pushSupported, show } from '../data/notify';
import type { NotifyPrefs } from '../lib/reminders';
import type { CalEvent, Course, Space } from '../data/types';
import { WEEKDAY_SHORT, addDays, fmtMonthDay, fmtTime, ymd, toMinutes, fromMinutes, dayName } from '../lib/dates';
import { ruleUntil, ruleWeekdays, weeklyRule } from '../lib/recur';
import { groupByTitle, parseIcs, type IcsEvent } from '../lib/ics';
import { cloudConfigured } from '../data/supabase';
import { changePassword, signOut, useSession } from '../data/auth';
import { SignInForm } from './SignIn';
import { sc, shortSpace, useDialogFocus } from './common';
import { PALETTE } from './colors';
import { FocusEditor } from './FocusEditor';
import { applyBackup, downloadBackup, readBackup } from '../data/backup';
import { ArrowDown, ArrowUp, X, ic } from './icons';
import { SyncBadge } from './TopBar';
import { setUI, toast, useUI } from './state';
import { askConfirm } from './dialog';


// ---------- spaces ----------

export const SUGGESTED_SPACES = [
  { name: 'UCI', color: '#2f6fd6' },
  { name: 'Institute of Knowledge, Year 2', color: '#13897c' },
  { name: 'Personal', color: '#6b7470' },
];

export function SpacesSection() {
  const spaces = useAllSpaces();
  const [name, setName] = useState('');
  const add = (n: string, color?: string) => {
    if (!n.trim()) return;
    store.write('spaces', newId(), { name: n.trim(), color: color ?? PALETTE[spaces.length % PALETTE.length].light, order: spaces.length });
  };
  const move = (s: Space, dir: -1 | 1) => {
    const i = spaces.findIndex((x) => x.id === s.id);
    const other = spaces[i + dir];
    if (!other) return;
    store.write('spaces', s.id, { order: other.order });
    store.write('spaces', other.id, { order: s.order === other.order ? s.order + dir : s.order });
  };
  const missing = SUGGESTED_SPACES.filter((x) => !spaces.some((s) => s.name.toLowerCase() === x.name.toLowerCase()));
  return (
    <>
      <h2>Spaces</h2>
      <p className="lead">Keep school, seminary and personal work apart. The filter hides other spaces' tasks and dims their calendar items. The short name is what the filter chips show.</p>
      {spaces.map((s, i) => (
        <div key={s.id} className="list-row" style={sc(s.color)}>
          <i className="dot" />
          <input className="input grow" value={s.name} aria-label="Space name" dir="auto" onChange={(e) => store.write('spaces', s.id, { name: e.target.value })} />
          <input className="input" style={{ width: 110 }} value={s.short ?? ''} placeholder={shortSpace({ name: s.name })} aria-label="Short name for filter chips" title="Short name for filter chips" dir="auto"
            onChange={(e) => store.write('spaces', s.id, { short: e.target.value || undefined })} />
          <div className="swatches" role="group" aria-label="Colour">
            {PALETTE.map((c) => <button key={c.light} className="swatch" style={sc(c.light)} aria-pressed={s.color === c.light} aria-label={c.name} title={c.name} onClick={() => store.write('spaces', s.id, { color: c.light })} />)}
          </div>
          <button className="iconbtn" disabled={i === 0} onClick={() => move(s, -1)} aria-label="Move up"><ArrowUp {...ic} /></button>
          <button className="iconbtn" disabled={i === spaces.length - 1} onClick={() => move(s, 1)} aria-label="Move down"><ArrowDown {...ic} /></button>
          <button className="btn small" onClick={() => store.write('spaces', s.id, { archived: !s.archived })}>{s.archived ? 'Unarchive' : 'Archive'}</button>
        </div>
      ))}
      <form className="list-row" onSubmit={(e) => { e.preventDefault(); add(name); setName(''); }}>
        <input className="input grow" placeholder="New space" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn primary">Add space</button>
      </form>
      {missing.length > 0 && (
        <div className="row" style={{ marginTop: 8 }}>
          <span className="muted">Quick add:</span>
          {missing.map((m) => <button key={m.name} className="chip" style={sc(m.color)} onClick={() => add(m.name, m.color)}><i className="dot" />{m.name}</button>)}
        </div>
      )}
    </>
  );
}

// ---------- shared bits ----------

function DayPick({ days, onChange }: { days: number[]; onChange: (d: number[]) => void }) {
  const order = useSettings().weekStart === 1 ? [1, 2, 3, 4, 5, 6, 0] : [0, 1, 2, 3, 4, 5, 6];
  return (
    <div className="daypick" role="group" aria-label="Days">
      {order.map((d) => (
        <button key={d} type="button" aria-pressed={days.includes(d)} onClick={() => onChange(days.includes(d) ? days.filter((x) => x !== d) : [...days, d])}>
          {WEEKDAY_SHORT[d].slice(0, 2)}
        </button>
      ))}
    </div>
  );
}

/** Write an event's schedule from its parts. */
function saveSchedule(ev: CalEvent, p: { date?: string; start?: string; end?: string; days?: number[]; until?: string | null }) {
  const date = p.date ?? ev.start.slice(0, 10);
  const start = p.start ?? ev.start.slice(11, 16);
  let end = p.end ?? ev.end.slice(11, 16);
  if (toMinutes(end) <= toMinutes(start)) end = fromMinutes(Math.min(toMinutes(start) + 60, 1439));
  const days = p.days ?? ruleWeekdays(ev.rrule);
  const until = p.until === null ? undefined : p.until ?? ruleUntil(ev.rrule);
  store.write('events', ev.id, {
    start: `${date}T${start}`, end: `${date}T${end}`,
    rrule: days.length ? weeklyRule(days, until) : undefined,
  });
}

function EventRow({ ev, showTitle, highlight, skipDate }: { ev: CalEvent; showTitle: boolean; highlight?: boolean; skipDate?: string }) {
  const spaces = useAllSpaces();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (highlight) ref.current?.scrollIntoView({ block: 'center' }); }, [highlight]);
  const days = ruleWeekdays(ev.rrule);
  return (
    <div ref={ref} className="subcard" style={highlight ? { boxShadow: '0 0 0 2px var(--accent)' } : undefined}>
      {showTitle && (
        <div className="row" style={{ marginBottom: 8 }}>
          <input className="input" style={{ flex: 1, minWidth: 140 }} value={ev.title} dir="auto" aria-label="Title" onChange={(e) => store.write('events', ev.id, { title: e.target.value })} />
          <select className="input" style={{ width: 'auto' }} value={ev.spaceId} aria-label="Space" onChange={(e) => store.write('events', ev.id, { spaceId: e.target.value })}>
            {spaces.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <select className="input" style={{ width: 'auto' }} value={ev.kind} aria-label="Style" onChange={(e) => store.write('events', ev.id, { kind: e.target.value as CalEvent['kind'] })}>
            <option value="recurring">Dashed (prayer, routine)</option>
            <option value="custom">Plain</option>
          </select>
        </div>
      )}
      <div className="row">
        <DayPick days={days} onChange={(d) => saveSchedule(ev, { days: d })} />
        <input className="input" type="time" style={{ width: 'auto' }} value={ev.start.slice(11, 16)} aria-label="Start" onChange={(e) => e.target.value && saveSchedule(ev, { start: e.target.value })} />
        <span>–</span>
        <input className="input" type="time" style={{ width: 'auto' }} value={ev.end.slice(11, 16)} aria-label="End" onChange={(e) => e.target.value && saveSchedule(ev, { end: e.target.value })} />
        <input className="input" style={{ width: 120 }} placeholder="Location" value={ev.location ?? ''} onChange={(e) => store.write('events', ev.id, { location: e.target.value || undefined })} />
      </div>
      <div className="row" style={{ marginTop: 8 }}>
        <label className="row muted">{days.length ? 'Starts' : 'Date'} <input className="input" type="date" style={{ width: 'auto' }} value={ev.start.slice(0, 10)} onChange={(e) => e.target.value && saveSchedule(ev, { date: e.target.value })} /></label>
        {days.length > 0 && (
          <label className="row muted">Until <input className="input" type="date" style={{ width: 'auto' }} value={ruleUntil(ev.rrule) ?? ''} onChange={(e) => saveSchedule(ev, { until: e.target.value || null })} /></label>
        )}
        <span style={{ flex: 1 }} />
        {skipDate && days.length > 0 && !ev.exdates?.includes(skipDate) && (
          <button className="btn small" onClick={() => { store.write('events', ev.id, { exdates: [...(ev.exdates ?? []), skipDate] }); toast(`Skipped ${dayName(skipDate)} ${fmtMonthDay(skipDate)}`); }}>Skip {dayName(skipDate)} {fmtMonthDay(skipDate)}</button>
        )}
        <button className="btn small danger" onClick={() => store.remove('events', ev.id)}>Delete</button>
      </div>
      {!!ev.exdates?.length && (
        <div className="row" style={{ marginTop: 8 }}>
          <span className="muted">Skipped:</span>
          {ev.exdates.map((d) => (
            <span key={d} className="chip">{fmtMonthDay(d)}<button className="iconbtn" style={{ padding: '0 2px' }} aria-label={`Restore ${d}`} onClick={() => store.write('events', ev.id, { exdates: ev.exdates!.filter((x) => x !== d) })}><X {...ic} size={13} /></button></span>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------- classes ----------

function CourseCard({ c, focusEvent, skipDate }: { c: Course; focusEvent?: string; skipDate?: string }) {
  const spaces = useAllSpaces();
  const meetings = useStore((s) => s.all('events')).filter((e) => e.courseId === c.id);
  const space = spaces.find((s) => s.id === c.spaceId);
  const addMeeting = () => {
    const date = c.termStart ?? ymd(now());
    store.write('events', newId(), {
      spaceId: c.spaceId, courseId: c.id, kind: 'class', title: c.name,
      start: `${date}T10:00`, end: `${date}T10:50`, rrule: weeklyRule([1, 3, 5], c.termEnd),
    });
  };
  const setTerm = (patch: Partial<Course>) => {
    store.write('courses', c.id, patch);
    // Keep meetings inside the term.
    for (const m of meetings) {
      if (patch.termStart) saveSchedule(m, { date: patch.termStart });
      if ('termEnd' in patch) saveSchedule(store.get('events', m.id)!, { until: patch.termEnd ?? null });
    }
  };
  return (
    <div className="list-row" style={{ display: 'block' }}>
      <div className="row" style={sc(space?.color)}>
        <i className="dot" />
        <input className="input" style={{ flex: 2, minWidth: 140 }} value={c.name} dir="auto" aria-label="Class name"
          onChange={(e) => { store.write('courses', c.id, { name: e.target.value }); meetings.forEach((m) => store.write('events', m.id, { title: e.target.value })); }} />
        <input className="input" style={{ width: 110 }} value={c.alias} aria-label="Quick-add alias" placeholder="alias"
          onChange={(e) => store.write('courses', c.id, { alias: e.target.value.replace(/\s+/g, '').toLowerCase() })} />
        <select className="input" style={{ width: 'auto' }} value={c.spaceId} aria-label="Space"
          onChange={(e) => { store.write('courses', c.id, { spaceId: e.target.value }); meetings.forEach((m) => store.write('events', m.id, { spaceId: e.target.value })); }}>
          {spaces.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <button className="btn small danger" onClick={async () => {
          const linked = store.all('tasks').filter((t) => t.courseId === c.id);
          if (!await askConfirm({ title: `Delete ${c.name}?`, body: `Its meeting times are deleted too.${linked.length ? ` Its ${linked.length} task${linked.length > 1 ? 's' : ''} will stay, without a class.` : ''} To keep it for the record, use Start a new term instead.`, ok: 'Delete', danger: true })) return;
          store.remove('courses', c.id);
          meetings.forEach((m) => store.remove('events', m.id));
          linked.forEach((t) => store.write('tasks', t.id, { courseId: undefined }));
        }}>Delete</button>
      </div>
      <div className="row" style={{ marginTop: 8 }}>
        <label className="row muted">Term <input className="input" type="date" style={{ width: 'auto' }} value={c.termStart ?? ''} onChange={(e) => setTerm({ termStart: e.target.value || undefined })} /></label>
        <label className="row muted">to <input className="input" type="date" style={{ width: 'auto' }} value={c.termEnd ?? ''} onChange={(e) => setTerm({ termEnd: e.target.value || undefined })} /></label>
      </div>
      {meetings.map((m) => <EventRow key={m.id} ev={m} showTitle={false} highlight={m.id === focusEvent} skipDate={m.id === focusEvent ? skipDate : undefined} />)}
      <button className="btn small" onClick={addMeeting}>+ Meeting time</button>
    </div>
  );
}

const MEETING_WORDS = ['lecture', 'lec', 'lab', 'laboratory', 'discussion', 'dis', 'seminar', 'section', 'tutorial', 'class'];
/** The class's name without meeting-type words: "MATH 2B Discussion" → "MATH 2B". */
function classNameFor(title: string) {
  const kept = title.split(/\s+/).filter((w) => !MEETING_WORDS.includes(w.toLowerCase().replace(/[^a-z]/g, '')));
  return kept.join(' ').trim() || title;
}
/** A short quick-add alias from a class title: "ICS 33 Lecture" → "ics33". */
function aliasFor(title: string) {
  const words = classNameFor(title).toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
  return (words.slice(0, 2).join('') || title.toLowerCase().replace(/\s+/g, '')).slice(0, 12);
}

/**
 * Start a new term: set the new dates on the classes that continue (their meetings move with
 * them), and move the rest to Past classes, ending their meetings on the old term's last day.
 */
function NewTerm({ courses }: { courses: Course[] }) {
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [keep, setKeep] = useState<Set<string>>(new Set());
  const events = useStore((s) => s.all('events'));
  const apply = () => {
    if (!from || !to || to < from) { toast('Set the new term\'s first and last day.'); return; }
    const dayBefore = addDays(from, -1);
    let kept = 0, ended = 0;
    for (const c of courses) {
      const meetings = events.filter((e) => e.courseId === c.id);
      if (keep.has(c.id)) {
        store.write('courses', c.id, { termStart: from, termEnd: to });
        for (const m of meetings) { saveSchedule(m, { date: from }); saveSchedule(store.get('events', m.id)!, { until: to }); }
        kept++;
      } else {
        const last = c.termEnd && c.termEnd < from ? c.termEnd : dayBefore;
        store.write('courses', c.id, { archived: true, termEnd: last });
        for (const m of meetings) if (m.rrule) saveSchedule(m, { until: last });
        ended++;
      }
    }
    toast(`New term set: ${kept} continuing, ${ended} moved to Past classes`);
    setOpen(false);
  };
  if (!open) {
    return (
      <div className="row" style={{ justifyContent: 'flex-end', marginTop: -6 }}>
        <button className="btn small" onClick={() => { setKeep(new Set()); setOpen(true); }}>Start a new term…</button>
      </div>
    );
  }
  return (
    <div className="subcard" style={{ display: 'grid', gap: 10 }}>
      <b>Start a new term</b>
      <div className="row">
        <label className="row muted">First day <input className="input" type="date" style={{ width: 'auto' }} value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="row muted">Last day <input className="input" type="date" style={{ width: 'auto' }} value={to} min={from} onChange={(e) => setTo(e.target.value)} /></label>
      </div>
      <span className="muted">Tick the classes that continue. The others move to Past classes: their tasks keep them, and their meetings end before the new term.</span>
      {courses.map((c) => (
        <label key={c.id} className="row">
          <input type="checkbox" checked={keep.has(c.id)} onChange={(e) => { const k = new Set(keep); if (e.target.checked) k.add(c.id); else k.delete(c.id); setKeep(k); }} />
          <span dir="auto">{c.name}</span>
        </label>
      ))}
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button className="btn" onClick={() => setOpen(false)}>Cancel</button>
        <button className="btn primary" onClick={apply}>Start term</button>
      </div>
      <p className="hint" style={{ margin: 0 }}>Add the new term's classes afterwards, by hand or from a calendar file.</p>
    </div>
  );
}

/** Import class meetings from a calendar file. */
function IcsImport() {
  const spaces = useAllSpaces().filter((s) => !s.archived);
  const courses = useCourses();
  const fileRef = useRef<HTMLInputElement>(null);
  const [groups, setGroups] = useState<{ title: string; meetings: IcsEvent[]; pick: boolean }[] | null>(null);
  const [spaceId, setSpaceId] = useState('');
  const sid = spaceId || spaces[0]?.id;
  const load = async (f?: File) => {
    if (!f) return;
    try {
      // Lecture, lab and discussion of one course share an alias: they become one class.
      const byAlias = new Map<string, { title: string; meetings: IcsEvent[] }>();
      for (const g of groupByTitle(parseIcs(await f.text()))) {
        const a = aliasFor(g.title);
        const cur = byAlias.get(a);
        if (cur) cur.meetings.push(...g.meetings); else byAlias.set(a, { title: classNameFor(g.title), meetings: [...g.meetings] });
      }
      const g = [...byAlias.values()];
      if (!g.length) { toast('No timed events found in that file.'); return; }
      setGroups(g.map((x) => ({ ...x, pick: x.meetings.some((m) => !!m.rrule) })));
    } catch (e) {
      toast(`Couldn't read that file: ${(e as Error).message}`);
    }
  };
  const describe = (m: IcsEvent) => {
    const days = ruleWeekdays(m.rrule);
    const when = m.rrule ? (days.length ? days.map((d) => WEEKDAY_SHORT[d]).join(' ') : 'repeats') : fmtMonthDay(m.start.slice(0, 10));
    return `${when} ${fmtTime(m.start.slice(11, 16))}–${fmtTime(m.end.slice(11, 16))}${m.location ? ` · ${m.location}` : ''}`;
  };
  const doImport = () => {
    if (!groups) return;
    let n = 0;
    for (const g of groups.filter((x) => x.pick)) {
      const alias = aliasFor(g.title);
      const existing = courses.find((c) => c.alias === alias || c.name.toLowerCase() === g.title.toLowerCase());
      const courseId = existing?.id ?? newId();
      if (!existing) store.write('courses', courseId, { name: g.title, alias, spaceId: sid });
      for (const m of g.meetings) {
        store.write('events', newId(), {
          spaceId: existing?.spaceId ?? sid, courseId, kind: 'class', title: existing?.name ?? g.title, location: m.location,
          start: m.start, end: m.end, rrule: m.rrule, exdates: m.exdates.length ? m.exdates : undefined,
        });
        n++;
      }
    }
    toast(`Imported ${n} meeting time${n === 1 ? '' : 's'}`);
    setGroups(null);
  };
  return (
    <div className="subcard">
      {!groups ? (
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <span className="muted" style={{ flex: 1, minWidth: 200 }}>Have your schedule as a calendar file (.ics)? Import its classes and meeting times.</span>
          <button className="btn" onClick={() => fileRef.current?.click()}>Import from a calendar file…</button>
          <input ref={fileRef} type="file" accept=".ics,text/calendar" hidden onChange={(e) => { void load(e.target.files?.[0]); e.target.value = ''; }} />
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 8 }}>
          <b>Found {groups.length} {groups.length === 1 ? 'class' : 'classes'}</b>
          {groups.map((g, i) => (
            <label key={g.title} className="row" style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>
              <input type="checkbox" checked={g.pick} onChange={(e) => setGroups(groups.map((x, j) => (j === i ? { ...x, pick: e.target.checked } : x)))} style={{ marginTop: 4 }} />
              <span>
                <span dir="auto">{g.title}</span> <span className="mono muted" style={{ fontSize: 11 }}>alias {aliasFor(g.title)}</span><br />
                <span className="muted" style={{ fontSize: 12.5 }}>{g.meetings.map(describe).join(' · ')}</span>
              </span>
            </label>
          ))}
          <div className="row">
            <span className="muted">Into</span>
            <select className="input" style={{ width: 'auto' }} value={sid} onChange={(e) => setSpaceId(e.target.value)} aria-label="Space">
              {spaces.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <span style={{ flex: 1 }} />
            <button className="btn" onClick={() => setGroups(null)}>Cancel</button>
            <button className="btn primary" disabled={!groups.some((g) => g.pick)} onClick={doImport}>Import</button>
          </div>
          <p className="hint" style={{ margin: 0 }}>A class you already have (same name or alias) gets the meeting times added. Aliases can be changed below afterwards.</p>
        </div>
      )}
    </div>
  );
}

export function ClassesSection({ focusEvent, skipDate }: { focusEvent?: string; skipDate?: string }) {
  const courses = useCourses();
  const active = courses.filter((c) => !c.archived);
  const past = courses.filter((c) => c.archived).sort((a, b) => (b.termEnd ?? '').localeCompare(a.termEnd ?? ''));
  const spaces = useAllSpaces().filter((s) => !s.archived);
  const [name, setName] = useState('');
  const [alias, setAlias] = useState('');
  const [spaceId, setSpaceId] = useState('');
  const sid = spaceId || spaces[0]?.id;
  return (
    <>
      <h2>Classes</h2>
      <p className="lead">Each class has a short alias for quick add, like <b>wr39b</b> or <b>ics33</b>, and its meeting times. Typing the alias in a task sets the class and space. A class with no meeting times works as a label, such as <b>Advising</b> or <b>Precalc prep</b>.</p>
      {!spaces.length && <p className="empty">Add a space first.</p>}
      {spaces.length > 0 && <IcsImport />}
      {active.length > 0 && <NewTerm courses={active} />}
      {[...active].sort((a, b) => a.name.localeCompare(b.name)).map((c) => <CourseCard key={c.id} c={c} focusEvent={focusEvent} skipDate={skipDate} />)}
      {spaces.length > 0 && (
        <form className="list-row" onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          store.write('courses', newId(), { name: name.trim(), alias: (alias || name).replace(/\s+/g, '').toLowerCase(), spaceId: sid });
          setName(''); setAlias('');
        }}>
          <input className="input grow" placeholder="Class name, e.g. Writing 39B" value={name} dir="auto" onChange={(e) => setName(e.target.value)} />
          <input className="input" style={{ width: 110 }} placeholder="alias" value={alias} onChange={(e) => setAlias(e.target.value)} />
          <select className="input" style={{ width: 'auto' }} value={sid} onChange={(e) => setSpaceId(e.target.value)} aria-label="Space">
            {spaces.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <button className="btn primary">Add class</button>
        </form>
      )}
      {past.length > 0 && (
        <details className="subcard">
          <summary className="label" style={{ cursor: 'pointer' }}>Past classes ({past.length})</summary>
          {past.map((c) => (
            <div key={c.id} className="list-row">
              <span className="grow" dir="auto">{c.name} <span className="muted mono" style={{ fontSize: 11 }}>{c.termEnd ? `ended ${fmtMonthDay(c.termEnd)}` : ''}</span></span>
              <button className="btn small" onClick={() => store.write('courses', c.id, { archived: undefined })}>Bring back</button>
            </div>
          ))}
        </details>
      )}
    </>
  );
}

// ---------- events ----------

export function EventsSection({ focusEvent, skipDate }: { focusEvent?: string; skipDate?: string }) {
  const events = useStore((s) => s.all('events')).filter((e) => !e.courseId);
  const spaces = useAllSpaces();
  const add = (title: string, kind: CalEvent['kind'], days: number[]) => {
    const date = ymd(now());
    const personal = spaces.find((s) => /personal/i.test(s.name)) ?? spaces[0];
    if (!personal) { toast('Add a space first.'); return; }
    store.write('events', newId(), { spaceId: personal.id, kind, title, start: `${date}T12:00`, end: `${date}T13:00`, rrule: days.length ? weeklyRule(days) : undefined });
  };
  return (
    <>
      <h2>Events</h2>
      <p className="lead">Your private calendar: routines like Jumu'ah or the gym, and one-off plans. Leave the days empty for a one-off event.</p>
      {events.map((e) => <EventRow key={e.id} ev={e} showTitle highlight={e.id === focusEvent} skipDate={e.id === focusEvent ? skipDate : undefined} />)}
      <div className="row" style={{ marginTop: 10 }}>
        <button className="btn" onClick={() => add('New event', 'custom', [])}>+ One-off event</button>
        <button className="btn" onClick={() => add('New routine', 'recurring', [5])}>+ Weekly routine</button>
      </div>
    </>
  );
}

// ---------- focus hours ----------

export function FocusSection({ inSetup }: { inSetup?: boolean }) {
  const focus = useFocus();
  const overrides = useOverrides();
  return (
    <>
      <h2>Focus hours</h2>
      <p className="lead">Drag across the grid to paint focus time, and drag over painted cells to erase. Focus hours show as a background on the calendar, never as events.</p>
      <FocusEditor ranges={focus} onCommit={saveFocus} />
      {!inSetup && (
        <div className="subcard row" style={{ marginTop: 16 }}>
          <span style={{ flex: 1, minWidth: 200 }}>
            <b>Different hours for some dates?</b><br />
            <span className="muted">{overrides.length ? `${overrides.length} set: ${overrides.map((o) => o.label).join(', ')}.` : 'Finals week, Ramadan or travel can have their own hours.'} Set them in the routine view, beside your classes.</span>
          </span>
          <button className="btn" onClick={() => setUI({ settings: undefined, view: 'routine' })}>Open routine view</button>
        </div>
      )}
    </>
  );
}

// ---------- timer, calendar, appearance ----------

function Num({ label, value, onChange, min = 1, max = 180 }: { label: string; value: number; onChange: (n: number) => void; min?: number; max?: number }) {
  return (
    <label className="field"><span>{label}</span>
      <input className="input" type="number" min={min} max={max} value={value} onChange={(e) => { const n = parseInt(e.target.value, 10); if (n >= min && n <= max) onChange(n); }} />
    </label>
  );
}

export function TimerSection() {
  const s = useSettings();
  const p = s.pomodoro;
  const set = (patch: Partial<typeof p>) => saveSettings({ pomodoro: { ...p, ...patch } });
  return (
    <>
      <h2>Timer</h2>
      <p className="lead">Pomodoro lengths in minutes.</p>
      <div className="grid2">
        <Num label="Work" value={p.work} onChange={(n) => set({ work: n })} />
        <Num label="Short break" value={p.short} onChange={(n) => set({ short: n })} />
        <Num label="Long break" value={p.long} onChange={(n) => set({ long: n })} />
        <Num label="Rounds before a long break" value={p.longEvery} max={12} onChange={(n) => set({ longEvery: n })} />
      </div>
      <label className="row" style={{ marginTop: 14 }}><input type="checkbox" checked={p.sound} onChange={(e) => set({ sound: e.target.checked })} /> Play a sound when a phase ends</label>
      <p className="hint">A notification when a phase ends: turn it on under Notifications.</p>
    </>
  );
}

export function NotificationsSection() {
  const s = useSettings();
  const n = notifyPrefs(s);
  const set = (patch: Partial<NotifyPrefs>) => saveSettings({ notify: { ...n, ...patch } });
  const [perm, setPerm] = useState(permission());
  const [push, setPush] = useState(pushOnHere());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const standalone = typeof matchMedia !== 'undefined' && matchMedia('(display-mode: standalone)').matches;
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const togglePush = async () => {
    setBusy(true); setErr('');
    try {
      if (push) { await disablePush(); setPush(false); } else { await enablePush(); setPush(true); }
    } catch (e) { setErr((e as Error).message); }
    setPerm(permission());
    setBusy(false);
  };
  return (
    <>
      <h2>Notifications</h2>
      <p className="lead">Reminders for focus hours, time blocks, what's due tomorrow, and the timer.</p>
      <div className="subcard">
        {perm === 'unsupported' && <p className="muted">{ios && !standalone ? 'On iPhone and iPad, notifications work once Planner is on your Home Screen: Share → Add to Home Screen, then open it from there.' : "This browser can't show notifications."}</p>}
        {perm === 'denied' && <p className="muted">Notifications are blocked for this site. Allow them in your browser's site settings (or System Settings → Notifications), then come back.</p>}
        {perm === 'default' && <><p className="muted" style={{ marginTop: 0 }}>Planner can remind you while it's open in a tab or window.</p><button className="btn primary" onClick={() => void Notification.requestPermission().then(setPerm)}>Turn on notifications</button></>}
        {perm === 'granted' && <p className="muted" style={{ marginTop: 0 }}>{push ? 'On, including when Planner is closed. This device gets them from the server.' : 'On while Planner is open on this device.'}</p>}
        {perm !== 'unsupported' && perm !== 'denied' && (pushSupported() ? (
          <div className="row" style={{ marginTop: 10 }}>
            <button className="btn" disabled={busy} onClick={() => void togglePush()}>{push ? 'Stop reminders when closed' : 'Also remind me when Planner is closed'}</button>
            {perm === 'granted' && <button className="btn" onClick={() => void show({ key: `test:${Date.now()}`, title: 'Planner', body: 'Notifications work on this device.' })}>Send a test</button>}
          </div>
        ) : (
          <p className="hint">{import.meta.env.VITE_VAPID_PUBLIC_KEY ? 'Sign in to get reminders when Planner is closed.' : "Reminders when Planner is closed need the push setup on the server (docs/NOTIFICATIONS.md). Until then, they come while it's open."}</p>
        ))}
        {err && <p className="error">{err}</p>}
      </div>
      <h3>Remind me about</h3>
      <label className="row"><input type="checkbox" checked={n.focus} onChange={(e) => set({ focus: e.target.checked })} /> Focus hours starting</label>
      <label className="row"><input type="checkbox" checked={n.blocks} onChange={(e) => set({ blocks: e.target.checked })} /> Time blocks starting</label>
      <label className="row"><input type="checkbox" checked={n.due} onChange={(e) => set({ due: e.target.checked })} /> What's due tomorrow, each evening at
        <input className="input" type="time" style={{ width: 120 }} value={n.dueAt} disabled={!n.due} onChange={(e) => e.target.value && set({ dueAt: e.target.value })} />
      </label>
      <label className="field" style={{ maxWidth: 260, marginTop: 12 }}><span>How early</span>
        <select className="input" value={n.lead} onChange={(e) => set({ lead: +e.target.value })}>
          {[0, 5, 10, 15, 30].map((m) => <option key={m} value={m}>{m ? `${m} minutes before` : 'When they start'}</option>)}
        </select>
      </label>
      <p className="hint">Pomodoro phases ending are announced too, when the app is in the background or closed. These choices sync to all your devices; whether a device shows notifications is set on each one.</p>
    </>
  );
}

export function CalendarSection() {
  const s = useSettings();
  const { showFocus } = useUI();
  return (
    <>
      <h2>Calendar</h2>
      <div className="grid2">
        <label className="field"><span>Day starts</span><input className="input" type="time" step={1800} value={s.dayStart} onChange={(e) => e.target.value && saveSettings({ dayStart: e.target.value })} /></label>
        <label className="field"><span>Day ends</span><input className="input" type="time" step={1800} value={s.dayEnd} onChange={(e) => e.target.value && saveSettings({ dayEnd: e.target.value })} /></label>
        <label className="field"><span>Week starts on</span>
          <select className="input" value={s.weekStart} onChange={(e) => saveSettings({ weekStart: +e.target.value as 0 | 1 })}>
            <option value={1}>Monday</option><option value={0}>Sunday</option>
          </select>
        </label>
        <Num label="Default block length (min)" value={s.defaultBlockMinutes} min={5} max={480} onChange={(n) => saveSettings({ defaultBlockMinutes: n })} />
      </div>
      <label className="row" style={{ marginTop: 14 }}><input type="checkbox" checked={showFocus} onChange={(e) => setUI({ showFocus: e.target.checked })} /> Show focus hours in Week view</label>
      <p className="hint">Day view always shows them. This choice is for this device.</p>
    </>
  );
}

export function AppearanceSection() {
  const s = useSettings();
  return (
    <>
      <h2>Appearance</h2>
      <div className="row" role="radiogroup" aria-label="Theme">
        {(['system', 'light', 'dark'] as const).map((t) => (
          <button key={t} className="btn" aria-pressed={s.theme === t} onClick={() => saveSettings({ theme: t })}>{t === 'system' ? 'Follow system' : t[0].toUpperCase() + t.slice(1)}</button>
        ))}
      </div>
    </>
  );
}

// ---------- account ----------

function PasswordForm() {
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  return (
    <form className="subcard" style={{ display: 'grid', gap: 8, maxWidth: 420 }} onSubmit={(e) => {
      e.preventDefault();
      if (pw !== pw2) { toast("The two passwords don't match."); return; }
      changePassword(pw).then(() => { setPw(''); setPw2(''); toast('Password changed'); }, (x) => toast(x.message));
    }}>
      <span className="label">Change password</span>
      <input className="input" type="password" autoComplete="new-password" placeholder="New password (8+ characters)" value={pw} onChange={(e) => setPw(e.target.value)} aria-label="New password" required minLength={8} />
      <input className="input" type="password" autoComplete="new-password" placeholder="Repeat it" value={pw2} onChange={(e) => setPw2(e.target.value)} aria-label="Repeat new password" required />
      <button className="btn" style={{ justifySelf: 'start' }}>Change password</button>
    </form>
  );
}

export function AccountSection() {
  const session = useSession();
  const error = useStore((s) => s.lastError);
  const fileRef = useRef<HTMLInputElement>(null);
  const restore = async (f?: File) => {
    if (!f) return;
    try {
      const { plan, data } = readBackup(await f.text());
      const when = plan.exportedAt ? ` from ${new Date(plan.exportedAt).toLocaleString()}` : '';
      const parts = Object.entries(plan.counts).map(([k, n]) => `${n} ${k}`).join(', ');
      if (!await askConfirm({ title: `Restore this backup${when}?`, body: `${parts}.\n\nEach item goes back to how it was in the backup, on all your devices. Anything created since stays.`, ok: 'Restore' })) return;
      toast(`Restored ${applyBackup(data)} items`);
    } catch (e) {
      toast((e as Error).message);
    }
  };
  return (
    <>
      <h2>Account</h2>
      <p className="row"><SyncBadge always /> {error && <span className="due">{error}</span>}</p>
      {!cloudConfigured && (
        <p className="lead">Sync isn't set up for this copy of the app, so your data stays in this browser. To sync between phone and laptop, add the Supabase settings described in the README.</p>
      )}
      {cloudConfigured && !session && (<><p className="lead">Sign in so your tasks follow you between phone and laptop. Anything you've added here will sync once you sign in.</p><SignInForm /></>)}
      {session && (
        <div className="row">
          <span>Signed in as <b>{session.user.email}</b></span>
          <button className="btn" onClick={() => signOut(false)}>Sign out</button>
          <button className="btn danger" onClick={async () => { if (await askConfirm({ title: 'Sign out and clear this device?', body: 'This device\'s copy of your data is removed. Everything synced stays in your account; changes not yet synced are lost.', ok: 'Sign out and clear', danger: true })) void signOut(true); }}>Sign out and clear this device</button>
        </div>
      )}
      {session && <PasswordForm />}
      <hr className="sep" />
      <div className="row">
        <button className="btn" onClick={() => void downloadBackup()}>Download a backup</button>
        <button className="btn" onClick={() => fileRef.current?.click()}>Restore from a backup…</button>
        <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => { void restore(e.target.files?.[0]); e.target.value = ''; }} />
      </div>
      <p className="hint">A backup is one JSON file with everything: tasks, notes, classes, events, focus hours and settings. Attached files themselves aren't included.</p>
    </>
  );
}

// ---------- modal ----------

const SECTIONS = [
  ['spaces', 'Spaces'], ['classes', 'Classes'], ['events', 'Events'], ['focus', 'Focus hours'],
  ['timer', 'Timer'], ['notifications', 'Notifications'], ['calendar', 'Calendar'], ['appearance', 'Appearance'], ['account', 'Account'],
] as const;

export function SettingsModal() {
  const { settings } = useUI();
  return settings ? <SettingsModalBody /> : null;
}

function SettingsModalBody() {
  const dialog = useDialogFocus<HTMLDivElement>();
  const { settings } = useUI();
  if (!settings) return null;
  let section = settings;
  let focusEvent: string | undefined;
  let skipDate: string | undefined;
  if (settings.startsWith('event:')) {
    const [, id, date] = settings.split(':');
    const ev = store.get('events', id);
    focusEvent = id;
    skipDate = date;
    section = ev?.courseId ? 'classes' : 'events';
  }
  const close = () => setUI({ settings: undefined });
  return (
    <div className="scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }} onKeyDown={(e) => { if (e.key === 'Escape') close(); }}>
      <div ref={dialog} className="modal" role="dialog" aria-modal="true" aria-label="Settings">
        <nav aria-label="Settings sections">
          <span className="modal-title">Settings</span>
          {SECTIONS.map(([id, label]) => <button key={id} aria-current={section === id} onClick={() => setUI({ settings: id })}>{label}</button>)}
          <button className="nav-close" onClick={close}><X {...ic} /> Close</button>
        </nav>
        <button className="modal-close" aria-label="Close settings" title="Close (Esc)" onClick={close}><X {...ic} size={18} /></button>
        <div className="content">
          {section === 'spaces' && <SpacesSection />}
          {section === 'classes' && <ClassesSection focusEvent={focusEvent} skipDate={skipDate} />}
          {section === 'events' && <EventsSection focusEvent={focusEvent} skipDate={skipDate} />}
          {section === 'focus' && <FocusSection />}
          {section === 'timer' && <TimerSection />}
          {section === 'notifications' && <NotificationsSection />}
          {section === 'calendar' && <CalendarSection />}
          {section === 'appearance' && <AppearanceSection />}
          {section === 'account' && <AccountSection />}
        </div>
      </div>
    </div>
  );
}

