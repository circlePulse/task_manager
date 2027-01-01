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
  /** How this space's classes are grouped in time. Missing: no terms (classes are just labels). */
  termSystem?: 'quarter' | 'semester' | 'custom';
  /** Custom term length, for suggesting the next term. */
  termWeeks?: number;
}

/** A quarter, semester or other stretch of classes in one space. */
export interface Term extends Meta {
  spaceId: ID;
  name: string;
  start: string; // YYYY-MM-DD
  end: string; // YYYY-MM-DD, inclusive
  /** The first day of finals (YYYY-MM-DD), if given: the Year view marks from here to the end. */
  finals?: string;
  /** Weeks off inside the term: no classes then, and My week counts the term as not running. */
  breaks?: { from: string; to: string }[];
}

export interface Course extends Meta {
  spaceId: ID;
  name: string;
  alias: string;
  termStart?: string; // YYYY-MM-DD
  termEnd?: string;
  /** A past class: hidden from quick add and the class picker; its tasks keep it. */
  archived?: boolean;
  /** The terms it runs in (more than one: a year-long class). Its meetings happen only inside them. */
  termIds?: ID[];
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
  /** Occurrences of a repeating event moved on their own: { originalDate: { start, end } } (local datetimes). */
  moved?: Record<string, { start: string; end: string }>;
  /** Only meets on dates inside these ranges (a class's terms). Missing: no limit. */
  within?: { from: string; to: string }[];
  /** Its own reminder: 'none', or minutes before each meeting ("15"). Missing: the device's choices. */
  remind?: string;
}

export interface Task extends Meta {
  title: string;
  spaceId?: ID;
  courseId?: ID;
  doDate?: string; // YYYY-MM-DD
  /** Last day of a multi-day task (inclusive); missing for a one-day task. */
  doEnd?: string;
  dueAt?: string; // YYYY-MM-DD or YYYY-MM-DDTHH:MM
  /** Its own reminder: 'none', minutes before each block ("15"), or a time ("2027-01-15T18:30"). Missing: the device's choices. */
  remind?: string;
  status: 'open' | 'done';
  completedAt?: string;
  /**
   * Days finished (YYYY-MM-DD), for a task that happens on more than one day: a repeating task,
   * a multi-day task, and the parts (subtasks) of either. Replaces `completions` and `daysDone`,
   * which are still read (src/lib/occur.ts).
   */
  doneDays?: string[];
  /** A repeating task's days skipped: not due, not missed. */
  skipDays?: string[];
  /** A repeating task's days moved to another day: { "2027-01-15": "2027-01-16" }. */
  movedDays?: Record<string, string>;
  doc?: unknown;
  /** How long it takes, in minutes: the length of a block made by dragging it onto the calendar. */
  estimate?: number;
  /** Repeats on a fixed schedule (an rrule: every N days, weekdays every N weeks, monthly). */
  recurrence?: string;
  /** Repeats this many days after it's done (instead of a fixed schedule). */
  repeatAfter?: number;
  /**
   * A repeating task: also show it at the top of days after today (the strip above the calendar,
   * Week view). Off by default: then it shows only on today (spec/RULES.md §10).
   */
  showAhead?: boolean;
  /**
   * A repeating task's usual time (HH:MM): each of its days gets a block there, `estimate` long
   * (src/data/usual.ts). Moving or ticking that block changes that day only.
   */
  usualAt?: string;
  /** Days a repeating task was done (YYYY-MM-DD), oldest first. */
  completions?: string[];
  /** Days of a multi-day task marked "done for today" (YYYY-MM-DD), sorted. The task stays open. */
  daysDone?: string[];
  /** A subtask's parent task (one level deep). */
  parentId?: ID;
  /**
   * A part (a subtask with no dates of its own) follows its parent's days. These narrow it:
   * the weekdays it's on (0 = Sunday) under a repeating parent, or which day of a multi-day
   * parent's span it's on (0 = the first day), so it moves with the parent.
   */
  partWeekdays?: number[];
  partDay?: number;
  createdAt: string;
  order: number;
}

export interface TimeBlock extends Meta {
  taskId: ID;
  start: string;
  end: string;
  /** When it was ticked off as done (local YYYY-MM-DDTHH:MM). */
  doneAt?: string;
}

export interface TimeEntry extends Meta {
  taskId?: ID;
  /** Time on a class with no task (from the Timer section). Ignored when `taskId` is set. */
  courseId?: ID;
  /** Time on a space with no task or class. Ignored when `taskId` or `courseId` is set. */
  spaceId?: ID;
  start: string;
  end?: string;
  source: 'pomodoro' | 'timer' | 'manual';
  /** Set on the entry that finished a full pomodoro work phase. */
  completesPomodoro?: boolean;
  /** Logged by ticking off this time block (so unticking it removes the entry). */
  blockId?: ID;
}

export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export interface Range {
  start: string; // HH:MM
  end: string;
}
/** A stretch of focus hours. Its space and note are only a reminder to yourself: they change how it looks, nothing else. */
export interface FocusRange extends Range {
  spaceId?: string;
  note?: string;
}
export interface FocusTemplate extends Meta {
  ranges: Record<Weekday, FocusRange[]>;
}

/** Different focus hours for a date range. Replaces the weekly hours on those dates: custom days
 * (finals, Ramadan, travel), or with `block`, the hours of one of My week's blocks. */
export interface FocusOverride extends Meta {
  label: string;
  from: string; // YYYY-MM-DD
  to: string; // YYYY-MM-DD, inclusive
  ranges: Record<Weekday, FocusRange[]>;
  /** The block these are for (src/lib/termBlocks.ts). Custom days win over it. */
  block?: string;
}

export interface Settings extends Meta {
  dayStart: string;
  dayEnd: string;
  weekStart: 0 | 1;
  defaultBlockMinutes: number;
  pomodoro: { work: number; short: number; long: number; longEvery: number; sound: boolean };
  theme: 'system' | 'light' | 'dark';
  /** Ticking a time block done logs its time as tracked, where no timer did. */
  logBlockTime: boolean;
  /** The Inbox flags tasks due within this many days (spec/RULES.md §5). */
  dueSoonDays?: number;
  setupDone?: boolean;
  notify?: NotifyPrefs;
}

/** Shared timer state, so a timer started on one device shows on the other. */
export interface TimerState extends Meta {
  mode: 'idle' | 'pomodoro' | 'stopwatch';
  taskId?: ID;
  /** What the time counts toward when there's no task: a class, or else a space. None of the three: not tracked. */
  courseId?: ID;
  spaceId?: ID;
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
  terms: Term;
}
export type Kind = keyof Tables;
export const KINDS: Kind[] = [
  'spaces', 'courses', 'events', 'tasks', 'blocks', 'entries', 'focus', 'overrides', 'settings', 'timer', 'attachments', 'terms',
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
  logBlockTime: true,
  dueSoonDays: 3,
};

export const EMPTY_FOCUS: FocusTemplate['ranges'] = { 0: [], 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] };
