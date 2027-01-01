import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { MenuBarSection, nativeMenuBar } from './MenuBarSettings';
import { makeTaskOf } from './convertActions';
import { now, newId, saveSettings, store, useAllSpaces, useFocus, useOverrides, useSettings, useStore, useSyncState } from '../data/app';
import { devicePrefs, disablePush, enablePush, onDevicePrefs, openSystemNotificationSettings, permission, pushOnHere, pushSupported, refreshPermission, requestPermission, saveDevicePrefs, show } from '../data/notify';
import type { CalEvent, Space } from '../data/types';
import { WEEKDAY_SHORT, fmtMonthDay, ymd, toMinutes, fromMinutes, dayName, weekday } from '../lib/dates';
import { editRule, ruleUntil, ruleWeekdays, weeklyRule } from '../lib/recur';
import { describeRepeat } from '../lib/repeat';
import { cloudConfigured } from '../data/supabase';
import { changePassword, signOut, useSession } from '../data/auth';
import { SignInForm } from './SignIn';
import { ALL_KEY, blockOn, customDays } from '../lib/termBlocks';
import { blockName, hoursOfBlock, saveBlockHours, useTermBlocks } from '../data/termBlocks';
import { sc, shortSpace, useDialogFocus, useEscape } from './common';
import { PALETTE } from './colors';
import { FocusEditor } from './FocusEditor';
import { applyBackup, downloadBackup, readBackup } from '../data/backup';
import { ArrowDown, ArrowUp, X, ic } from './icons';
import { SyncBadge } from './TopBar';
import { setUI, toast, useUI } from './state';
import { askConfirm } from './dialog';
import { ClassesSection } from './ClassesSettings';
import { DateField, TimeField } from './Pickers';
import { PomodoroFields } from './Timer';
export { ClassesSection };


// ---------- spaces ----------

export const SUGGESTED_SPACES = [
  { name: 'UCI', color: '#2f6fd6', termSystem: 'quarter' as const },
  { name: 'Institute of Knowledge, Year 2', color: '#13897c', termSystem: 'semester' as const },
  { name: 'Personal', color: '#6b7470' },
];

export function SpacesSection() {
  const spaces = useAllSpaces();
  const [name, setName] = useState('');
  const add = (n: string, color?: string, termSystem?: Space['termSystem']) => {
    if (!n.trim()) return;
    store.write('spaces', newId(), { name: n.trim(), color: color ?? PALETTE[spaces.length % PALETTE.length].light, order: spaces.length, termSystem });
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
      <p className="lead">Keep school, seminary and personal work apart. The filter hides other spaces' tasks and dims their calendar items. The short name is what the filter chips show. <b>Terms</b> sets how a space's classes are grouped in time (quarters, semesters, or none), which Classes uses to suggest the next term.</p>
      {spaces.map((s, i) => (
        <div key={s.id} className="list-row" style={sc(s.color)}>
          <i className="dot" />
          <input className="input grow" value={s.name} aria-label="Space name" dir="auto" onChange={(e) => store.write('spaces', s.id, { name: e.target.value })} />
          <input className="input" style={{ width: 110 }} value={s.short ?? ''} placeholder={shortSpace({ name: s.name })} aria-label="Short name for filter chips" title="Short name for filter chips" dir="auto"
            onChange={(e) => store.write('spaces', s.id, { short: e.target.value || undefined })} />
          <select className="input" style={{ width: 'auto' }} value={s.termSystem ?? ''} aria-label="Terms" title="How its classes are grouped in time"
            onChange={(e) => store.write('spaces', s.id, { termSystem: (e.target.value || undefined) as Space['termSystem'] })}>
            <option value="">No terms</option><option value="quarter">Quarters</option><option value="semester">Semesters</option><option value="custom">Custom terms</option>
          </select>
          {s.termSystem === 'custom' && (
            <label className="row muted" title="Length of a term, for suggesting the next one">
              <input className="input" type="number" min={1} max={52} style={{ width: 64 }} value={s.termWeeks ?? 8} aria-label="Weeks per term"
                onChange={(e) => { const n = parseInt(e.target.value, 10); if (n > 0 && n <= 52) store.write('spaces', s.id, { termWeeks: n }); }} /> weeks
            </label>
          )}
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
          {missing.map((m) => <button key={m.name} className="chip" style={sc(m.color)} onClick={() => add(m.name, m.color, 'termSystem' in m ? m.termSystem : undefined)}><i className="dot" />{m.name}</button>)}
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
export function saveSchedule(ev: CalEvent, p: { date?: string; start?: string; end?: string; days?: number[]; until?: string | null }) {
  const date = p.date ?? ev.start.slice(0, 10);
  const start = p.start ?? ev.start.slice(11, 16);
  let end = p.end ?? ev.end.slice(11, 16);
  if (toMinutes(end) <= toMinutes(start)) end = fromMinutes(Math.min(toMinutes(start) + 60, 1439));
  // Events are 15 minutes at least (spec/RULES.md §13); typed minutes are kept otherwise.
  else if (toMinutes(end) - toMinutes(start) < 15) { end = fromMinutes(Math.min(toMinutes(start) + 15, 1439)); toast('Events are 15 minutes at least'); }
  store.write('events', ev.id, {
    start: `${date}T${start}`, end: `${date}T${end}`,
    rrule: editRule(ev.rrule, p),
  });
}

/** An event's schedule. `termBound`: a class meeting whose dates come from its terms, so no date fields. */
export function EventRow({ ev, showTitle, highlight, skipDate, termBound }: { ev: CalEvent; showTitle: boolean; highlight?: boolean; skipDate?: string; termBound?: boolean }) {
  const spaces = useAllSpaces();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (highlight) ref.current?.scrollIntoView({ block: 'center' }); }, [highlight]);
  // Weekly ones have weekdays to pick; a daily or monthly one (made on the iPhone or in quick add) says how it repeats.
  const weekly = /FREQ=WEEKLY/.test(ev.rrule ?? '');
  const own = ruleWeekdays(ev.rrule);
  const days = !weekly ? [] : own.length ? own : [weekday(ev.start.slice(0, 10))];
  const repeats = !!ev.rrule;
  return (
    <div ref={ref} className={`subcard${highlight ? ' from-cal' : ''}`}>
      {highlight && <span className="from-cal-label">From the calendar</span>}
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
        {/* Once or weekly, said plainly: a one-off event shows no weekdays (a class always repeats). */}
        {!ev.courseId && (
          <div className="seg" role="group" aria-label="Repeats">
            <button type="button" aria-pressed={!repeats} onClick={() => saveSchedule(ev, { days: [] })}>Once</button>
            <button type="button" aria-pressed={weekly} onClick={() => { if (!weekly) saveSchedule(ev, { days: [weekday(ev.start.slice(0, 10))] }); }}>Weekly</button>
          </div>
        )}
        {repeats && !weekly && <span className="muted">{describeRepeat({ recurrence: ev.rrule })}</span>}
        {(days.length > 0 || ev.courseId) && <DayPick days={days} onChange={(d) => saveSchedule(ev, { days: d })} />}
        <TimeField value={ev.start.slice(11, 16)} ariaLabel="Start" onChange={(t) => saveSchedule(ev, { start: t })} />
        <span>–</span>
        <TimeField value={ev.end.slice(11, 16)} ariaLabel="End" onChange={(t) => saveSchedule(ev, { end: t })} />
        <input className="input" style={{ width: 120 }} placeholder="Location" value={ev.location ?? ''} onChange={(e) => store.write('events', ev.id, { location: e.target.value || undefined })} />
      </div>
      <div className="row" style={{ marginTop: 8 }}>
        {!termBound && <span className="row muted">{repeats ? 'Starts' : 'Date'} <DateField value={ev.start.slice(0, 10)} ariaLabel={repeats ? 'Starts' : 'Date'} onChange={(d) => saveSchedule(ev, { date: d })} /></span>}
        {repeats && !termBound && (
          <span className="row muted">Until <DateField value={ruleUntil(ev.rrule)} placeholder="No end" ariaLabel="Until" min={ev.start.slice(0, 10)} onChange={(d) => saveSchedule(ev, { until: d })} />
            {ruleUntil(ev.rrule) && <button type="button" className="btn ghost small" onClick={() => saveSchedule(ev, { until: null })}>No end</button>}</span>
        )}
        <span style={{ flex: 1 }} />
        {skipDate && repeats && !ev.exdates?.includes(skipDate) && (
          <button className="btn small" onClick={() => { store.write('events', ev.id, { exdates: [...(ev.exdates ?? []), skipDate] }); toast(`Skipped ${dayName(skipDate)} ${fmtMonthDay(skipDate)}`); }}>Skip {dayName(skipDate)} {fmtMonthDay(skipDate)}</button>
        )}
        {!ev.courseId && <button className="btn small" title="It becomes a task with the same days and time" onClick={() => makeTaskOf(ev)}>Make it a task</button>}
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
  useFocus();
  const terms = useStore((s) => s.all('terms'));
  const overrides = customDays(useOverrides(), terms);
  // With terms set up, hours belong to My week's blocks: this is the one running.
  const block = blockOn(ymd(now()), useTermBlocks());
  return (
    <>
      <h2>Focus hours</h2>
      <p className="lead">Drag across the grid to paint focus time, and drag over painted cells to erase. Focus hours show as a background on the calendar, never as events.</p>
      {block.key !== ALL_KEY && <p className="lead">These are the hours of the block you're in now, <b dir="auto">{blockName(block)}</b>. The others are on My week's line.</p>}
      <FocusEditor key={block.key} ranges={hoursOfBlock(block)} onCommit={(r) => saveBlockHours(block, r)} />
      {!inSetup && (
        <div className="subcard row" style={{ marginTop: 16 }}>
          <span style={{ flex: 1, minWidth: 200 }}>
            <b>Different hours for some dates?</b><br />
            <span className="muted">{overrides.length ? `${overrides.length} set: ${overrides.map((o) => o.label).join(', ')}.` : 'Finals week, Ramadan or travel can have their own hours.'} Set them in My week, as custom days.</span>
          </span>
          <button className="btn" onClick={() => setUI({ settings: undefined, routine: true, routineTab: 'grid' })}>Open My week</button>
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
  return (
    <>
      <h2>Timer</h2>
      <p className="lead">Pomodoro lengths in minutes. You can also change these in the Timer panel (the gear under the dial).</p>
      <PomodoroFields />
      <p className="hint">A notification when a phase ends: turn it on under Notifications.</p>
    </>
  );
}

function Switch({ on, label, onChange, disabled }: { on: boolean; label: string; onChange: (v: boolean) => void; disabled?: boolean }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className="switch" disabled={disabled} onClick={() => onChange(!on)} />;
}
function Leads({ value, options, onChange, label }: { value: number; options: number[]; onChange: (v: number) => void; label: string }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((m) => <button key={m} type="button" aria-pressed={value === m} onClick={() => onChange(m)}>{m === 0 ? 'At start' : m >= 60 ? `${m / 60} h` : `${m} min`}</button>)}
    </div>
  );
}
function NRow({ title, sub, children }: { title: string; sub?: string; children?: React.ReactNode }) {
  return <div className="notif-row"><div className="t">{title}{sub && <small>{sub}</small>}</div>{children}</div>;
}

export function NotificationsSection() {
  const p = useSyncExternalStore(onDevicePrefs, devicePrefs);
  const spaces = useStore((st) => st.all('spaces')).filter((x) => !x.archived);
  const set = saveDevicePrefs;
  const [perm, setPerm] = useState(permission());
  // The Mac app asks macOS (it can change in System Settings while Planner is open).
  useEffect(() => {
    void refreshPermission().then(setPerm);
    const again = () => { if (document.visibilityState === 'visible') void refreshPermission().then(setPerm); };
    window.addEventListener('focus', again);
    return () => window.removeEventListener('focus', again);
  }, []);
  const [push, setPush] = useState(pushOnHere());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const standalone = typeof matchMedia !== 'undefined' && matchMedia('(display-mode: standalone)').matches;
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const mac = !!(window as Window & { plannerApp?: unknown }).plannerApp;
  const device = mac ? 'this Mac' : 'this browser';
  const togglePush = async () => {
    setBusy(true); setErr('');
    try {
      if (push) { await disablePush(); setPush(false); } else { await enablePush(); setPush(true); }
    } catch (e) { setErr((e as Error).message); }
    setPerm(permission());
    setBusy(false);
  };
  const off = !p.on || perm !== 'granted';
  return (
    <>
      <h2>Notifications</h2>
      <p className="lead">These are {device}'s own choices. Your iPhone and other browsers keep theirs. A task or event can also have its own reminder (Remind me, on its page).</p>

      <h3>{mac ? 'This Mac' : 'This browser'}</h3>
      <div className="nbox">
        {perm === 'unsupported' && <p className="muted nnote">{ios && !standalone ? 'On iPhone and iPad, notifications work once Planner is on your Home Screen: Share → Add to Home Screen, then open it from there.' : "This browser can't show notifications."}</p>}
        {perm === 'denied' && (
          <p className="muted nnote">Notifications are blocked here. Allow them in {mac ? 'System Settings → Notifications → Planner Native' : "your browser's site settings (or System Settings → Notifications)"}, then come back.
            {mac && <> <button className="btn small" onClick={openSystemNotificationSettings}>Open Notification Settings</button></>}</p>
        )}
        {perm === 'default' && <NRow title="Notifications" sub={`Planner needs your permission to remind you on ${device}`}><button className="btn primary" onClick={() => void requestPermission().then(setPerm)}>Turn on notifications</button></NRow>}
        {perm === 'granted' && (
          <NRow title="Notifications" sub={p.on ? (push ? 'On, including when Planner is closed' : 'On while Planner is open') : 'Off on ' + device}>
            <button className="btn" onClick={() => void show({ kind: 'custom', key: `test:${Date.now()}`, title: 'Planner', body: `Notifications work on ${device}.` })}>Send a test</button>
            <Switch on={p.on} label="Notifications on this device" onChange={(v) => set({ on: v })} />
          </NRow>
        )}
        {perm !== 'unsupported' && perm !== 'denied' && (
          mac ? <NRow title="When Planner is closed" sub="Comes when the Mac app can keep running in the menu bar" />
          : pushSupported() ? (
            <NRow title="When Planner is closed" sub="Sent by the server to this browser">
              <Switch on={push} label="Remind me when Planner is closed" disabled={busy} onChange={() => void togglePush()} />
            </NRow>
          ) : <NRow title="When Planner is closed" sub={import.meta.env.VITE_VAPID_PUBLIC_KEY ? 'Sign in to get reminders when Planner is closed' : 'Needs the push setup on the server (docs/NOTIFICATIONS.md)'} />
        )}
        {err && <p className="error nnote">{err}</p>}
      </div>

      <div className={off ? 'ndim' : undefined}>
        <h3>Remind me about</h3>
        <div className="nbox">
          <NRow title="Time blocks">
            <Leads label="How early for time blocks" value={p.blocks.lead} options={[0, 5, 10, 15, 30]} onChange={(v) => set({ blocks: { ...p.blocks, lead: v } })} />
            <Switch on={p.blocks.on} label="Time blocks" onChange={(v) => set({ blocks: { ...p.blocks, on: v } })} />
          </NRow>
          <div className="nsub"><label><input type="checkbox" checked={p.blocks.ends} disabled={!p.blocks.on} onChange={(e) => set({ blocks: { ...p.blocks, ends: e.target.checked } })} /> Also when a block ends</label></div>
          <NRow title="Events & classes">
            <Leads label="How early for events" value={p.events.lead} options={[0, 5, 10, 15, 30, 60]} onChange={(v) => set({ events: { ...p.events, lead: v } })} />
            <Switch on={p.events.on} label="Events and classes" onChange={(v) => set({ events: { ...p.events, on: v } })} />
          </NRow>
          <div className="nsub">
            {([['classes', 'Classes'], ['routines', 'Routines'], ['oneoff', 'One-off events']] as const).map(([k, l]) => (
              <button key={k} type="button" className="chip" aria-pressed={p.events[k]} disabled={!p.events.on} onClick={() => set({ events: { ...p.events, [k]: !p.events[k] } })}>{l}</button>
            ))}
          </div>
          <NRow title="Focus hours starting">
            <Leads label="How early for focus hours" value={p.focus.lead} options={[0, 5, 10]} onChange={(v) => set({ focus: { ...p.focus, lead: v } })} />
            <Switch on={p.focus.on} label="Focus hours" onChange={(v) => set({ focus: { ...p.focus, on: v } })} />
          </NRow>
          <NRow title="Due dates" sub="For tasks due at a set time">
            {([['atTime', 'At the due time'], ['hourBefore', '1 hour before'], ['dayBefore', '1 day before']] as const).map(([k, l]) => (
              <button key={k} type="button" className="chip" aria-pressed={p.due[k]} disabled={!p.due.on} onClick={() => set({ due: { ...p.due, [k]: !p.due[k] } })}>{l}</button>
            ))}
            <Switch on={p.due.on} label="Due dates" onChange={(v) => set({ due: { ...p.due, on: v } })} />
          </NRow>
          <NRow title="Morning summary" sub="How many are planned today, and the first block">
            <TimeField value={p.morning.at} disabled={!p.morning.on} step={15} ariaLabel="Morning summary time" onChange={(t) => set({ morning: { ...p.morning, at: t } })} />
            <Switch on={p.morning.on} label="Morning summary" onChange={(v) => set({ morning: { ...p.morning, on: v } })} />
          </NRow>
          <NRow title="Evening summary" sub="What's due tomorrow">
            <TimeField value={p.evening.at} disabled={!p.evening.on} step={15} ariaLabel="Evening summary time" onChange={(t) => set({ evening: { ...p.evening, at: t } })} />
            <Switch on={p.evening.on} label="Evening summary" onChange={(v) => set({ evening: { ...p.evening, on: v } })} />
          </NRow>
          <NRow title="Timer" sub="When a pomodoro or break ends">
            <Switch on={p.timer} label="Timer" onChange={(v) => set({ timer: v })} />
          </NRow>
        </div>

        <h3>Only for</h3>
        <div className="nbox">
          <div className="nsub" style={{ paddingTop: 12 }}>
            {spaces.map((sp) => {
              const on = !p.mutedSpaces.includes(sp.id);
              return (
                <button key={sp.id} type="button" className="chip" aria-pressed={on}
                  onClick={() => set({ mutedSpaces: on ? [...p.mutedSpaces, sp.id] : p.mutedSpaces.filter((x) => x !== sp.id) })}>
                  <span className="ndot" style={sc(sp.color)} />{sp.name}
                </button>
              );
            })}
            <span className="muted">Tasks and events in the spaces you tick</span>
          </div>
        </div>

        <h3>Quiet hours</h3>
        <div className="nbox">
          <NRow title="No reminders from" sub="The timer still comes through">
            <TimeField value={p.quiet.from} disabled={!p.quiet.on} step={30} ariaLabel="Quiet hours start" onChange={(t) => set({ quiet: { ...p.quiet, from: t } })} />
            <span className="muted">to</span>
            <TimeField value={p.quiet.to} disabled={!p.quiet.on} step={30} ariaLabel="Quiet hours end" onChange={(t) => set({ quiet: { ...p.quiet, to: t } })} />
            <Switch on={p.quiet.on} label="Quiet hours" onChange={(v) => set({ quiet: { ...p.quiet, on: v } })} />
          </NRow>
          <NRow title="All day on weekends">
            <Switch on={p.quiet.weekends} label="Quiet all day on weekends" disabled={!p.quiet.on} onChange={(v) => set({ quiet: { ...p.quiet, weekends: v } })} />
          </NRow>
        </div>
      </div>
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
        <div className="field"><span>Day starts</span><TimeField value={s.dayStart} step={30} ariaLabel="Day starts" onChange={(t) => saveSettings({ dayStart: t })} /></div>
        <div className="field"><span>Day ends</span><TimeField value={s.dayEnd} step={30} ariaLabel="Day ends" onChange={(t) => saveSettings({ dayEnd: t })} /></div>
        <label className="field"><span>Week starts on</span>
          <select className="input" value={s.weekStart} onChange={(e) => saveSettings({ weekStart: +e.target.value as 0 | 1 })}>
            <option value={1}>Monday</option><option value={0}>Sunday</option>
          </select>
        </label>
        <Num label="Default block length (min)" value={s.defaultBlockMinutes} min={5} max={480} onChange={(n) => saveSettings({ defaultBlockMinutes: n })} />
        <Num label="Inbox: flag due within (days)" value={s.dueSoonDays ?? 3} min={0} max={60} onChange={(n) => saveSettings({ dueSoonDays: n })} />
      </div>
      <label className="row" style={{ marginTop: 14 }}><input type="checkbox" checked={showFocus} onChange={(e) => setUI({ showFocus: e.target.checked })} /> Show focus hours in Week view</label>
      <p className="hint">Day view always shows them. This choice is for this device.</p>
      <label className="row" style={{ marginTop: 14 }}><input type="checkbox" checked={s.logBlockTime} onChange={(e) => saveSettings({ logBlockTime: e.target.checked })} /> Ticking a time block done logs its time</label>
      <p className="hint">The part of the block that's passed and no timer tracked counts as tracked time on the task. Unticking it takes the time back off.</p>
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
  const { error } = useSyncState();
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

const BASE_SECTIONS: [string, string][] = [
  ['spaces', 'Spaces'], ['focus', 'Focus hours'],
  ['timer', 'Timer'], ['notifications', 'Notifications'], ['calendar', 'Calendar'], ['appearance', 'Appearance'], ['account', 'Account'],
];
/** Menu bar only in the native Mac app, after Appearance. */
const sections = (): [string, string][] => nativeMenuBar()
  ? [...BASE_SECTIONS.slice(0, 6), ['menubar', 'Menu bar'], ...BASE_SECTIONS.slice(6)]
  : BASE_SECTIONS;

export function SettingsModal() {
  const { settings } = useUI();
  // Classes and events live in My week now (spec/SCHEDULE.md): links to them open it there.
  const moved = !!settings && (settings === 'classes' || settings === 'events' || settings.startsWith('class:') || settings.startsWith('event:'));
  useEffect(() => {
    if (!moved || !settings) return;
    const id = settings.startsWith('event:') ? settings.split(':')[1] : undefined;
    const isClass = settings === 'classes' || settings.startsWith('class:') || (!!id && !!store.get('events', id)?.courseId);
    setUI({ settings: undefined, routine: true, routineTab: isClass ? 'classes' : 'events', routineFocus: settings.includes(':') ? settings : undefined });
  }, [moved, settings]);
  return settings && !moved ? <SettingsModalBody /> : null;
}

function SettingsModalBody() {
  const dialog = useDialogFocus<HTMLDivElement>();
  const { settings } = useUI();
  const close = useCallback(() => setUI({ settings: undefined }), []);
  useEscape(close);
  if (!settings) return null;
  const section = settings;
  return (
    <div className="scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }} >
      <div ref={dialog} className="modal" role="dialog" aria-modal="true" aria-label="Settings">
        <nav aria-label="Settings sections">
          <span className="modal-title">Settings</span>
          {sections().map(([id, label]) => <button key={id} aria-current={section === id} onClick={() => setUI({ settings: id })}>{label}</button>)}
          <button className="nav-close" onClick={close}><X {...ic} /> Close</button>
        </nav>
        <button className="modal-close" aria-label="Close settings" title="Close (Esc)" onClick={close}><X {...ic} size={18} /></button>
        <div className="content">
          {section === 'spaces' && <SpacesSection />}
          {section === 'focus' && <FocusSection />}
          {section === 'timer' && <TimerSection />}
          {section === 'notifications' && <NotificationsSection />}
          {section === 'calendar' && <CalendarSection />}
          {section === 'appearance' && <AppearanceSection />}
          {section === 'menubar' && <MenuBarSection />}
          {section === 'account' && <AccountSection />}
        </div>
      </div>
    </div>
  );
}

