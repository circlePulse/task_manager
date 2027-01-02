# Planner manual

This manual is also in the app: **Help** (the ? at the foot of the left bar), the **?** key on a laptop, or **Stats → Help and manual** on a phone.

Planner is a to-do list, a private calendar for time blocking, focus hours and a time tracker in one app. It runs on your laptop and your phone and keeps them in sync.

**Contents**

1. [Getting started](#getting-started)
2. [The core ideas](#the-core-ideas)
3. [Core logic](#core-logic)
4. [Adding tasks](#adding-tasks)
5. [Task lists](#task-lists)
6. [The task page](#the-task-page)
7. [The calendar](#the-calendar)
8. [Routine view and focus hours](#routine-view-and-focus-hours)
9. [Timer and time tracking](#timer-and-time-tracking)
10. [Notifications](#notifications)
11. [End-of-day review and stats](#end-of-day-review-and-stats)
12. [On your phone](#on-your-phone)
13. [Sync, offline and your data](#sync-offline-and-your-data)
14. [Settings](#settings)
15. [Keyboard shortcuts](#keyboard-shortcuts)
16. [Troubleshooting](#troubleshooting)

---

## Getting started

**Install it**

- **iPhone:** open the app's address in Safari, tap **Share**, then **Add to Home Screen**. Always open it from the home screen icon: the installed app keeps its own sign-in, separate from Safari.
- **Laptop:** open the address in Chrome or Edge and use the install icon in the address bar, or just bookmark it.
- **Planner Native (the Mac app):** Planner for the Mac: the same app in its own window, shown by Safari's engine instead of Electron, plus a menu bar part that keeps running when the window is closed. Closing the window leaves just the menu bar icon (no Dock icon); opening the app again, or **Open Planner** in its panel, brings the window back. At login it starts in the menu bar only. Its window signs in like the browser; the menu bar part signs in once on its own. In the menu bar it shows how many are left today, or the running timer (**▶ 18:42**). Click it for a panel with: the timer's **Pause**, **Done** (stop and tick it off) and **Stop**; a quick-add box that reads the same words as everywhere else; **Up next**, the rest of today's calendar; and today's tasks without a time, to tick off, open in Planner, or start a pomodoro on (the play button when you point at one). The gear has **Sync Now**, **Settings…** (Settings → Menu bar: when it shows, what it shows, the panel's look, opening at login), **Sign Out** and **Quit**. The panel is Liquid Glass with Planner's colours: clear glass in light mode, smoked glass (darkened toward Planner's own background) in dark mode; Settings → Menu bar can make it always solid, glass or smoked. Sign in once with the same email and password as everywhere else. **The quick box:** press **⌥Space** in any app for a box over whatever you're doing, like Spotlight. Type a task with the usual words (several with **+**, parts with **->**) and the box colours what it understood and previews it as ⌘K does; **↩** adds it. Or type to find a task: **↑↓** choose, **↩** opens it in Planner, **⌘↩** ticks it off. **esc**, ⌥Space again or a click elsewhere closes it: it fades away, and you can type in the app underneath straight away. Drag it by the edge of its field or by its foot to put it anywhere on the screen: it opens there next time, on whichever screen you're using. If a view wouldn't fit there, it moves only as far as it needs to stay on the screen, and goes back when you switch again. Near the middle, and near the height it first opened at, it snaps into place with a tap on the trackpad, as Spotlight does. The **List / Day / Both** switch at the right of its field (or **⇥** and **⇧⇥**) chooses what's under the line, and the box opens the same way next time: **List** is today's tasks; **Day** is the day's hours, with its tasks without a time in a row above them; **Both** widens the box, with those tasks on the left and the hours on the right. The hours show what the calendar does (blocks, events, focus hours, tracked time, due times, multi-day bars, and what's left **to place**), and the arrows beside the date change the day. A line with a time ("call the dentist 3:30pm") shows where it would land, in dashed green, before you add it; one that names another day ("study group fri 2pm") turns the hours to that day. **Drag** a task without a time onto the hours to block it, or a block to move it (quarter hours; esc lets go without changing anything). With the day showing, **↑↓** go through the tasks without a time and then the day's blocks, and **⌘↩** on a block ticks that block. Events are only shown here: change them in Planner. If the menu bar part isn't signed in, the box asks you to (**↩** opens the sign-in); what you add before that is kept and syncs once you have. Settings → Menu bar can turn the shortcut off. **Widgets:** the iPhone's widgets, on the Mac desktop or in Notification Center (right-click the desktop → **Edit Widgets** → **Planner Native**). Each one is listed by name with its picture (**Up next**, **Next task**, **Today**, **Up next and Today**, **Day strip**, **Due soon**, **Inbox**): drag out the one you want, there's nothing to set. Tick a box to mark it done, tap to open Planner, **Start** for a timer. They follow what Planner Native's menu bar part has synced. **Siri and Spotlight:** your open tasks are in Spotlight (type part of one and open it in Planner). Siri, typed or spoken, and the Shortcuts app know four actions: **"Add a task in Planner"** (then say it with the usual quick-add words, like "read ch 3 due wednesday"), **"What's next in Planner"** (the next thing on today's calendar, and how many are left), **"Mark Anki done in Planner"** and **"Start a pomodoro on Final Paper in Planner"**. Reminders come next.

**Sign in** with your email and password. Signing in is what keeps your phone and laptop in sync. **Email me a code instead** is an alternative if email sending is set up.

**Finding your way (laptop).** The calendar sits between two slim **panel bars**: the **left bar** for planning, with Help and Settings at its foot, and the **right bar** for what's happening now. (Year view has no side bars; see Year view.)

| Left bar | Shows |
| --- | --- |
| **Tasks** | The task list and quick add (see Task lists). |
| **Deadlines** | Everything due in the next two weeks, by day, overdue first. Each says when it's planned, **late** if its do day is after the due date, or **no do day** in red. Drag one onto the calendar or a day to plan it. |
| **Classes** | One row per class with its open tasks and next deadline; click a class to see its tasks. **No class** collects the rest. |
| **Done** | What you finished in the past two weeks, by day. |

| Right bar | Shows |
| --- | --- |
| **Timer** | The running timer, or a dial to start a pomodoro or plain timer on nothing, a class or a space, with the timer settings under ⚙. Start a task's timer from the task itself (its card, its block or its page). |
| **Up next** | The rest of today: what's under way now, the next classes, events and time blocks, and when focus hours start or end. |
| **Today so far** | Focus hours, time blocked and tracked, pomodoros, and the end-of-day review. |
| **Time log** | Today's tracked sessions across all tasks. The pencil changes a session's start or end (or deletes it); **Log time** adds time you forgot to track. |
| **This week** | Each day's focus hours against time tracked, time by class, and the last 8 weeks. |

The panels follow the space filter where it applies.

On a narrower window, open panels float over the edge of the calendar instead of taking a column (the right side below about 1100 pixels wide, both sides below 900), so the calendar keeps its width; click an icon to close its panel as usual.

- **Click** an icon to open its panel beside the calendar (the calendar makes room); click it again to hide it. Several can be open on one side; they stack. **Drag the inner edge** of an open column to make it wider or narrower (double-click the edge for the usual width). Each device remembers which are open and how wide.
- **Hover** an icon to float its panel over the calendar for a quick look or change; it goes away when you move off. **Keep open** in its corner docks it. Drag a task out of a floating Tasks list onto the calendar and the list fades out of the way.
- **A running timer** always shows at the foot of the right bar when the Timer panel is closed: a ring with the time left, **Pause** and **Stop**. Hover it to see the Timer panel beside it, as hovering the Timer icon does; click the ring to keep it open.

The **top bar** shows where you are: Planner / space / day (**Today**, **Yesterday** or **Tomorrow** with the date beside it when it's one of those). After it come the day arrows and **Today** (green when you're on today); they keep the same place whatever the date, so you can click them repeatedly. Click the **space** to choose which space to show (the same as the filter chips above the task list), or the **date** to pick any day from a month calendar (in Week, Month and Year view, it goes to that day's week, month or year). The rest of the bar holds search, the view tabs (**Day**, **Week**, **Month**, **Year**) and **Routine**, which opens your weekly routine in a window.

**Dates and times** everywhere use the app's own pickers: a date opens the month calendar, and a time box takes what you type ("3pm", "3:30p", "15:30"; a bare 1 to 6 means afternoon) or a pick from its list. Enter or clicking away keeps it; Esc puts it back.

**First run.** A fresh account starts empty and offers three short steps, each of which you can skip:

1. **Spaces**: separate areas of your life, such as UCI, the Institute and Personal.
2. **Classes**: each with a short alias for quick add and its meeting times, in its term if the space has terms.
3. **Focus hours**: the times of the week you protect for deep work.

You can change all of this later in **Settings**.

---

## The core ideas

**Do day and due date are different things.**

- The **do day** is when you plan to work on a task. Lists are organized by do day.
- The **due date** is the deadline. It shows on the task as a red countdown, such as **Due Tue** or **Due Wed · 5 days**.

A task can have either, both or neither. Only the title is required.

**Spaces** keep school, seminary and personal work apart. Each space has its own colour and classes. The space filter (**All**, then one chip per space) **hides** other spaces' tasks in lists but only **dims** their calendar items, so you never double-book.

**Classes** belong to a space. A class has a name, a quick-add alias (like `wr39b` for Writing 39B) and optional meeting times. A class with no meeting times works as a label, such as *Advising*.

**Focus hours** are a background on the calendar, a faint green band, never an event. They can carry a space and a short note to yourself, such as *Review reading*. They tell you when to do deep work.

**Time blocks** attach a task to a time slot on the calendar. A task can have several.

---

## Core logic

Every rule about tasks, subtasks, days, blocks and ticking follows from one question: **is this the same job again each time, or one job spread over time?** The same rules apply on the laptop and the iPhone.

**One idea: done means the occurrence is done.** An *occurrence* is one time the task happens.

| Kind | Occurrences | Subtasks | If it's missed or late |
| --- | --- | --- | --- |
| **One-off** (a do day) | One, on its do day | Done once | Rolls into Today until done |
| **Multi-day** (a range of days) | One, across the whole range | Done once | After the range, rolls into Today until done |
| **Repeating** (Quran, a workout) | One per scheduled day (minus skipped, plus moved days) | Fresh each day | A missed day stays missed; it moves on to its next day |
| **No day** (Inbox) | None until it gets a day | Done once | — |

**Ticking**

1. **The checkbox finishes the occurrence.** A one-off task is done; a repeating task is done for that day; a multi-day task is done for good, on any day.
2. **A multi-day task's "done for today" is progress, not completion.** When the parts set for a day are all ticked, it's done for that day by itself: it leaves that day's list and comes back on its next day with a part to do. Without parts, **Done for today** in its menu marks the day.
3. **Ticking the last subtask rolls up to the parent, with Undo.** Nothing asks: the default happens at once, and a box at the bottom (on the iPhone, the top) says what happened, with **Undo**, while a green bar under it runs down over 5 seconds (the pointer over it holds it). A repeating task: when that day's parts are all ticked, it's done for that day. A one-off or multi-day task: when all its parts are ticked, it's finished.
4. **Ticking a block means that session happened.** Only the last open block of a day rolls up, the same way (with Undo): a repeating or multi-day task (or a part of one) is done for that day; anything else is finished, unless it has subtasks still open: then it stays open, and the box says how many are left and offers **Finish anyway**. Unticking a block undoes only what it ticked.

**Placing**

5. **A subtask is placed when it has a block still to do.** A repeating task's subtask must have one that day (it comes back each day). Anyone else's counts on any day from today on. A past block that was never ticked doesn't count, so the subtask comes back to be placed.
6. **A parent whose subtasks for the day are all covered leaves that day's list** (and the strip above the calendar, and "to place"). Covered means ticked, in a time block, or on a day of its own (a subtask with its own day is listed there itself). You reach it through its subtasks ("↳ Essay"). A repeating one waits in **Repeating** for its next day; a multi-day one goes to **Planned**; a one-day one to **Planned** on its own day.
7. **To place** counts the open subtasks not yet placed: for a multi-day task, those set for that day plus any carried over.
8. **A subtask set to one day of a multi-day task** (Day 2) is under the task on that day. Still open after that day, it carries forward into Today. A subtask with a block shows on the calendar on the block's day, whatever day it's set to.

**Moving**

9. **Moving changes the occurrence, never the history.** A repeating task moves or skips one occurrence (the series stays put); a one-off task moves its do day; a multi-day task moves its whole range, keeping its length, until it starts; once it's under way, moving it keeps the days gone by and moves only the rest: its end moves by as many days as the move (pushed a day on Wednesday, a Monday–Friday task runs Monday–Saturday). Dragging it to a day, **Pick a day** and **→ Tomorrow** all follow this one rule: **→ Tomorrow** on a multi-day task pushes it back a day (the rest of it, once under way), and nothing squashes a range to one day (shorten or stretch it in its Schedule editor). The blocks on the days that move go with them, its parts' too, on the laptop and the iPhone; a repeating task's moved day takes that day's blocks along. Dropping a block on another day moves a one-off task's do day only if it's that task's only block; never a repeating or multi-day task's.

**The lists, for any day the calendar shows**

- **On the calendar**: open, with a block still to do that day.
- **That day's list** (Today, Tomorrow, Friday; **Not done** for a past day): on that day, not done, not placed.
- **Done**: finished that day.
- **Coming up**: next days (not repeating tasks). **Repeating**: repeating tasks waiting for their next day (any day that isn't theirs, or once ticked for the day); A repeating task shows at the top of days after today (the strip above the calendar, Week view) only with **Show on days ahead** on. **Inbox**: no day yet.
- Only today gets tasks rolled over from earlier days, or subtasks carried forward.

## Adding tasks

Type one line in the **Add a task…** box at the top of the task list and press **Enter**. On a phone, tap the **+** button. You can also add from search: press **⌘K** and type **+** (see below). As you type, chips under the box show what the app understood.

**Colours and suggestions.** Words the app understands change colour as you type: keywords like *do*, *due*, *for* and *every* in purple, days, times, lengths and schedules in green, a due date in red, a class alias or #space in blue. A small list under the word you're typing offers what it could be: class aliases (matched by alias or by class name, so `tah` offers `fiqh` and *Fiqh: Ṭahārah*; a name typed over several words, like `intermediate pro`, is replaced whole when you take it), spaces after `#`, days after *do* or *due* (with the date), schedules after *every*, and lengths after *for*. **↑ ↓** choose, **Tab** (or a click) takes one, **Esc** hides the list. **Enter** always adds the task.

| You type | It means |
| --- | --- |
| `due wed`, `due jan 19`, `due 1/19`, `due fri 11:59pm`, `due 5pm`, `by 5pm` | Due date (and time); a time alone is today's |
| `do sun`, `do tomorrow`, `do today` | Do day |
| `do mon-wed`, `do today to sun`, `do fri through tue` | Several do days (a multi-day task) |
| `fri 7:30pm`, `do fri 7:30pm`, `fri 6-8pm`, `fri 6:30pm to 8pm` | Do day plus a time block (a range sets its length) |
| `3:30pm`, `at 3pm`, `3-4pm`, `3pm tomorrow` | A time with no day means **today**, plus a time block: `call the dentist 3:30pm`. The day can also come right after the time. It needs *am* or *pm* (or `at noon`), so `problem 3a` and `18:10` stay in the title, and so does a time after words like *before*, *after* or *the* (`notes for the 3pm meeting`). If a day stands apart from the time (`tomorrow call home 3pm`), both stay in the title: put them side by side. |
| `for 30m`, `for 2h`, `for 1.5h`, `for 1h30m`, `for 1h 30m`, `for 90 min`, `for 2 hours` | How long it takes (its **estimate**). With a time, also that block's length, and the *for* can be left out: `fri 7pm 1h30m` |
| `a + b + c` | Several tasks at once: each ` + ` (with spaces around it) starts another task, and each part can have its own words (`read ch 3 due wed + call home fri 7pm`). The preview lists them all. |
| `a -> b -> c + d -> e` | Parts: `->` (or `→`) adds a part to the last task before it, so this is **a** with parts **b** and **c**, then **d** with part **e**. Everything is added when you press Enter. Each task is read on its own, so each can have its own class, day and length, and each is coloured as you type. |
| `every day`, `every 3 days`, `every mon wed fri`, `every tue and thu`, `every other week`, `every month` | Repeats (see Repeating tasks under The task page). Words like *weekly* on their own stay in the title. A time right after it is its **usual time**: `every day 4:30pm`, `every tue thu at 6:30-8:30pm`. |
| `@` at the start | An **event** instead of a task (a **routine** if it repeats): `@ dentist thu 2pm`, `@ team call 3-4pm` (today), `@ jiu-jitsu every tue thu 6:30-8:30pm`. Something you attend rather than tick off. The preview shows **Event** or **Routine**; **Undo** in the message takes it back. |
| a class alias, e.g. `wr39b`, or the class's full name, e.g. `writing 39b` | Sets the class and its space |
| `#personal`, `#iok` | Sets the space (start of its name, or its initials) |
| `"anything in quotes"` | Part of the title, exactly as typed: nothing inside is read as a date, class or space |
| anything else | The title |

**Days you can type:** `today`, `tomorrow` (or `tmr`), weekday names (`mon`, `tues`, `friday`…), `next mon`, month and day (`jan 19`), or `1/19`. A weekday means the next one on or after today.

**Examples**

- `draft intro wr39b due mon` → "Draft intro", Writing 39B, due Monday, goes to **Inbox** (with the other due-dated tasks, at the top).
- `read ch 3 wr39b due wed do sun` → the same, planned for Sunday.
- `call home fri 7pm for 30m` → planned for Friday with a 7:00–7:30 PM block.
- `study for midterm do mon-thu` → planned for Monday through Thursday.
- `workout every mon fri sat sun for 1h30m` → "Workout", repeating on those days, with a 1½-hour estimate. A *for* that isn't followed by a length stays in the title: `gift for mom`.
- `gym every day 5pm for 45m` → "Gym", every day, with a 5:00–5:45 PM block on each of its days.
- `@ jiu-jitsu every tue thu 6:30-8:30pm` → a routine on Tuesdays and Thursdays, not a task.
- `ʿaqīdah review #iok` → "ʿAqīdah review" in the Institute space. Titles are capitalized past a leading ʿ or ʾ.

A word that only looks like a date stays in the title: `monday meeting notes` is just a title. When a name would be read as something else, put it in quotes: `"Do the reading" due fri` is titled "Do the reading", due Friday. Straight or curly quotes both work, and a title that starts with a quoted phrase keeps its capitals as typed.

If a space filter is on, new tasks go into that space unless the text says otherwise.

On a phone, **Add another** keeps the sheet open for the next task.

**Search, add and commands.** Press **⌘K** (Ctrl+K on Windows), **/**, or click **Search…** in the top bar (the magnifier on a phone). The box has three modes, shown as tabs at its top; **Tab** moves between them, or type **+** or **>** first. **Backspace** in an empty box goes back to search; **Esc** closes it.

- **Search** (just type): tasks, classes, events and matching commands, grouped. Every word must appear in a task's title, class, space or notes (including link and file names); accents and transliteration marks are ignored, so `hadith` finds *Ḥadīth* and `aqidah` finds *ʿAqīdah*. Open tasks come first, and a match inside the notes shows the surrounding text. **↑ ↓** and **Enter** open a task, open a class in Settings › Classes, or show an event's details. With nothing typed, it offers **Add a task** and **Run a command**, then the things you opened recently. The last row is always **Add a task:** with what you typed.
- **+ Add task**: the quick add above, with its colours and suggestions. With nothing typed, it lists everything you can type, with your own class aliases and spaces; click one to put it in the box. **Enter** adds the task, **⌘Enter** adds it and opens it, **⌘/** shows the full list again.
- **> Command**: go somewhere (**Go to date…**, **Today**, **Week view**, **My week**), create something (**Add task**, **Add class…**, **Add event…**, **Plan a term…**, **Add space…**), run the timer (**Start pomodoro on…**, a plain timer that isn't tracked, pause, stop, skip a break), change a setting (**Theme**, **Show focus hours in Week view** and **Week starts on Monday** change right in the row; every Settings section opens by name), or open the review and help. Type an event's name for **Edit…** and **Skip today**. Each mode keeps what you typed in it, so switching modes (Tab, or by accident) loses nothing, and a task you were typing in **+** is still there when you reopen it, until you add it.

Commands that end in **…** ask their questions one at a time in the same box, with a preview of what they'll make. **Add class** asks for the name, the space, the quick-add alias (guessed from the name: just press Enter) and meeting times, typed like `mon wed 10am-11:20` or `tue thu 2-3:20pm` (Enter adds each one; Enter on an empty box creates the class, in the space's current term). **Add event** asks for the name, when (`fri 7pm-8pm` once, `every mon 6-7am` weekly, `dec 12 3-5pm`) and the space. **Go to date** takes `fri`, `next mon`, `dec 12` or `3/14`. **Backspace** in an empty box goes back a step, **⌘Enter** finishes early, **Esc** cancels.

---

## Task lists

**The lists follow the calendar.** The task list shows the day the calendar shows: in Day view, that day; in Week view, the day in focus. On today it's as described below. On a day ahead, the list of what's still to do takes the day's name (**Tomorrow**, **Friday**), Done shows only once something is ticked that day, Coming up starts after it, and the ring's number is what's still planned (**11 planned**). The ring itself stays empty until the day comes: anything you tick ahead leaves the number, but doesn't fill the ring. On a day gone by, **Not done** holds what was on that day and wasn't ticked (tick it to mark that day), Done holds everything you finished that day, Coming up is left out, and the ring reads "3 of 4 done". Only today gets tasks rolled over from earlier days. Inbox and Repeating are the same on every day. The app's badge, the widgets and reminders always count today.

The task list on the left (the **Tasks** tab on a phone) has four groups:

| Group | What's in it | Order |
| --- | --- | --- |
| **Today** | Tasks planned for today, and open tasks from past do days, that don't have a time yet | Your own order; drag to rearrange |
| **On the calendar** | Tasks that have a time block today, even one that doesn't usually fall today (a Friday workout you put on Wednesday: Friday's stays too). Drag one onto the calendar again to block more time. | By time |
| **Done** | What you finished today, and multi-day tasks done for today. Says "Nothing done yet today" until you tick something. | Most recent first |
| **Planned** | Multi-day tasks with nothing left to plan: every subtask covered (ticked, in a time block, or on a day of its own), or, for one ahead, a time block of its own from its next day. A one-day task whose subtasks are all covered is here on its own day (ahead of it, it's in Coming up). Repeating tasks wait in Repeating. | Your own order |
| **Coming up** | Tasks planned for a future day, and parts with days of their own on their next day (Kahf, Fridays under a daily Quran, shows as ↳ Quran · Fri), so you can plan them: drag one onto that day's calendar to block time. On the day it's back under its parent. A multi-day task done for today shows here too on its next day (and stays in Done for today), with its parts on their next days. Repeating tasks don't: they wait in **Repeating**. | By do day |
| **Inbox** | Tasks not planned on a day yet: those with a due date first (soonest due), then those with no dates. Anything due soon (within 3 days, or overdue; set how soon in **Settings → Calendar**) has a red edge, and the heading says **2 due soon** in red, even folded | Soonest due, then newest |

**Left today.** Beside the Tasks panel's title, a ring and **4 left** say how much of today is still to do; the ring fills as you tick things off, and says **All done** at the end. The same number sits on the Tasks icon in the left bar, on Planner's Dock icon in the Mac app, and on the iPhone app's icon (allow it when asked), and the iPhone app shows the ring under its search bar. The number is exactly the rows you see in **On the calendar** and **Today**: a part at a time today is a row there, and so is its parent while it's still in Today.

- **Fold a group** by clicking (or tapping) its heading: the arrow before its name turns, the group's tasks hide, and the heading says how many it holds. Click it again to open it. Each device remembers which groups you folded; **Repeating** and **Earlier** start folded.
- **Complete** a task with its checkbox. An **Undo** appears for a few seconds.
- **Finished tasks** move to **Done**, struck through and lighter, until the end of the day. Untick one there to put it back.
- **Multi-day tasks** sit in Today on each of their days, marked "Day 2 of 4" (and how many days are done or missed). Ticking one marks just that day done (see The task page). They only roll over once the last day has passed.
- **Unfinished tasks from a past do day** move into Today automatically, with a small note such as "from Tue". After 3 days the note turns red ("from Tue · 4 days"), and a line above Today offers the end-of-day review to reschedule them. In the iPhone app that line, **Review**, opens just those tasks: tick one, move it to **Tomorrow** (**Add tomorrow** gives a multi-day task one more day) or to a day you pick, put it back in the **Inbox**, or **Move all to tomorrow**, each with **Undo**.
- **Earlier** (the **Done** panel in the left bar on a laptop; folded at the bottom of the list on a phone) shows what you finished in the past two weeks before today, by day. Untick one to reopen it.
- **An empty Today** is hidden, as on the iPhone. It comes back while you drag a task, so you can drop it there to plan it for today.
- **Reorder Today** by dragging a task up or down, or with **Alt+↑** / **Alt+↓** on a focused task. Dragging a task from another group into Today plans it for today.
- **Hover a task** and a small toolbar appears on it: **▶** starts a plain timer (it counts up; **Pause** / **Resume** while it's this task's), the **stopwatch** starts a pomodoro, then **→ Tomorrow** and **⋯**. **⋯**, or a right-click on the task, opens a card with its class (beside its space's dot), day, time tracked, subtasks and due date, plus **Done** (or **Done for today**), **Finish task** on a multi-day task, **Do today**, **Move to tomorrow**, **Pick a day…**, **Skip this one** on a repeating task, **Remove its day** (back to Inbox), **Open task** and **Delete task**. While hovering a task (and not typing in a box), **S** starts its timer, **P** a pomodoro, **D** ticks it off and **Backspace** deletes it. Everything has **Undo**. A long title takes up to three rows on the card (the strip's and a time block's card too); point at it to read all of it. On a phone, hold a task to open its card; in the iPhone app, holding a task shows the same actions as a menu.
- **Open a task** by clicking it.
- **Subtasks in lists** show their parent above them (↳ Essay) and a bar in its colour, whether or not they have days of their own.
- **Parts.** A task's subtasks without a day of their own are its parts, and they follow its days. A due date alone doesn't give a part a day: it shows beside the part, in red. Its card shows how many of today's parts are done (**1/3**); click that to open them under the card. A part with a time block shows its time (a multi-day task's part shows its next block, with the day if it's another one, such as **Wed 12:30 PM**: it counts as scheduled). Any task with subtasks has this: with no parts that day, it counts and opens all its subtasks. Each part has its own checkbox; drag one onto the calendar to block time for just that part.
- **A blocked part** shows in **On the calendar** at its time, marked **↳** with its parent's name and a stripe in the space's colour, and its block says "Parent ›" above its title. Under the parent it keeps its row, with its time in place of its length (click the time to see the block). The parent stays in Today until it's done, even when every part is blocked.
- **Ticking a part** (its box, its card in Scheduled, or its last block of the day) moves it back under the parent, struck through. When the last of today's parts is ticked, the parent is **done for today** (a repeating task) or **finished** (anything else) at once; **Undo** in the box that says so keeps it open. Ticking the parent ticks its open parts. Time tracked on parts adds up on the parent.
- **A parent's length** (its **How long** row, which reads **Auto** here) comes from its parts unless you set its own: the open parts not yet blocked today, added up. So as you drag parts onto the calendar, the parent's length and the day's **to place** shrink; once every part is blocked the parent still shows above the calendar, marked **parts placed**, but counts for nothing. **Dragging the parent** itself makes one block that long.

---

## The task page

Clicking a task opens its page in a window over everything else, including My week, so you come back to where you were when you close it (**Close**, **Esc**, or a click outside). **Open as full page** makes the window bigger; **Smaller window** undoes it. On a phone it opens full screen.

**At the top:** the space and class, the title (click to edit; it saves as you type, however you close the page, and one left empty goes back to what it was), and these properties. Click any of them to change it:

- **Space** and **Class**.
- **Schedule**: when you'll do it and its time blocks, in one place. The row reads like *Fri, Dec 4 – Tue, Dec 8 · day 2 of 5 · 1 done · 2 blocks*. Open it and pick the kind of schedule at the top:
  - **One day**: click a day on the month calendar, or tap **Today**, **Tomorrow** or one of the next two days. Changing the day moves that day's time blocks with it, at the same times.
  - **Several days** (a multi-day task): click the first day on the calendar, then the last. The range is shaded; days marked done get a ✓, past days that weren't are struck through in red as **missed**, a dot means a time block that day, and a red flag marks the due date. The row of day buttons beside it ticks a day done or undoes it (for today or earlier days, so you can fix a missed one).
  - **Repeats**: **Daily**, **Every few days** (every N days, counted either on the calendar or from when it's done), **Weekly** (chosen weekdays, every 1 to 4 weeks) or **Monthly** (on a day of the month). The calendar shows the next time filled in, the times after it outlined, and the days it was done ticked; click a day to move just the next time there, with **Undo**; the days it repeats on stay the same. **Skip this one** moves it to its next day without marking it done. **Show on days ahead** (off at first) also shows it at the top of days after today, in the strip above the calendar and in Week view; off, it shows there only today. **Usual time** (with how many minutes) gives each of its days a block at that time, for the next three weeks and any week you look at, so a workout at 4:30 every day is on the calendar without you placing it. Move or tick one of those blocks and only that day changes; delete one and that day has no block. Changing the usual time moves the days ahead whose block is still at the old time; **None** removes those blocks. On the iPhone: tap **Set a time**, then change the time, how long, or tap **None**. **Make it a routine** (under it) turns a repeating task you attend rather than tick off into a routine on the same days at its usual time, with no checkbox; its blocks from today on go, and **Undo** brings it back. Not for a task with subtasks or one counted from when it's done.
  - **No day**: not planned yet; it waits in Needs a day (with a due date) or the Inbox.
  - **Time blocks**: tick a block's box when that session is done (the same as **Done** on the calendar; a ticked row is struck through, and the heading counts them, "1 of 2 done"); change its start time to move it (its length stays), which is how you move blocks on a phone; remove one with its ✕. To add one, pick the day (any of a multi-day task's days), a start time, and **Add block**; it's as long as the estimate.
- **How long**: your estimate (30m to 3h, or **…** for any number of minutes; tap the chosen one again to clear it). Dragging the task onto the calendar makes a block this long (a multi-day task's block is that day's share of what's left); without one, blocks use the default length from Settings → Calendar. Cards show it as ~2h. A task with parts also offers **Auto**, the default: its length is its parts still to place today, added up; picking a length overrides it, and **Auto** goes back.
- **Due**: one-tap days, an optional time (with a one-tap **11:59 PM**), or **No due date**.

**Multi-day tasks** are one job spread over several days (see [Core logic](#core-logic)). Its checkbox finishes the whole task, on any day; if subtasks are still open you're asked first, since finishing ticks them too. Its subtasks are done once and stay done. When the parts set for a day are all ticked, the task is **done for that day** by itself: it moves to Done, then comes back on the next day that has a part to do. Without parts, **Done for today** (on its page or its menu) marks the day by hand. A day that passes without being done counts as **missed** (on its card, its Schedule, and striped in Week view and the Day header). In **Week** view it's one bar across the tops of all its days, including days it also has a time block.

**Repeating tasks** are one task that comes back. Its checkbox (or **Done for today** on its page) ticks that day: the day is done, so are its subtasks for that day, and it shows in Done, and in **Repeating** for its next day. The next day, its subtasks are open again (each day is ticked on its own). Its page always shows today's subtasks, marked **Today · 1 of 8**, even when you open it from another day's list. Its notes, links and files stay, so a page number or deck list you keep in the notes carries on. **Undo**, or ticking it again, unticks the day. A day you don't tick is missed: it doesn't pile up, the task just moves on to its next day (its Schedule shows the days done and missed). **Skip this one** skips its next day (not done, not missed), and **Move to tomorrow** or **Pick a day** moves just that one day, like moving one meeting of a series. Blocks on a later day never move its schedule. On a fixed schedule, doing it late doesn't make the next one early (a Mon/Wed/Fri task done on Tuesday comes back Wednesday); "counted from when it's done" starts the gap from the day you actually did it, which suits a workout every 3 days. **My week** lists them all, under its **Repeating tasks** tab. Tick **Only show it on the day** under its schedule for a routine you don't need reminding of (Quran, Anki): it stays out of **Coming up** and off the top of the days ahead on the calendar, and shows up on the day it's due. Until then it waits in **Repeating**, a folded list under Inbox: open it to plan ahead, and drag a task from it onto a later day's calendar to block time there, or add a block from its Schedule, where a repeating task's block can go on any of its next few days (as many days ahead as you like; its next day stays put, and on each day it shows in Today, or in Scheduled if it has a block). The iPhone app has the same switch and list.
- **Tracked**: total time logged, pomodoros done, and whether a timer is running.
- **Status**, with **Mark done** or **Reopen**. A multi-day task shows its day ("Day 2 of 5 · 1 done") with **Done for today** (or **Not done today** to undo it) and **Finish task**; a repeating task has **Done for today**.

**Subtasks** sit under the properties. Type in **Add a subtask…** and press **Enter**; quick-add words work (`find sources do fri`). The count beside the heading shows how many are done, and the task's card in the list shows it too (for example 1/3).

- Each subtask is a task of its own: click it for its page, with its own dates, blocks, timer and notes. Its page links back with **Subtask of …**.
- A subtask with no day of its own is a **part** (a due date alone doesn't count): it stays inside its parent and follows its days (see Task lists). Its **Schedule** starts on **Same as** the parent; **Own schedule** narrows it to some of the parent's days: some weekdays of a repeating parent (Kahf on Fridays under a daily Quran review), or one day of a multi-day parent (it moves with the parent). A one-day parent's parts are on its day. On the parent's page, each part with its own days shows them. A repeating parent's subtask can't have a date of its own: a day you give it (`kahf fri` in its parent's **Add a subtask…**) becomes that weekday.
- Give a subtask a do day or due date of its own and it's planned on its own instead, listed with its parent's name.
- **Completing the main task** completes its open subtasks too; **Undo** reopens them. **Deleting** it deletes them as well (also undoable).
- Subtasks go one level deep. They start in the parent's space and class.

**The body** is free-form notes. Type `/` at the start of a line for:

| Command | Adds |
| --- | --- |
| Heading, Subheading | Section titles |
| Checklist | Tick boxes, with a count such as "2 of 4" beside the heading above |
| Bulleted list, Numbered list | Lists |
| Link | A link card with its source (Ed Discussion, Canvas, GitHub…). Give it a title, or leave that blank to name it from the address |
| Link to a task | A reference to another task (same as typing `[[`) |
| File | An attachment |
| Quote, Table, Divider | As named |

**Linking tasks.** Type `[[` anywhere in the notes and a list of tasks appears; keep typing to search (same matching as task search), then **Enter** or click. The link shows as a green chip with the task's current title, even after it's renamed; a finished task is struck through. Click the chip to open that task. A task that others link to lists them under **Referenced by**, below its notes (on the iPhone too; tap one to open it). Delete a link like any word (Backspace).

You can also paste a link on an empty line to make a link card, or drop a file onto the notes to attach it. Click the space below the notes to start a new line at the end.

**Moving and changing blocks** (on a laptop): hover anywhere across the page's width beside a block (a paragraph, a heading, one item of a list, a card) and a ⋮⋮ handle appears in the margin to its left. Drag it to move the block. Click it to turn the block into Text, Heading, Subheading, Checklist, Bulleted list, Numbered list or Quote (the current kind is ticked), or to **Duplicate** or **Delete** it. A link card's menu also has **Edit link…** (change its address or title) and a file card's has **Rename…**; right-clicking a card opens the same menu, while clicking it opens it. Type in its search box to narrow the list, then **↑ ↓** and **Enter** (or click). This menu and the `/` menu scroll inside themselves when the list is long. Arabic paragraphs automatically lay out right to left without scrambling nearby English.

**Notes on the iPhone** use the same editor as the laptop, so everything the laptop writes (headings, bold and italic, links, task links, link and file cards, tables, numbered lists) shows and stays as it is. iOS's own spellcheck, autocorrect and text selection work as in any app. While you write, a bar floats above the keyboard:

- **Aa** sets the line to **Title**, **Heading** or **Text** (the current one is ticked) and has **Bold**, **Italic**, **Strikethrough** and **Link** (with words chosen, they become the link; with none, it adds a link card, with a title if you give one, otherwise named from the address). In a link, Link becomes **Remove link**.
- **Checklist**, **Bulleted list**, **Numbered list** and **Quote** turn the line into one and back. What's on is green.
- **[[ ]]** opens **Link a task**: search by title, class, space or parent; matches show their parent, class or space and day, with recent tasks below. Typing `[[` opens it too.
- **+** swaps the keyboard for a panel of things to add where the cursor is: a **Divider**, a **Photo** (or video), a **File** from the Files app, or a **Table**. For a table, drag over the squares until it's the size you want and let go (outside the squares adds nothing). You can choose several photos or files at once; each gets a card, with no connection too, and goes to the cloud when you're back online. **+** again, the keyboard button or a tap in the notes brings the keyboard back.
- The keyboard button puts the keyboard away.

While the cursor is in a **table**, the **+** strip below it adds a row and the one at its side adds a column. The small handles on the cursor's row and column open a menu to **insert** a row or column beside it or **delete** it. The ⋮⋮ handle under the table's corner moves, duplicates or deletes the whole table.

The ⋮⋮ handle sits by the line you're on: drag it to move the block (a green line shows where it lands), or tap it to turn the block into another kind, **Move up**, **Move down**, **Duplicate** or **Delete** it. A link card's menu has **Edit link** (its address and title), and a file card's has **Rename**. Tap a link to open it in Safari, or a task link to open that task. Tap a file card to open the file, with Share to save it or send it on; one you've opened before opens with no connection too.

**Time log** lists every session for the task. **Log time** adds one by hand (date, start time, minutes).

**Start** in the page header starts a plain timer that counts up until you stop it; the **stopwatch** button beside it starts a pomodoro instead. To add time you forgot to track, use **Log time** in the time log.

**Delete task** is at the bottom, with Undo.

---

**Editing a block.** On a task's page, under **Schedule → Time blocks**, each block is one line: its day, its times and its length. Click it to open its editor under it (the block is edged in green while it's open): its **day** (any of the task's days), **start** (it keeps its length), **end**, and length chips (30m to 2h), with **Done**, **Start timer**, **Duplicate** and **Remove**. Every change saves as you make it, with Undo in the message. On the calendar, a block's card (⋯ or right-click) has **Edit time…**, which opens the task with that block's editor open. On the iPhone, tap a block's time in the same list.

## The calendar

The calendar is private to this app and separate from any other calendar. Switch views with **Day**, **Week**, **Month** and **Year** at the top (keys **1** to **4**); **Routine** opens the repeating week in a window.

**A new day.** Leave Planner open on today, or close its window, and it's on the new today when you come back, in every view and on the iPhone too. If you left it on another day, it stays on that day (and Month or Year stays where you scrolled to). Nothing moves while you're using it: past midnight, the calendar goes to the new day once you've left it alone for two minutes. On the iPhone it moves when you next open the app.

**Day view**

- Shows your day's hours (8 AM–10 PM by default). It widens automatically if something is scheduled outside them.
- **Classes** are tinted in their space's colour. **Routines** (like Jumuʿah) have a dashed outline. Other events are plain.
- **Time blocks** are cards with an edge on the left in the task's space colour (a subtask's: its parent's space), so a block's space shows at a glance. The one whose timer is running fills with a tint of its space's colour, with **▶** and how long the timer has run before its times. In the task lists, the running task has a bar down its left edge in that colour, a faint tint, and a **▶** tag with how long the timer has run. **Events** (not classes) are grey cards with a dot in their space's colour; **classes** are filled with their space's colour. A block ticked off is faded and struck through, with a ✓.
- **Focus hours** are a faint green band with a dashed edge, behind everything. Hours you gave a space are in its colour instead, and their note (or the space's name) is in their top corner, in Week view too. If an event or a time block is in that corner, the note hides: point at a free spot in the hours and it shows under the pointer.
- **Tracked time** is a thin bar on the right edge, one per session, in the colour of its task's space (grey with no space). Sessions less than 5 minutes apart join up: the same space runs on as one bar, and different spaces meet with flat ends where one hands over to the next. The iPhone's calendar shows the same. The **red line** is now, with the time beside it.
- Today's focus hours show as the green band; **Up next** (right bar) says when they start or end, and **My week**'s window edits them.
- **The header** above the hours shows the date (its weekday is green today), then a line that starts **No time yet** with how many of the day's tasks still need a time, and at its right how much of the day's untimed work is left **to place**: everything in that day's list, each task's estimate (or the default block length if it has none), and for a task with subtasks or a multi-day task, its subtasks not yet planned against the time still **free in focus hours** (from now on, today, minus anything already on the calendar). The numbers turn red when there's more to place than free focus time. Below it: multi-day tasks as bars, on every one of their days, including days they also have a time block; the day's tasks without a time, the same as that day's list, as small blocks with their space colour down the left edge, their length beside the title (all of them are shown: drag one onto a time to block it, and it leaves the header); and what's due that day in red. The zoom buttons sit at the right; hover the date for a count of items and time blocked. The iPhone's strip looks the same.
- **Hover something in the strip** (Day view's header, or the top of a day in Week view; on a laptop) and the same small toolbar as on time blocks appears beside it: **Start**, the **stopwatch** (a pomodoro), **✓** and **→ Tomorrow** (**Push back a day** on a multi-day task). On a multi-day bar, **✓** means done for that day, and finishes the task on its last day; a day still to come has no ✓. **⋯**, or a right-click, opens a card with its class, days, time tracked, what's left and due date, plus **Block time today** (it names the time: the first free one in your focus hours that fits, or outside them if none does), **Block each day** on a multi-day task (one block on every day left without one that has room), **Finish task**, **Do today**, **Pick a day…**, **Change its days…**, **Change due date…**, **Remove its day**, **Open task** and **Delete task**, whichever apply. Everything has **Undo**.

**Working with blocks**

- **Adding at a time.** Over empty time (focus hours too), a faint slot follows the pointer with its time. **Click** for a block of the default length there, or **drag down** across empty time to choose how long (it starts at the highlighted quarter hour, and the range shows its times, its length and how it sits in your focus hours). Either way a **draft** appears right there with the cursor in its title, and a card beside it:
  - **Task, Event or Routine** at the top (**Tab** switches, **Shift+Tab** goes back). A task gets a block there; an event happens once; a routine repeats every week on that weekday at that time. It starts on the kind you used last (Task or Event).
  - **When** and **Time**: change the start (it keeps its length) or the end. **↑ ↓** in the title move the draft 15 minutes; **Shift+↑ ↓** make it 15 minutes longer or shorter. You can also drag the draft, or its top or bottom edge; in Week view, drag it sideways onto another day.
  - **Space**: picked here, or taken from a class or space in the title. Quick-add words work in the title and are coloured as you type (`ics33`, `due fri`, `for 90m`); a time in it (`2pm`, `2-3pm`) moves the draft there. The day stays the one you clicked.
  - **Enter** (or **Add**) adds it, with Undo in the message; **Esc** drops it.
  - Clicking somewhere else with an **empty** draft starts a new one there at once; a draft with a **title** stays put and its card shakes, so nothing is lost or added by accident. A click that only closes something (a menu, a block's card) doesn't start one.
- **Drag a task** from the list onto the calendar to block time for it; the block is as long as its estimate, or the default length if it has none. The task moves from Today to **On the calendar**. Its first block also sets its do day; dragging it again to add time on another day leaves the do day where it is.
- **While dragging**, a preview keeps up with the pointer and shows the exact time and how much focus time is left in that stretch ("1h focus left here" or "Fills this focus stretch").
- **Move a block** by dragging it by its middle. It keeps its length (near midnight it stops at the last quarter hour it fits in), and the message that follows has **Undo**. Only the block moves, except a one-day task's only block: then the task's do day moves with it. A multi-day or repeating task's days never move with a block.
- **Drag a multi-day bar** from the strip down onto a time (in Week view, on any of its days) to block time for that day. The block is that day's share: what's left of the estimate (less time tracked and time already planned) split equally over the days that have no block yet, so a 10-hour task with 2 hours done and four days left gets a 2-hour block. The message then offers the other days: **Block those too** gives each its share at the same time of day, or the nearest free time. A day with no room left isn't offered. Its days don't change. On the iPhone, hold the bar and drag it (or drag the task from the list): the same share, and the same offer.
- **Time on more than one day.** Drag a one-day task that already has a block onto another day, and it gets a second block there while keeping its day. The day's list counts its later block as planning it: once its earlier block is ticked, it moves to **Planned** (showing the later block's day) instead of waiting for a time. If the new block is on the day right after its blocks, the message offers **Make it Thu–Fri**, which turns it into a multi-day task over those days.
- **Resize a block or an event** by dragging its bottom edge (changes the end) or its top edge (changes the start). Pointing at one shows a small grip on each edge; you can catch the edge a little outside the item as well as on it. While you drag, a tag beside the edge says the new time and length, and the items around it stay where they are. **Undo** is in the message that follows. A click on an edge without dragging just opens the item. Drag anywhere else on it to move it. **On the iPhone**, hold it and choose **Change length**: a handle appears on its top and its bottom edge. Pull either one (the calendar scrolls when you hold it near the top, or just above the card); each pull is saved as you let go, and a tap anywhere else puts the handles away.
- **While you drag anything on the calendar** (a task, a block, an event, an edge, a new time range), it scrolls when you get near its top or bottom, and **Esc** puts things back.
- **Click a block** to open its task.
- **Due times.** A task due at a time shows on its day as a dashed red line at that time, with **⚑ Title due 2:00** beside it. The label places itself where it covers no block's or event's words, the now line or another label: above the line at the left if it can, else further right, else below; if nothing is clear it shortens (**⚑ 2:00 Lab 2…**), as it does in Week view's narrow columns. Several due at the same time share one mark (**⚑ 2 due**) that lists them. Click a mark to open its task. A due time outside your day's hours stretches the calendar to show it.
- **Hover a block** and a small toolbar appears right next to it: above it, or below or beside it when that hides fewer titles and times. It's never cut off by the edge of the calendar: **Start** (a plain timer; **Pause** / **Resume** for that task's timer), the **stopwatch** (a pomodoro), **Done** (ticks this block off; **Not done** unticks it) and **Remove**. **⋯**, or a right-click on the block, opens a card with the task's class, which day of a multi-day task it is, time tracked in the block, subtasks and due date, plus **Done for today** or **Finish task**, **Move to tomorrow, same time**, **Duplicate block** (right after it) and **Open task**. While hovering a block (and not typing in a box), **S** starts its timer, **P** a pomodoro, **D** ticks it off and **Backspace** removes it. Everything has **Undo**. On a phone, hold a block to open its card.

**Blocks are sessions.** Each block can be ticked off on its own, so a task with a morning and an afternoon block stays open after the morning one ("1 of 2 blocks done" on its card). How they add up:

- When the last of a task's blocks on a day is ticked, it rolls up at once, with **Undo** (see Core logic, rule 4): a repeating or multi-day task (or a part of one) is done for that day; a one-day task is finished, unless subtasks are still open (then **Finish anyway**). Undo keeps it open, in case you need to block more time. Ticking a task (or its day) ticks that day's blocks.
- Ticking the task or the day itself (its checkbox, **Done for today**, **Finish task**) ticks its blocks that have already started and removes the ones still to come, which frees the time. If you did it early, with time tracked on it that day before any of its blocks had started, the first of that day's blocks stays on the calendar, ticked. Finishing a task covers all its blocks, from earlier days too; **Done for today** (and a repeating task done for today) covers that day's. Its open subtasks' blocks are settled the same way, and ticking a subtask settles its own. **Undo** brings them back.
- Ticking a block logs its time as tracked: the part that has passed and no timer covered (turn this off in **Settings → Calendar**). Unticking it takes that time back off.
- With the timer: once you've tracked 80% of a block on its task (and the block is over, or you stopped the timer), you're asked whether to tick it off. The iPhone app asks too, while it's open: **Tick it off**, or **Not yet**, and it doesn't ask about that block again.

**Swiping.** On a trackpad, swipe sideways with two fingers on the calendar to go to the next or previous day (in Week, Month and Year view: week, month or year), as the arrows do; the calendar slides in from that side. Scrolling up and down through the hours never changes the day.

**Zooming.** The Day and Week views and My week fit the day's hours to your screen. To zoom, use the **− Fit +** buttons, hold **Ctrl** (or **⌘**) and scroll, or pinch on a trackpad; the time under the pointer stays in place. **Fit** goes back to filling the screen. Each device remembers its zoom.

**Events.** Click an event for its details: time, how it repeats, place and space. From there you can **Skip this date** (one occurrence), **Edit** it, **Make it a task** (something to tick off rather than attend: a one-off event becomes a task with a block at its time; a routine becomes a repeating task on the same days with that usual time; **Undo** puts the event back), or **Delete** it. Classes stay events.

**Right-click a class or an event** (on a laptop) for a short menu. A class: **Start timer** and **Start a pomodoro** (tracked for the class), **Skip** that day, **Change this time…** (that meeting only), **Add a task…** for the class (the usual words work: `read ch 3 due wed`), **Reminder** and **Edit class…**. A repeating event: **Skip** that day, **Change this time…**, **Reminder**, **Make it a task**, **Edit event…** and **Delete all…**. An event that happens once: **Move to tomorrow** (or its next day), **Duplicate**, **Reminder**, **Make it a task**, **Edit event…** and **Delete**. The arrow keys and **Enter** work in the menu, as do the letters shown beside its lines; **Esc** closes it.

**Moving events.** Drag an event to another time (or, in Week view, another day); drag its bottom or top edge to change when it ends or starts. On the iPhone, hold it and drag to move it, or hold it and choose **Change length**. A one-off event simply moves. A repeating event always asks: **Just this one** (that day only; the rest stay put) or **All of them** (the whole series shifts by the same amount, to new weekdays too if you dropped it on another day). A class meeting moves just that meeting; a class's schedule changes in **Settings → Classes**. Every move can be undone from the message that follows.

**Week view**

- Seven days side by side. Under each day's name: multi-day tasks as a bar across their days, then the day's tasks that don't have a time yet: exactly what that day's list holds in the Tasks panel, so a task whose subtasks are all planned isn't here, and a repeating task shows on days after today only with **Show on days ahead** (today also shows tasks rolled over from earlier days; all of them are shown, as small blocks under a **No time** count; only past eight does **+N more** opens the day), then due dates as red chips. Drag a task from the top of a day onto a time to block it, and it leaves the top. Focus and tracked totals are at the bottom of each day.
- The **Needs a day** tray along the bottom holds unplanned tasks: drag one onto a day's name to plan it, or onto a time to block it. With nothing waiting, the tray is hidden and the hours get its room. Dragging a task from one day's name to another moves it there; a repeating task moves just that day (the series stays put).
- To add a task, use the Tasks panel's box, or press **n** (or **⌘K** then **+**) when the panel is closed. Focus hours show behind each day; turn them off under **Settings → Calendar → Show focus hours in Week view**. To show one space, click the space name in the title (**All spaces**).
- **The day in focus.** One day of the week is in focus: its date sits in a filled circle (green when it's today), and the task lists show that day. Click a day's number to put it in focus; double-click it to open it in Day view. The arrows change week, keeping the same weekday in focus (the week with today in it focuses today), and **Today** (green while today is in focus) brings it back to today. The iPhone app works the same way: tap a date to focus it, double-tap to open it. Its Day and Week views swipe on as far as you like, back or ahead.

**Month view** (on the laptop and in Planner Native)

- One row per week, scrolling on from month to month; the title follows. The arrows go a month at a time, and **Today** comes back. A brighter line marks where one month becomes the next.
- **What a day shows**, top to bottom: things that last several days as bars across their days (multi-day tasks, and in grey the dates with their own focus hours, such as Ramadan; hours made for a term aren't shown, since the term is), terms starting and ending, what's due with a red flag, then events, classes and time blocks by time, then the day's tasks without a time, with a checkbox. The tasks are the same as that day's in Day and Week view. A repeating task with a usual time shows at that time on every day it's due; other repeating tasks show ahead only with **Show on days ahead**.
- **What repeats is dimmer** (classes, routines, repeating tasks), so one-time things stand out. On a full day it folds first into **+N more**; click that to see the whole day.
- **Click** a task or event to open it, or its checkbox to tick it off for that day.
- **Click a date** to put that day in focus: its number is filled in and the Tasks panel shows that day (it opens if it was closed), as in Week view. **Double-click** it to open the day in Day view.
- **Drag** a task, block or event to another day: it keeps its time, and everything has **Undo**. A task moves with its blocks; a repeating task or event moves by the same rules as in Week view. A task from the Tasks panel can be dropped on a day too.
- **Add on a day** with the **+** that appears when you point at it, or by double-clicking its empty space. The card takes quick-add words (`lunch 12-1pm`, `due fri`); a task needs no time, an event starts at 9 AM until you give it one. **Tab** switches Task and Event, **Enter** adds, **Esc** drops it.
- **Show**, at the bottom: **Classes & routines** hides everything that repeats, and **Islamic dates** the Islamic day in each corner (a new month shows its name in green). Islamic dates are calculated, so they can be a day off from a sighting. Each device remembers both.

**Year view** (on the laptop and in Planner Native)

- A school year, August to July. It uses the whole window: the panels and the two side bars are put away until you go back to another view. **Help** and **Settings** move to the left end of the bottom bar, and a running timer to its right end (point at it to see the Timer panel).
- **Three layouts**, on the switch beside the arrows (or press `4` again for the next one). Year opens on the one you used last on this device.
  - **Grid**: twelve small months, for finding a date. **Lines** under the days are your terms, one per space, brighter from a term's **finals** date if you gave it one (**My week → Classes & terms**, the pencil next to the term's name). **Shading** is anything that lasts several days (as Month view's bars), and a **red flag** is a due date.
  - **Rows**: a wall planner, one row per month with the days lined up by weekday and names written out: what lasts several days, terms starting, and due dates. A due date with no room for its name keeps a small flag beside its day number. **Drag across days** (into the next month too) to add a task that lasts those days; Esc drops it.
  - **Timeline**: a lane per space, with its terms and their classes, then what lasts and what's due; **No space** holds the rest, including special focus hours such as Ramadan. The red line is today. Due dates that don't fit by name are flags with a count for their week. Along the bottom are the hours you **tracked** each week, in the color of the space they went to; **Show: Tracked hours** hides them.
- **Point at a day** (in Timeline, a week) to see what's on it. **Click** it to open that day, or that week. A **month's name** opens it in Month view. In Rows and Timeline, click a name to open the thing itself.
- Special focus hours made for a term aren't shown apart from it.

---

- **Moving several at once.** **⇧-click** blocks and events to select them (an outline marks each; ⇧-click again to take one out). Drag any of them and they all move by the same amount, to another day too; an outline shows each one where it will land. They stop together before any of them would run past midnight. A repeating event moves just that time. **Undo** in the message puts them all back. A plain click still opens what you click (and lets go of the selection), as do **Esc** and a click on an empty spot.
- **Quarter hours.** Nothing on the calendar is shorter than 15 minutes. Dragging snaps to quarter hours; hold **⌥** while moving a block or event to keep its own odd minutes (1:32 moved an hour later lands at 2:32). Times you type keep their minutes (1:32–1:57). A task dragged onto a day gets a block as long as what's left of it that day, rounded up to the next quarter (2h 06m becomes 2h 15m), and the outline you drag changes size from day to day to show it.

## Routine view and focus hours

**My week** (top right, or `r`; it used to be called Routine) opens a window over the calendar for everything that repeats (spec/SCHEDULE.md), with five tabs:

- **Week grid**: your classes, routines, repeating tasks and focus hours on one week, so you can plan your week's shape. A repeating task with a usual time is drawn at that time; one without is in the **Any time** row at the top of each of its days: click it to open it in a card beside it, or drag it down into the hours to give it a usual time there. The line above the grid is your year in blocks, one for each mix of terms; the grid shows the one you pick (see **The line of blocks**, below). Things at the same time sit side by side. **Show** switches each kind on or off (remembered on this device).
- **Classes & terms**: your terms and classes (see Classes and terms under Settings, below); it used to be Settings → Classes. **Edit** on a class meeting opens it here.
- **Events**: every event on one line each, to find and tidy: **Weekly routines**, **Coming up**, and, folded, **Past** (the last month; older ones stay on the calendar). Type to find one; click a line to change it right there (title, space, style, **Once** or **Weekly** and its days, times, location, dates, skipped dates, delete). One that repeats daily or monthly (from quick add or the iPhone) says so there, and keeps it when you change its time. **+ Routine** and **+ One-off event** add one. It used to be Settings → Events; **Edit** on an event opens it here.
- **Repeating tasks**: every task that comes back, with its schedule and next day; click one to open it (the window closes), or type a new one in the box (`workout every 3 days`, `anki every day`; with no schedule typed, it repeats every day).
- **Exceptions** (it used to be called Dates): your custom days (Ramadan, finals, travel; **Paint its hours** opens them on the grid, and **+ Custom days** has ready-made ones such as **This weekend**), and the meetings you skipped or moved on given dates, with **Restore** and **Put back**.

One-off events are made on the calendar (drag on an empty slot, then **New event…**). Close it with **✕**, **Esc** or a click outside it; you're back on the day or week you were looking at. On a phone it fills the screen, with a back arrow.

**Changing your week on the grid** (Week grid, not painting)

- **Click** a class, routine or repeating task to open it in a card floating beside it (Esc, ✕ or a click elsewhere closes it): a routine's title, space, style, days, times, place and dates; a class opens in **Classes & terms**, where its meeting times are kept.
- **Drag a routine** to move it, to another day too (it keeps its other days); **drag its bottom edge** to change when it ends. **Undo** in the message puts it back.
- **Drag on an empty spot** to add a routine there.
- A **repeating task with a usual time** shows on its days too, with a coloured edge like a time block. Click it to change its usual time or length; drag it (or its bottom edge) to change them. Its days are set on its task page.
- The **Classes**, **Routines**, **Repeating tasks** and **Focus hours** boxes above the grid hide or show each kind.

**Painting focus hours**

- Press **Paint focus** (or pick custom days), then drag across the grid to paint focus time in half-hour steps. Drag over painted cells to erase.
- **A space and a note.** The **Paint with** bar above the grid says what the hours you paint next are for: pick a space, type a note to yourself, or both. Paint over hours you already have to give them the new space and note; drag over hours that already have the same ones to erase them. With **No space** and no note, dragging paints and erases plain hours, so to take a space or note off, erase the hours and paint them again. They're only a reminder: any task can go in any hours, and free time and notifications don't change. The bar also shows the week's total, and **Reset** clears the grid.
- Your classes and routines are drawn on top for reference. Click one to edit it.
- To add a routine, drag on an empty spot of the grid (or use **+ Routine** under **Events**); classes and their meeting times are under **Classes & terms**.

**The line of blocks.** Above the grid is a line of blocks, worked out from your terms: for example **UCI** for two weeks, **UCI + Seminary** for eight, **Seminary** for one, then a **Break** for four. Each is as wide as it is long, and **Today** is marked. Scroll it sideways, or use the arrows at its ends.

- **Click a block** for its week: its classes, plus the routines and repeating tasks that run in every block. Under the line are its dates and which week of it you're in. A break inside a term (set under **Classes & terms**, the pencil next to the term's name) gets a block of its own.
- **Each block has its own focus hours.** Press **Paint focus** and what you paint stays in that block: no other block changes, not even a later one with the same terms. To reuse hours, **Copy from another block** (with **Undo**). When you plan a new term, its block starts as a copy of the last one with the same spaces, if you painted that one.
- **A few days between terms** (fewer than five) don't get a block: they join the one beside them.
- When you change a term's dates, its blocks' focus hours move with it. A block you haven't painted shows your usual weekly hours.
- **Without terms** there's one block, **Your week**.
- **A routine's or class's card** says when it runs: in terms and breaks alike, only in its terms, or from or until a date. A class that isn't in any term says that it meets in breaks too.

**Custom days.** Finals week, Ramadan, a trip or a single odd day can have focus hours of their own. They're light bars (dark ones in the light theme) inside the blocks, and the block carries on around them:

1. Pick the block and press **+ Custom days**. It opens into its days: **click** one, or **drag** across several. (On a phone, tap the first day and set the last one in the card.) With the keyboard, the arrows move between days and **Enter** picks one.
2. Name them, and choose whether their focus hours start as a **copy of this block** or **empty**. The **from** and **to** dates can be changed here too, and can run past the end of the block.
3. Paint their hours. For fewer than seven days, only the days they cover can be painted.

Click a bar (or its name under the line) to see those days. **Change name or dates** edits them; **Remove** gives their dates back to the block, with **Undo**. If two custom stretches overlap, the one that starts later wins. Blocks and custom days count everywhere: calendar, phone agenda, stats and reminders.

The grid fits the window and scrolls inside it, its day names staying in view. Its zoom is its own: zooming here doesn't change the calendar's.

---

## Timer and time tracking

**Start** a timer on a task from its card in the list or its block on the calendar (hover it: ▶ for a plain timer, the stopwatch for a pomodoro), from **Start** or the stopwatch on its page, from the focus screen on a phone, or from the **Timer** section (the Timer panel on a laptop, the Timer tab in the iPhone app) with or without a task.

**The Timer section** shows a dial with **Start** in the middle. Under it:

- **Pomodoro** or **Timer (counts up)**: the kind of timer.
- **Counts toward**: **Nothing**, a space, or a class. With **Nothing** it's a free timer: its time isn't saved anywhere (not in the stats, the time log or a task), and its pomodoros aren't counted. With a class or a space, the time is saved on it without a task: it counts in **Today so far**, **This week** and **By class this week**, and shows in the time log by that name. A line under the pills says which.
- **⚙** opens the timer settings right there: work, short break and long break lengths, rounds before a long break, and the sound. They're the same settings as **Settings → Timer**, and they sync.

Your last choice of kind and class is remembered on that device. Every timed session on a task, class or space is saved as a time entry.

**Pomodoro**

- Work, then a short break; after a set number of rounds, a long break. The lengths are yours to set (25 / 5 / 15 minutes, long break every 4 rounds, to start).
- When work time ends, a chime plays (once, in Planner Native, with its window open or closed) and the break starts on its own. When the break ends, the timer waits for you to press **Start** for the next round. **Skip break** starts the next round now.
- The dots under the time show which round you're on.

**On more than one device**, the timer is the same one everywhere. If a device was asleep or offline when a pomodoro ran out, it catches up when it's back, and whatever you pressed since on another device stands. If two devices did change the timer without hearing from each other, one timer wins, and the time the other had logged ends where the next one started (never longer than one pomodoro), so nothing keeps counting with no timer on.

**Plain timer** counts up until you stop it. If it runs for 2 hours, a notice asks whether you're still working, with **Stop it**; it asks again every 2 hours.

**Controls**

- **The Timer panel** (right bar, laptop) shows the time, the round, **Pause** and **Stop**, and what the time counts toward (click a task's name to open it; a free timer says **not tracked**). With no timer running it shows the dial described above.
- **The mini timer** at the foot of the right bar, whenever the Timer panel is closed: a ring with the time left, ❚❚ pause or resume, and ■ stop (the time so far is saved).
- **On a phone**, the green timer at the top: ❚❚ pauses or resumes, ■ stops, and the time opens the focus screen.
- **Space bar** pauses or resumes on a laptop.
- **Done** (beside the timer, on the laptop and the phone) stops the timer and ticks what it's on, as its checkbox would: a one-day task is finished, a subtask ticked, a repeating task done for today. A multi-day task is **done for today** while it has days to come, and finished on its last day. Its block stays on the calendar, ticked, even when you finish before the block's time. Pressing **Done** again after a second session the same day leaves it done.

The timer syncs: start it on your laptop and it's running on your phone.

---

## Notifications

**Each device has its own choices** (Settings → Notifications): your laptop, each browser and your iPhone keep theirs, so the phone can remind you about classes while the laptop stays quiet. A device that hasn't chosen yet starts from what you had chosen before.

What each device can remind you about, each switched on and off on its own:

- **Time blocks**: at the start or 5 to 30 minutes before; tick **Also when a block ends** for a nudge at its end. Tap the notification to open the task. **Already started it?** With a timer on the task (or on one of its subtasks), its next block that day doesn't remind you that it's starting, whichever device you started the timer on, and even while the timer is paused. Stop the timer before the block's time and the reminder is back.
- **Events & classes**: at the start or up to an hour before; choose which kinds: **Classes**, **Routines**, **One-off events** (routines are off to start).
- **Focus hours starting**: at the start or a few minutes before.
- **Due dates** with a time: **at the due time**, **1 hour before** and/or **1 day before**.
- **Morning summary**: how many are planned today and when the first block is, at a time you pick (off to start).
- **Evening summary**: what's due tomorrow (8 PM to start).
- **Timer**: a pomodoro or break ending.

**Only for:** untick a space and nothing in it reminds you on that device. **Quiet hours:** no reminders between two times (and, if you like, all day on weekends); the timer still comes through.

**Remind me, on a task or event.** A task's page has a **Remind me** row, and an event's details have **Change reminder**: **Default** (each device's choices), **None** (never remind about it), a time before (at start, 5 to 30 minutes, 1 hour, 1 day; for a task, before each of its time blocks), or, for a task, **At a time…** on a date and time you pick. This one is saved with the task or event, so it applies on every device (each still only rings if its notifications are on).

**Turn them on** with **Turn on notifications**, then allow them when asked. **Send a test** checks a device. In Planner Native, **Turn on notifications** asks macOS; only after that does Planner Native appear in System Settings → Notifications, and if they're blocked there, **Open Notification Settings** goes straight to it.

**While Planner is open** (a tab or window, even in the background), the app sends the reminders itself.

**When Planner is closed**, reminders come from the server. Switch on **When Planner is closed** on each browser that should get them. This needs you to be signed in, and the server side set up once (see `docs/NOTIFICATIONS.md`). Planner Native reminds you while its window is open; reminders when it's closed come later.

- **iPhone app:** reminders are scheduled on the phone itself, so they come even offline, and the server nudges the phone when you change something on another device. More → Notifications has the same choices, plus **Time Sensitive** (blocks, the timer and things due today can come through a Focus mode), the **app icon badge**, and **Start** and **Snooze 10 min** on a block's notification.
- **iPhone and iPad in Safari:** web notifications only work in the Home Screen web app (iOS 16.4 or later).
- **Mac:** allow notifications for Planner (or your browser) in System Settings → Notifications.
- **Travelling:** each device's reminders follow its own time zone; opening the app updates it.

---

## End-of-day review and stats

**Today so far** (a panel in the right bar on a laptop, **Stats** tab on a phone) shows today's focus hours, time blocked, time tracked and pomodoros done. **This week** (also a right-bar panel) shows each day's focus hours against time tracked. Under it, **By class this week** splits tracked time by class (tasks without a class count under their space, as does time started on a space from the Timer section; a free timer isn't counted), and **Last 8 weeks** shows the weekly totals.

**End-of-day review** (the button in the Today so far panel on a laptop) lists every task you planned or tracked today with **planned** (light) and **tracked** (solid) bars. For unfinished tasks:

- **Move to tomorrow**, **Pick a day**, or **Back to Needs a day** (or Inbox).
- **Move all to tomorrow** moves every unfinished task at once, with Undo.

---

## On your phone

Four tabs along the bottom; the app opens on **Tasks**:

| Tab | What it shows |
| --- | --- |
| **Today** | **Agenda** or **Day** (switch at the top). Day is the calendar grid: tap an empty slot to add something there (see **Adding on the iPhone calendar** below), tap a block to open its task. Agenda is a list with large times. Focus hours wrap the items inside them in a dashed box, green or in their space's colour, with their note. **Anytime** and **Needs a day** come last. |
| **Week** | The week's agendas, day by day. |
| **Tasks** | The full task list. |
| **Stats** | Today so far, this week, the end-of-day review and the weekly routine. |

- **+** opens the quick-add sheet. In the iPhone app it reads the same words as the laptop, `@` for an event and a usual time (`gym every day 4:30pm`) included.
- **Going to a date on the iPhone.** Tap the date at the top of the calendar: a month drops down from it. Tap a day to go there (in Week view, to its week, which is shaded); the arrows or a sideways swipe change the month, and **TODAY** comes back. A tap on the calendar, a swipe up or another tap on the date closes it. **Go to date…** in **> Command** opens it too, or type the day there (`fri`, `next mon`, `dec 12`, `3/14`) and press Return.
- **Swiping between days on the iPhone.** Swipe the calendar sideways for the next or previous day (in Week view, week). In Day view the hours stay where you scrolled them, as on the laptop: from 9 AM on one day you land at 9 AM on the next. The calendar opens around the time it is now.
- **Events in the iPhone app.** Tap an event for its sheet: change its date, start and end (a repeating one asks just this one or all of them; a class meeting moves just that meeting), how it repeats, its title, place and space, and its reminder; **Skip this date** or **Delete event**, each with **Undo** (a class's schedule stays on the laptop). Swiping the sheet down saves your changes, as **Save** does, with **Undo** in the message; **Cancel** drops them. **Repeats** can be never, every day, every weekday, every few days, every week (any weekdays, every 1 to 4 weeks) or every month on a day you choose, here and in a new event. A new repeat is for all of them, past ones too, and starts counting so that it falls on the date you changed it on; **Doesn't repeat** keeps only the one you opened. An end date set on the laptop stays. **Add event** is in More and in Search, or add one right on the calendar (below). A task's blocks are changed on its page: in **Schedule → Time blocks**, tap a block's time for its day, start, end and length.
- **Hold a class or an event** in the iPhone app for the laptop's right-click menu. A class: **Start timer** and **Start a pomodoro** (tracked for the class), **Skip** that day, **Change this time…** and **Change length** (that meeting only), **Add a task…** and **Reminder**. A repeating event: **Skip**, **Change this time…**, **Change length**, **Reminder**, **Make it a task**, **Edit event…** and **Delete all…**. An event that happens once: **Move to tomorrow** (or its next day), **Duplicate**, **Change length**, **Reminder**, **Make it a task**, **Edit event…** and **Delete**. What they change has **Undo** in the message that follows. To move it instead, keep holding and drag.
- **Adding on the iPhone calendar.** **Tap** an empty spot for a draft there, as long as your default block length (Settings → Calendar; an hour unless you change it), or **hold** an empty spot and **drag down** to choose how long (the range shows its times). The draft shows on the calendar and the card becomes a small composer above the keyboard: type the title (a class or space in it works as in quick add, and a time such as `2pm` or `2-3pm` moves the draft there; its day stays the one you tapped). Below the title: **Task**, **Event** (once) or **Routine** (every week on that day), which it remembers for next time; the times (start earlier or later, longer or shorter, or drag the draft or its top or bottom edge on the calendar); and the space. **Add** or Return adds it, a task with a message and **Undo**; **✕** drops it. Tapping elsewhere on the calendar moves an empty draft there; one with a title stays put (the phone buzzes), so nothing is lost or added by accident.
- **Search in the iPhone app.** The bar at the top of the card finds as well as adds: under what Return would add are the open tasks that match, then classes, events and **Finished** tasks (the latest first), by title, class, space or notes. Tap a task to open it. Tap an event to see it on the calendar at its next date, with its sheet open (one that's over opens at its last date). Tap a class for its next meeting, the same way; the class itself is set up on the laptop. The same search is in More.
- **Archived spaces and classes** aren't offered in the iPhone app: not in the space filter, on a task's page or while adding. A task already in one keeps it.
- **My week** in the iPhone app is in **More**: your focus hours day by day, hours for certain dates, and your repeating tasks. Once you've given the block you're in (see **The line of blocks**) hours of its own on the laptop, the days are that block's, under its name, and changing one changes only that block; until then they say **Every week**. The line of blocks itself is on the laptop. Tap a day to change its hours: under each stretch's times, pick a **space** and **Add a note** to yourself; ⊖ removes the stretch, and **Copy to weekdays** copies the spaces and notes too. On the calendar the hours are in the space's colour with the note in their top corner. If an event is in that corner the note hides; tap a free spot in the hours, as if to add something, and it shows on their top edge. **Day by day**, in it, lists the week's classes and events.
- **Hold a task** in a list for its card: Start (a plain timer), the pomodoro, Done, Do today, Move to tomorrow, Pick a day, Skip this one, Open and Delete, the same as hovering a task on a laptop. In the iPhone app, hold a task (or a part) and drag it to block time: once it moves, the card lowers out of the way, a solid green ghost follows your finger in quarter hours over the day's hours, exactly as tall as the block will be, with the task's name and times on it (holding near the top or bottom scrolls), and letting go makes the block exactly there (a one-off task's day moves to it if it was its first block; a repeating task's days and a part's never move). In Week view, drop it on a day to plan it for that day. Letting go on the card cancels; just holding still opens the menu. Blocks and events already on the calendar move the same way: hold one and drag it to a new time (it keeps its length; near midnight it stops at the last quarter hour it fits in).
- **Hold a time block** (in Agenda or Day) for half a second to bring up its card from the bottom: Start, Done, Finish task, Remove this block, Move to tomorrow, Duplicate and Open task, the same as hovering a block on a laptop. A plain tap still opens the task.
- **With the card halfway up**, the calendar (Day or Week) scrolls far enough that its last hour clears the card.
- **The strip above the hours** (Day view), as on the laptop. Its top line says how many tasks have **no time yet**, with how much is left **to place** against the focus time still free (red when there's more to place than time). Under it: multi-day tasks as bars (with which day of them it is); the day's tasks without a time (the same as that day's list) as small blocks in one row that scrolls sideways; and what's due that day on one red line. Tap anything to open it; hold a multi-day bar or a task and drag it onto a time to block it. A multi-day task's block is that day's share, and the message has two buttons: **Undo**, and **Block those too** for its other days without time. Hold anything there, something due included, for its menu, with its details above: the timer, **Done** (on a bar, **Done for today**, or **Finish task** on its last day), **Block time today** at the next free time (it says which), **Block each day** for a multi-day task, moving it (**Do today**, **Move to tomorrow**, **Push back a day**, **Pick a day…**, **Change its days…**), **Change due date…**, **Open task** and **Delete task**: the lines that apply to it. Tap the top line to fold the strip down to it (it says what it's hiding); the phone remembers.
- **Undo in the iPhone app.** The message that follows a change has an **Undo** button for 5 seconds: ticking or finishing a task, ticking or unticking a block, deleting, moving (**Tomorrow**, **Do today**, **Pick a day**, a drag), skipping a day, dropping a task on the calendar, moving, duplicating or removing a block, moving or adding an event, and everything a quick-add line added. It puts back all of what that change did, blocks and subtasks included, and nothing else.
- **Swipe a message away** in the iPhone app before its time is up: flick it to either side, or off its own edge (up when messages are at the top of the screen, down when they're above the card). It follows your finger and leaves at the speed you let go. A small, slow drag springs back, and its time stands still while you hold it. Swiping away changes nothing: what the message says stays done, and a swipe that starts on **Undo** doesn't press it.
- **The iPhone app's Timer** opens in the bottom card. The timer button beside search opens it at the card's height, but never smaller than halfway; starting a timer anywhere else (a task, a widget, the Live Activity) opens it halfway. Close it with ✕ and the card goes back to the height it had, unless you resized the Timer meanwhile: then the card keeps the Timer's height. Pulling it all the way down closes it to the small card.
- **The timer outside the iPhone app** (its Live Activity): on the Lock Screen, and in the Dynamic Island (hold it to open it), the running timer has **Pause** (or **Resume**) and **Done**. A button changes the moment you tap it; then the time stops where it is and turns grey, or goes on in green. **Done** lights up, ticks the task as its checkbox would, and the timer goes away. On a locked iPhone, iOS wants Face ID or your passcode before it takes a tap.
- When a timer runs, a green timer appears at the top; tap it for the **focus screen**: a large ring, Pause, Done and Stop, plus today's tracked time and when focus hours and the current block end.
- **More → Look** (in the iPhone app; to try things out, on this phone only): **Dotted calendar** gives the calendar the laptop's dots; **Messages** puts messages and the Undo box at the **Top of screen** (a dark box) or **Above the card** (a glass pill just over the card's edge). **Show an example** shows one. **Task chips** sets how wide a task above the calendar can get before its title ends in …: **Narrow**, **Medium** (the default), **Wide** or **No limit**.
- Tasks and settings open full screen.
- **Choosing a widget.** Each has its own name and picture in the gallery, filled with made-up tasks so you can see what it is: **Up next**, **Today** (today's tasks without a time), **Due soon** and **Inbox** show one list, small or medium (and on the iPhone's Lock Screen); **Next task**, **Up next and Today** and **Day strip** are medium. Pick the one you want; there's nothing to set. The Today widget is the one Planner has always had: on the iPhone, any you placed before keep the list and layout you chose for them, still under **Edit Widget**. On the Mac it only shows Today (macOS 27 loses that choice), so for another list, drag out that list's own widget.
- **The list widgets** show one list. **Up next** lists today's time blocks by time; any rows it has left over (on any size) are filled with tasks from **Today**, without a time. A task with any part scheduled today is left out (those parts already show), and a task whose parts aren't scheduled at all shows once, by its own name. Its number is the same **left today** as the app's, counted the same way (see Task lists). A title too long for the widget fades out before the time. On the Lock Screen, the list's name has how many are left on its right ("Up next · 6 left"). With nothing left it says **All done today**, with tomorrow's first task under it (the medium one shows tomorrow's first three); the next morning it shows that day's tasks, even before you open the app. If the list is empty but tasks with a time are still left today, it says **The rest is scheduled**, with the next one and how many are left. Due soon and Inbox say **Nothing due soon** and **Inbox is empty** instead. Once placed, a widget shows made-up tasks only until you first open Planner.
- **The medium widgets:** a list at medium size (how many are left and four of its tasks), **Up next and Today** (both lists side by side), **Next task** (the next block large, with when it starts, its length, **Start** for an open-ended timer and a round timer button for a pomodoro, both without opening the app, then the rest; while a timer runs on that task, it shows the time ticking, a round pause button and **Done**; a timer on another task leaves Start as it is, and starting here switches over), and **Day strip** (today's blocks on a bar from morning to night with the time now, how much is still planned, then the next two).

---

## Sync, offline and your data

- **Sync is automatic.** Changes show up on your other device within a couple of seconds, without reloading.
- **Offline works.** Everything is stored on the device first. Changes made offline wait in a queue and sync when you're back online. The top bar shows **Offline · 3 to sync** while that's happening. If a sync fails while you're online, Planner tries again by itself: after 5 seconds, then 15, then a minute, then every 5 minutes.
- **Both devices edited the same task?** Each field keeps its latest change, so a title changed on the phone and a do day changed on the laptop both survive.
- **Deleting** something syncs too, and most deletes have Undo.
- **Status** only appears in the top bar when something needs attention (offline, a sync error, or signed out). **Settings → Account** always shows it.
- **Backup:** **Settings → Account → Download a backup** saves everything (except attached files) as one JSON file. **Restore from a backup…** puts each item back as it was in the file, on all your devices; anything created since stays.
- **Notes edited on two devices at once:** if your notes change on another device while you're typing, a red notice asks which version to keep. Nothing is saved over the other edit until you choose.
- **Several tabs** of the app on one device share every change instantly.
- **Device clocks:** edits are timed by the server's clock, so a phone whose clock is wrong can't override a newer change.
- **Attachments** are stored in the cloud when you're signed in. Files added while signed out upload automatically the next time you sign in on that device, and files added on the iPhone with no connection upload once it's back.

---

## Settings

Open with the gear at the foot of the left bar (on a phone, the gear at the top of Today and Tasks).

| Section | What you can do |
| --- | --- |
| **Spaces** | Add, rename, recolour, reorder and archive spaces. Set a **short name** for the filter chips, and **Terms**: how its classes are grouped in time (No terms, Quarters, Semesters, or Custom with a length in weeks). |
| **Focus hours** | The focus hours of the block you're in now (without terms, your week's), with the space and note to paint with, and a link to My week for the other blocks and custom days. Classes and events are in **My week** (Classes & terms, Events). |
| **Timer** | Pomodoro lengths, rounds before a long break, and sound. The same settings are under ⚙ in the Timer panel and the iPhone app's Timer tab. |
| **Notifications** | This device's own reminders: turn them on, send a test, get them when the app is closed; what to be reminded about and how early (time blocks, events and classes, focus hours, due dates, morning and evening summaries, the timer), which spaces, and quiet hours. |
| **Calendar** | Day start and end, first day of the week, default block length, how soon a due date gets an Inbox task flagged (**Inbox: flag due within**, 3 days), whether Week view shows focus hours (set per device), and whether ticking a time block done logs its time (on by default). The iPhone app follows the first day of the week and the default block length set here, whatever its region. |
| **Appearance** | Follow the system, Light or Dark. |
| **Menu bar** (Planner Native only) | Whether Planner shows in the Mac's menu bar: **Always**, **While a timer runs** or **Off** (it keeps running in the background either way); what it shows (icon and count, icon, count, or what's next); whether a running timer takes its place, and with what it's on; the panel's look (glass, smoked in dark mode; or glass, smoked or solid); **Quick box** (⌥Space from any app; it remembers its own List, Day or Both); and **Open at login**. This Mac's own choices. |
| **Account** | Sign in or out, change your password, sync status, download or restore a backup. **Sign out and clear this device** removes the local copy. |


**Classes and terms** (in **My week → Classes & terms**)

A space's **Terms** setting (in Spaces) decides how its classes are grouped: UCI by quarters, the Institute by semesters, Personal with no terms (its classes are just labels for tasks, with meeting times if you like). Settings → Classes shows, from top to bottom:

- **The timeline**: the year for every space, with each term as a bar and a red line for today. Click a bar to open that term below.
- **A tab per space**, then that space's **terms as cards** (the most recent finished one, the current one, and any coming ones; **earlier** shows older ones).
- **The chosen term's classes.** Each shows its alias and meeting times; the pencil opens it to change its name, alias, terms and meeting times. A class meets only during its terms, so its meetings start and end with them.
- **Import .ics…** reads a calendar file into the chosen term; **Add to …** adds a class by hand. The pencil next to a term's name renames it, changes its dates (its classes' meetings follow, and so do the focus hours of its blocks on My week's line), adds **breaks inside it** (a fall break, Eid: its classes don't meet then, and My week's line shows the term as not running), sets when its **finals start** (optional: Month view marks the day, and Year view brightens the term from there) or deletes it.

**Planning the next term.** The dashed card at the end (for example **+ Spring 2027**) suggests the next term: its name follows yours (Winter 2027 → Spring 2027, Year 2 · Semester 2 → Year 3 · Semester 1), and its dates copy the last term's length and break, or the same term last year, so summer is kept. Correct them, then tick the classes that carry over: **as a new class** copies it with its meeting times (rename or change the copy freely), or **same class, year-long** keeps one class across both terms (it's marked **Year-long**, and skips the break between them). You can plan a term while the current one is still running.

**Year-long classes.** Open a class and tick more than one term.

**Which class quick add means.** When two terms have a class with the same alias, quick add picks the one in the current term (then the next). Classes whose terms are all over drop out of quick add and the class picker; their tasks keep them.

**From the calendar.** **Edit** on a class meeting opens that class here, with the meeting marked for a moment.
---

## Keyboard shortcuts

On a laptop, when you're not typing in a box:

| Key | Does |
| --- | --- |
| `n` | New task: the Tasks panel's box, or search's **+ Add task** when the panel is closed |
| `t` | Jump to today |
| `1` `2` `3` `4` | Day, Week, Month or Year view; `4` again in Year goes to its next layout (Grid, Rows, Timeline) |
| `w` | Switch between Day and Week |
| `r` | Open or close My week |
| `⌘K` / `Ctrl K` or `/` | Search; type `+` to add a task or `>` for a command |
| `?` | Open this manual |
| `+` / `-` | Zoom the calendar in or out (Day and Week) |
| `0` | Fit the calendar to the screen (Day and Week) |
| `space` | Pause or resume the timer |
| `s` / `p` / `d` / `Backspace` | While hovering a time block: start a plain timer, start a pomodoro, tick it off, remove it |
| `s` / `p` / `d` / `Backspace` | While hovering a task in a list: start a plain timer, start a pomodoro, tick it off, delete it |
| `s` / `p` / `d` / `Backspace` | While hovering something in the strip above the calendar: the same; `d` on a multi-day bar is done for that day |
| `Esc` | Close the open task, popup or panel |

**⌘,** (Ctrl+, on Windows) opens Settings from anywhere. While adding on the calendar (a draft), **Enter** adds it, **Esc** drops it, **Tab** / **Shift+Tab** switch Task, Event and Routine, **↑ ↓** move it 15 minutes and **Shift+↑ ↓** change its length. In the quick-add box, **Enter** adds the task and **Esc** clears it; while suggestions are showing, **↑ ↓** choose, **Tab** takes one and **Esc** hides them. In the Mac app's quick box (**⌥Space**), **⇥** goes to the next view (List, Day, Both) and **⇧⇥** back. In task notes, **/** opens the block menu, and the arrow keys and **Enter** choose an item.

---

## Troubleshooting

- **My phone and laptop don't match.** Check the top bar for **Offline** or **Sync error**, then open Settings → Account. Signing out and back in forces a full refresh.
- **A task says it isn't here.** Opened right after it was added somewhere else, a task shows **Opening…** until it arrives, usually within a second. If you're offline, it says so, and shows once you're back online. If it still isn't there, it may have been deleted.
- **The installed iPhone app is signed out but Safari is signed in.** Home-screen apps keep their own sign-in. Sign in inside the installed app.
- **A new version is out.** A notice offers **Reload**; or close the app and open it again.
- **A blank page.** The app repairs this itself: if its files don't load (usually an old offline copy after an update), it clears that copy and reloads once. Your data isn't affected. If it still can't load, it says so with a **Reload** button.
- **The app shows "Something went wrong".** Choose **Reload**. **Download a backup** on that screen saves your data first if you're worried.
- **Change your password** in Settings → Account. **Forgot it?** Set a new one for your user in the Supabase dashboard under Authentication → Users.
- **No notifications.** Check Settings → Notifications on that device: it says whether they're on, blocked, or only while the app is open. On iPhone, they only work from the Home Screen app. Focus modes (Do Not Disturb) can hide them.
- **A file won't open on my other device.** It hasn't uploaded yet: it was attached while signed out or offline. Open the app, signed in and online, on the device that added it. If the iPhone said a file is too big to sync, it stays on that iPhone.

---

*Keep this manual up to date: every new feature or changed behaviour gets an entry here in the same change.*
