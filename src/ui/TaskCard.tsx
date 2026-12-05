import type { Task } from '../data/types';
import { courseById, now, setDayDone, setDone, spaceById, store, subtasksOf, trackedMs, useSubtasks, useTaskBlocks, useTaskEntries, useTimer, blockLength } from '../data/app';
import { askConfirm } from './dialog';
import { settleBlocks } from '../data/blocks';
import { addDays, daysBetween, dayName, dueLabel, fmtDuration, fmtRange, fmtTime, doLabel, fmtMonthDay, ymd, fmtMinutes } from '../lib/dates';
import { doneOnDay, isMultiDay, onDoDay, spanDay, spanProgress } from '../lib/span';
import { Check, sc } from './common';
import { setUI, toast, useUI } from './state';
import { endDrag, startDrag } from './drag';
import { CornerDownRight, ListChecks, Repeat, ic } from './icons';
import { useLongPress } from './BlockTools';
import { hoverTask, TaskToolbar } from './TaskTools';
import { describeRepeat, isRepeating, shortRepeat } from '../lib/repeat';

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

/**
 * The checkbox. On a multi-day task it means done for that day (`day`, today by default): the
 * task stays open for its other days. On its last day, or with `finish`, it finishes the task.
 */
export async function completeWithUndo(t: Task, { day = ymd(now()), finish = false, asked = false }: { day?: string; finish?: boolean; asked?: boolean } = {}) {
  if (!finish && t.status === 'open' && isMultiDay(t) && onDoDay(t, day) && day !== t.doEnd) {
    const mark = !t.daysDone?.includes(day);
    setDayDone(t.id, day, mark);
    if (!mark) return;
    // Done for the day: blocks under way are ticked, the rest of the day's blocks go.
    const undoBlocks = settleBlocks(t.id, { day });
    const next = addDays(day, 1);
    const back = next === addDays(ymd(now()), 1) ? 'tomorrow' : dayName(next);
    toast(`Done for ${day === ymd(now()) ? 'today' : dayName(day)}: ${t.title}. Back ${back}.`, () => { setDayDone(t.id, day, false); undoBlocks(); });
    return;
  }
  const done = t.status !== 'done';
  if (done && !asked && !(await okToFinish(t))) return;
  // Finished early: blocks under way are ticked, blocks still to come go (a repeating task: today's).
  const undoBlocks = done ? settleBlocks(t.id, isRepeating(t) ? { day: ymd(now()) } : 'task') : () => {};
  const next = setDone(t.id, done);
  const undo = () => { setDone(t.id, false); undoBlocks(); };
  // A repeating task stays open and moves to its next date.
  if (done && next) toast(`Done: ${t.title}. Next: ${doLabel(next, ymd(now())) === 'Today' ? 'today' : `${dayName(next)} ${fmtMonthDay(next)}`}`, undo);
  else if (done) toast(`Done: ${t.title}`, undo);
}

interface Props {
  task: Task;
  today: string;
  rolledFrom?: string;
  showDoDay?: boolean;
}

export function TaskCard({ task, today, rolledFrom, showDoDay }: Props) {
  const { openTask } = useUI();
  const timer = useTimer();
  const blocks = useTaskBlocks(task.id);
  const entries = useTaskEntries(task.id);
  const space = spaceById(task.spaceId);
  const course = courseById(task.courseId);
  const myBlocks = [...blocks].sort((a, b) => a.start.localeCompare(b.start));
  // The block to show: on today while a multi-day task is in progress, else on the do day, else the next one.
  const blockDay = onDoDay(task, today) ? today : task.doDate ?? today;
  // The next block not yet ticked off (on that day, else the next one ahead).
  const dayBlocks = myBlocks.filter((b) => b.start.slice(0, 10) === blockDay);
  const ticked = dayBlocks.filter((b) => b.doneAt).length;
  const block = dayBlocks.find((b) => !b.doneAt) ?? myBlocks.find((b) => b.start.slice(0, 10) > blockDay && !b.doneAt);
  const span = spanDay(task, today);
  const kids = useSubtasks(task.id);
  const kidsDone = kids.filter((k) => k.status === 'done').length;
  const parent = task.parentId ? store.get('tasks', task.parentId) : undefined;
  const tracked = trackedMs(task.id, now(), entries);
  const running = timer.mode !== 'idle' && timer.taskId === task.id;
  // A multi-day task ticked for today shows as done here; it's back tomorrow.
  const dayDone = doneOnDay(task, today);
  const done = task.status === 'done' || dayDone;
  const prog = span ? spanProgress(task, today) : undefined;
  const isToday = task.doDate && task.doDate <= today;
  // Phones: hold a card to open its actions (a right-click on a laptop).
  const longPress = useLongPress((id, x, y) => setUI({ taskMenu: { id, x, y } }));

  return (
    <div
      data-task-id={task.id}
      className={`card${openTask === task.id ? ' open' : ''}${running ? ' running' : ''}${done ? ' done' : ''}`}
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
      <Check checked={done} onChange={() => completeWithUndo(task, { day: today })}
        label={dayDone ? `Not done today: ${task.title}` : done ? `Reopen ${task.title}` : span && span.n < span.of ? `Done for today: ${task.title}` : `Complete ${task.title}`} />
      <div className="body">
        <div className="title" dir="auto">{task.title}</div>
        <div className="meta">
          {showDoDay && task.doDate && <span style={sc(space?.color)}><i className="dot" />{isMultiDay(task) ? `${dayName(task.doDate)} ${+task.doDate.slice(8)}–${dayName(task.doEnd!)} ${+task.doEnd!.slice(8)}` : doLabel(task.doDate, today)}</span>}
          {span && !done && (
            <span className="num" title={`Day ${span.n} of ${span.of} you planned for this`}>
              {span.n === span.of ? 'Last day' : `Day ${span.n} of ${span.of}`}{prog?.done ? ` · ${prog.done} done` : ''}{prog?.missed ? ` · ${prog.missed} missed` : ''}
            </span>
          )}
          {dayDone && <span className="num">Done for today{span && span.n < span.of ? ' · back tomorrow' : ''}</span>}
          {!showDoDay && (course || space) && (
            <span style={sc(space?.color)}><i className="dot" />{course?.name ?? space?.name}</span>
          )}
          {task.dueAt && !done && <span className="due">{dueLabel(task.dueAt, today)}</span>}
          {rolledFrom && (daysBetween(rolledFrom, today) >= 3
            ? <span className="due" title="Rolled over for several days: reschedule it or let it go">from {dayName(rolledFrom)} · {daysBetween(rolledFrom, today)} days</span>
            : <span>from {dayName(rolledFrom)}</span>)}
          {block && !done && (
            <span className="num">{blockText(block, blockDay)}</span>
          )}
          {ticked > 0 && dayBlocks.length > 1 && !done && <span className="num" title="Time blocks ticked off">{ticked} of {dayBlocks.length} blocks done</span>}
          {isToday && !block && !done && !task.dueAt && !rolledFrom && !span && <span>Anytime</span>}
          {kids.length > 0 && <span className="num" title={`${kidsDone} of ${kids.length} subtasks done`}><ListChecks {...ic} size={12} /> {kidsDone}/{kids.length}</span>}
          {parent && <span className="parent-of" dir="auto" title={`Subtask of ${parent.title}`}><CornerDownRight {...ic} size={12} /> {parent.title}</span>}
          {task.estimate && !done && <span className="num" title={`Estimate: ${fmtMinutes(task.estimate)}`}>~{fmtMinutes(task.estimate)}</span>}
          {isRepeating(task) && <span className="rep" title={describeRepeat(task)}><Repeat {...ic} size={11} /> {shortRepeat(task)}</span>}
          {tracked > 30000 && <span className="num">{fmtDuration(tracked)}</span>}
        </div>
      </div>
      <TaskToolbar t={task} today={today} />
    </div>
  );
}

/** "2:00–3:30 PM" for long blocks on the do day, "7:30 PM" for short ones, "Sun 7:30 PM" otherwise. */
function blockText(b: { start: string; end: string }, doDay: string) {
  const s = b.start.slice(11, 16), e = b.end.slice(11, 16);
  if (b.start.slice(0, 10) !== doDay) return `${dayName(b.start)} ${fmtTime(s)}`;
  const minutes = (new Date(b.end).getTime() - new Date(b.start).getTime()) / 60000;
  return minutes > 60 ? fmtRange(s, e) : fmtTime(s);
}
