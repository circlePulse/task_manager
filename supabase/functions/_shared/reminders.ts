// Which reminders are due now. Self-contained (no imports) because the same file runs in two
// places: the app (reminders while it's open) and the Supabase function that sends push
// notifications when it's closed (copied to supabase/functions/_shared/reminders.ts; a test
// checks the copies match). The iPhone app has the same rules in Swift (ios/Planner/Reminders.swift);
// spec/fixtures/reminders.json holds cases both check.
//
// What to be reminded of is each device's own choice (DevicePrefs, kept on the device and sent
// with its push subscription). A task or event can say for itself (its `remind` field, synced).

/** The old, synced choices (settings.notify): only used to start a device's own choices. */
export interface NotifyPrefs {
  focus: boolean;
  blocks: boolean;
  due: boolean;
  dueAt: string;
  lead: number;
}
export const DEFAULT_NOTIFY: NotifyPrefs = { focus: true, blocks: true, due: true, dueAt: '20:00', lead: 5 };

/** One device's notification choices. */
export interface DevicePrefs {
  on: boolean;
  blocks: { on: boolean; lead: number; ends: boolean };
  events: { on: boolean; lead: number; classes: boolean; routines: boolean; oneoff: boolean };
  focus: { on: boolean; lead: number };
  due: { on: boolean; atTime: boolean; hourBefore: boolean; dayBefore: boolean };
  morning: { on: boolean; at: string };
  evening: { on: boolean; at: string };
  timer: boolean;
  /** Spaces left out (their tasks and events don't remind). */
  mutedSpaces: string[];
  /** Nothing in these hours except the timer (and, on iPhone, Time Sensitive kinds). */
  quiet: { on: boolean; from: string; to: string; weekends: boolean };
  /** iPhone: these come through a Focus mode. */
  timeSensitive: { blocks: boolean; timer: boolean; dueToday: boolean };
  /** iPhone: the app icon shows how many are left today. */
  badge: boolean;
}

export const DEFAULT_PREFS: DevicePrefs = {
  on: true,
  blocks: { on: true, lead: 5, ends: false },
  events: { on: true, lead: 10, classes: true, routines: false, oneoff: true },
  focus: { on: true, lead: 0 },
  due: { on: true, atTime: false, hourBefore: true, dayBefore: false },
  morning: { on: false, at: '08:30' },
  evening: { on: true, at: '20:00' },
  timer: true,
  mutedSpaces: [],
  quiet: { on: false, from: '23:00', to: '07:00', weekends: false },
  timeSensitive: { blocks: true, timer: true, dueToday: false },
  badge: true,
};

/** Fill in missing choices (older saved copies), each group on its own. */
export function withDefaults(p?: Partial<DevicePrefs> | null, legacy?: Partial<NotifyPrefs>): DevicePrefs {
  const d = DEFAULT_PREFS;
  const start: DevicePrefs = legacy ? {
    ...d,
    blocks: { ...d.blocks, on: legacy.blocks ?? d.blocks.on, lead: legacy.lead ?? d.blocks.lead },
    focus: { ...d.focus, on: legacy.focus ?? d.focus.on, lead: legacy.lead ?? d.focus.lead },
    evening: { on: legacy.due ?? d.evening.on, at: legacy.dueAt ?? d.evening.at },
  } : d;
  if (!p) return start;
  return {
    ...start, ...p,
    blocks: { ...start.blocks, ...p.blocks }, events: { ...start.events, ...p.events }, focus: { ...start.focus, ...p.focus },
    due: { ...start.due, ...p.due }, morning: { ...start.morning, ...p.morning }, evening: { ...start.evening, ...p.evening },
    quiet: { ...start.quiet, ...p.quiet }, timeSensitive: { ...start.timeSensitive, ...p.timeSensitive },
    mutedSpaces: p.mutedSpaces ?? start.mutedSpaces,
  };
}

interface Range { start: string; end: string }
type Week = Record<string, Range[]>;

/** One meeting of an event on a day (the caller expands repeats). */
export interface Meeting {
  id: string; // the event's id
  title: string;
  start: string; // YYYY-MM-DDTHH:MM
  end: string;
  location?: string;
  kind: 'class' | 'recurring' | 'custom';
  spaceId?: string;
  remind?: string;
}

export interface ReminderData {
  tasks: { id: string; title: string; status: string; dueAt?: string; doDate?: string; spaceId?: string; parentId?: string; remind?: string; deletedAt?: string }[];
  blocks: { id: string; taskId: string; start: string; end: string; doneAt?: string; deletedAt?: string }[];
  /** Meetings on the day asked about and the next (for "1 day before"). */
  meetings?: Meeting[];
  focus?: Week;
  overrides: { from: string; to: string; ranges: Week; block?: string; deletedAt?: string }[];
  timer?: { mode: string; taskId?: string; phase?: string; phaseStartedAt?: string; pausedAt?: string; elapsedBeforeMs?: number };
  pomodoro: { work: number; short: number; long: number };
  prefs: DevicePrefs;
}

export type ReminderKind = 'block' | 'blockEnd' | 'event' | 'focus' | 'due' | 'morning' | 'evening' | 'timer' | 'custom';
export interface Reminder { key: string; title: string; body: string; url?: string; kind: ReminderKind; taskId?: string }

const toMin = (hm: string) => +hm.slice(0, 2) * 60 + +hm.slice(3, 5);
const hm = (m: number) => `${Math.floor(m / 60) % 12 || 12}:${String(m % 60).padStart(2, '0')} ${m < 720 ? 'AM' : 'PM'}`;
function addDay(date: string, n: number) {
  const d = new Date(Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10) + n));
  return d.toISOString().slice(0, 10);
}
function weekday(date: string) {
  return new Date(Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10))).getUTCDay();
}
/** A local datetime moved by some minutes (crossing midnight as needed). */
function shift(dt: string, by: number): { date: string; min: number } {
  let date = dt.slice(0, 10);
  let min = toMin(dt.slice(11, 16)) + by;
  while (min < 0) { min += 1440; date = addDay(date, -1); }
  while (min >= 1440) { min -= 1440; date = addDay(date, 1); }
  return { date, min };
}
const leadText = (n: number) => (n >= 1440 ? (n === 1440 ? 'Tomorrow' : `In ${n / 1440} days`) : n >= 60 ? `In ${n / 60 === 1 ? '1 hour' : `${n / 60} hours`}` : `In ${n} min`);

/** Focus ranges on a date: a date override if one covers it (custom days before a block's, latest start, then shortest), else the week. */
function focusOn(date: string, data: ReminderData): Range[] {
  let best: ReminderData['overrides'][number] | undefined;
  for (const o of data.overrides) {
    if (o.deletedAt || date < o.from || date > o.to) continue;
    if (best && !o.block !== !best.block) { if (best.block) best = o; continue; }
    if (!best || o.from > best.from || (o.from === best.from && o.to < best.to)) best = o;
  }
  const ranges = [...((best ? best.ranges : data.focus ?? {})[String(weekday(date))] ?? [])].sort((a, b) => a.start.localeCompare(b.start));
  const out: Range[] = [];
  for (const r of ranges) {
    const last = out[out.length - 1];
    if (last && r.start <= last.end) { if (r.end > last.end) last.end = r.end; } else out.push({ ...r });
  }
  return out;
}

/** Inside quiet hours at this date and minute. */
export function isQuiet(p: DevicePrefs, date: string, min: number): boolean {
  if (!p.quiet.on) return false;
  const wd = weekday(date);
  if (p.quiet.weekends && (wd === 0 || wd === 6)) return true;
  const a = toMin(p.quiet.from), b = toMin(p.quiet.to);
  return a <= b ? min >= a && min < b : min >= a || min < b;
}

/** How a task or event's own setting reads: none, minutes before, or a time. */
export function parseRemind(r?: string): { none: true } | { before: number } | { at: string } | null {
  if (!r) return null;
  if (r === 'none') return { none: true };
  if (/^\d+$/.test(r)) return { before: +r };
  if (/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(r)) return { at: r };
  return null;
}

/**
 * The block a timer has already begun: the next one left on `date` for the timer's task (or, on a
 * subtask, its parent), running or paused. You're on it, so it needs no "it's starting".
 */
function begunBlock(data: ReminderData, date: string, minutes: number): string | undefined {
  const on = data.timer?.mode !== 'idle' ? data.timer?.taskId : undefined;
  if (!on) return undefined;
  const parent = data.tasks.find((t) => t.id === on)?.parentId;
  return data.blocks
    .filter((b) => !b.deletedAt && !b.doneAt && (b.taskId === on || b.taskId === parent) && b.start.slice(0, 10) === date && toMin(b.start.slice(11, 16)) >= minutes)
    .sort((a, b) => a.start.localeCompare(b.start))[0]?.id;
}

/**
 * Reminders whose moment falls in [minutes, minutes + windowMin) on `date` (the device's local
 * date and time). `nowMs` is the current instant (for the running timer).
 */
export function dueReminders(data: ReminderData, date: string, minutes: number, nowMs: number, windowMin: number): Reminder[] {
  const p = data.prefs;
  if (!p.on) return [];
  const out: Reminder[] = [];
  const hit = (d: string, m: number) => d === date && m >= minutes && m < minutes + windowMin;
  const muted = new Set(p.mutedSpaces);
  const live = data.tasks.filter((t) => !t.deletedAt);
  const tasks = new Map(live.map((t) => [t.id, t]));
  const spaceOf = (t: ReminderData['tasks'][number]) => t.spaceId ?? (t.parentId ? tasks.get(t.parentId)?.spaceId : undefined);
  /** An open task in a space this device hears, not set to "None". */
  const heard = (t: ReminderData['tasks'][number]) => {
    const own = parseRemind(t.remind);
    return t.status !== 'done' && !muted.has(spaceOf(t) ?? '') && !(own && 'none' in own);
  };

  // Focus hours
  if (p.focus.on) {
    for (const r of focusOn(date, data)) {
      if (!hit(date, toMin(r.start) - p.focus.lead)) continue;
      out.push({ kind: 'focus', key: `focus:${date}:${r.start}`, title: p.focus.lead ? `Focus hours in ${p.focus.lead} min` : 'Focus hours are starting', body: `${hm(toMin(r.start))}–${hm(toMin(r.end))}. Time to put the phone away.` });
    }
  }

  // Time blocks (a task's own "minutes before" wins over the device's)
  const begun = begunBlock(data, date, minutes);
  for (const b of data.blocks) {
    if (b.deletedAt || b.doneAt) continue;
    const t = tasks.get(b.taskId);
    if (!t || !heard(t)) continue;
    const own = parseRemind(t.remind);
    const lead = own && 'before' in own ? own.before : p.blocks.lead;
    if (b.id !== begun && (p.blocks.on || (own && 'before' in own))) {
      const s = shift(b.start, -lead);
      if (hit(s.date, s.min)) out.push({ kind: 'block', taskId: t.id, key: `block:${b.id}:${b.start}`, title: lead ? `${leadText(lead)}: ${t.title}` : `Now: ${t.title}`, body: `${hm(toMin(b.start.slice(11, 16)))}–${hm(toMin(b.end.slice(11, 16)))}`, url: `/?task=${t.id}` });
    }
    if (p.blocks.on && p.blocks.ends && hit(b.end.slice(0, 10), toMin(b.end.slice(11, 16)))) {
      out.push({ kind: 'blockEnd', taskId: t.id, key: `blockend:${b.id}:${b.end}`, title: `Block over: ${t.title}`, body: 'Done, or keep going?', url: `/?task=${t.id}` });
    }
  }

  // A task's own reminder at a set time
  for (const t of live) {
    const own = parseRemind(t.remind);
    if (!own || !('at' in own) || t.status === 'done') continue;
    if (hit(own.at.slice(0, 10), toMin(own.at.slice(11, 16)))) out.push({ kind: 'custom', taskId: t.id, key: `at:${t.id}:${own.at}`, title: t.title, body: 'Reminder', url: `/?task=${t.id}` });
  }

  // Events and classes
  for (const e of data.meetings ?? []) {
    if (muted.has(e.spaceId ?? '')) continue;
    const own = parseRemind(e.remind);
    if (own && 'none' in own) continue;
    const kindOn = e.kind === 'class' ? p.events.classes : e.kind === 'recurring' ? p.events.routines : p.events.oneoff;
    if (!(own && 'before' in own) && !(p.events.on && kindOn)) continue;
    const lead = own && 'before' in own ? own.before : p.events.lead;
    const s = shift(e.start, -lead);
    if (!hit(s.date, s.min)) continue;
    const time = hm(toMin(e.start.slice(11, 16)));
    out.push({ kind: 'event', key: `event:${e.id}:${e.start}`, title: lead ? `${e.title} at ${time}` : `Now: ${e.title}`, body: [e.location, lead ? leadText(lead).toLowerCase() : `${time}–${hm(toMin(e.end.slice(11, 16)))}`].filter(Boolean).join(' · ') });
  }

  // Due dates with a time
  if (p.due.on) {
    for (const t of live) {
      if (!t.dueAt || t.dueAt.length < 16 || !heard(t)) continue;
      const opts: [boolean, number, string][] = [[p.due.atTime, 0, 'Due now'], [p.due.hourBefore, -60, 'Due in 1 hour'], [p.due.dayBefore, -1440, 'Due tomorrow']];
      for (const [on, by, label] of opts) {
        if (!on) continue;
        const s = shift(t.dueAt, by);
        if (hit(s.date, s.min)) out.push({ kind: 'due', taskId: t.id, key: `due:${t.id}:${t.dueAt}:${by}`, title: `${label}: ${t.title}`, body: `Due ${hm(toMin(t.dueAt.slice(11, 16)))}`, url: `/?task=${t.id}` });
      }
    }
  }

  // Morning: what's planned today
  if (p.morning.on && hit(date, toMin(p.morning.at))) {
    const today = live.filter((t) => t.status === 'open' && !muted.has(spaceOf(t) ?? '') && (t.doDate === date || data.blocks.some((b) => !b.deletedAt && b.taskId === t.id && b.start.startsWith(date))));
    const first = data.blocks.filter((b) => !b.deletedAt && !b.doneAt && b.start.startsWith(date) && tasks.get(b.taskId)?.status === 'open').map((b) => b.start).sort()[0];
    if (today.length) out.push({ kind: 'morning', key: `morning:${date}`, title: `${today.length} planned today`, body: [first ? `First block ${hm(toMin(first.slice(11, 16)))}` : '', today.slice(0, 3).map((t) => t.title).join(', ') + (today.length > 3 ? '…' : '')].filter(Boolean).join(' · ') });
  }

  // Evening: what's due tomorrow
  if (p.evening.on && hit(date, toMin(p.evening.at))) {
    const tomorrow = addDay(date, 1);
    const due = live.filter((t) => t.status === 'open' && t.dueAt?.slice(0, 10) === tomorrow && !muted.has(spaceOf(t) ?? ''));
    if (due.length) {
      out.push({
        kind: 'evening', key: `due:${date}`,
        title: due.length === 1 ? 'Due tomorrow: 1 task' : `Due tomorrow: ${due.length} tasks`,
        body: due.slice(0, 4).map((t) => t.title).join(' · ') + (due.length > 4 ? ` and ${due.length - 4} more` : ''),
      });
    }
  }

  // The timer's phase ending
  const t = data.timer;
  if (p.timer && t && t.mode === 'pomodoro' && !t.pausedAt && t.phaseStartedAt) {
    const len = (t.phase === 'short' ? data.pomodoro.short : t.phase === 'long' ? data.pomodoro.long : data.pomodoro.work) * 60000;
    const endMs = Date.parse(t.phaseStartedAt) + len - (t.elapsedBeforeMs ?? 0);
    if (endMs >= nowMs && endMs < nowMs + windowMin * 60000) {
      const task = t.taskId ? tasks.get(t.taskId) : undefined;
      out.push(t.phase === 'work'
        ? { kind: 'timer', key: `timer:${t.phaseStartedAt}`, title: 'Pomodoro done. Take a break.', body: task ? task.title : 'Nice work.' }
        : { kind: 'timer', key: `timer:${t.phaseStartedAt}`, title: 'Break over', body: 'Ready for the next round?' });
    }
  }

  // Quiet hours hold everything but the timer.
  return out.filter((r) => r.kind === 'timer' || !isQuiet(p, date, minutes));
}
