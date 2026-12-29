// Commands for search's ">" mode: jump around, create things, run the timer, flip settings.
// Commands that need details (Add class, Add event, Go to date, Start pomodoro on) are flows:
// a few questions asked one at a time in the same box, with a preview of what will be made.
import type { ReactNode } from 'react';
import { courseById, getSettings, newId, now, saveSettings, spaceById, store, useSettings, useStore, useTimer } from '../data/app';
import { addMeeting, termsOf } from '../data/terms';
import { isRunning, pauseTimer, resumeTimer, skipBreak, startTimer, stopTimer } from '../data/timer';
import type { Space, Task } from '../data/types';
import { aliasFor } from '../lib/alias';
import { WEEKDAY_SHORT, dayName, fmtMonthDay, fmtRange, fmtTime, ymd } from '../lib/dates';
import { expandEvents, ruleWeekdays, weeklyRule } from '../lib/recur';
import { fold } from '../lib/search';
import { defaultTerm } from '../lib/terms';
import { readDay, readWhen, type When } from '../lib/when';
import { sc } from './common';
import {
  ArrowRight, BookOpen, Calendar, CalendarDays, CircleHelp, ClipboardCheck, Moon, Pause, Play, Plus, SkipForward, SlidersHorizontal,
  Square, SquareCheckBig, TimerIcon, ic,
} from './icons';
import { VIEWS, YEAR_LAYOUTS, getUI, setUI, setView, toast, useUI } from './state';

/** What running a row does to the palette: nothing returned closes it. */
export type Outcome = void | 'stay' | { flow: Flow } | { mode: 'add' | 'cmd'; text?: string };

export interface Row {
  key: string;
  group: string;
  icon: ReactNode;
  title: ReactNode;
  /** Plain text the query is matched against (defaults to nothing: always shown). */
  words?: string;
  sub?: ReactNode;
  meta?: ReactNode;
  /** A shortcut key, shown at the right. */
  keys?: string;
  /** A space colour: a dot instead of the icon. */
  color?: string;
  run: () => Outcome;
}

// ---------- flows ----------

export type Values = Record<string, unknown>;
export interface StepOption { key: string; title: ReactNode; sub?: ReactNode; meta?: ReactNode; color?: string; icon?: ReactNode; value: unknown }
export interface Step {
  key: string;
  label: string;
  placeholder: string;
  icon: ReactNode;
  optional?: boolean;
  /** Text to start the step with (the alias made from the class name). */
  initial?: (v: Values) => string;
  /** Pick from a list; what's typed filters it. */
  options?: (q: string, v: Values) => StepOption[];
  /** Read what's typed; a message when it can't be read. */
  read?: (text: string, v: Values) => { value: unknown } | { error: string };
  /** Several answers (meeting times): Enter with text adds one, Enter on an empty box goes on. */
  many?: boolean;
}
export interface Flow {
  title: string;
  /** "Create class", "Go". */
  done: string;
  steps: Step[];
  preview: (v: Values, draft: string, step: Step) => ReactNode;
  finish: (v: Values) => void;
}

const today = () => ymd(now());
const spacesList = () => store.all('spaces').filter((s) => !s.archived).sort((a, b) => a.order - b.order);
const spaceOptions = (q: string, first?: (s: Space) => boolean): StepOption[] => {
  const list = spacesList().filter((s) => !q || fold(s.name).includes(fold(q)));
  if (first) list.sort((a, b) => Number(first(b)) - Number(first(a)));
  return list.map((s) => ({ key: s.id, title: s.name, color: s.color, meta: s.termSystem ? `${s.termSystem}s` : '', value: s.id }));
};
const whenLabel = (w: When, oneOff = false) =>
  `${oneOff && w.date ? `${dayName(w.date)}, ${fmtMonthDay(w.date)}` : w.days.map((d) => WEEKDAY_SHORT[d]).join(', ')} · ${fmtRange(w.start, w.end)}`;

const Chip = ({ children }: { children: ReactNode }) => <span className="pal-chip">{children}</span>;
const Card = ({ head, children }: { head: string; children: ReactNode }) => <div className="pal-card"><div className="pal-card-h">{head}</div>{children}</div>;

const addClassFlow = (): Flow => ({
  title: 'Add class',
  done: 'Create class',
  steps: [
    { key: 'name', label: 'Name', placeholder: 'Class name, e.g. ICS 46', icon: <BookOpen {...ic} /> },
    {
      key: 'space', label: 'Space', placeholder: 'Which space?', icon: <SlidersHorizontal {...ic} />,
      options: (q) => spaceOptions(q, (s) => s.id === getUI().filter || !!s.termSystem),
    },
    { key: 'alias', label: 'Quick-add alias', placeholder: 'A short word for quick add', icon: <BookOpen {...ic} />, initial: (v) => aliasFor(String(v.name ?? '')),
      read: (t) => (/\s/.test(t.trim()) ? { error: 'One word, no spaces' } : { value: t.trim().toLowerCase() }) },
    {
      key: 'times', label: 'Meeting times', placeholder: 'mon wed 10am-11:20 (optional; add one at a time)', icon: <CalendarDays {...ic} />, optional: true, many: true,
      read: (t) => { const w = readWhen(t, today()); return w?.days.length ? { value: w } : { error: 'Try “mon wed 10am-11:20” or “tue thu 2-3:20pm”' }; },
    },
  ],
  preview: (v, draft, step) => {
    const sp = spaceById(v.space as string);
    const term = sp?.termSystem ? defaultTerm(termsOf(sp.id), today()) : undefined;
    const times = [...((v.times as When[]) ?? [])];
    const live = step.key === 'times' && draft ? readWhen(draft, today()) : null;
    const name = String(v.name ?? (step.key === 'name' ? draft : '')) || 'New class';
    const alias = String(v.alias ?? (step.key === 'alias' ? draft : '') ?? '');
    return (
      <Card head="New class">
        <div className="pal-card-t" style={sc(sp?.color)}><b dir="auto">{name}</b>
          {sp && <span className="muted"><i className="dot" /> {sp.name}{term ? ` · ${term.name}` : ''}</span>}
          {alias && <span className="muted">{sp && '· '}alias <code>{alias}</code></span>}</div>
        {(times.length > 0 || live) && <div className="pal-chips">{times.map((w, i) => <Chip key={i}><CalendarDays {...ic} size={12} />{whenLabel(w)}</Chip>)}{live && live.days.length > 0 && <Chip><CalendarDays {...ic} size={12} /><span className="muted">{whenLabel(live)}</span></Chip>}</div>}
      </Card>
    );
  },
  finish: (v) => {
    const sp = spaceById(v.space as string);
    if (!sp) return;
    const term = sp.termSystem ? defaultTerm(termsOf(sp.id), today()) : undefined;
    const id = newId();
    const name = String(v.name).trim();
    store.write('courses', id, { name, alias: String(v.alias || aliasFor(name)), spaceId: sp.id, termIds: term ? [term.id] : undefined });
    const c = courseById(id);
    if (c) for (const w of (v.times as When[]) ?? []) addMeeting(c, w.days, w.start, w.end);
    toast(`Added ${name}${term ? ` to ${term.name}` : ''}`);
  },
});

const addEventFlow = (): Flow => ({
  title: 'Add event',
  done: 'Create event',
  steps: [
    { key: 'title', label: 'Name', placeholder: 'Event name, e.g. Study circle', icon: <Calendar {...ic} /> },
    {
      key: 'when', label: 'When', placeholder: 'fri 7pm-8pm, every mon 6am, dec 12 3-5pm', icon: <CalendarDays {...ic} />,
      read: (t) => { const w = readWhen(t, today()); return w ? { value: w } : { error: 'Try “fri 7pm-8pm”, “every mon 6-7am” or “dec 12 3-5pm”' }; },
    },
    { key: 'space', label: 'Space', placeholder: 'Which space?', icon: <SlidersHorizontal {...ic} />, options: (q) => spaceOptions(q, (s) => s.id === getUI().filter || /personal/i.test(s.name)) },
  ],
  preview: (v, draft, step) => {
    const w = (v.when as When | undefined) ?? (step.key === 'when' && draft ? readWhen(draft, today()) : null);
    const sp = spaceById(v.space as string);
    return (
      <Card head="New event">
        <div className="pal-card-t" style={sc(sp?.color)}><b dir="auto">{String(v.title ?? (step.key === 'title' ? draft : '')) || 'New event'}</b>{sp && <span className="muted"><i className="dot" /> {sp.name}</span>}</div>
        {w && <div className="pal-chips"><Chip><CalendarDays {...ic} size={12} />{w.weekly ? `Every ${whenLabel(w)}` : whenLabel(w, true)}</Chip></div>}
      </Card>
    );
  },
  finish: (v) => {
    const w = v.when as When;
    const sp = spaceById(v.space as string);
    if (!w || !sp) return;
    const id = newId();
    const title = String(v.title).trim();
    const day = w.weekly ? today() : (w.date ?? today());
    store.write('events', id, {
      spaceId: sp.id, kind: w.weekly ? 'recurring' : 'custom', title,
      start: `${day}T${w.start}`, end: `${day}T${w.end}`, rrule: w.weekly ? weeklyRule(w.days) : undefined,
    });
    toast(`Added ${title}`);
  },
});

const goToFlow = (): Flow => ({
  title: 'Go to date',
  done: 'Go',
  steps: [{
    key: 'date', label: 'Date', placeholder: 'fri, dec 12, next mon, 3/14…', icon: <ArrowRight {...ic} />,
    read: (t) => { const d = readDay(t, today()); return d ? { value: d } : { error: 'Try “fri”, “next mon”, “dec 12” or “3/14”' }; },
  }],
  preview: (_v, draft) => {
    const d = readDay(draft, today());
    return <Card head="Go to">{d ? <div className="pal-card-t"><b>{dayName(d)}, {fmtMonthDay(d)}</b><span className="muted"> · {d === today() ? 'today' : d > today() ? 'ahead' : 'past'}</span></div> : <span className="muted">Type a day</span>}</Card>;
  },
  finish: (v) => setUI({ date: v.date as string, routine: false }),
});

const pomodoroFlow = (): Flow => ({
  title: 'Start pomodoro',
  done: 'Start',
  steps: [{
    key: 'task', label: 'Task', placeholder: 'Which task?', icon: <TimerIcon {...ic} />,
    options: (q) => {
      const t = today();
      const open = store.all('tasks').filter((x) => x.status === 'open' && !x.deletedAt && (!q || fold(x.title).includes(fold(q))));
      const rank = (x: Task) => (x.doDate && x.doDate <= t ? 0 : x.doDate ? 1 : 2);
      open.sort((a, b) => rank(a) - rank(b) || (a.doDate ?? '').localeCompare(b.doDate ?? '') || a.order - b.order);
      return open.slice(0, 8).map((x) => ({ key: x.id, title: x.title, color: spaceById(x.spaceId)?.color, meta: x.doDate && x.doDate <= t ? 'today' : x.doDate ? `${dayName(x.doDate)} ${fmtMonthDay(x.doDate)}` : '', value: x.id }));
    },
  }],
  preview: () => <Card head="Pomodoro"><span className="muted">{getSettings().pomodoro.work} minutes on the task you pick</span></Card>,
  finish: (v) => startTimer(v.task as string),
});

// ---------- the command list ----------

const SECTIONS: [string, string][] = [
  ['spaces', 'Spaces'], ['classes', 'Classes'], ['events', 'Events'], ['focus', 'Focus hours'], ['timer', 'Timer'],
  ['notifications', 'Notifications'], ['calendar', 'Calendar'], ['appearance', 'Appearance'], ['account', 'Account'],
];
const THEMES = ['light', 'dark', 'system'] as const;

/** Every command, for the current state (the timer's, the settings'). */
export function useCommands(): Row[] {
  const settings = useSettings();
  const timer = useTimer();
  const { showFocus, view, yearLayout } = useUI();
  const rows: Row[] = [];
  const add = (r: Omit<Row, 'words'> & { words?: string }) => rows.push({ ...r, words: r.words ?? String(r.title) });

  add({ key: 'go-date', group: 'Go', icon: <ArrowRight {...ic} />, title: 'Go to date…', meta: 'jump the calendar', run: () => ({ flow: goToFlow() }) });
  add({ key: 'go-today', group: 'Go', icon: <ArrowRight {...ic} />, title: 'Today', keys: 't', run: () => setUI({ date: today(), routine: false }) });
  for (const [i, v] of VIEWS.entries()) {
    if (v !== view) add({ key: `go-${v}`, group: 'Go', icon: <CalendarDays {...ic} />, title: `${v[0].toUpperCase()}${v.slice(1)} view`, words: `${v} view calendar`, keys: String(i + 1), run: () => { setView(v, today()); setUI({ routine: false }); } });
  }
  for (const l of YEAR_LAYOUTS) {
    if (view !== 'year' || l !== yearLayout) add({ key: `go-year-${l}`, group: 'Go', icon: <CalendarDays {...ic} />, title: `Year view: ${l[0].toUpperCase()}${l.slice(1)}`, words: `year view layout ${l}${l === 'rows' ? ' wall planner' : l === 'timeline' ? ' tracked hours' : ''}`, run: () => { setView('year', today()); setUI({ yearLayout: l, routine: false }); } });
  }
  add({ key: 'go-routine', group: 'Go', icon: <CalendarDays {...ic} />, title: 'My week', words: 'my week routine routines focus hours weekly classes terms events', keys: 'r', run: () => setUI({ routine: true }) });

  add({ key: 'new-task', group: 'Create', icon: <SquareCheckBig {...ic} />, title: 'Add task', words: 'add new task', keys: '+', run: () => ({ mode: 'add' }) });
  add({ key: 'new-class', group: 'Create', icon: <BookOpen {...ic} />, title: 'Add class…', words: 'add new class course', meta: 'name, space, alias, times', run: () => ({ flow: addClassFlow() }) });
  add({ key: 'new-event', group: 'Create', icon: <Calendar {...ic} />, title: 'Add event…', words: 'add new event routine', meta: 'one-off or weekly', run: () => ({ flow: addEventFlow() }) });
  add({ key: 'new-term', group: 'Create', icon: <CalendarDays {...ic} />, title: 'Plan a term…', words: 'add new term plan quarter semester', meta: 'in Settings › Classes', run: () => setUI({ settings: 'classes' }) });
  add({ key: 'new-space', group: 'Create', icon: <Plus {...ic} />, title: 'Add space…', words: 'add new space', meta: 'in Settings › Spaces', run: () => setUI({ settings: 'spaces' }) });

  if (timer.mode === 'idle') {
    add({ key: 't-pomo', group: 'Timer', icon: <TimerIcon {...ic} />, title: 'Start pomodoro on…', words: 'start pomodoro timer', meta: 'pick a task', run: () => ({ flow: pomodoroFlow() }) });
    add({ key: 't-watch', group: 'Timer', icon: <TimerIcon {...ic} />, title: 'Start a plain timer', words: 'start stopwatch timer', meta: 'counts up, not tracked', run: () => startTimer(undefined, 'stopwatch') });
  } else {
    const on = store.get('tasks', timer.taskId ?? '')?.title;
    add({ key: 't-pause', group: 'Timer', icon: isRunning(timer) ? <Pause {...ic} /> : <Play {...ic} />, title: isRunning(timer) ? 'Pause timer' : 'Resume timer', words: 'pause resume timer', meta: on, keys: 'Space', run: () => (isRunning(timer) ? pauseTimer() : resumeTimer()) });
    add({ key: 't-stop', group: 'Timer', icon: <Square {...ic} />, title: 'Stop timer', words: 'stop timer end', run: () => stopTimer() });
    if (timer.phase === 'short' || timer.phase === 'long') add({ key: 't-skip', group: 'Timer', icon: <SkipForward {...ic} />, title: 'Skip break', words: 'skip break timer', run: () => skipBreak() });
  }

  add({
    key: 's-theme', group: 'Settings', icon: <Moon {...ic} />, title: 'Theme', words: 'theme dark light mode appearance',
    meta: <span className="pal-seg">{THEMES.map((t) => <b key={t} aria-current={settings.theme === t}>{t[0].toUpperCase() + t.slice(1)}</b>)}</span>,
    run: () => { saveSettings({ theme: THEMES[(THEMES.indexOf(settings.theme) + 1) % 3] }); return 'stay'; },
  });
  add({
    key: 'show-focus', group: 'Settings', icon: <SlidersHorizontal {...ic} />, title: 'Show focus hours in Week view', words: 'show hide focus hours week',
    meta: <span className="pal-switch" aria-checked={showFocus} role="switch" />, run: () => { setUI({ showFocus: !showFocus }); return 'stay'; },
  });
  add({
    key: 's-week', group: 'Settings', icon: <CalendarDays {...ic} />, title: 'Week starts on Monday', words: 'week starts monday sunday',
    meta: <span className="pal-switch" aria-checked={settings.weekStart === 1} role="switch" />, run: () => { saveSettings({ weekStart: settings.weekStart === 1 ? 0 : 1 }); return 'stay'; },
  });
  for (const [id, label] of SECTIONS) {
    add({ key: `s-${id}`, group: 'Settings', icon: <SlidersHorizontal {...ic} />, title: `Settings › ${label}`, words: `settings ${label} open`, run: () => setUI({ settings: id }) });
  }

  add({ key: 'a-review', group: 'App', icon: <ClipboardCheck {...ic} />, title: 'End-of-day review', words: 'review end of day', run: () => setUI({ review: true }) });
  add({ key: 'a-help', group: 'App', icon: <CircleHelp {...ic} />, title: 'Help and manual', words: 'help manual keyboard shortcuts', keys: '?', run: () => setUI({ help: true }) });
  return rows;
}

/** Event commands for a query: edit it, or skip today's when it happens today. */
export function useEventCommands(q: string): Row[] {
  const events = useStore((s) => s.all('events'));
  if (!q.trim()) return [];
  const words = fold(q).split(/\s+/).filter(Boolean);
  const t = today();
  const todays = new Set(expandEvents(events, t, t).map((o) => o.event.id));
  const out: Row[] = [];
  for (const ev of events) {
    const title = fold(ev.title);
    if (!words.every((w) => title.includes(w) || 'edit skip'.includes(w))) continue;
    // Classes have their own search row; their meetings can still be skipped.
    if (!ev.courseId) out.push({ key: `ev-edit-${ev.id}`, group: 'Events', icon: <Calendar {...ic} />, title: `Edit ${ev.title}…`, run: () => setUI({ settings: `event:${ev.id}` }) });
    if (ev.rrule && todays.has(ev.id) && !ev.exdates?.includes(t)) {
      out.push({
        key: `ev-skip-${ev.id}`, group: 'Events', icon: <SkipForward {...ic} />, title: `Skip ${ev.title} today`, run: () => {
          store.write('events', ev.id, { exdates: [...(ev.exdates ?? []), t] });
          toast(`Skipped ${ev.title} today`, () => store.write('events', ev.id, { exdates: (store.get('events', ev.id)?.exdates ?? []).filter((d) => d !== t) }));
        },
      });
    }
    if (out.length >= 6) break;
  }
  return out;
}

/** Rows whose words contain every query word (all rows for an empty query). */
export function filterRows(rows: Row[], q: string): Row[] {
  const words = fold(q).split(/\s+/).filter(Boolean);
  if (!words.length) return rows;
  return rows.filter((r) => { const w = fold(r.words ?? ''); return words.every((x) => w.includes(x)); });
}

/** A class's meeting times in a few words: "Mon, Wed 10:00 AM". */
export function meetingSummary(courseId: string): string {
  const m = store.all('events').filter((e) => e.courseId === courseId);
  if (!m.length) return '';
  const first = m[0];
  const days = [...new Set(m.flatMap((e) => ruleWeekdays(e.rrule)))].sort();
  return `${days.map((d) => WEEKDAY_SHORT[d]).join(', ')} ${fmtTime(first.start.slice(11, 16))}`.trim();
}

/** An event's time in a few words: "Fridays 8:00 PM" or "Sat, Dec 12 · 3:00 PM". */
export function eventSummary(ev: { rrule?: string; start: string }): string {
  const time = fmtTime(ev.start.slice(11, 16));
  if (ev.rrule) {
    const days = /FREQ=DAILY/.test(ev.rrule) ? [] : ruleWeekdays(ev.rrule);
    return days.length ? `${days.map((d) => WEEKDAY_SHORT[d]).join(', ')} · ${time}` : `Every day · ${time}`;
  }
  const d = ev.start.slice(0, 10);
  return `${dayName(d)}, ${fmtMonthDay(d)} · ${time}`;
}
