# Planner spec

Status: design agreed through mockups; implementation not started. Last updated with the owner's answers on sync and settings. Items marked **(open)** still need the owner's decision. Items marked **(suggested)** are recommendations the coding agent may change with good reason.

## 1. Who it's for and why

One user: a first-year ICS student at UC Irvine who also takes Year 2 seminary classes at the Institute of Knowledge. Problems with what they used before:

- A Notion system of cards and due dates took too much work to add a single to-do.
- It was never clear whether a task belonged under its due date or under the day they meant to do it.
- Their real calendar is too messy for time blocking, so they want a separate one here.
- They want focus time protected (they mirror it into iPhone Screen Time to block distractions), but they don't want focus time to be an event.
- School and seminary work should stay separate.

## 2. Platform (suggested; confirm with owner)

- A responsive web app usable on a laptop and a phone. Make it installable as a PWA.
- **Sync between devices is required from the first version (decided by the owner).** A change on the phone must show up on the laptop within seconds, and the reverse.
- It should still work offline: keep a local copy (IndexedDB), queue changes made offline, and sync them when the connection returns.
- One user. Sign-in is needed only so the data follows them (email magic link or Google sign-in).
- Conflicts: last write wins per field, using an `updatedAt` timestamp on every record. Deletes are soft (`deletedAt`) so they sync.
- A running timer must sync too: starting a pomodoro on the laptop shows it running on the phone.
- Task-page file attachments go in cloud file storage, not in the database.
- Suggested stack: React + TypeScript + Vite; Supabase (Postgres, auth, realtime and storage) as the backend with an IndexedDB cache, or a local-first sync engine if the agent prefers; dnd-kit for drag and drop; chrono-node for date parsing; TipTap for the task-page editor; date-fns for dates; rrule for recurrence.
- A web app cannot control Screen Time. The app only shows focus hours as text to copy (see 6.6). Automatic blocking would need a native iOS app using Apple's Screen Time frameworks; that is out of scope.

## 3. Core concepts

### 3.1 Spaces
Three spaces, each with its own color, classes and tasks:
- **UCI** (blue)
- **Institute of Knowledge, Year 2** (teal)
- **Personal** (gray)

Spaces are user-editable (rename, recolor, add). A filter (All / UCI / Institute / Personal) appears in the task rail and the week view. Filtering **hides** other spaces' tasks in lists but only **dims** their calendar items, so the user never double-books.

### 3.2 Classes
Nothing about the owner's schedule is built in: they add every class, alias and meeting time themselves (see section 4a). A class belongs to a space and has a name, a short **alias** for quick add (for example `wr39b` → Writing 39B, `ics33` → ICS 33), and a recurring meeting schedule. On the calendar, class events are tinted with their space's color.

### 3.3 Tasks: do day vs due date (key rule)
Every task has two optional dates:
- **Do day**: the day I plan to work on it. Optionally also a time block.
- **Due date**: the deadline (date, optional time).

Rules:
- Lists are organized by **do day**. The due date shows on the task as a red countdown chip ("Due Tue", "Due Wed · 5 days").
- A task with a due date but **no do day** goes to **Needs a day**, sorted by soonest due.
- A task with **no dates** goes to **Inbox**.
- A task whose do day has passed while still open rolls into **Today** with a small "from Tue" note **(open: confirm auto-roll vs. a prompt)**.
- Completed tasks stay visible, struck through, until the end of the day.

### 3.4 Events
A private calendar, separate from any external calendar. Event kinds:
- **Class**: recurring, tinted by space.
- **Recurring personal**: for example Jumu'ah every Friday. Shown with a dashed outline.
- **Custom**: one-off or recurring (gym, family lunch).

There are no imports from Google or Apple calendars in the first version.

### 3.5 Time blocks
A time block attaches a task to a time slot on a day. It is created by dragging a task onto the calendar, or by typing a time in quick add. Blocks render as outlined cards in the accent color, with a dot in the task's space color. A task can have more than one block.

### 3.6 Focus hours
- A **weekly template** of time ranges per weekday, in half-hour steps.
- Shown on the calendar as a **background band** (a highlighter look), with a small "Focus" label. Never an event, never in the agenda list.
- Edited in its own mode: a week grid you drag across to paint or erase (see mockup 01, "Editing focus hours").
- **(open)** Per-date overrides, such as a different schedule during finals week.

### 3.7 Time tracking and pomodoro
- Start a timer from any task, block or task page. Modes: **pomodoro**, **plain stopwatch**, and **log later** (manual entry).
- Pomodoro work, short-break and long-break lengths, and how many rounds before a long break, are set by the owner in settings. 25 / 5 / 15 / 4 is only the starting value.
- Each session creates a time entry linked to the task.
- On the calendar, tracked time is a thin stripe in the accent color on the right edge of the day column, beside the plan.
- A running timer is always visible: a pill in the top bar and a card in the side panel (desktop), or a full-screen focus view (phone).
- Daily stats: focus hours available, time blocked, time tracked, pomodoros done.

### 3.8 Task page (Notion-like)
Clicking a task opens its page: a drawer beside the calendar on desktop (about 520 px wide), full screen on a phone, with an "Open as full page" option.
- **Top (structured)**: breadcrumb (Space › Class), title, then properties: Space, Class, Do (day and block time), Due, Tracked, Status.
- **Body (free-form block editor)**: paragraphs, headings, links (shown as cards with a source label), checklists with an "x of y" count, file attachments, quotes and tables. Inserted by typing `/`.
- **Time log**: the list of sessions for this task.
- A Start/Pause timer button sits in the drawer header.
- Notes may contain Arabic. Give every text block `dir="auto"` so Arabic paragraphs lay out right to left and mixed lines don't scramble. Transliterated names use characters like ḥ, ā and ʿ; make sure the font stack has a fallback that renders them.

## 4. Quick add (one line)

The input is always visible at the top of the task rail. On a phone it is a bottom sheet opened by a + button. Only the title is required. Parsing (suggested grammar; the parsed pieces show as chips under the input before pressing Enter):

| Text | Meaning |
| --- | --- |
| `due wed`, `due jan 19`, `due fri 11:59pm` | Due date |
| `do sun`, `do tomorrow` | Do day |
| `fri 7:30pm` or `do fri 7:30pm` | Do day plus a time block (default length 1 h, or `for 30m`) |
| a class alias, e.g. `wr39b`, `ics33` | Sets class and space |
| `#personal`, `#iok` | Sets space |
| everything else | Title |

Examples:
- `draft intro wr39b due mon` → title "Draft intro", Writing 39B (UCI), due Mon, goes to Needs a day.
- `read ch 3 wr39b due wed do sun` → as above, plus do day Sunday.

The "Add another" action keeps the sheet open.

## 4a. Settings and setup

Everything about the owner's life is entered and edited by them in the app. Nothing is hard-coded, and `sample-data.json` is for development only; never ship it as default content.

- **Spaces**: add, rename, recolor, reorder, archive.
- **Classes**: name, space, quick-add alias, and meeting schedule (days, times, start and end dates for the term, location). Easy to set up a new term or quarter.
- **Recurring and custom events**: such as Jumu'ah or the gym, with any repeat pattern and skipped dates.
- **Focus hours**: the weekly template editor (5.5).
- **Timer**: pomodoro lengths, rounds before a long break, sounds on or off.
- **Calendar**: day start and end hours, week start day, default block length.
- **Appearance**: light, dark or follow system.
- **Account**: sign in or out, sync status, export all data as JSON.

First run: an empty app with a short setup that offers to add spaces, then classes, then focus hours. Every step can be skipped.

## 5. Screens

Layout reference: `mockups/01-layout-and-flows.html`. Style reference: `mockups/02-visual-style-soft.html` (Original tab).

### 5.1 Desktop day view (primary; mockup version A)
Three columns:
1. **Task rail** (about 292 px): space filter, quick add, then groups **Today**, **Needs a day**, **Later** (by do day) and **Inbox**. In the Soft style tasks are small white cards.
2. **Day calendar**: 8 AM–10 PM by default (configurable), focus-hour bands, events, blocks, tracked stripes and a current-time line.
3. **Side panel** (about 268 px): running timer card, "Today so far" stats, and the next focus-hours change. Replaced by the task page drawer when a task is open.

Top bar: date with previous/today/next, Day/Week switch, a focus-hours summary pill, and the running timer pill.

### 5.2 Week board (mockup version B)
Seven day columns with a gutter for times. Due dates appear as chips under each day's header. A footer per day shows focus hours and tracked time. A **Needs a day** tray along the bottom holds tasks you drag onto a day (sets the do day) or onto a time (also creates a block).

### 5.3 Phone (mockup version C)
- **Today agenda**: a list with large times on the left. Focus hours are shown as tinted sections wrapping the items inside them. "Anytime" and "Needs a day" rows come last.
- **Quick add sheet** with parse chips.
- **Focus screen**: a large ring timer, Pause/Done/Stop, and today's tracked total.
- Bottom tabs: Today, Week, Tasks, Stats.

### 5.4 End-of-day review
For each task with a block or tracked time today: planned vs tracked bars. Unfinished tasks get one-tap actions: "Move to tomorrow", "Pick a day", "Back to Needs a day".

### 5.5 Focus hours editor
Week grid, 8 AM–10 PM in half-hour cells. Drag to paint or erase. The output panel shows:
- **Exact hours**, grouping days that have identical ranges, e.g. "Mon, Wed: 3:00 PM–5:30 PM, 7:30 PM–9:30 PM".
- **As one downtime window per day** (earliest start to latest end), because Screen Time's Downtime takes a single window per day.
- A Copy button, Reset, and the weekly total.

## 6. Data model (suggested)

```ts
type ID = string;

// Every record also has: updatedAt: string; deletedAt?: string; (for sync)
interface Space { id: ID; name: string; color: string; order: number }

interface Course {               // "class" in the UI
  id: ID; spaceId: ID; name: string; alias: string;
  termStart?: string; termEnd?: string;   // meetings are CalEvents with courseId
}

interface CalEvent {
  id: ID; spaceId: ID; courseId?: ID;
  kind: 'class' | 'recurring' | 'custom';
  title: string; location?: string;
  start: string; end: string;    // local ISO datetime of the first occurrence
  rrule?: string;                // e.g. FREQ=WEEKLY;BYDAY=FR
  exdates?: string[];
}

interface Task {
  id: ID; title: string;
  spaceId?: ID; courseId?: ID;
  doDate?: string;               // YYYY-MM-DD, local
  dueAt?: string;                // local ISO datetime or date
  status: 'open' | 'done';
  completedAt?: string;
  doc?: unknown;                 // rich-text JSON from the editor (notes, links, checklists, files)
  recurrence?: string;           // rrule, for repeating tasks like "Weekly review"
  createdAt: string; order: number;
}

interface TimeBlock { id: ID; taskId: ID; start: string; end: string }

interface TimeEntry {
  id: ID; taskId?: ID;
  start: string; end?: string;   // end missing = running
  source: 'pomodoro' | 'timer' | 'manual';
}

interface FocusTemplate {         // weekday 0 = Sunday
  ranges: Record<0|1|2|3|4|5|6, Array<{ start: string; end: string }>>; // "HH:MM"
}

interface Settings {
  dayStart: string; dayEnd: string;       // user-set; start values "08:00", "22:00"
  weekStart: 0 | 1;
  defaultBlockMinutes: number;
  pomodoro: { work: number; short: number; long: number; longEvery: number; sound: boolean }; // user-set; start values 25/5/15/4
  theme: 'system' | 'light' | 'dark';
}
```

Dates: always use the local date, never `toISOString()` for "today". Parse date-only strings as local dates, not UTC.

## 7. Visual style

Use `design/tokens.css`. Summary of the Soft (Original) style:
- Font: **Nunito** (400/600/700/800) for everything, including numbers. Use tabular figures for times and timers.
- Light: white calendar, a mint-gray desk (`--rail`) under the task cards, white cards with a soft shadow, warm orange accent (`#e8702a`) for the active task, blocks, timer and checkboxes.
- Dark: green-black desk, slightly lighter cards, lighter orange accent.
- Space colors: UCI blue, Institute teal, Personal gray. Due dates: a rose red.
- Focus hours: pale butter-yellow band (light) or a low-opacity amber (dark), with rounded ends.
- Radius 16 px on cards, 12 px on calendar items, pills fully round, round checkboxes in lists, rounded-square checkboxes in the task page.
- No purple anywhere.
- Theme: follow the system setting by default, with a manual override in settings.

## 8. Build phases (suggested)

1. **Foundation and tasks**: sign-in, sync with offline cache, settings for spaces and classes, quick add with parsing, Today / Needs a day / Later / Inbox, complete and undo, and the task page with the block editor. Desktop day layout with an empty calendar. Sync is part of this phase, not added later.
2. **Calendar**: recurring events (classes, Jumu'ah, custom), drag tasks onto the day to create blocks, week board, the focus hours template and editor, Screen Time text export.
3. **Time**: pomodoro and plain timers, time entries, tracked stripes, Today-so-far stats, end-of-day review.
4. **Phone and polish**: phone layouts (agenda, quick-add sheet, focus screen), PWA install, dark mode check, keyboard shortcuts on desktop (`n` new task, `t` today, `space` start/pause).
5. **Later**: notifications (focus hours starting, timer done), per-date focus overrides, stats over weeks.

## 9. Acceptance checks

- Typing `draft intro wr39b due mon` and pressing Enter creates the task in one step with the right class, space and due date, and it appears under Needs a day.
- Giving that task a do day moves it under that day; its due chip still shows.
- Focus hours never appear as events in any list or agenda, only as a calendar background.
- Choosing the Institute space hides UCI and Personal tasks in the rail and dims their calendar items.
- Starting a pomodoro on a task creates a time entry; after it ends, the stripe and the "Tracked" total update.
- The focus-hours editor's copied text matches the painted grid.
- Every screen reads correctly in light and dark mode, at 390 px wide and on a laptop.
- An Arabic paragraph in a task note displays right to left without scrambling neighboring English.
- A task added on the phone appears on the laptop within a few seconds without reloading; a task added offline syncs once the connection returns.
- A fresh account starts empty: no sample classes, events or tasks. All schedules and timer lengths come from settings.

## 10. Open questions for the owner

Decided: sync is required from the first version; class schedules, events, focus hours and timer lengths are all set by the owner in the app.

- Should tasks left open from a past do day roll into Today automatically, or ask?
- Any per-date focus-hours overrides (finals, Ramadan, travel)?
