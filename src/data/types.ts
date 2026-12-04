import type { NotifyPrefs } from '../lib/reminders';

export type ID = string;

/** Fields every synced record carries. */
export interface Meta {
  id: ID;
  updatedAt: string;
  deletedAt?: string;
}

export interface Space extends Meta {
  name: string;
  /** Label for filter chips; defaults to the first word of the name. */
  short?: string;
  color: string;
  order: number;
  archived?: boolean;
}

export interface Course extends Meta {
  spaceId: ID;
  name: string;
  alias: string;
  termStart?: string; // YYYY-MM-DD
  termEnd?: string;
  /** A past class: hidden from quick add and the class picker; its tasks keep it. */
  archived?: boolean;
}

export type EventKind = 'class' | 'recurring' | 'custom';

export interface CalEvent extends Meta {
  spaceId: ID;
  courseId?: ID;
  kind: EventKind;
  title: string;
  location?: string;
  start: string; // local ISO datetime of the first occurrence, no zone
  end: string;
  rrule?: string; // e.g. FREQ=WEEKLY;BYDAY=FR
  exdates?: string[]; // YYYY-MM-DD
}

export interface Task extends Meta {
  title: string;
  spaceId?: ID;
  courseId?: ID;
  doDate?: string; // YYYY-MM-DD
  /** Last day of a multi-day task (inclusive); missing for a one-day task. */
  doEnd?: string;
  dueAt?: string; // YYYY-MM-DD or YYYY-MM-DDTHH:MM
  status: 'open' | 'done';
  completedAt?: string;
  doc?: unknown;
  recurrence?: string;
  /** A subtask's parent task (one level deep). */
  parentId?: ID;
  createdAt: string;
  order: number;
}

export interface TimeBlock extends Meta {
  taskId: ID;
  start: string;
  end: string;
}

export interface TimeEntry extends Meta {
  taskId?: ID;
  start: string;
  end?: string;
  source: 'pomodoro' | 'timer' | 'manual';
  /** Set on the entry that finished a full pomodoro work phase. */
  completesPomodoro?: boolean;
}

export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export interface Range {
  start: string; // HH:MM
  end: string;
}
export interface FocusTemplate extends Meta {
  ranges: Record<Weekday, Range[]>;
}

/** Different focus hours for a date range (finals, Ramadan, travel). Replaces the weekly hours on those dates. */
export interface FocusOverride extends Meta {
  label: string;
  from: string; // YYYY-MM-DD
  to: string; // YYYY-MM-DD, inclusive
  ranges: Record<Weekday, Range[]>;
}

export interface Settings extends Meta {
  dayStart: string;
  dayEnd: string;
  weekStart: 0 | 1;
  defaultBlockMinutes: number;
  pomodoro: { work: number; short: number; long: number; longEvery: number; sound: boolean };
  theme: 'system' | 'light' | 'dark';
  setupDone?: boolean;
  notify?: NotifyPrefs;
}

/** Shared timer state, so a timer started on one device shows on the other. */
export interface TimerState extends Meta {
  mode: 'idle' | 'pomodoro' | 'stopwatch';
  taskId?: ID;
  phase?: 'work' | 'short' | 'long';
  round?: number; // 1-based pomodoro round within the current set
  phaseStartedAt?: string; // ISO instant when the current run began
  pausedAt?: string; // set while paused
  elapsedBeforeMs?: number; // time accrued in this phase before the current run
  entryId?: ID; // running TimeEntry
}

export interface Attachment extends Meta {
  taskId: ID;
  name: string;
  size: number;
  mime: string;
  path: string; // storage path (cloud) or local blob key
}

export interface Tables {
  spaces: Space;
  courses: Course;
  events: CalEvent;
  tasks: Task;
  blocks: TimeBlock;
  entries: TimeEntry;
  focus: FocusTemplate;
  overrides: FocusOverride;
  settings: Settings;
  timer: TimerState;
  attachments: Attachment;
}
export type Kind = keyof Tables;
export const KINDS: Kind[] = [
  'spaces', 'courses', 'events', 'tasks', 'blocks', 'entries', 'focus', 'overrides', 'settings', 'timer', 'attachments',
];

/** IDs of singleton records. */
export const SINGLETON = 'singleton';

export const DEFAULT_SETTINGS: Omit<Settings, keyof Meta> = {
  dayStart: '08:00',
  dayEnd: '22:00',
  weekStart: 1,
  defaultBlockMinutes: 60,
  pomodoro: { work: 25, short: 5, long: 15, longEvery: 4, sound: true },
  theme: 'system',
};

export const EMPTY_FOCUS: FocusTemplate['ranges'] = { 0: [], 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] };
