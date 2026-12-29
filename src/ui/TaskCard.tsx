import type { Task, TimeBlock } from '../data/types';
import { byTask, courseById, now, setDayDone, setDone, spaceById, store, subtasksOf, tickOn, trackedMs, useStore, useSubtasks, useTaskBlocks, useTaskEntries, useTimer, blockLength } from '../data/app';
import { askConfirm } from './dialog';
import { settleBlocks } from '../data/blocks';
import { addDays, daysBetween, dayName, dueLabel, fmtDuration, fmtRange, fmtTime, doLabel, fmtMonthDay, ymd, fmtMinutes } from '../lib/dates';
import { doneOnDay, isMultiDay, onDoDay, spanDay, spanProgress } from '../lib/span';
import { Check, sc } from './common';
import { setUI, toast, useUIPick } from './state';
import { endDrag, startDrag } from './drag';
import { ChevronDown, ChevronRight, CornerDownRight, Repeat, ic } from './icons';
import { useLongPress } from './BlockTools';
import { hoverTask, TaskToolbar } from './TaskTools';
import { describeRepeat, isRepeating, shortRepeat } from '../lib/repeat';
import { firstBlockOn, isPart, partsOn } from '../lib/group';
import { hasDayMarks, isCyclic, isDoneOn, kindOf, occursOn } from '../lib/occur';
import { WEEKDAY_SHORT } from '../lib/dates';
import { useState } from 'react';
import { RunTag } from './RunTag';

/** Finishing a multi-day task with subtasks still open asks first: finishing ticks them too. */
export async function okToFinish(t: Task): Promise<boolean> {
  const open = subtasksOf(t.id).filter((k) => k.status === 'open');
  if (!isMultiDay(t) || !open.length) return true;
  const names = open.slice(0, 3).map((k) => k.title).join(', ') + (open.length > 3 ? '…' : '');
  return askConfirm({
    title: `Finish ${t.title}?`,
    body: `${open.length === 1 ? '1 subtask is' : `${open.length} subtasks are`} still open (${names}). Finishing ticks ${open.length === 1 ? 'it' : 'them'} too.`,
    ok: 'Finish all',
  });
}

/** Settle a task's blocks and those of its open subtasks (they're done with it). */
function settleWithKids(id: string, scope: { day: string } | 'task'): () => void {
  const undos = [id, ...subtasksOf(id).filter((k) => k.status === 'open').map((k) => k.id)].map((k) => settleBlocks(k, scope));
  return () => undos.forEach((u) => u());
}

/** "today", "tomorrow" or "Fri Jan 15", for toasts. */
function dayWord(d: string): string {
  const today = ymd(now());
  return d === today ? 'today' : d === addDays(today, 1) ? 'tomorrow' : `${dayName(d)} ${fmtMonthDay(d)}`;
}

/**
 * The checkbox, on a day (today unless given). On anything that happens on more than one day (a
 * repeating or multi-day task, or a part of one) it ticks that day: the day model (lib/occur.ts)
 * keeps the days, and the series stays put. On a one-off task, or with `finish`, it finishes the
 * task. Ticking a day ticks its parts on that day and that day's blocks; Undo puts all back.
 * `say` replaces the toast's words (a done-by-default roll-up says what it did, and why).
 */
export async function completeWithUndo(t: Task, { day = ymd(now()), finish = false, asked = false, forDay = false, say }: { day?: string; finish?: boolean; asked?: boolean; forDay?: boolean; say?: { text: string; sub: string } } = {}) {
  const parent = t.parentId ? store.get('tasks', t.parentId) : undefined;
  // A repeating task (or its part) ticks that day; a multi-day task does only when asked for the
  // day ("Done for today"): its checkbox finishes it.
  if (!finish && t.status === 'open' && (isCyclic(t, parent) || (forDay && hasDayMarks(t)))) {
    if (isDoneOn(t, day, parent)) { setDayDone(t.id, day, false); return; }
    const undoBlocks = settleWithKids(t.id, { day });
    const r = tickOn(t.id, day);
    if (!r) return;
    const undo = () => { r.undo(); undoBlocks(); };
    const what = isPart(t) ? 'Done' : kindOf(t) === 'span' && !r.finished ? `Done for ${dayWord(day)}` : 'Done';
    if (say) toast(say.text, undo, undefined, { sub: say.sub });
    else toast(`${what}: ${t.title}${r.next ? `. Next: ${dayWord(r.next)}` : ''}`, undo);
    if (isPart(t)) await askParentDone(t, day);
    return;
  }
  const done = t.status !== 'done';
  if (done && !asked && !(await okToFinish(t))) return;
  if (done && isPart(t)) {
    // A part of a one-off task: tick it; the last of the parts asks about the parent.
    const undoBlocks = settleBlocks(t.id, 'task');
    setDone(t.id, true);
    toast(`Done: ${t.title}`, () => { setDone(t.id, false); undoBlocks(); });
    await askParentDone(t, day);
    return;
  }
  // Finished (a one-off task, or a series ended early): blocks under way are ticked, blocks still to come go.
  const undoBlocks = done ? settleWithKids(t.id, 'task') : () => {};
  setDone(t.id, done);
  if (done) toast(say?.text ?? `Done: ${t.title}`, () => { setDone(t.id, false); undoBlocks(); }, undefined, { sub: say?.sub });
}

/**
 * The timer's Done (spec/RULES.md §11): ticks what the timer is on as its checkbox would, except
 * that a multi-day task with days still to come is done for today. Already done today (a second
 * session on a repeating task), it stays done, where the checkbox would untick it.
 */
export function timerDone(t: Task) {
  const today = ymd(now());
  if (isDoneOn(t, today, t.parentId ? store.get('tasks', t.parentId) : undefined)) {
    const undo = settleWithKids(t.id, { day: today });
    toast(`Done: ${t.title}`, undo);
    return;
  }
  void completeWithUndo(t, { forDay: hasDayMarks(t) && today < t.doEnd! });
}

/**
 * After a part is ticked: if it was the last of its parent's parts on the day, the parent is done
 * for that day (a repeating parent) or finished (anyone else's), at once, with Undo in the toast.
 */
async function askParentDone(part: Task, day: string) {
  const parent = part.parentId ? store.get('tasks', part.parentId) : undefined;
  if (!parent || parent.deletedAt || parent.status !== 'open' || isDoneOn(parent, day)) return;
  // A repeating parent: when that day's parts are all ticked, done for that day? Anyone else's
  // (parts done once): when all its parts are ticked, finish it? (A multi-day task whose day's
  // parts are done is done for the day on its own.)
  const forDay = isCyclic(parent);
  if (forDay && (!parent.doDate || !occursOn(parent, day, ymd(now())))) return;
  const parts = forDay ? partsOn(parent, subtasksOf(parent.id), day) : subtasksOf(parent.id).filter((k) => isPart(k) && !k.deletedAt);
  if (!parts.length || parts.some((k) => !isDoneOn(k, day, parent))) return;
  const n = parts.length === 1 ? 'Its part' : forDay ? `${dayWord(day).replace(/^./, (c) => c.toUpperCase())}'s ${parts.length} parts` : `All ${parts.length} parts`;
  await completeWithUndo(store.get('tasks', parent.id)!, {
    day, asked: true,
    say: { text: forDay ? `${parent.title} done for ${dayWord(day)}` : `Finished ${parent.title}`, sub: `${n} ticked` },
  });
}

// ---------- a parent's parts, folded under its card ----------

const OPEN_KEY = 'openParts';
function readOpen(): Set<string> { try { return new Set(JSON.parse(localStorage.getItem(OPEN_KEY) ?? '[]')); } catch { return new Set(); } }
/** Whether a parent's parts are shown (remembered on this device). */
function usePartsOpen(id: string): [boolean, () => void] {
  const [open, setOpen] = useState(() => readOpen().has(id));
  const toggle = () => {
    const s = readOpen();
    if (s.has(id)) s.delete(id); else s.add(id);
    try { localStorage.setItem(OPEN_KEY, JSON.stringify([...s])); } catch { /* ignore */ }
    setOpen(!open);
  };
  return [open, toggle];
}

/** What a part's row says on the right: its time today if blocked, else its own days, else its length. */
function partNote(k: Task, parent: Task, at: string | undefined, today: string): { text: string; at?: boolean } {
  if (k.status === 'done') return { text: '' };
  // Its block: the time, with the weekday when it's another day (a multi-day task's part).
  if (at) return { text: `${at.slice(0, 10) === today ? '' : `${dayName(at.slice(0, 10))} `}${fmtTime(at.slice(11, 16))}`, at: true };
  if (k.partWeekdays?.length) return { text: k.partWeekdays.length === 1 ? `${WEEKDAY_SHORT[k.partWeekdays[0]]}s` : k.partWeekdays.map((d) => WEEKDAY_SHORT[d]).join(', ') };
  if (k.partDay !== undefined && parent.doDate) return { text: dayName(addDays(parent.doDate, k.partDay)) };
  return { text: k.estimate ? `~${fmtMinutes(k.estimate)}` : '' };
}

/**
 * The block that places a part on `day`: a repeating parent's part, that day's; anyone else's
 * (done once), its next open block from that day on (lib/occur.ts isPlaced).
 */
function partBlock(k: Task, parent: Task, day: string, blocks: Map<string, TimeBlock[]>): string | undefined {
  if (isCyclic(k, parent)) return firstBlockOn(k.id, day, blocks);
  return (blocks.get(k.id) ?? []).filter((b) => !b.doneAt && b.start.slice(0, 10) >= day).map((b) => b.start).sort()[0];
}

function PartRow({ k, parent, today }: { k: Task; parent: Task; today: string }) {
  const at = useStore((s) => partBlock(k, parent, today, byTask('blocks', s)));
  // Done on the day: a repeating or multi-day parent's parts are per day.
  const done = isDoneOn(k, today, parent);
  const note = partNote(k, parent, at, today);
  return (
    <div className={`part-row${done ? ' done' : ''}`} draggable={!done}
      onDragStart={(e) => { e.stopPropagation(); e.dataTransfer.setData('text/task-id', k.id); e.dataTransfer.effectAllowed = 'copyMove'; startDrag({ taskId: k.id, minutes: blockLength(k.id) }); }}
      onDragEnd={endDrag}
      onContextMenu={(e) => { e.preventDefault(); setUI({ taskMenu: { id: k.id, x: e.clientX, y: e.clientY } }); }}>
      <span className="part-grip" aria-hidden>{done ? '' : '⋮⋮'}</span>
      <Check checked={done} onChange={() => completeWithUndo(k, { day: today })} label={done ? `Reopen ${k.title}` : `Complete ${k.title}`} />
      <button type="button" className="part-title" dir="auto" onClick={() => setUI({ openTask: k.id })}>{k.title}</button>
      {/* A subtask with a due date (it follows its parent's days): the due date, as a marker. */}
      {k.dueAt && !done && <small className="due num">{dueLabel(k.dueAt, today)}</small>}
      {note.at
        ? <button type="button" className="part-at num" title="Its time block today (show it)" onClick={() => document.querySelector(`[data-block-id="${(byTask('blocks').get(k.id) ?? []).find((b) => b.start === at)?.id}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })}>◷ {note.text}</button>
        : <small className="part-note num">{note.text}</small>}
    </div>
  );
}

interface Props {
  task: Task;
  today: string;
  rolledFrom?: string;
  showDoDay?: boolean;
  /** A part listed in Later: the day it's next on (it has no do day of its own). */
  on?: string;
  /** Listed in Done: a repeating task ticked today. */
  doneToday?: boolean;
  /** In the Inbox, due soon: a red edge. */
  dueSoon?: boolean;
}

export function TaskCard({ task, today, rolledFrom, showDoDay, on, doneToday, dueSoon }: Props) {
  const isOpen = useUIPick((ui) => ui.openTask === task.id);
  const timer = useTimer();
  const blocks = useTaskBlocks(task.id);
  const entries = useTaskEntries(task.id);
  const space = spaceById(task.spaceId);
  const course = courseById(task.courseId);
  const myBlocks = [...blocks].sort((a, b) => a.start.localeCompare(b.start));
  // The block to show: today's if it's on today or has one to do today, else on the do day, else the next one.
  const blockDay = onDoDay(task, today) || myBlocks.some((b) => !b.doneAt && b.start.slice(0, 10) === today) ? today : task.doDate ?? today;
  // The next block not yet ticked off (on that day, else the next one ahead).
  const dayBlocks = myBlocks.filter((b) => b.start.slice(0, 10) === blockDay);
  const ticked = dayBlocks.filter((b) => b.doneAt).length;
  const block = dayBlocks.find((b) => !b.doneAt) ?? myBlocks.find((b) => b.start.slice(0, 10) > blockDay && !b.doneAt);
  const span = spanDay(task, today);
  const kids = useSubtasks(task.id);
  const parent = task.parentId ? store.get('tasks', task.parentId) : undefined;
  // A parent's parts today, and the time tracked on them (it adds up on the parent).
  const parts = kids.length ? partsOn(task, kids, today) : [];
  // Parts are the list day's (as the rows under the card show them), so they count on that day too.
  const partDone = (k: Task) => isDoneOn(k, today, task);
  // What the dropdown lists: the day's parts, or (none that day) every subtask.
  const shown = parts.length ? parts : kids.filter((k) => !k.deletedAt);
  const partsBlocked = useStore((s) => parts.filter((k) => !partDone(k) && partBlock(k, task, today, byTask('blocks', s))).length);
  const kidsTracked = useStore((s) => kids.reduce((n, k) => n + trackedMs(k.id, now(), byTask('entries', s).get(k.id) ?? []), 0));
  const [partsOpen, togglePartsOpen] = usePartsOpen(task.id);
  // Any subtask looks like a part: its parent above it, a bar in the parent's colour.
  const part = parent;
  const tracked = trackedMs(task.id, now(), entries) + kidsTracked;
  const running = timer.mode !== 'idle' && timer.taskId === task.id;
  // A multi-day task ticked for today shows as done here; it's back tomorrow.
  // Listed ahead (Later, on a coming day): not done there, even if done for today.
  // Finished altogether, it's just done (it isn't back tomorrow).
  const dayDone = !on && task.status === 'open' && (doneOnDay(task, today) || !!doneToday);
  const done = task.status === 'done' || dayDone;
  const prog = span ? spanProgress(task, today) : undefined;
  // On today (its own day, or a day of its series or range); a card listed ahead (on) isn't.
  const isToday = !on && occursOn(task, today, today, parent);
  // Phones: hold a card to open its actions (a right-click on a laptop).
  const longPress = useLongPress((id, x, y) => setUI({ taskMenu: { id, x, y } }));

  return (
    <>
    <div
      data-task-id={task.id}
      className={`card${isOpen ? ' open' : ''}${running ? ' running' : ''}${done ? ' done' : ''}${part ? ' part-card' : ''}${dueSoon ? ' due-soon' : ''}`}
      style={part ? sc(spaceById(parent.spaceId)?.color) : running ? sc(space?.color) : undefined}
      onClick={() => setUI({ openTask: task.id })}
      draggable={!done}
      onDragStart={(e) => { e.dataTransfer.setData('text/task-id', task.id); e.dataTransfer.effectAllowed = 'copyMove'; startDrag({ taskId: task.id, minutes: blockLength(task.id) }); }}
      onDragEnd={endDrag}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) setUI({ openTask: task.id }); }}
      aria-label={task.title}
      {...longPress.bind(task.id)}
      onContextMenu={(e) => { e.preventDefault(); setUI({ taskMenu: { id: task.id, x: e.clientX, y: e.clientY } }); }}
      onMouseEnter={() => hoverTask(task.id)}
      onMouseLeave={() => hoverTask(null)}
    >
      {/* A repeating task ticked today (in Done): already moved on, so ticking again would skip a cycle. */}
      <Check checked={done} onChange={() => completeWithUndo(task, { day: today })}
        label={dayDone ? `Not done today: ${task.title}` : done ? `Reopen ${task.title}` : `Complete ${task.title}`} />
      <div className="body">
        {part && <div className="part-of" dir="auto"><CornerDownRight {...ic} size={11} /> {parent.title}</div>}
        <div className="title" dir="auto">{task.title}</div>
        <div className="meta">
          {showDoDay && on && <span style={sc((space ?? spaceById(parent?.spaceId))?.color)}><i className="dot" />{doLabel(on, today)}</span>}
          {showDoDay && !on && task.doDate && <span style={sc(space?.color)}><i className="dot" />{isMultiDay(task) ? `${dayName(task.doDate)} ${+task.doDate.slice(8)}–${dayName(task.doEnd!)} ${+task.doEnd!.slice(8)}` : doLabel(task.doDate, today)}</span>}
          {span && !done && (
            <span className="num" title={`Day ${span.n} of ${span.of} you planned for this`}>
              {span.n === span.of ? 'Last day' : `Day ${span.n} of ${span.of}`}{prog?.done ? ` · ${prog.done} done` : ''}{prog?.missed ? ` · ${prog.missed} missed` : ''}
            </span>
          )}
          {dayDone && <span className="num">Done for today{span && span.n < span.of ? ' · back tomorrow' : ''}</span>}
          {!showDoDay && (course || space) && (
            <span style={sc(space?.color)}><i className="dot" />{course?.name ?? space?.name}</span>
          )}
          {running && <RunTag />}
          {task.dueAt && !done && <span className="due">{dueLabel(task.dueAt, today)}</span>}
          {rolledFrom && (daysBetween(rolledFrom, today) >= 3
            ? <span className="due" title="Rolled over for several days: reschedule it or let it go">from {dayName(rolledFrom)} · {daysBetween(rolledFrom, today)} days</span>
            : <span>from {dayName(rolledFrom)}</span>)}
          {block && !done && (
            <span className="num">{blockText(block, blockDay)}</span>
          )}
          {ticked > 0 && dayBlocks.length > 1 && !done && <span className="num" title="Time blocks ticked off">{ticked} of {dayBlocks.length} blocks done</span>}
          {isToday && !block && !done && !task.dueAt && !rolledFrom && !span && <span>Anytime</span>}
          {partsBlocked > 0 && !done && <span>{partsBlocked === parts.filter((k) => !partDone(k)).length ? 'all scheduled' : `${partsBlocked} scheduled`}</span>}
          {task.estimate && !done && <span className="num" title={`Estimate: ${fmtMinutes(task.estimate)}`}>~{fmtMinutes(task.estimate)}</span>}
          {isRepeating(task) && <span className="rep" title={describeRepeat(task)}><Repeat {...ic} size={11} /> {shortRepeat(task)}</span>}
          {tracked > 30000 && <span className="num">{fmtDuration(tracked)}</span>}
        </div>
      </div>
      <TaskToolbar t={task} today={today} />
      {/* Any task with subtasks opens them here: the day's parts, else all its subtasks. */}
      {shown.length > 0 && (
        <button type="button" className="parts-tw num" aria-expanded={partsOpen} title={partsOpen ? 'Hide its parts' : 'Show its parts'}
          onClick={(e) => { e.stopPropagation(); togglePartsOpen(); }} onKeyDown={(e) => e.stopPropagation()}>
          {partsOpen ? <ChevronDown {...ic} size={12} /> : <ChevronRight {...ic} size={12} />} {shown.filter(partDone).length}/{shown.length}
        </button>
      )}
    </div>
    {partsOpen && shown.length > 0 && (
      <div className="parts" style={sc(space?.color)} role="group" aria-label={`Parts of ${task.title}`}>
        {/* Open parts in their order, then ticked ones. */}
        {[...shown.filter((k) => !partDone(k)), ...shown.filter(partDone)].map((k) => <PartRow key={k.id} k={k} parent={task} today={today} />)}
      </div>
    )}
    </>
  );
}

/** "2:00–3:30 PM" for long blocks on the do day, "7:30 PM" for short ones, "Sun 7:30 PM" otherwise. */
function blockText(b: { start: string; end: string }, doDay: string) {
  const s = b.start.slice(11, 16), e = b.end.slice(11, 16);
  if (b.start.slice(0, 10) !== doDay) return `${dayName(b.start)} ${fmtTime(s)}`;
  const minutes = (new Date(b.end).getTime() - new Date(b.start).getTime()) / 60000;
  return minutes > 60 ? fmtRange(s, e) : fmtTime(s);
}
