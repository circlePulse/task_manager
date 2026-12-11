import { useEffect, useRef, useState } from 'react';
import { byTask, now, placeTask, store, useNow, useSettings, useTasks } from '../data/app';
import { finishedOn, isPart, type RailItem } from '../lib/group';
import { dayLists, isDueSoon, type DayItem } from '../lib/occur';
import { addDays, dayListTitle, dayName, daysBetween, fmtLongDate, ymd } from '../lib/dates';
import type { Task } from '../data/types';
import { SpaceFilter } from './common';
import { drag } from './drag';
import { ChevronRight, ic } from './icons';
import { QuickAdd } from './QuickAdd';
import { TaskCard } from './TaskCard';
import { setUI, useUI } from './state';

/** Which groups are folded, remembered on this device (Every day and Done start folded). */
const FOLD_KEY = 'foldedGroups';
const foldListeners = new Set<() => void>();
function readFolded(): Record<string, boolean> {
  try { return { everyDay: true, done: true, ...JSON.parse(localStorage.getItem(FOLD_KEY) ?? '{}') }; } catch { return { everyDay: true, done: true }; }
}
let folded = readFolded();
function useFolded(id: string): [boolean, () => void] {
  const [, bump] = useState(0);
  useEffect(() => { const f = () => bump((n) => n + 1); foldListeners.add(f); return () => { foldListeners.delete(f); }; }, []);
  const toggle = () => {
    folded = { ...folded, [id]: !folded[id] };
    try { localStorage.setItem(FOLD_KEY, JSON.stringify(folded)); } catch { /* still folds for now */ }
    foldListeners.forEach((f) => f());
  };
  return [!!folded[id], toggle];
}

/** A group's heading: click it to fold or unfold the group. */
function GroupHead({ title, note, alert, isFolded, toggle }: { title: string; note?: string; alert?: string; isFolded: boolean; toggle: () => void }) {
  return (
    <button type="button" className="group-h fold" aria-expanded={!isFolded} onClick={toggle}>
      <h2><ChevronRight {...ic} size={12} className="fold-ic" aria-hidden />{title}</h2>
      {/* Shown folded or not: "2 due soon" on the Inbox. */}
      {alert && <small className="due-soon-n">{alert}</small>}
      {note && <small>{note}</small>}
    </button>
  );
}

function Group({ id, title, note, items, today, showDoDay, empty, flag }: { id: string; title: string; note?: string; items: RailItem[]; today: string; showDoDay?: boolean; empty?: string; flag?: (t: Task) => boolean }) {
  const [isFolded, toggle] = useFolded(id);
  if (!items.length && !empty) return null;
  const flagged = flag ? items.filter((i) => flag(i.task)).length : 0;
  return (
    <section aria-label={title}>
      <GroupHead title={title} alert={flagged ? `${flagged} due soon` : undefined} note={isFolded && items.length ? `${items.length}${note ? ` · ${note}` : ''}` : note} isFolded={isFolded} toggle={toggle} />
      {!isFolded && (items.length ? items.map((i) => <TaskCard key={i.task.id} task={i.task} today={today} rolledFrom={i.rolledFrom} showDoDay={showDoDay} on={i.on} doneToday={i.doneToday} dueSoon={flag?.(i.task)} />) : <div className="empty">{empty}</div>)}
    </section>
  );
}

/** Today, with drag to reorder. Dropping a task from another list here plans it for today. */
function TodayGroup({ items, today, title = 'Today', isToday = true }: { items: RailItem[]; today: string; title?: string; isToday?: boolean }) {
  const [drop, setDrop] = useState<number | null>(null);
  const refs = useRef<(HTMLDivElement | null)[]>([]);
  // Only what's left: finished tasks are in the Done group.
  const open = items.filter((i) => !i.doneToday && !finishedOn(i.task, today));
  useEffect(() => {
    const clear = () => setDrop(null);
    window.addEventListener('dragend', clear);
    return () => window.removeEventListener('dragend', clear);
  }, []);

  // A task being dragged anywhere: an empty Today shows up to take it.
  const [dragging, setDragging] = useState(false);
  useEffect(() => {
    const on = () => setTimeout(() => setDragging(!!drag.taskId), 0);
    const off = () => setDragging(false);
    window.addEventListener('dragstart', on);
    window.addEventListener('dragend', off);
    window.addEventListener('drop', off);
    return () => { window.removeEventListener('dragstart', on); window.removeEventListener('dragend', off); window.removeEventListener('drop', off); };
  }, []);

  const indexAt = (clientY: number) => {
    for (let i = 0; i < open.length; i++) {
      const r = refs.current[i]?.getBoundingClientRect();
      if (r && clientY < r.top + r.height / 2) return i;
    }
    return open.length;
  };
  const onOver = (e: React.DragEvent) => {
    if (!drag.taskId || !e.dataTransfer.types.includes('text/task-id')) return;
    // A part is planned with its parent: it can go on the calendar, not into Today on its own.
    const dragged = store.get('tasks', drag.taskId);
    if (dragged && isPart(dragged)) return;
    e.preventDefault();
    const i = indexAt(e.clientY);
    if (i !== drop) setDrop(i);
  };
  const onDrop = (e: React.DragEvent) => {
    const id = drag.taskId;
    if (!id) return;
    e.preventDefault();
    let i = indexAt(e.clientY);
    setDrop(null);
    const from = open.findIndex((x) => x.task.id === id);
    if (from >= 0 && from < i) i--;
    const rest = open.filter((x) => x.task.id !== id).map((x) => x.task);
    const t = store.get('tasks', id);
    // Plans it for the list's day: today (unless it's already on an earlier day, rolled in), or the day
    // shown. A repeating task keeps its own days.
    const repeating = !!t && !!t.doDate && !!(t.recurrence || t.repeatAfter);
    const patch = t && !repeating && (isToday ? !t.doDate || t.doDate > today : t.doDate !== today) ? { doDate: today } : {};
    placeTask(id, rest[i - 1], rest[i], patch);
  };

  // Keyboard reordering: Alt+↑ / Alt+↓ on a focused task moves it within Today.
  const onKey = (e: React.KeyboardEvent, k: number) => {
    if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    e.preventDefault();
    const to = e.key === 'ArrowUp' ? k - 1 : k + 1;
    if (to < 0 || to >= open.length) return;
    const id = open[k].task.id;
    const rest = open.filter((x) => x.task.id !== id).map((x) => x.task);
    placeTask(id, rest[to - 1], rest[to]);
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`.rail [data-task-id="${id}"]`)?.focus());
  };
  const stale = isToday ? open.filter((i) => i.rolledFrom && daysBetween(i.rolledFrom, today) >= 3).length : 0;

  // An empty Today hides, as on the iPhone, except while a task is being dragged: then it's
  // there to drop on.
  const [isFolded, toggle] = useFolded('today');
  // Finished ones are in Done (below Scheduled), so Today hides once nothing's left in it.
  if (!open.length && !dragging) return null;

  return (
    <section aria-label={title} onDragOver={onOver} onDrop={onDrop} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrop(null); }}>
      {/* No count here: the ring beside the Tasks title counts what is left today. */}
      <GroupHead title={title} note={isFolded && open.length ? `${open.length}` : undefined} isFolded={isFolded} toggle={toggle} />
      {!isFolded && <>
      {stale > 0 && (
        <button className="stale-note" onClick={() => setUI({ review: true })}>
          {stale} task{stale > 1 ? 's have' : ' has'} rolled over for days. Review
        </button>
      )}
      {open.map((i, k) => (
        <div key={i.task.id} ref={(el) => { refs.current[k] = el; }} className="reorder" onKeyDown={(e) => onKey(e, k)}>
          {drop === k && <div className="drop-line" aria-hidden />}
          <TaskCard task={i.task} today={today} rolledFrom={i.rolledFrom} />
        </div>
      ))}
      {drop === open.length && <div className="drop-line" aria-hidden />}
      {!open.length && <div className="empty">Drop here to plan it for {isToday ? 'today' : 'this day'}.</div>}
      </>}
    </section>
  );
}

/** Tasks finished in the past two weeks (today's stay in their own group), newest day first. */
function doneByDay(tasks: Task[], today: string, filter?: string) {
  const from = addDays(today, -14);
  const done = tasks.filter((t) => t.status === 'done' && t.completedAt && t.completedAt.slice(0, 10) < today && t.completedAt.slice(0, 10) >= from && (!filter || t.spaceId === filter));
  const days = new Map<string, Task[]>();
  for (const t of done.sort((a, b) => b.completedAt!.localeCompare(a.completedAt!))) {
    const d = t.completedAt!.slice(0, 10);
    days.set(d, [...(days.get(d) ?? []), t]);
  }
  return { count: done.length, days: [...days] };
}
function DoneDays({ days, today }: { days: [string, Task[]][]; today: string }) {
  return (
    <>
      {days.map(([d, ts]) => (
        <div key={d}>
          <div className="done-day">{d === addDays(today, -1) ? 'Yesterday' : fmtLongDate(d)}</div>
          {ts.map((t) => <TaskCard key={t.id} task={t} today={today} />)}
        </div>
      ))}
    </>
  );
}
function DoneHistory({ tasks, today, filter }: { tasks: Task[]; today: string; filter?: string }) {
  const { count, days } = doneByDay(tasks, today, filter);
  const [isFolded, toggle] = useFolded('done');
  if (!count) return null;
  return (
    <section className="done-history" aria-label="Earlier">
      {/* "Earlier": today's finished tasks have their own Done group near the top. */}
      <GroupHead title="Earlier" note={`${count} done in 2 weeks`} isFolded={isFolded} toggle={toggle} />
      {!isFolded && <DoneDays days={days} today={today} />}
    </section>
  );
}

/** The Done panel: the same history, always open. */
export function DoneList() {
  useNow(60000);
  const tasks = useTasks();
  const { filter } = useUI();
  const today = ymd(now());
  const { count, days } = doneByDay(tasks, today, filter);
  return count ? <DoneDays days={days} today={today} /> : <p className="empty" style={{ padding: '8px 6px' }}>Nothing finished in the past two weeks{filter ? ' in this space' : ''}. Today's finished tasks stay in Today.</p>;
}

/** The day the task lists show: the calendar's day (in week view, the day in focus). */
export function useListDay(): string {
  const { date } = useUI();
  return date || ymd(now());
}

export function TaskGroups({ withDone = true }: { withDone?: boolean }) {
  useNow(60000);
  const tasks = useTasks();
  const { filter } = useUI();
  const realToday = ymd(now());
  const dueSoonDays = useSettings().dueSoonDays ?? 3;
  // The lists are the calendar's day's; `today` below is that day, as each card sees it.
  const today = useListDay();
  const isToday = today === realToday, past = today < realToday;
  const blocks = byTask('blocks');
  // Straight from the day model (lib/occur.ts): On the calendar holds what's open with a block
  // still to do that day (parts too; their parent stays in the list), the day's list what's open
  // without one, Done what was finished that day: per day, for any day.
  const L = dayLists(tasks, blocks, today, realToday, { spaceFilter: filter });
  const item = (i: DayItem): RailItem => ({ task: i.task, rolledFrom: i.rolledFrom, on: i.on });
  const scheduled = L.calendar.map(item);
  const todo = L.todo.map(item);
  const doneToday = L.done.map((i) => ({ ...item(i), doneToday: true }));
  const g = {
    later: L.comingUp.map(item), everyDay: L.routines.map(item),
    needsDay: L.inbox.filter((i) => i.task.dueAt).map(item), inbox: L.inbox.filter((i) => !i.task.dueAt).map(item),
  };
  const nothing = !scheduled.length && !todo.length && !doneToday.length && !g.needsDay.length && !g.later.length && !g.inbox.length && !g.everyDay.length;
  if (nothing && isToday) {
    return <p className="empty" style={{ padding: '16px 4px' }}>No tasks yet. Type one above and press Enter. Only the title is needed; add <b>due fri</b> or <b>do sun</b> to give it dates.</p>;
  }
  return (
    <>
      <Group id="scheduled" title="On the calendar" note="by time" items={scheduled} today={today} />
      <TodayGroup items={todo} today={today} title={dayListTitle(today, realToday)} isToday={isToday} />
      {/* What's been finished that day (and multi-day tasks done for it), most recent first. On
          another day, Done shows only once something's in it. */}
      {(isToday || doneToday.length > 0) && <Group id="doneToday" title="Done" note={doneToday.length ? (isToday ? 'today' : 'that day') : undefined} items={doneToday} today={today} empty="Nothing done yet today." />}
      {/* Planned: on the day, every subtask covered (ticked, blocked or on a day of its own), and no
          later day to come up on. Repeating tasks wait in Routines instead. */}
      <Group id="planned" title="Planned" note="all covered" items={L.planned.map(item)} today={today} />
      {/* After the day; nothing for a day gone by. */}
      {!past && <Group id="later" title="Coming up" note={isToday ? 'by day' : `after ${dayName(today)}`} items={g.later} today={today} showDoDay />}
      {/* Not planned on a day yet: tasks with a due date first (soonest due), then the rest. */}
      <Group id="inbox" title="Inbox" note="no day yet" items={[...g.needsDay, ...g.inbox]} today={today} flag={(t) => isDueSoon(t, realToday, dueSoonDays)} />
      {/* Folded at first: routines you don't need reminding of, kept here to plan ahead (drag one
          onto a later day to block time); on their day they're in Today or Scheduled. */}
      <Group id="everyDay" title="Repeating" note={`${g.everyDay.length} to plan ahead`} items={g.everyDay} today={today} showDoDay />
      {withDone && <DoneHistory tasks={tasks} today={today} filter={filter} />}
    </>
  );
}

/** The Tasks panel: space filter, quick add and the lists (Done has its own panel). */
export function TasksPanel() {
  return (
    <>
      <div className="rail-head">
        <SpaceFilter />
        <QuickAdd />
      </div>
      <div className="rail-body"><TaskGroups withDone={false} /></div>
    </>
  );
}
