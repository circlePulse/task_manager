# Planner rules

The agreed rules for scheduling, tasks and subtasks, repeating and multi-day tasks, the Tasks
list, ticking, placement, missed work, moving, the calendar surfaces and timers. Both apps follow
them; the day model is `src/lib/occur.ts` and `ios/Planner/Occur.swift`, checked against the
shared cases in `spec/fixtures/`. The manual's **Core logic** section explains them for the
reader and is updated as each change lands.

When a new situation comes up, answer it from the principles (section 2), then add a shared case.
Don't add a one-off rule.

Changes not built yet are marked **(step N)**, after the build plan at the end. A marked rule is
agreed, but the app doesn't follow it yet.

**Scope:** scheduling; tasks and subtasks; repeating and multi-day tasks; the Tasks list and its
groups; ticking and completion; placement and "to place"; missed and late work; moving and
skipping; the calendar surfaces (strip above the calendar, Week view columns, Needs a day);
timers where they touch tasks; settings that change any of these.

**Out of scope:** events and classes; timer screens, sounds and lengths; notifications, widgets
and the Live Activity; sync (beyond the fields these rules use); visual design. The do/due
wording is parked.

---

## 1. Words

| Word | Meaning |
| --- | --- |
| **Task** | Anything with a checkbox. |
| **Occurrence** | One time a task happens. A one-day task has one; a multi-day task has one, spread over its days; a repeating task has one per scheduled day. |
| **Subtask** | A piece of a task's work, listed under it. One level deep. |
| **Block** | A time on the calendar set aside for a task or a subtask. |
| **Planned** (for a piece of work) | Ticked, or with an unticked block on a day that still counts (section 7), or with a day of its own. This goes for a task's own blocks as well as its subtasks'. |
| **Covered** (for an occurrence) | It has subtasks, and every one of them is planned. |
| **Rolled** | Still open after its day, so it moves into Today. |
| **Missed** | A day that passed without being ticked. It stays in the history as missed. |

## 2. Principles

1. **There are three kinds of task, decided by how they happen.**
   - **One-day:** one occurrence, on one day.
   - **Multi-day:** one occurrence, spread over a range of days.
   - **Repeating:** a new occurrence on each of its days.
   - A task with **no day** has no occurrence yet, so it waits in the Inbox.
2. **Done belongs to the occurrence.** A one-day or multi-day task is done once; a repeating task day by day. Subtasks follow their parent.
3. **The history never moves.** Done days, missed days and past occurrences stay where they happened. Moving and skipping only change what's ahead.
4. **Each open thing on a day appears in exactly one group.** It lands in the first that applies: Done, On the calendar, that day's list, Planned, Repeating, Coming up, Inbox (section 5).
5. **A list shows what still needs you.** Something fully planned leaves the day's list, but it never disappears: it waits in Planned or Repeating.
6. **Unfinished one-time work comes back; missed repeats don't.** An open one-day or multi-day task rolls into Today. A repeating task's missed day stays missed.
7. **Finishing the last piece finishes the whole thing, with Undo.** Nothing asks first: the default happens, and a toast offers Undo.
8. **Every view reads the same rules.** The lists, the strip above the calendar, the Week view columns and both apps all come from one day model.
9. **Time tracked never ticks anything.** Only you tick things. A timer's **Done** button is a shortcut for ticking.

## 3. The kinds

| | One-day | Multi-day | Repeating | No day |
| --- | --- | --- | --- | --- |
| Its days | Its do day | Each day of its range | Each day its rule gives, minus skipped days, plus moved days | None |
| Checkbox | Finishes it | Finishes it (on any day) | Ticks that day | Finishes it |
| "Done for today" | — | Marks progress on that day | Same as its checkbox | — |
| Subtasks | Done once | Done once | Fresh each day | Done once |
| A day passes unticked | Rolls into Today | That day is missed; after the range ends, the task rolls into Today | Missed; moves on to its next day | — |

A repeating task's first day counts only if its rule gives that day.

**"N days after it's done"** repeats are repeating tasks whose next day is counted from the last
day ticked. If that day passes, they stay due today instead of being missed.

## 4. Subtasks

There is one kind of subtask, with three options for when it happens:

| Option | Means | Example |
| --- | --- | --- |
| **Follows the parent** (default) | On each of the parent's days | "Front 1" under a daily Quran |
| **Narrowed** | Only on some of the parent's days: chosen weekdays, or day N of a multi-day range | Kahf, Fridays only; Outline, day 2 of Final Paper |
| **Its own day** | A date of its own (one-day and multi-day parents only) | ALEKS units, Tue and Wed |

- A subtask that **follows** or is **narrowed** is listed under its parent (in the dropdown). It also shows by itself on the calendar when it has a block.
- A subtask with **its own day** behaves like a one-day task for listing. It counts as planned for its parent.
- A subtask with **only a due date** follows its parent's days; its due date shows as a marker.
- A repeating parent's subtask can't have a date of its own; its day picker offers weekdays (narrowing), and a day given to it becomes that weekday.
- Wherever a subtask appears, it shows its parent above it ("↳ Essay") and a bar in the parent's colour.
- Every task with subtasks has the dropdown under its card. It lists that day's subtasks or, if none are on that day, all of them.

## 5. Where things appear in the Tasks list

For the day the calendar shows (D), each open task or subtask goes through these steps, and the
first that applies wins:

1. **Done on D** → **Done**.
2. **It has its own unticked block on D** → **On the calendar**, by time. This holds even when D isn't one of its days: a Fri/Sat workout with a block on Wednesday is on Wednesday's calendar and counts, and Friday's stays as it is.
3. **It's on D:**
   - Not covered → **D's list**: Today, Tomorrow or Friday, or **Not done** for a past day.
   - Covered, repeating → **Repeating**, on its next day.
   - Covered, multi-day → **Planned**.
   - Covered, one-day → **Planned**, on its own day only.
   - One-day, with its own unticked block on a later day (from today on) → **Planned**, showing that block's day. On that day it's **On the calendar**.
4. **It's not on D, and has a day after D:**
   - Repeating → **Repeating**.
   - One-day → **Coming up**.
   - Multi-day → **Planned** if it's covered from its next day on (or has its own block then), otherwise **Coming up**.
5. **No day** → **Inbox**, due dates first.

| | On D, not covered | On D, covered | On D, with its own block | Ahead of D | Day passed, not done |
| --- | --- | --- | --- | --- | --- |
| **One-day** | D's list | Planned | On the calendar | Coming up | Rolls into Today |
| **Multi-day** | D's list | Planned | On the calendar | Planned if covered, else Coming up | That day is missed; after the range, rolls into Today |
| **Repeating** | D's list | Repeating | On the calendar | Repeating | Missed; Repeating (next day) |
| **Subtask, follows or narrowed** | Under its parent | Under its parent | On the calendar (and under its parent) | Narrowed ones: Coming up on their day | Day N of a multi-day task: carries into Today |
| **Subtask, own day** | D's list | — | On the calendar | Coming up | Rolls into Today |
| **No day** | Inbox | — | — | — | — |

Only **today** gets rolled tasks and carried-over subtasks. A past day's list shows what was on it.

**Due soon, with no day.** The Inbox flags anything due within the "due soon" window:
- its heading says "**2 due soon**" in red, even while folded;
- each of those tasks is marked.

The window is a setting, **3 days** by default. Nothing is added to Today.

## 6. Ticking and roll-ups

1. **The checkbox finishes the occurrence**, as in the kinds table. Finishing also:
   - ticks its subtasks for that occurrence;
   - ticks that day's blocks that have already started;
   - removes the blocks still to come. The exception is work done early: with time tracked on the task that day (or on its parent or subtasks), and none of its blocks that day started yet, the first of them is ticked where it is instead, so what you did stays on the calendar.
2. **The last subtask ticked rolls up**, with Undo:
   - Repeating parent: done for that day.
   - Multi-day parent: when that day's subtasks are all done, done for the day; when all of them are, finished.
   - One-day parent: finished.
3. **A day's last block ticked rolls up**, with Undo:
   - Repeating or multi-day task (or a subtask of one): done for that day.
   - One-day task: finished. If it still has open subtasks, it stays open, and the toast says so with **Finish anyway**.
4. **Unticking undoes only what that tick did.** Unticking a block reopens its day. Unticking a subtask reopens its parent if the tick had finished it.
5. **Finishing a multi-day task with subtasks still open asks first**, since finishing ticks them too. This is the one tick that asks; a roll-up never does.
6. **Ticking a block logs its time** as tracked: the part that has passed and that no session covers (a setting, on by default). Unticking it takes that time back off.
7. **A block tracked for 80% of its length is offered for ticking**, once: when it's over, or its task's timer stops. Only time on its own task inside the block counts. Nothing is ticked without a yes, and a yes logs no more time. (Cases for 6 and 7: `spec/fixtures/block-time.json`.)

## 7. Placement and the counts

1. A subtask is **planned** by any of these:
   - being ticked;
   - having its own day;
   - having an unticked block. For a repeating parent's subtask, the block must be on that day. For anyone else's, a block on any day from today on counts.

   A past block that was never ticked doesn't count, so the subtask comes back to be placed.

   A **one-day task's own blocks** count the same way: an unticked block on a later day, from today on, plans it. If that day passes with the block unticked, it no longer counts, and the task rolls into Today.
2. **"To place"** adds up what in D's list still needs time:
   - a task without subtasks: its estimate (or the default block length);
   - a task with subtasks: the estimates of its subtasks that aren't planned;
   - a multi-day task: only its subtasks not yet planned that day (its own estimate is for the whole range).
3. **"N left"** is the number of rows in On the calendar plus D's list: exactly what you see. A subtask on the calendar and its parent still in the list are each a row. The ring beside it fills with what was ticked that day. On a day ahead the same rows are **"N planned"** and the ring stays empty: nothing of that day is done yet, and something ticked ahead just isn't counted.
4. **"N scheduled" / "all scheduled"** on a card counts its subtasks planned by a block. A multi-day task's subtask shows its next block, with the weekday if it's on another day.

## 8. Missed and late

- A one-day task left open **rolls into Today** with "from Tue". After 3 days the note turns red, and the end-of-day review offers to reschedule it.
- A multi-day task's **past days that weren't ticked are missed**. Pointing at that day on its bar says so. After the range ends, the task rolls into Today.
- A **repeating task's missed day** stays missed and the task moves on to its next day. "N days after it's done" repeats stay due instead.
- A **subtask pinned to a past day** of a multi-day task, still open, carries into Today.

## 9. Moving and skipping

Moving never changes the history.

| | Move to a day (drag, Pick a day, → Tomorrow) | Skip |
| --- | --- | --- |
| **One-day** | Its do day moves; its blocks on that day move with it | — |
| **Multi-day, not started** | The whole range moves, keeping its length | — |
| **Multi-day, under way** | Past days stay; the rest moves (its end shifts by the move) | — |
| **Repeating** | Just that day moves (the one dragged, else the next one to do) | Just that day is skipped |
| **Subtask** | Narrowed: to a different one of its parent's days. Own day: like a one-day task | — |

- → Tomorrow on a multi-day task means "push the rest back a day".
- Pick a day never squashes a multi-day task to one day; to shorten or stretch a range, use the Schedule editor.
- Blocks on the days that move go with them, on both apps, its parts' blocks too.

Dropping a **block** on another day moves only the block. The exception is a one-day task's only
block: then the task's do day follows it.

Dropping a one-day task that already has a block on its day onto **another day** adds a block there
and keeps its day. When the new block's day follows on from its blocks with no gap, the message
offers **Make it Thu–Fri**, which turns it into a multi-day task over those days. Nothing changes
unless you press it.

## 10. The calendar surfaces

All of these read the lists in section 5:

- **The strip above the calendar** (Day view, and each Week view column) shows:
  - multi-day bars across their days, with progress, and missed days marked when you point at them;
  - D's list items without a time (one-day tasks, repeating tasks, subtasks with their own day);
  - due markers.

  Of D's list items, anything covered or on the calendar isn't in the strip. A multi-day bar stays on every one of its days, even one with its own block. The iPhone's Day view has the same strip; its last line (to place, focus time free) folds it.
- **Needs a day** (Week view) is the Inbox.
- **Repeating tasks ahead:** on days after today they appear in the strip only if the task's **Show on days ahead** setting is on. It's off by default, and it replaces "Only show it on the day".

## 11. Timers

1. A timer is on a task, a subtask, a class, a space, or nothing. **Time on a subtask also counts toward its parent.** A repeating task's time is also shown per day.
2. **Stopping or pausing never ticks anything.**
3. The timer's **Done** ticks what the timer is on, exactly as its checkbox would, roll-up and Undo included:
   - One-day task: finishes it.
   - Subtask: ticks it.
   - Repeating task: done for today.
   - Multi-day task: done for today while days are left, finished on its last day.

   One difference: already done today (a second session on a repeating task), it stays done. Done never unticks.
4. Starting a timer from a **block** times that block's task. Nothing is ticked until you press Done or tick it.

## 12. Settings that change the rules

Each is a different input to the rules above, never a rule of its own:

| Setting | What it changes |
| --- | --- |
| A subtask's days (follow / narrow / own day) | Section 4 |
| **Show on days ahead**, per repeating task | Repeats on future days in the strip and Week view |
| **Due soon** window, 3 days by default (Settings → Calendar; synced) | Which Inbox tasks are flagged |
| Space filter | Hides other spaces everywhere, using the same rules |

---

## 13. Time on the calendar: quarter hours

1. **Nothing on the calendar is shorter than 15 minutes**, blocks and events alike. A typed end closer than that is pushed to 15 minutes after the start (with a message); resizing stops at 15.
2. **Dragging snaps to quarter hours** (starts, ends, moves). Holding ⌥ while moving a block or event keeps its own minutes past the quarter (1:32 moved an hour on is 2:32). A drag on empty time to add something always takes in the quarter hour that was pressed, wherever in it the press was: it starts there going down and ends with it going up. A dragged edge moves as far as the pointer does, and only that edge goes to a quarter hour; a press on an edge that doesn't move changes nothing. **A move never changes a length**: near midnight an item stops at the last quarter hour it fits in, and a selection stops together (`src/lib/edges.ts`, `ios/Planner/Slots.swift`; cases in `spec/fixtures/shares.json`).
3. **Typed times keep their minutes**: 1:32–1:57 stays 1:32–1:57. **A time typed with no day is today's** ("call the dentist 3:30pm", "due 5pm"), on every client; on the calendar, it's the day being added to. When a day stands elsewhere in the line, nothing is guessed: both stay in the title. Such a time doesn't narrow a repeating parent's subtask to a weekday.
4. **A length the app works out rounds up to the next quarter**: an estimate, or a parent's parts still to place (2h 06m places a 2h 15m block). Estimates themselves stay as typed.
5. **A task dragged onto a day is as long as what's left of it on that day** (its parts not yet ticked or placed that day), not today's; nothing left is a 15-minute block. The drop ghost changes size from day to day as you drag.
6. **A multi-day task's block is that day's share.** What's left of its estimate (less the time tracked or in ticked blocks, whichever is more, and less the blocks still to come) is split equally over its days from today on that have no block and aren't marked done, counting the day dropped on. Without an estimate, the default block length. One drop makes one block; the message offers the other days, at the same time of day or the nearest free one, and nothing more is made unless you press it. A day with no room for a block isn't offered or counted. (`src/lib/slots.ts`, `ios/Planner/Slots.swift`; cases in `spec/fixtures/shares.json`.)
7. **"Block time" picks the first free time that fits inside focus hours**, else the first free one, from now on, on a quarter hour, clear of blocks and events.

## Build plan

Each step writes its rules into the shared cases first, then changes both apps, then the manual.
It finishes with: checks, deploy, Mac app rebuilt, phone install.

1. **Day model.** ✓ Built.
   - Due-only subtasks follow their parent.
   - A covered one-day task goes to Planned on its day.
   - "N left" equals the visible rows.
   - **Show on days ahead** replaces "Only show it on the day" (a synced field: the sync spec changes too).
2. **Surfaces from the lists.** ✓ Built. The strip and Week view columns take their items from the day's lists.
3. **Moving.** ✓ Built. One move rule for multi-day tasks; → Tomorrow pushes the rest; Pick a day doesn't squash; the iPhone moves blocks.
4. **Ticking and subtask days.** ✓ Built.
   - The timer's Done on a multi-day task means done for today until its last day.
   - A repeating parent's subtasks get weekdays, not dates.
5. **Due soon.** ✓ Built. The Inbox flags due-soon tasks; the window is a setting.
6. **iPhone Day view.** ✓ Built.
   - The strip: mock-up first, then build.
   - With the card halfway up, the calendar scrolls far enough to show its last hour above the card.
