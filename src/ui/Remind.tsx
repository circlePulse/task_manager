// "Remind me" on a task's page and in an event's details: Default (this device's choices in
// Settings → Notifications), None, some minutes before, or (a task) at a time you pick.
// Stored on the task or event (`remind`), so it applies on every device.
import { useState } from 'react';
import { now } from '../data/app';
import { devicePrefs } from '../data/notify';
import { parseRemind } from '../lib/reminders';
import { fmtMonthDay, fmtTime, ymd } from '../lib/dates';
import { DateField, TimeField } from './Pickers';

export const LEADS = [0, 5, 10, 15, 30, 60, 1440];
export const leadName = (m: number) => (m === 0 ? 'At start' : m === 1440 ? '1 day before' : m >= 60 ? `${m / 60} hour before` : `${m} min before`);

/** One line for the property's value. */
export function remindSummary(remind: string | undefined, what: 'task' | 'event'): string {
  const own = parseRemind(remind);
  const p = devicePrefs();
  if (!own) {
    if (what === 'event') return p.events.on ? `Default · ${leadName(p.events.lead).toLowerCase()}` : 'Default · off';
    const bits = [p.blocks.on ? `${leadName(p.blocks.lead).toLowerCase()} each block` : '', p.due.on && p.due.hourBefore ? '1 hour before it’s due' : ''].filter(Boolean);
    return `Default${bits.length ? ` · ${bits.join(', ')}` : ' · off'}`;
  }
  if ('none' in own) return 'None';
  if ('before' in own) return what === 'task' ? `${leadName(own.before)} each block` : leadName(own.before);
  return `${fmtMonthDay(own.at.slice(0, 10))} · ${fmtTime(own.at.slice(11, 16))}`;
}

export function RemindEditor({ value, what, onChange }: { value?: string; what: 'task' | 'event'; onChange: (v: string | undefined) => void }) {
  const own = parseRemind(value);
  const [picking, setPicking] = useState(!!own && 'at' in own);
  const at = own && 'at' in own ? own.at : `${ymd(now())}T09:00`;
  const opt = (label: string, v: string | undefined, on: boolean) => (
    <button key={label} type="button" className="chip" aria-pressed={on} onClick={() => { setPicking(false); onChange(v); }}>{label}</button>
  );
  return (
    <div className="remind-edit">
      <div className="row" style={{ gap: 6 }}>
        {opt('Default', undefined, !own && !picking)}
        {opt('None', 'none', !!own && 'none' in own)}
        {LEADS.map((m) => opt(leadName(m), String(m), !!own && 'before' in own && own.before === m))}
        {what === 'task' && <button type="button" className="chip" aria-pressed={picking} onClick={() => { setPicking(true); onChange(at); }}>At a time…</button>}
      </div>
      {what === 'task' && picking && (
        <div className="row" style={{ marginTop: 8 }}>
          <DateField value={at.slice(0, 10)} ariaLabel="Remind on" onChange={(d) => d && onChange(`${d}T${at.slice(11, 16)}`)} />
          <TimeField value={at.slice(11, 16)} ariaLabel="Remind at" onChange={(t) => t && onChange(`${at.slice(0, 10)}T${t}`)} />
        </div>
      )}
      <p className="hint">{what === 'task' ? 'Minutes before apply to each of its time blocks.' : 'Applies to every meeting.'} Default follows Settings → Notifications on each device.</p>
    </div>
  );
}
