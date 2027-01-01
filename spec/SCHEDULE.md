# Planner schedule

How your time is laid out: classes and terms, events, routines, focus hours, and repeating
tasks with a usual time. It sits beside `spec/RULES.md` (tasks, lists, ticking, moving). Agreed
with every recommendation below; the window is named **My week** (the top bar already has a
Day / Week switch). Laptop first; the iPhone follows. Not built yet: marked **(step N)**, after the
build plan at the end.

---

## 1. What exists

| Thing | What it is | Has a checkbox? | Repeats? |
| --- | --- | --- | --- |
| **Class** | A course's meeting times, within its terms | No | Weekly, during its terms |
| **Routine** (weekly event) | Something you attend every week (Jumu'ah, Jiu-Jitsu) | No | Weekly |
| **Event** | Something you attend once (an allergy shot) | No | No |
| **Focus hours** | When you mean to do focused work: painted availability, not a thing you attend | No | Weekly within a block of the year (§7), with custom days (Ramadan, finals) |
| **Repeating task** | Something you do and tick off again and again (Quran, Anki, Workout) | Yes | By its rule |
| **Time block** | Your plan for a task, on a date | Through its task | No |

## 2. Principles

1. **If you tick it off, it's a task; if you just show up, it's an event.** A repeating task with a set time stays a task, with its checkbox and subtasks. It's drawn on the week like an event.
2. **Everything that repeats is shaped in one place: My week.** Classes, routines, focus hours and the set times of repeating tasks share one week grid.
3. **Everything dated happens on the calendar.** That covers one-off events, moving or skipping one occurrence, and time blocks.
4. **One editor per thing, reachable from anywhere.** An event has a single editor, whether you open it from the calendar, the week or a list; a class keeps its own editor. Settings no longer holds long forms.
5. **The look tells the kind:**
   - filled = class;
   - dashed with a dot = routine;
   - grey with a dot = event;
   - coloured edge = your time block or a timed repeating task;
   - faint green background = focus hours, or their space's colour if they have one.
6. **Moving one occurrence never changes the pattern.** Changing the pattern never changes the history (as in RULES.md principle 3).

## 3. Where each thing lives

| | Shaped in | Shown on the calendar | Edited by clicking it on the calendar |
| --- | --- | --- | --- |
| **Classes and terms** | **My week → Classes & terms** (moved from Settings, unchanged) | Each meeting, filled | Its class (same as now) |
| **Routines** | **My week → Week grid**: drag to move or resize; drag on an empty spot to add | Each meeting, dashed | The event editor; moving one meeting asks "Just this one, or all of them" |
| **Events (one-off)** | The calendar: drag on an empty slot, choose **New event** | Grey with a dot | The event editor |
| **Focus hours** | **My week → Week grid**, painted for the block picked on the line; **+ Custom days** for dates with their own | Faint green background | Not editable on the calendar |
| **Repeating task, with a set time** | Its task page, or **My week → Week grid** (drag to set its usual time) | As a time block each of its days | Its task |
| **Repeating task, no set time** | Its task page | Not on the calendar; in the Tasks list | Its task |

## 4. The My week window (the Routine window, rethought)

Opened from the top bar (**My week**, or `r`), over the calendar. It has three tabs:

1. **Week grid**. One repeating week:
   - Classes from the block picked on the line above the grid (§7), routines, timed repeating tasks, and focus hours underneath.
   - **Layers** switch each kind on or off, so you can paint focus hours on an empty grid.
   - **Paint focus** mode paints and erases focus hours, with an optional space and note. ✓ Built. These are only a reminder to yourself: nothing is reserved, and every rule about focus hours (free time, Block time, reminders) sees touching stretches as one, whatever they say. The note is in the hours' top corner, or hidden when something on the calendar is there. Otherwise, dragging moves things and dragging on an empty spot adds a routine (or, holding ⌥, a repeating task's set time).
   - Clicking anything opens its editor in the side panel.
2. **Classes & terms.** Exactly today's Settings → Classes: the timeline, a tab per space, term cards, class cards, planning the next term, and .ics import.
3. **Dates.** Custom days (Ramadan, finals, travel), and the routines skipped or moved on given dates, in one list.

Plus a compact **Events** list, a search box at the top of the window, so you can find any event (routines, coming up, past). Clicking a result opens its editor.

## 5. Decisions (agreed)

> **1. The name.** "Routine" names the window, weekly events, and the Routines group of repeating tasks.
> **Agreed:**
> - the window becomes **My week**;
> - weekly events stay **routines**;
> - the Tasks list group **Routines** (repeating tasks) becomes **Repeating**.

> **2. Settings → Events and Settings → Classes.**
> **Agreed:** both leave Settings and move into the Week window. Settings keeps Spaces (with their Terms setting), Focus defaults, Timer, Notifications, Calendar, Appearance and Account.

> **3. A repeating task's set time.** Today Workout has a block made by hand on each day.
> **Agreed:** a repeating task can have a **usual time** (Workout: 4:30 PM, 1 hr). Its days on the calendar show a block there without you making one. Moving or ticking that block affects that day only (RULES.md). Changing the usual time changes the days ahead.
> **Built as:** real blocks, one per day for the next three weeks (and any week on show), with the id `usual-<task>-<day>` and the oldest stamp, so every app (the iPhone with no change) shows, moves and ticks them, and any real edit wins (`src/data/usual.ts`, SYNC_PROTOCOL.md).

> **4. Turning an event into a task and back.** Today there's no way.
> **Agreed:** the event editor has **Make it a task** (keeps title, days, time and space), and a repeating task's page has **Make it a routine** (drops the checkbox).

> **5. Past one-off events in the Events list.**
> **Agreed:** shown for a month under **Past**, then only on the calendar.

> **6. Adding a routine.**
> **Agreed:** drag on an empty spot of the week grid (it asks for a title), or **+ Routine** in the Week window. Typing `@ jiu-jitsu every tue thu 6:30-8:30pm` in the add box makes one too, if it reads as an event (7).

> **7. Quick add: event or task?** Today `+` always makes a task; events need the calendar or Settings.
> **Agreed:** quick add makes a task unless you start with `@` (`@ allergy shot thu 2pm`) or pick **Event** in its preview. One character, no guessing.

## 6. What stays the same

- Classes and terms: the timeline, tabs, term cards, class cards, next-term planning, the .ics import, and quick-add aliases.
- Focus hours painted on a grid, and date-specific hours. (The Screen Time export was taken out in Dec 2026: not needed.)
- Moving a repeating event on the calendar always asks "Just this one, or all of them"; a class meeting moves just that meeting.
- Event colours: grey with a dot in the space colour.

## 7. Blocks: terms, breaks and custom days

Replaces "every week" (Omar, Dec 2026: "linear blocks based on what terms are happening right now").

1. **The year is a line of blocks**, one per mix of terms running: *UCI*, *UCI + Seminary*, *Seminary*, *Break*. A block starts or ends wherever a term does, or a break inside a term (`breaks`). It's named after its spaces.
2. **Fewer than five days isn't a block.** It joins the next one if everything running in it runs there too, else the one before: a weekend between terms, or a term that outlasts another by three days.
3. **Each block has its own focus hours, and changing one never changes another**, later ones with the same terms included. Until it's painted, a block shows the weekly hours (`focus`); painting stores an override with `block` set to the block's key, on its dates.
4. **A block that comes to be starts as a copy** of the last one before it with the same spaces, if that one has hours of its own. Blocks that were already there are left alone.
5. **Hours belong to the block, not its dates.** Change a term's dates and they move along (`refit`). A block that's gone takes its hours with it, unless one with the same spaces is in its place.
6. **Custom days sit inside the blocks** (Ramadan, finals, one day): overrides without `block`. They win over any block, also one that starts after them; between two, the one starting latest, then the shortest (`overrideOn`).
7. **Routines and repeating tasks run through every block. Classes keep to their terms** and skip the breaks inside them.
8. **A block's week is its typical one**: everything that runs in it. What covers only part of it says from or until when.
9. **Without terms** there's one block, *Your week*: the weekly hours themselves.
10. **Older data:** focus hours once made for a term (an override with its name or dates) count for its blocks, and become the blocks' own the first time one is painted.

Built in `src/lib/termBlocks.ts` (pure; shared cases in `spec/fixtures/term-blocks.json`), `src/data/termBlocks.ts`, `src/ui/TermLine.tsx` and `src/ui/RoutineView.tsx`.

## Build plan (laptop)

1. **The window and its tabs.** ✓ Built. My week with tabs **Week grid**, **Classes & terms** (moved from Settings), **Events** (a compact list: routines, coming up, past for a month; search; click to edit) and **Dates** (date-specific hours; skipped and moved meetings). Settings → Classes and Events go; their links open My week. The Tasks list group Routines becomes Repeating.
2. **Editing on the week grid.** ✓ Built. Layers on and off; **Paint focus** as a mode; otherwise drag routines to move or resize them, drag an empty spot to add one; click anything for its editor in a side panel.
3. **Usual time for repeating tasks** (synced field) ✓ Built: drawn on the week grid, and as a block on each of their days on the calendar.
4. **Converting and adding.** ✓ Built. Make it a task / Make it a routine; quick add `@` for events; **New routine** from an empty calendar slot. Quick add also reads a time after a repeat as the usual time, and time ranges (`6-8pm`).

**iPhone (later):** My week; `usualAt` on the task page (its blocks already show, as ordinary blocks); Make it a task / routine.
