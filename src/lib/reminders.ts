// Which reminders are due now. Self-contained (no imports) because the same file runs in two
// places: the app (reminders while it's open) and the Supabase function that sends push
// notifications when it's closed (copied to supabase/functions/_shared/reminders.ts; a test
// checks the copies match).

export interface NotifyPrefs {
  focus: boolean; // focus hours starting
  blocks: boolean; // time blocks starting
  due: boolean; // evening summary of what's due tomorrow
  dueAt: string; // HH:MM for that summary
  lead: number; // minutes of warning before focus hours and blocks
}

export const DEFAULT_NOTIFY: NotifyPrefs = { focus: true, blocks: true, due: true, dueAt: '20:00', lead: 5 };

interface Range { start: string; end: string }
type Week = Record<string, Range[]>;
export interface ReminderData {
  tasks: { id: string; title: string; status: string; dueAt?: string; doDate?: string; deletedAt?: string }[];
  blocks: { id: string; taskId: string; start: string; end: string; deletedAt?: string }[];
  focus?: Week;
  overrides: { from: string; to: string; ranges: Week; deletedAt?: string }[];
  timer?: { mode: string; taskId?: string; phase?: string; phaseStartedAt?: string; pausedAt?: string; elapsedBeforeMs?: number };
  pomodoro: { work: number; short: number; long: number };
  notify: NotifyPrefs;
}

export interface Reminder { key: string; title: string; body: string; url?: string }

const toMin = (hm: string) => +hm.slice(0, 2) * 60 + +hm.slice(3, 5);
const hm = (m: number) => `${Math.floor(m / 60) % 12 || 12}:${String(m % 60).padStart(2, '0')} ${m < 720 ? 'AM' : 'PM'}`;
function addDay(date: string, n: number) {
  const d = new Date(Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10) + n));
  return d.toISOString().slice(0, 10);
}
function weekday(date: string) {
  return new Date(Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10))).getUTCDay();
}

/** Focus ranges on a date: a date override if one covers it (latest start, then shortest), else the week. */
function focusOn(date: string, data: ReminderData): Range[] {
  let best: ReminderData['overrides'][number] | undefined;
  for (const o of data.overrides) {
    if (o.deletedAt || date < o.from || date > o.to) continue;
    if (!best || o.from > best.from || (o.from === best.from && o.to < best.to)) best = o;
  }
  const ranges = [...((best ? best.ranges : data.focus ?? {})[String(weekday(date))] ?? [])].sort((a, b) => a.start.localeCompare(b.start));
  // Merge touching ranges, so back-to-back stretches are one start.
  const out: Range[] = [];
  for (const r of ranges) {
    const last = out[out.length - 1];
    if (last && r.start <= last.end) { if (r.end > last.end) last.end = r.end; } else out.push({ ...r });
  }
  return out;
}

/**
 * Reminders whose moment falls in [now, now + windowMin). `date` and `minutes` are the user's local
 * date and time; `nowMs` is the current instant (for the running timer).
 */
export function dueReminders(data: ReminderData, date: string, minutes: number, nowMs: number, windowMin: number): Reminder[] {
  const out: Reminder[] = [];
  const n = data.notify;
  const inWindow = (m: number) => m >= minutes && m < minutes + windowMin;
  const tasks = new Map(data.tasks.filter((t) => !t.deletedAt).map((t) => [t.id, t]));

  if (n.focus) {
    for (const r of focusOn(date, data)) {
      const at = toMin(r.start) - n.lead;
      if (inWindow(at)) out.push({ key: `focus:${date}:${r.start}`, title: n.lead ? `Focus hours in ${n.lead} minutes` : 'Focus hours are starting', body: `${hm(toMin(r.start))}–${hm(toMin(r.end))}. Time to put the phone away.` });
    }
  }
  if (n.blocks) {
    for (const b of data.blocks) {
      if (b.deletedAt || b.start.slice(0, 10) !== date) continue;
      const t = tasks.get(b.taskId);
      if (!t || t.status === 'done') continue;
      const at = toMin(b.start.slice(11, 16)) - n.lead;
      if (inWindow(at)) out.push({ key: `block:${b.id}:${b.start}`, title: n.lead ? `In ${n.lead} minutes: ${t.title}` : `Now: ${t.title}`, body: `${hm(toMin(b.start.slice(11, 16)))}–${hm(toMin(b.end.slice(11, 16)))}`, url: `/?task=${t.id}` });
    }
  }
  if (n.due && inWindow(toMin(n.dueAt))) {
    const tomorrow = addDay(date, 1);
    const due = [...tasks.values()].filter((t) => t.status === 'open' && t.dueAt?.slice(0, 10) === tomorrow);
    if (due.length) {
      out.push({
        key: `due:${date}`,
        title: due.length === 1 ? 'Due tomorrow: 1 task' : `Due tomorrow: ${due.length} tasks`,
        body: due.slice(0, 4).map((t) => t.title).join(' · ') + (due.length > 4 ? ` and ${due.length - 4} more` : ''),
      });
    }
  }
  const t = data.timer;
  if (t && t.mode === 'pomodoro' && !t.pausedAt && t.phaseStartedAt) {
    const len = (t.phase === 'short' ? data.pomodoro.short : t.phase === 'long' ? data.pomodoro.long : data.pomodoro.work) * 60000;
    const endMs = Date.parse(t.phaseStartedAt) + len - (t.elapsedBeforeMs ?? 0);
    if (endMs >= nowMs && endMs < nowMs + windowMin * 60000) {
      const task = t.taskId ? tasks.get(t.taskId) : undefined;
      out.push(t.phase === 'work'
        ? { key: `timer:${t.phaseStartedAt}`, title: 'Pomodoro done. Take a break.', body: task ? task.title : 'Nice work.' }
        : { key: `timer:${t.phaseStartedAt}`, title: 'Break over', body: 'Ready for the next round?' });
    }
  }
  return out;
}
