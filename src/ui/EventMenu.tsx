// Right-click on a class or an event on the calendar.
import { useState } from 'react';
import { addTask, atLeastQuarter, courseById, moveEventOccurrence, now, store, useStore, useTimer } from '../data/app';
import { isRunning, pauseTimer, resumeTimer, startTimer } from '../data/timer';
import type { CalEvent } from '../data/types';
import { addDays, dayName, fmtRange, fromMinutes, toMinutes, ymd } from '../lib/dates';
import { parseQuickAdd } from '../lib/parse';
import { parseRemind } from '../lib/reminders';
import { makeTaskOf } from './convertActions';
import { askText } from './dialog';
import { deleteEvent, duplicateEvent, eventToNextDay, skipDate } from './eventActions';
import { ArrowRight, Bell, Check, ChevronLeft, ChevronRight, Clock, Copy, Pause, Pencil, Play, Plus, SkipForward, SquareCheckBig, TimerIcon, Trash2, ic } from './icons';
import { TimeField } from './Pickers';
import { MenuRow, MenuSep, PlainMenu } from './PlainMenu';
import { LEADS, leadName, remindSummary } from './Remind';
import { useParseCtx } from './SmartInput';
import { setUI, toast, useUI } from './state';

/** One time an event happens, as it was right-clicked. `orig`: the date it was meant for. */
export interface EventMenuAt { id: string; orig: string; start: string; end: string; x: number; y: number }

export function EventMenuHost() {
  const { eventMenu } = useUI();
  return eventMenu ? <EventMenu key={`${eventMenu.id}|${eventMenu.start}|${eventMenu.x}|${eventMenu.y}`} {...eventMenu} /> : null;
}

const close = () => setUI({ eventMenu: undefined });

function EventMenu({ id, orig, start, end, x, y }: EventMenuAt) {
  const ev = useStore((s) => s.get('events', id));
  const timer = useTimer();
  const ctx = useParseCtx();
  const [page, setPage] = useState<'main' | 'time' | 'remind'>('main');
  if (!ev || ev.deletedAt) return null;
  const date = start.slice(0, 10), day = `${dayName(date)} ${+date.slice(8)}`;
  const course = courseById(ev.courseId);
  const act = (run: () => void) => () => { close(); run(); };
  const mine = !!course && timer.mode !== 'idle' && timer.courseId === course.id;
  const addForClass = async () => {
    const text = await askText({ title: `Add a task for ${course!.name}`, label: 'Task', placeholder: 'Read ch 3 due wed', ok: 'Add' });
    if (!text) return;
    const p = parseQuickAdd(text, ctx);
    const task = addTask({ ...p, event: undefined, title: p.title || text, spaceId: course!.spaceId, courseId: course!.id });
    toast(`Added "${p.title || text}" to ${course!.name}`, () => store.remove('tasks', task));
  };
  return (
    <PlainMenu label={ev.title} x={x} y={y} onClose={close}>
      {page === 'time' ? <ChangeTime ev={ev} orig={orig} start={start} end={end} day={day} onBack={() => setPage('main')} />
        : page === 'remind' ? <Reminders ev={ev} onBack={() => setPage('main')} />
        : <>
          {course && <>
            <MenuRow Icon={mine && isRunning(timer) ? Pause : Play} text={!mine ? 'Start timer' : isRunning(timer) ? 'Pause timer' : 'Resume timer'} kbd="S"
              onClick={act(() => { if (!mine) startTimer({ courseId: course.id }, 'stopwatch'); else if (isRunning(timer)) pauseTimer(); else resumeTimer(); })} />
            {!mine && <MenuRow Icon={TimerIcon} text="Start a pomodoro" kbd="P" onClick={act(() => startTimer({ courseId: course.id }, 'pomodoro'))} />}
            <MenuSep />
          </>}
          {ev.rrule ? <>
            <MenuRow Icon={SkipForward} text={`Skip ${day}`} onClick={act(() => skipDate(ev, orig, date))} />
            <MenuRow Icon={Clock} text="Change this time…" onClick={() => setPage('time')} />
          </> : <>
            <MenuRow Icon={ArrowRight} text={`Move to ${date === ymd(now()) ? 'tomorrow' : `${dayName(addDays(date, 1))} ${+addDays(date, 1).slice(8)}`}`} onClick={act(() => eventToNextDay(ev))} />
            <MenuRow Icon={Copy} text="Duplicate" onClick={act(() => duplicateEvent(ev))} />
          </>}
          <MenuSep />
          {course && <MenuRow Icon={Plus} text="Add a task…" onClick={act(() => void addForClass())} />}
          <MenuRow Icon={Bell} text="Reminder" small={<ChevronRight {...ic} size={12} />} onClick={() => setPage('remind')} />
          {!course && <MenuRow Icon={SquareCheckBig} text="Make it a task" onClick={act(() => makeTaskOf(ev))} />}
          <MenuRow Icon={Pencil} text={course ? 'Edit class…' : 'Edit event…'} onClick={act(() => setUI({ settings: course ? `class:${course.id}` : `event:${ev.id}:${date}` }))} />
          {!course && <><MenuSep />
            <MenuRow Icon={Trash2} danger text={ev.rrule ? 'Delete all…' : 'Delete'} kbd={ev.rrule ? undefined : '⌫'} onClick={act(() => void deleteEvent(ev))} /></>}
        </>}
    </PlainMenu>
  );
}

/** Just this one, at another time that day. */
function ChangeTime({ ev, orig, start, end, day, onBack }: { ev: CalEvent; orig: string; start: string; end: string; day: string; onBack: () => void }) {
  const [s, setS] = useState(start.slice(11, 16)), [e, setE] = useState(end.slice(11, 16));
  const save = () => {
    const z = fromMinutes(atLeastQuarter(toMinutes(s), toMinutes(e))), date = start.slice(0, 10);
    close();
    if (s === start.slice(11, 16) && z === end.slice(11, 16)) return;
    toast(`${ev.title} on ${day} is now ${fmtRange(s, z)}`, moveEventOccurrence(ev.id, orig, `${date}T${s}`, `${date}T${z}`));
  };
  return (
    <div className="pmenu-form">
      <MenuRow Icon={ChevronLeft} text={`Just ${day}`} onClick={onBack} />
      <label><span>Starts</span><TimeField value={s} ariaLabel="Starts" onChange={(t) => { if (!t) return; setE(fromMinutes(Math.min(toMinutes(t) + Math.max(15, toMinutes(e) - toMinutes(s)), 1439))); setS(t); }} /></label>
      <label><span>Ends</span><TimeField value={e} ariaLabel="Ends" onChange={(t) => { if (t) setE(t); }} /></label>
      <button type="button" className="btn small primary" onClick={save}>Save</button>
    </div>
  );
}

function Reminders({ ev, onBack }: { ev: CalEvent; onBack: () => void }) {
  const own = parseRemind(ev.remind), before = ev.remind;
  const row = (text: string, v: string | undefined, on: boolean) => (
    <MenuRow key={text} Icon={on ? Check : undefined} text={text} checked={on} onClick={() => {
      close();
      store.write('events', ev.id, { remind: v });
      toast(`${ev.title}: remind me ${v === undefined ? 'as in Settings' : v === 'none' ? 'never' : leadName(+v).toLowerCase()}`, () => store.write('events', ev.id, { remind: before }));
    }} />
  );
  return <>
    <MenuRow Icon={ChevronLeft} text={ev.rrule ? 'Reminder, every time' : 'Reminder'} onClick={onBack} />
    <MenuSep />
    {row(remindSummary(undefined, 'event'), undefined, !own)}
    {row('None', 'none', !!own && 'none' in own)}
    {LEADS.map((m) => row(leadName(m), String(m), !!own && 'before' in own && own.before === m))}
  </>;
}
