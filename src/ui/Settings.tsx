import { useEffect, useRef, useState } from 'react';
import { now, newId, saveFocus, saveSettings, store, useAllSpaces, useCourses, useFocus, useSettings, useStore } from '../data/app';
import type { CalEvent, Course, Space, Weekday } from '../data/types';
import { EMPTY_FOCUS } from '../data/types';
import { WEEKDAY_SHORT, fmtMonthDay, fmtTime, ymd, toMinutes, fromMinutes, dayName } from '../lib/dates';
import { ruleUntil, ruleWeekdays, weeklyRule } from '../lib/recur';
import { SLOT, cellsToRanges, copyText, downtimeLines, exactLines, rangesToCells, weeklyMinutes } from '../lib/focus';
import { cloudConfigured } from '../data/supabase';
import { sendMagicLink, signInWithGoogle, signOut, useSession } from '../data/auth';
import { sc } from './common';
import { SyncBadge } from './TopBar';
import { setUI, toast, useUI } from './state';

export const PALETTE = ['#2f6fd6', '#13897c', '#6b7470', '#3d8b3d', '#b7791f', '#c2416b', '#8a5a3c', '#0e7490'];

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
    store.write('spaces', newId(), { name: n.trim(), color: color ?? PALETTE[spaces.length % PALETTE.length], order: spaces.length });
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
      <p className="lead">Keep school, seminary and personal work apart. The filter hides other spaces' tasks and dims their calendar items.</p>
      {spaces.map((s, i) => (
        <div key={s.id} className="list-row" style={sc(s.color)}>
          <i className="dot" />
          <input className="input grow" value={s.name} aria-label="Space name" dir="auto" onChange={(e) => store.write('spaces', s.id, { name: e.target.value })} />
          <div className="swatches" role="group" aria-label="Colour">
            {PALETTE.map((c) => <button key={c} className="swatch" style={sc(c)} aria-pressed={s.color === c} aria-label={c} onClick={() => store.write('spaces', s.id, { color: c })} />)}
          </div>
          <button className="iconbtn" disabled={i === 0} onClick={() => move(s, -1)} aria-label="Move up">↑</button>
          <button className="iconbtn" disabled={i === spaces.length - 1} onClick={() => move(s, 1)} aria-label="Move down">↓</button>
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
            <span key={d} className="chip">{fmtMonthDay(d)}<button className="iconbtn" style={{ padding: '0 2px' }} aria-label={`Restore ${d}`} onClick={() => store.write('events', ev.id, { exdates: ev.exdates!.filter((x) => x !== d) })}>✕</button></span>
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
        <button className="btn small danger" onClick={() => { store.remove('courses', c.id); meetings.forEach((m) => store.remove('events', m.id)); }}>Delete</button>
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

export function ClassesSection({ focusEvent, skipDate }: { focusEvent?: string; skipDate?: string }) {
  const courses = useCourses();
  const spaces = useAllSpaces().filter((s) => !s.archived);
  const [name, setName] = useState('');
  const [alias, setAlias] = useState('');
  const [spaceId, setSpaceId] = useState('');
  const sid = spaceId || spaces[0]?.id;
  return (
    <>
      <h2>Classes</h2>
      <p className="lead">Each class has a short alias for quick add, like <b>wr39b</b> or <b>ics33</b>, and its meeting times. Typing the alias in a task sets the class and space.</p>
      {!spaces.length && <p className="empty">Add a space first.</p>}
      {[...courses].sort((a, b) => a.name.localeCompare(b.name)).map((c) => <CourseCard key={c.id} c={c} focusEvent={focusEvent} skipDate={skipDate} />)}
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

export function FocusSection() {
  const focus = useFocus();
  const settings = useSettings();
  const [draft, setDraft] = useState(focus);
  useEffect(() => setDraft(focus), [focus]);
  const paint = useRef<{ on: boolean } | null>(null);
  const startSlot = Math.floor(toMinutes(settings.dayStart) / SLOT);
  const endSlot = Math.ceil(toMinutes(settings.dayEnd) / SLOT);
  const order = (settings.weekStart === 1 ? [1, 2, 3, 4, 5, 6, 0] : [0, 1, 2, 3, 4, 5, 6]) as Weekday[];
  const cells = Object.fromEntries(order.map((d) => [d, rangesToCells(draft[d] ?? [])])) as Record<Weekday, Set<number>>;

  const set = (d: Weekday, slot: number, on: boolean) => {
    const c = new Set(cells[d]);
    if (on) c.add(slot); else c.delete(slot);
    setDraft((x) => ({ ...x, [d]: cellsToRanges(c) }));
  };
  const commit = () => { if (paint.current) { paint.current = null; saveFocus(draft); } };
  const cellAt = (x: number, yy: number) => {
    const el = document.elementFromPoint(x, yy) as HTMLElement | null;
    const d = el?.dataset.d, s = el?.dataset.s;
    return d !== undefined && s !== undefined ? { d: +d as Weekday, s: +s } : null;
  };
  const text = copyText(draft, settings.weekStart);

  return (
    <>
      <h2>Focus hours</h2>
      <p className="lead">Drag across the grid to paint focus time, and drag over painted cells to erase. Focus hours show as a background on the calendar, never as events.</p>
      <div className="fe">
        <div className="fe-grid" onPointerUp={commit} onPointerLeave={commit}
          onPointerMove={(e) => { if (!paint.current) return; const c = cellAt(e.clientX, e.clientY); if (c) set(c.d, c.s, paint.current.on); }}>
          <div />
          {order.map((d) => <div key={d} className="h">{WEEKDAY_SHORT[d]}</div>)}
          {Array.from({ length: endSlot - startSlot }, (_, i) => startSlot + i).map((slot) => (
            <FocusRow key={slot} slot={slot} order={order} cells={cells}
              onDown={(d, on) => { paint.current = { on }; set(d, slot, on); }} />
          ))}
        </div>
        <div className="fe-out panel" style={{ margin: 0 }}>
          <h3>For Screen Time</h3>
          <div className="muted">Exact hours</div>
          <ul>{exactLines(draft, settings.weekStart).map((l) => <li key={l.label}><b>{l.label}</b>: {l.text}</li>)}</ul>
          <div className="muted">As one downtime window per day</div>
          <ul>{downtimeLines(draft, settings.weekStart).map((l) => <li key={l.label}><b>{l.label}</b>: {l.text}</li>)}</ul>
          {!weeklyMinutes(draft) && <p className="empty">Nothing painted yet.</p>}
          <div className="row">
            <button className="btn primary" onClick={() => navigator.clipboard.writeText(text).then(() => toast('Focus hours copied'), () => toast("Couldn't copy"))}>Copy hours</button>
            <button className="btn" onClick={() => { if (confirm('Clear all focus hours?')) { setDraft(EMPTY_FOCUS); saveFocus(EMPTY_FOCUS); } }}>Reset</button>
          </div>
          <ul className="stats" style={{ marginTop: 12 }}><li><span>Focus hours this week</span><b>{fmtH(weeklyMinutes(draft))}</b></li></ul>
        </div>
      </div>
    </>
  );
}
const fmtH = (m: number) => (m % 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m / 60}h`);

function FocusRow({ slot, order, cells, onDown }: { slot: number; order: Weekday[]; cells: Record<Weekday, Set<number>>; onDown: (d: Weekday, on: boolean) => void }) {
  const onHour = (slot * SLOT) % 60 === 0;
  return (
    <>
      <div className="t">{onHour ? fmtTime(fromMinutes(slot * SLOT)).replace(':00', '').replace(' AM', 'a').replace(' PM', 'p') : ''}</div>
      {order.map((d) => (
        <div key={d} data-d={d} data-s={slot} className={`c${onHour ? ' hr' : ''}${cells[d].has(slot) ? ' on' : ''}`}
          onPointerDown={(e) => { e.preventDefault(); (e.target as HTMLElement).releasePointerCapture?.(e.pointerId); onDown(d, !cells[d].has(slot)); }} />
      ))}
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
  const [perm, setPerm] = useState(typeof Notification !== 'undefined' ? Notification.permission : 'unsupported');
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
      {perm === 'default' && <button className="btn" style={{ marginTop: 10 }} onClick={() => Notification.requestPermission().then(setPerm)}>Notify me when a timer ends</button>}
      {perm === 'granted' && <p className="muted">Notifications are on for when the app is in the background.</p>}
    </>
  );
}

export function CalendarSection() {
  const s = useSettings();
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

export function SignInForm() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState('');
  if (sent) return <p>Check <b>{email}</b> for a sign-in link. Open it on this device.</p>;
  return (
    <>
      <form className="row" onSubmit={(e) => { e.preventDefault(); setErr(''); sendMagicLink(email).then(() => setSent(true), (x) => setErr(x.message)); }}>
        <input className="input" style={{ flex: 1, minWidth: 200 }} type="email" required placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} aria-label="Email" />
        <button className="btn primary">Email me a link</button>
      </form>
      <button className="btn" style={{ marginTop: 10 }} onClick={() => signInWithGoogle().catch((x) => setErr(x.message))}>Continue with Google</button>
      {err && <p className="due">{err}</p>}
    </>
  );
}

export function AccountSection() {
  const session = useSession();
  const error = useStore((s) => s.lastError);
  const exportJson = async () => {
    await store.flush();
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), ...store.exportAll() }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `planner-export-${ymd(now())}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  return (
    <>
      <h2>Account</h2>
      <p className="row"><SyncBadge /> {error && <span className="due">{error}</span>}</p>
      {!cloudConfigured && (
        <p className="lead">Sync isn't set up for this copy of the app, so your data stays in this browser. To sync between phone and laptop, add the Supabase settings described in the README.</p>
      )}
      {cloudConfigured && !session && (<><p className="lead">Sign in so your tasks follow you between phone and laptop. Anything you've added here will sync once you sign in.</p><SignInForm /></>)}
      {session && (
        <div className="row">
          <span>Signed in as <b>{session.user.email}</b></span>
          <button className="btn" onClick={() => signOut(false)}>Sign out</button>
          <button className="btn danger" onClick={() => { if (confirm('Sign out and remove this device\'s copy of your data?')) void signOut(true); }}>Sign out and clear this device</button>
        </div>
      )}
      <hr className="sep" />
      <button className="btn" onClick={exportJson}>Export all data as JSON</button>
    </>
  );
}

// ---------- modal ----------

const SECTIONS = [
  ['spaces', 'Spaces'], ['classes', 'Classes'], ['events', 'Events'], ['focus', 'Focus hours'],
  ['timer', 'Timer'], ['calendar', 'Calendar'], ['appearance', 'Appearance'], ['account', 'Account'],
] as const;

export function SettingsModal() {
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
      <div className="modal" role="dialog" aria-modal="true" aria-label="Settings">
        <nav>
          {SECTIONS.map(([id, label]) => <button key={id} aria-current={section === id} onClick={() => setUI({ settings: id })}>{label}</button>)}
          <span style={{ flex: 1 }} />
          <button onClick={close}>✕ Close</button>
        </nav>
        <div className="content">
          {section === 'spaces' && <SpacesSection />}
          {section === 'classes' && <ClassesSection focusEvent={focusEvent} skipDate={skipDate} />}
          {section === 'events' && <EventsSection focusEvent={focusEvent} skipDate={skipDate} />}
          {section === 'focus' && <FocusSection />}
          {section === 'timer' && <TimerSection />}
          {section === 'calendar' && <CalendarSection />}
          {section === 'appearance' && <AppearanceSection />}
          {section === 'account' && <AccountSection />}
        </div>
      </div>
    </div>
  );
}

