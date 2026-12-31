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
| **Focus hours** | When you mean to do focused work: painted availability, not a thing you attend | No | Weekly, with date-specific versions (Ramadan, finals) |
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
| **Focus hours** | **My week → Week grid**, painted (Focus layer); **My week → Dates** for date-specific hours | Faint green background | Not editable on the calendar |
| **Repeating task, with a set time** | Its task page, or **My week → Week grid** (drag to set its usual time) | As a time block each of its days | Its task |
| **Repeating task, no set time** | Its task page | Not on the calendar; in the Tasks list | Its task |

## 4. The My week window (the Routine window, rethought)

Opened from the top bar (**My week**, or `r`), over the calendar. It has three tabs:

1. **Week grid**. One repeating week:
   - Classes from the current term (a term picker shows another), routines, timed repeating tasks, and focus hours underneath.
   - **Layers** switch each kind on or off, so you can paint focus hours on an empty grid.
   - **Paint focus** mode paints and erases focus hours, with an optional space and note. ✓ Built. These are only a reminder to yourself: nothing is reserved, and every rule about focus hours (free time, Block time, reminders, Screen Time) sees touching stretches as one, whatever they say. The note is in the hours' top corner, or hidden when something on the calendar is there. Otherwise, dragging moves things and dragging on an empty spot adds a routine (or, holding ⌥, a repeating task's set time).
   - Clicking anything opens its editor in the side panel.
   - The Screen Time export stays, under the focus layer.
2. **Classes & terms.** Exactly today's Settings → Classes: the timeline, a tab per space, term cards, class cards, planning the next term, and .ics import.
3. **Dates.** Date-specific hours (Ramadan, finals, travel), and the routines skipped or moved on given dates, in one list.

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
- Focus hours painted on a grid, date-specific hours, and the Screen Time export.
- Moving a repeating event on the calendar always asks "Just this one, or all of them"; a class meeting moves just that meeting.
- Event colours: grey with a dot in the space colour.

## 7. Terms and "every week"

1. **Every week means every week.** Routines, repeating tasks and the weekly focus hours run through terms and breaks alike. **Classes keep to their terms**, a year-long one included: during a break it's off the week.
2. **The grid says so.** Every week shows the coming seven days' classes, and says when a space is on a break, when its next term starts, or that a starting term's classes are already on. The terms running and next in each space sit in a row above the grid, one click from their week.
3. **A term follows every week's focus hours until it's given its own** (Same as every week / Its own). Looking at a term changes nothing. Its own are a date override with the term's name and dates; changing the term's name or dates changes them too (`editTerm`).
4. **Where focus hours overlap**, the ones starting latest win, then the shortest (`overrideOn`): Ramadan inside a term replaces the term's own on its dates. Each week names the dates where others apply.
5. **A term's week is its typical one**: everything that runs in it, not just its first days. What covers only part of it (another school's next semester) says from or until when.
6. **A routine's or class's card says when it runs**, against the terms.

Built in `src/lib/termWeek.ts` (pure, tested) and `src/ui/RoutineView.tsx`.

## Build plan (laptop)

1. **The window and its tabs.** ✓ Built. My week with tabs **Week grid**, **Classes & terms** (moved from Settings), **Events** (a compact list: routines, coming up, past for a month; search; click to edit) and **Dates** (date-specific hours; skipped and moved meetings). Settings → Classes and Events go; their links open My week. The Tasks list group Routines becomes Repeating.
2. **Editing on the week grid.** ✓ Built. Layers on and off; **Paint focus** as a mode; otherwise drag routines to move or resize them, drag an empty spot to add one; click anything for its editor in a side panel.
3. **Usual time for repeating tasks** (synced field) ✓ Built: drawn on the week grid, and as a block on each of their days on the calendar.
4. **Converting and adding.** ✓ Built. Make it a task / Make it a routine; quick add `@` for events; **New routine** from an empty calendar slot. Quick add also reads a time after a repeat as the usual time, and time ranges (`6-8pm`).

**iPhone (later):** My week; `usualAt` on the task page (its blocks already show, as ordinary blocks); Make it a task / routine.
