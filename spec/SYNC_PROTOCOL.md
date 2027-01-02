# Planner sync protocol

How every Planner client (the web app today; iOS, iPadOS and macOS apps later) stores data and keeps it in sync through Supabase. A client that follows this document can share data with the others.

Reference implementation: `src/data/merge.ts`, `src/data/store.ts`, `src/data/supabase.ts`, and the SQL in `supabase/migrations/`.

## 1. Records

All data is a set of **records**. A record is identified by `(kind, id)` and holds:

| Field | Meaning |
| --- | --- |
| `kind` | The record type (see §5). |
| `id` | A string, unique within its kind. New ids are random UUIDs; singletons use the id `singleton`. |
| `data` | A JSON object of the record's fields. A cleared field is stored as `null`, never removed, so the clear itself syncs. |
| `clock` | A JSON object with one timestamp per field in `data`: ISO 8601 UTC with milliseconds (`2027-01-15T22:10:03.512Z`). |
| `seq` | Server-assigned, increasing on every change. Used only for pulling. |

There are no deletions: deleting sets the field `deletedAt` (an ISO timestamp). Readers treat a record with a non-null `deletedAt` as gone. Restoring sets `deletedAt` to `null`.

## 2. Writing and merging (per-field last-write-wins)

A local edit changes one or more fields. The client stamps **every changed field with the same new timestamp** and sets those fields in `data` and `clock`.

Merging an incoming record into a stored one, field by field, for each field `f` in the incoming `clock`:

- if the stored record has no stamp for `f`, or the incoming stamp is **newer** (string comparison of the ISO timestamps), take the incoming value and stamp;
- if the stamps are **equal**: the server keeps its own value; a client applying a row from the server takes the server's value;
- otherwise keep the stored value.

Fields the incoming record doesn't mention are left alone. So two devices editing different fields of the same record both keep their edit, and the same field resolves to the latest edit.

The value of a field is opaque to merging: a task's notes (`doc`, the editor's JSON) is one field, so concurrent notes edits resolve as a whole. Clients must not silently overwrite: the web app holds its saves and asks the user which version to keep when the notes change remotely while they type.

## 3. Timestamps

- **Monotonic per device:** a new stamp is always at least 1 ms later than the previous one from that device, even if the clock goes backwards.
- **Server-corrected:** each push (§4) returns rows whose `updated_at` is the server's clock. A client estimates `offset = updated_at − (request start + response end) / 2`, ignores offsets under 2 seconds, and adds the offset to its clock when stamping. A device with a wrong clock therefore can't override newer edits.

## 4. Talking to the server

The table `public.records (user_id, kind, id, data, clock, seq, updated_at)` is protected by row-level security: a signed-in user sees only their own rows.

**Push** local changes with the RPC `push_records(items jsonb)`. `items` is an array of `{ "kind", "id", "data", "clock" }`. The server merges each item into its row with the rule in §2 (incoming must be strictly newer), in one transaction, assigns a new `seq`, and returns the merged rows. The client applies the returned rows (server wins ties) and only then removes those records from its outbox, unless they changed again locally meanwhile. Push in batches of up to 200.

**Pull** with `select kind, id, data, clock, seq from records where seq > :cursor order by seq limit 1000`, repeating until fewer than 1000 rows return. Apply each row with the §2 rule and keep the highest `seq` as the new cursor. Because transactions can commit out of `seq` order, pull from `cursor − 200`; merging is idempotent, so re-reading rows is harmless. Most rows a client gets back are ones it already has (its own edit returning from the push, the live update of it, the 200 read again): compare the merged record with the stored one, and when no field changed, don't reload or redraw anything.

**Live updates:** subscribe to Supabase Realtime `postgres_changes` on `public.records` with the filter `user_id=eq.<user id>`, and merge each new row as it arrives. Pull again whenever the subscription (re)connects. A live row can arrive without `data` or `clock` (Realtime may leave out large values): don't merge it, pull instead. Clients also skip, when listing, a live record missing a field it can't be shown without (a block's `taskId`, `start` or `end`; an entry's `start`; an event's or term's `start` and `end`; a task's `title`) until the rest of it arrives.

**When to sync:** after local edits (debounced about 250 ms), on reconnecting to the network, when the app returns to the foreground, and when Realtime connects. After a sync that failed, by itself: 5 s later, then 15 s, 1 min and every 5 min, until one succeeds.

## 5. Kinds and fields

The TypeScript types in `src/data/types.ts` are the source of truth. Dates are local calendar dates as `YYYY-MM-DD`; local times as `YYYY-MM-DDTHH:MM` (no zone: wall-clock time wherever the user is).

| Kind | Fields |
| --- | --- |
| `spaces` | `name`, `short?`, `color` (hex), `order`, `archived?`, `termSystem?` (`quarter` \| `semester` \| `custom`; missing: no terms), `termWeeks?` (custom term length) |
| `terms` | `spaceId`, `name`, `start`, `end` (YYYY-MM-DD, inclusive), `finals?` (YYYY-MM-DD, the first day of finals; inside the term), `breaks?` (`[{ from, to }]`, inclusive: weeks off inside the term; its classes' `within` skips them): a quarter or semester |
| `courses` | `spaceId`, `name`, `alias` (quick-add word, lowercase), `termIds?` (the terms it runs in; more than one is a year-long class), `archived?`; `termStart?`/`termEnd?` are older and only read |
| `events` | `moved?` (`{ originalDate: { start, end } }`: occurrences of a repeating event or class moved on their own, keyed by the date they first had; such an occurrence shows only at its new time, and an `exdates` entry for either date removes it; cases in `src/test/eventMove.test.ts`), `spaceId`, `courseId?`, `kind` (`class` \| `recurring` \| `custom`), `title`, `location?`, `start`, `end` (first occurrence), `rrule?` (RFC 5545, e.g. `FREQ=WEEKLY;BYDAY=MO,WE`), `exdates?` (skipped dates), `within?` (`[{ from, to }]`: occurs only on dates inside these ranges; set on a class's meetings from its terms so they skip the breaks between them), `remind?` (its own reminder: `none`, or minutes before each meeting as a string, e.g. `"15"`; absent: each device's own choice) |
| `tasks` | `title`, `spaceId?`, `courseId?`, `doDate?`, `doEnd?` (last do day of a multi-day task, inclusive; moving `doDate` shifts it by the same number of days), `dueAt?` (date or local datetime), `status` (`open` \| `done`), `completedAt?`, `doc?` (TipTap/ProseMirror JSON; a reference to another task is an inline node `{ type: 'taskRef', attrs: { id, title } }`, where `title` is only a fallback: show the target's current title; backlinks are computed, not stored), `recurrence?` (rrule: `FREQ=DAILY[;INTERVAL=n]`, `FREQ=WEEKLY[;INTERVAL=n];BYDAY=…`, `FREQ=MONTHLY[;INTERVAL=n];BYMONTHDAY=d`), `estimate?` (minutes it takes; a block made by dragging the task is this long, else the default block length), `repeatAfter?` (days after it's done; instead of `recurrence`), `completions?` (YYYY-MM-DD days a repeating task was done), `usualAt?` (a repeating task's usual time, `HH:MM`; its blocks are `estimate` minutes long, else the default block length; see `blocks` below), `showAhead?` (a repeating task: true also shows it at the top of days after today, in the strip above the calendar and Week view; absent or false, it shows there only on today. Replaces `onlyOnDay`, which clients now ignore), `daysDone?` (sorted YYYY-MM-DD days of a multi-day task marked done for that day; the task stays `open` until finished; a day of the range before today that isn't listed counts as missed). A repeating task is one record whose `doDate` is the series' start and doesn't move: see §5a for its days and how ticking works; `completions` and `daysDone` are older forms of `doneDays`, still read, no longer written, `parentId?` (a subtask's parent; one level deep; ordered by `order` within the parent; a subtask with no `doDate` and no `dueAt` is a *part*: it follows its parent's days and is listed under it), `partWeekdays?` (a part under a repeating parent: the weekdays it's on, 0 = Sunday; absent means every day the parent is on), `doneDays?` (YYYY-MM-DD days finished, for a repeating or multi-day task and the parts of either; §5a), `skipDays?` (a repeating task's skipped days), `movedDays?` (`{ day: newDay }`, a repeating task's days moved), `remind?` (its own reminder: `none`, minutes before each of its blocks as a string (`"15"`), or a local datetime `YYYY-MM-DDTHH:MM`; absent: each device's own choice; rules in `src/lib/reminders.ts`, cases in `spec/fixtures/reminders.json`), `partDay?` (a part under a multi-day parent: which day of the span it's on, 0 = the first, so it moves with the parent; absent means every day). Blocking a part never sets its `doDate`. See `spec/fixtures/parts.json`, `createdAt`, `order` |
| `blocks` | `taskId`, `start`, `end`, `doneAt?` (local datetime it was ticked off; a task's last block on a day ticked means that day is done for a multi-day task). A repeating task with `usualAt` gets a block on each of its days from today on, made by whichever client sees the day first (the web makes the next 21 days and any week on show): id `usual-<taskId>-<YYYY-MM-DD>`, every field stamped `1970-01-01T00:00:00.000Z`, so two clients make the same record and any real edit wins. Don't make one when that record exists (deleted too: the user deleted that day's block) or the task already has a block that day. Changing `usualAt` moves the not-ticked ones from today on that are still at the old time; clearing it deletes those. Clients that don't make them still show, move and tick them as ordinary blocks (`src/data/usual.ts`). |
| `entries` | `taskId?`, `courseId?` (time on a class with no task), `spaceId?` (time on a space with no task or class; at most one of the three is set, and a task's own class and space come from the task), `start`, `end?` (missing: running), `source` (`pomodoro` \| `timer` \| `manual`), `completesPomodoro?`, `blockId?` (logged by ticking off that block: only the parts of the block not already covered by another entry; unticking removes it) |
| `focus` | singleton: `ranges` = `{ "0": [{ "start": "HH:MM", "end": "HH:MM" }], … "6": […] }`, 0 = Sunday. A range may also have `spaceId` and `note` (left out when empty): only how it looks. Keep them when writing `ranges` back. |
| `overrides` | `label`, `from`, `to` (inclusive dates), `ranges` (as `focus`), `block?` (the key of the My week block they're for, `spec/SCHEDULE.md` §7; its id is then `block-<key>`). On those dates they replace `focus`: one without `block` (custom days) wins over one with it, then the latest-starting, then the shortest. Keep `block` when editing one. |
| `settings` | singleton: `dayStart`, `dayEnd`, `weekStart` (0 \| 1), `defaultBlockMinutes`, `pomodoro` `{ work, short, long, longEvery, sound }`, `theme`, `logBlockTime` (default true: ticking a block logs its untracked time), `dueSoonDays?` (default 3: the Inbox flags tasks with no do day due within this many days, or overdue), `setupDone?`, `notify?` `{ focus, blocks, due, dueAt (HH:MM), lead (minutes) }` (old, synced reminder choices: now only the starting point for a device's own choices, which each device keeps locally and sends with its push registration, never as a record). Clients write only fields the user changed, never defaults. |
| `timer` | singleton: `mode` (`idle` \| `pomodoro` \| `stopwatch`), `taskId?`, `courseId?`, `spaceId?` (what the time counts toward: a task, else a class, else a space; none of them is a free timer that saves no entries, so `entryId` stays empty), `phase?` (`work` \| `short` \| `long`), `round?`, `phaseStartedAt?` (UTC instant), `pausedAt?`, `elapsedBeforeMs?`, `entryId?` |
| `attachments` | `taskId`, `name`, `size`, `mime`, `path`: a Supabase Storage path in the private `attachments` bucket, `<user id>/<attachment id>/<file name>` (the name in plain letters, since Storage refuses others: `cloudName` in `src/data/files.ts`; `name` keeps the real one), or `local/<id>` for a file still only on the device it was added on, which uploads it when it can and then changes `path` |

Clients must keep fields they don't understand when merging (they're just entries in `data` and `clock`), so newer clients can add fields without breaking older ones.

## 5a. Days: occurrences and ticking (the day model)

The rules are `src/lib/occur.ts`; `spec/fixtures/days.json` holds cases every client must pass.

- **Occurrences.** On a day D, a task has an occurrence if: one-off (a `doDate`, no repeat): D is its `doDate`; multi-day (`doEnd` after `doDate`): D is in the range; repeating (`recurrence` or `repeatAfter`): the rule gives D from `doDate` (fixed rules; `doDate` itself counts only if the rule gives it), or D is n days after the last done day (`repeatAfter`; once that's past, it's due today), minus `skipDays`, with `movedDays` on their new day; a day in its done days always counts. A part (a subtask with no `doDate`; a `dueAt` alone doesn't make it its own task) is on its parent's days, narrowed by `partWeekdays` / `partDay`.
- **Done.** Done means the occurrence is done (docs/MANUAL.md, Core logic). A repeating task has one occurrence per day: done per day (`doneDays`, or the older `completions` / `daysDone`), and so are its parts (fresh each day). A one-off or multi-day task is one occurrence: done or open (`status`), and so are its parts (done once). A multi-day task also keeps day marks in `doneDays` ("done for today": progress, not completion); a day whose parts (those set for it, plus open ones carried forward) are all done counts as marked. `status: done` on a repeating task means ended early.
- **Ticking.** A repeating task ticked on D adds D to its `doneDays` and to those of its parts on D; unticking removes it (from the older fields too). A multi-day task's checkbox finishes it; marking a day adds D to its `doneDays` (its parts are left alone). Nothing moves `doDate`.
- **Placed.** A part is placed by an open block: that day for a repeating parent, on any day from today on otherwise (`isPlaced`). A parent whose parts on D are all placed or done is not listed on D; it comes up on its next day (a repeating one in Routines; a multi-day one on the next day with a part set to it still to place, or nowhere). A part of a multi-day task set to a day (`partDay`) that is past and still open carries into today. A task or part is on the calendar on any day it has an open block, whether or not that's one of its days (a one-off or multi-day task only from today on: before that it rolls). Cases: `spec/fixtures/spans.json`, `spec/fixtures/extra-day.json`.
- **Missed days.** A repeating task's day that passes unticked is missed: it doesn't roll over. A one-off or multi-day task still open after its (last) day rolls into today.
- **Skip and move.** Skipping a repeating task's day adds it to `skipDays` (not due, not missed). Moving one day sets `movedDays[original] = newDay` (moving it again keeps its original day as the key).
- **Blocks.** Ticking an occurrence ticks that day's blocks; ticking the last of a day's blocks ticks the occurrence (or finishes a one-off task with no open subtasks), with Undo. A one-off task's only block moves its `doDate` with it; a block never moves a repeating task's days or a part's.
- **Lists for a day** (`dayLists`): On the calendar (open, with an open block that day), Today (open, no block), Done (finished that day), Coming up (next days after D: future one-off tasks, the next open day of a multi-day task that isn't still to do on D, parts with days of their own), Inbox (no `doDate`; with a due date first), Routines (repeating tasks not still to do on D, on their next open day), Planned (a one-day task on D whose subtasks are all covered; a multi-day task with nothing left to plan: on D, its subtasks all covered (ticked, blocked, or with a `doDate` of their own); ahead, that or an open block of its own from its next day on; otherwise it is in Coming up). "N left" (`leftOn`): the rows in On the calendar plus Today, exactly what's shown.
- **Older data.** A part of a repeating task stored as `status: done` (written by an older client) is read as done on its `completedAt` day; a part of a multi-day task with `doneDays` (ticked per day by an older client) is done, on its last such day. Clients convert both in place.

## 6. The running timer

The timer is a synced record, so starting it on one device shows it on all. Phase changes are computed from timestamps, never from a device's own tick: when a work phase's length has passed since `phaseStartedAt` (plus `elapsedBeforeMs`), any client may end it and write the same values (the entry's `end` = start + length; the break's `phaseStartedAt` = that same instant). Because every client computes identical values, concurrent writes agree. These automatic writes (the timer's and its entry's `end`) are stamped one millisecond after the newest stamp in the timer's `clock` that the client knows, never with the current time: a client may notice late, before it has heard what was done elsewhere, and anything pressed since must win. Since each field is merged on its own, a press (start, pause, resume, skip, stop) writes **every** field of the timer, changed or not, and an entry ended by a press also gets `completesPomodoro: null`: otherwise a late client's `phase` or `completesPomodoro` would be mixed into it.

**Lost entries.** When two clients change the timer before hearing from each other, one change wins and the other's entry may be left with no `end`. Any client ends such an entry: one with no `end`, whose `source` isn't `manual`, that isn't the timer's `entryId`, and whose `clock.start` is older than the timer's `clock.entryId` (otherwise the timer's record may still be on its way: leave it). Its `end` is the earliest of: the moment of `clock.entryId`; the next `start` of another entry that isn't `manual`; for a `pomodoro`, its `start` plus the work length. It's never before its own `start`, and is stamped one millisecond after the entry's `clock.start`, so a real end wins.

Each work run (start or resume until pause, stop or the phase's end) is one `entries` record carrying the timer's `taskId`, `courseId` or `spaceId`. A timer with none of the three writes no entry at all: its time is not tracked anywhere, and a finished work phase of it counts no pomodoro. Stopping sets `mode` to `idle` and clears `taskId`, `courseId` and `spaceId` with the other fields.

## 7. Shared test cases

`spec/fixtures/` holds language-neutral cases for rules every client must match, starting with the quick-add parser (`quick-add.json`). The web app runs them in `src/test/fixtures.test.ts`; a native client should run the same files.
