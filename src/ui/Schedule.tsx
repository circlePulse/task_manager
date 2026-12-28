// The task page's Schedule row: when you'll do it. One day, several days, a repeat, or no day
// yet, set on a month calendar; how long it takes (the estimate); and its time blocks.
import { atLeastQuarter, blockLength, roundUpQuarter } from '../data/app';
import { makeRoutineOf } from './convertActions';
import { UsualTimeRow } from './UsualTime';
import { useEffect, useState } from 'react';
import { moveBlock, newId, setDayDone, skipOccurrence, store, updateTask, useSettings, useStore } from '../data/app';
import type { Task, TimeBlock } from '../data/types';
import { WEEKDAY_SHORT, addDays, dayName, fmtLongDate, fmtMinutes, fmtRange, fmtTime, fromMinutes, startOfWeek, toMinutes, weekday, ymd } from '../lib/dates';
import { isMultiDay, missedDays, spanDay, spanDays, spanProgress } from '../lib/span';
import { buildRule, describeRepeat, firstOccurrence, isRepeating, ruleParts } from '../lib/repeat';
import { isPart, partOnDay } from '../lib/group';
import { doneDaysOf, nextOpenDay, occursOn } from '../lib/occur';
import { Check, ChevronLeft, ChevronRight, Flag, Plus, X, ic } from './icons';
import { setUI, toast, useUI } from './state';
import { Check as Checkbox } from './common';
import { duplicateBlock, removeBlock, tickBlock, toggleBlockTimer, untickBlock } from './blockActions';
import { TimeField } from './Pickers';
import { moveRepeatDay } from './TaskTools';

type Mode = 'one' | 'span' | 'repeat' | 'none';
const MODES: [Mode, string][] = [['one', 'One day'], ['span', 'Several days'], ['repeat', 'Repeats'], ['none', 'No day']];
const modeOf = (t: Task): Mode => (isRepeating(t) ? 'repeat' : isMultiDay(t) ? 'span' : t.doDate ? 'one' : 'none');
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const short = (d: string) => fmtLongDate(d).replace(/^(\w{3})\w*/, '$1'); // "Fri, Dec 4"

/** The row's one-line summary: "Fri, Dec 4 – Tue, Dec 8 · day 1 of 5 · 2 blocks · 2h". */
export function scheduleSummary(t: Task, blocks: TimeBlock[], today: string, parent?: Task): string {
  const est = ''; // How long has its own row now
  if (parent && isPart(t)) {
    const own = t.partWeekdays?.length ? `${t.partWeekdays.map((d) => WEEKDAY_SHORT[d]).join(', ')} only` : t.partDay !== undefined && parent.doDate ? short(addDays(parent.doDate, t.partDay)) : `Same as ${parent.title}`;
    const n = blocks.length ? `${blocks.length} block${blocks.length > 1 ? 's' : ''}` : '';
    return [own, n, est].filter(Boolean).join(' · ');
  }
  const n = blocks.length ? `${blocks.length} block${blocks.length > 1 ? 's' : ''}` : '';
  const nx = isRepeating(t) ? nextOpenDay(t, today, today) : undefined;
  if (isRepeating(t)) return [describeRepeat(t), t.usualAt ? `at ${fmtTime(t.usualAt)}` : '', nx ? `next ${nx === today ? 'today' : short(nx)}` : '', est].filter(Boolean).join(' · ');
  if (isMultiDay(t)) {
    const sd = spanDay(t, today);
    const p = spanProgress(t, today);
    return [`${short(t.doDate!)} – ${short(t.doEnd!)}`, sd ? `day ${sd.n} of ${sd.of}` : '', p.done ? `${p.done} done` : '', p.missed ? `${p.missed} missed` : '', n, est].filter(Boolean).join(' · ');
  }
  if (t.doDate) {
    const on = blocks.filter((b) => b.start.slice(0, 10) === t.doDate).map((b) => `block ${fmtRange(b.start.slice(11, 16), b.end.slice(11, 16))}`);
    const other = blocks.filter((b) => b.start.slice(0, 10) !== t.doDate).map((b) => `${dayName(b.start)} ${fmtTime(b.start.slice(11, 16))}`);
    return [short(t.doDate), ...on, ...other, est].filter(Boolean).join(' · ');
  }
  return [n || (t.dueAt ? 'Not planned · Needs a day' : 'Not planned'), est].filter(Boolean).join(' · ');
}

/** What a day looks like on the month calendar. */
interface DayMark { pick?: boolean; inRange?: boolean; first?: boolean; last?: boolean; done?: boolean; missed?: boolean; block?: boolean; due?: boolean; next?: boolean }

function MonthGrid({ month, setMonth, today, weekStart, mark, onPick }: {
  month: string; setMonth: (m: string) => void; today: string; weekStart: 0 | 1; mark: (d: string) => DayMark; onPick: (d: string) => void;
}) {
  const first = `${month}-01`;
  const start = startOfWeek(first, weekStart);
  const days = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  const shown = days[35].slice(0, 7) !== month ? days.slice(0, 35) : days;
  const step = (n: number) => { const d = new Date(+month.slice(0, 4), +month.slice(5, 7) - 1 + n, 1); setMonth(ymd(d).slice(0, 7)); };
  return (
    <div className="sch-month">
      <div className="sch-mh">
        <button type="button" className="iconbtn" aria-label="Previous month" onClick={() => step(-1)}><ChevronLeft {...ic} size={14} /></button>
        <b>{MONTHS[+month.slice(5, 7) - 1]} {month.slice(0, 4)}</b>
        <button type="button" className="iconbtn" aria-label="Next month" onClick={() => step(1)}><ChevronRight {...ic} size={14} /></button>
      </div>
      <div className="sch-mg" role="grid">
        {Array.from({ length: 7 }, (_, i) => <span key={i} className="sch-wd" aria-hidden>{WEEKDAY_SHORT[(i + weekStart) % 7][0]}</span>)}
        {shown.map((d) => {
          const m = mark(d);
          const cls = ['sch-d', d.slice(0, 7) !== month && 'out', m.inRange && 'in', m.first && 'first', m.last && 'last', m.pick && 'pick', d === today && 'today', m.next && 'next', m.missed && 'missed'].filter(Boolean).join(' ');
          const label = `${fmtLongDate(d)}${m.done ? ', done' : ''}${m.missed ? ', missed' : ''}${m.due ? ', due' : ''}${m.block ? ', has a block' : ''}`;
          return (
            <button key={d} type="button" role="gridcell" className={cls} aria-label={label} aria-selected={!!(m.pick || m.inRange)} onClick={() => onPick(d)}>
              {+d.slice(8)}
              {m.done && <i className="sch-ck"><Check {...ic} size={9} strokeWidth={3} /></i>}
              {m.block && !m.done && <i className="sch-bd" />}
              {m.due && <i className="sch-due"><Flag {...ic} size={9} /></i>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

const LENGTHS = [30, 60, 90, 120, 180];

/** How long a task takes (its estimate): its own row on the task page. `fromParts` is a parent's auto length. */
export function HowLong({ task, defaultLen, fromParts, hasParts }: { task: Task; defaultLen: number; fromParts?: number; hasParts?: boolean }) {
  const [custom, setCustom] = useState(false);
  const [mins, setMins] = useState(task.estimate ? String(task.estimate) : '');
  const set = (n?: number) => updateTask(task.id, { estimate: n });
  return (
    <div className="sch-group">
      <div className="row">
        {/* A parent can take its length from its parts: Auto (no length of its own). */}
        {hasParts && <button type="button" className="chip" aria-pressed={!task.estimate} onClick={() => set(undefined)}>Auto</button>}
        {LENGTHS.map((n) => <button key={n} type="button" className="chip" aria-pressed={task.estimate === n} onClick={() => set(task.estimate === n ? undefined : n)}>{fmtMinutes(n)}</button>)}
        {task.estimate && !LENGTHS.includes(task.estimate) && <button type="button" className="chip" aria-pressed onClick={() => set(undefined)}>{fmtMinutes(task.estimate)}</button>}
        <button type="button" className="chip" aria-pressed={custom} aria-label="Other length" onClick={() => setCustom(!custom)}>…</button>
      </div>
      {custom && (
        <form className="row" onSubmit={(e) => { e.preventDefault(); const n = parseInt(mins, 10); if (n > 0 && n <= 1440) { set(n); setCustom(false); } }}>
          <input className="input" type="number" min={1} max={1440} style={{ width: 90 }} value={mins} placeholder="min" aria-label="Estimate in minutes" autoFocus onChange={(e) => setMins(e.target.value)} />
          <span className="muted">minutes</span><button className="btn small">Set</button>
        </form>
      )}
      <p className="hint">{task.estimate ? (isMultiDay(task) ? `For all its days: what’s left is shared out, so a new block is ${fmtMinutes(blockLength(task.id))}.` : 'New blocks start this long.') : hasParts ? (fromParts !== undefined ? `Auto: its parts still to place today add up to ${fmtMinutes(fromParts)}.` : `Auto: its parts have no lengths yet, so new blocks are ${fmtMinutes(defaultLen)}.`) : `Not set: new blocks are ${fmtMinutes(defaultLen)}.`}</p>
    </div>
  );
}

/** A repeat schedule: a fixed one (every N days, weekdays every N weeks, monthly) or N days after it's done. */
function RepeatRules({ task, today }: { task: Task; today: string }) {
  const p = ruleParts(task.recurrence);
  const kind = task.repeatAfter ? 'days' : !p ? 'daily' : p.freq === 'DAILY' ? (p.interval > 1 ? 'days' : 'daily') : p.freq === 'WEEKLY' ? 'weekly' : 'monthly';
  const base = task.doDate ?? today;
  const set = (recurrence: string | undefined, repeatAfter?: number) => {
    const doDate = firstOccurrence(recurrence, repeatAfter, task.doDate && task.doDate >= today ? task.doDate : today);
    updateTask(task.id, { recurrence, repeatAfter, doDate, doEnd: undefined });
  };
  const every = task.repeatAfter ?? p?.interval ?? 1;
  const choose = (k: string) => {
    if (k === 'daily') set('FREQ=DAILY');
    if (k === 'days') set('FREQ=DAILY;INTERVAL=2');
    if (k === 'weekly') set(buildRule({ freq: 'WEEKLY', interval: 1, days: [weekday(base)] }));
    if (k === 'monthly') set(buildRule({ freq: 'MONTHLY', interval: 1, days: [], monthDay: +base.slice(8) }));
  };
  const done = [...doneDaysOf(task)].sort();
  // Its next day still to do. (The do day is only where the series starts.)
  const next = nextOpenDay(task, today, today);
  const skip = () => {
    const r = skipOccurrence(task.id);
    if (r) toast(`Skipped ${fmtLongDate(r.skipped)}${r.next ? `; next ${fmtLongDate(r.next)}` : ''}`, r.undo);
  };
  // One card: how it repeats, when it's next (and Skip), and whether it shows before its day.
  return (
    <div className="sch-card">
      <div className="sch-card-h">
        <span className="small-h">Repeats</span>
        <div className="row">
          {[['daily', 'Daily'], ['days', 'Every few days'], ['weekly', 'Weekly'], ['monthly', 'Monthly']].map(([k, label]) => (
            <button key={k} type="button" className="chip" aria-pressed={kind === k} onClick={() => choose(k)}>{label}</button>
          ))}
        </div>
      </div>
      {kind === 'days' && (
        <div className="row">
          <span>Every</span>
          <input className="input" type="number" min={1} max={365} style={{ width: 70 }} value={every} aria-label="Days between"
            onChange={(e) => { const n = parseInt(e.target.value, 10); if (n >= 1 && n <= 365) { if (task.repeatAfter) set(undefined, n); else set(n === 1 ? 'FREQ=DAILY' : `FREQ=DAILY;INTERVAL=${n}`); } }} />
          <span>days,</span>
          <select className="input" style={{ width: 'auto' }} value={task.repeatAfter ? 'after' : 'fixed'} aria-label="Counted from"
            onChange={(e) => (e.target.value === 'after' ? set(undefined, every) : set(every === 1 ? 'FREQ=DAILY' : `FREQ=DAILY;INTERVAL=${every}`))}>
            <option value="fixed">on the calendar</option>
            <option value="after">counted from when it's done</option>
          </select>
        </div>
      )}
      {kind === 'weekly' && p && (
        <div className="row">
          <div className="daypick" role="group" aria-label="Days">
            {[1, 2, 3, 4, 5, 6, 0].map((d) => (
              <button key={d} type="button" aria-pressed={p.days.includes(d)}
                onClick={() => { const days = p.days.includes(d) ? p.days.filter((x) => x !== d) : [...p.days, d]; if (days.length) set(buildRule({ ...p, days })); }}>
                {WEEKDAY_SHORT[d].slice(0, 2)}
              </button>
            ))}
          </div>
          <span className="nowrap-pair">
            <span>every</span>
            <select className="input" style={{ width: 'auto' }} value={p.interval} aria-label="Weeks between" onChange={(e) => set(buildRule({ ...p, interval: +e.target.value }))}>
              {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n === 1 ? 'week' : `${n} weeks`}</option>)}
            </select>
          </span>
        </div>
      )}
      {kind === 'monthly' && p && (
        <div className="row">
          <span>On day</span>
          <input className="input" type="number" min={1} max={31} style={{ width: 70 }} value={p.monthDay ?? +base.slice(8)} aria-label="Day of the month"
            onChange={(e) => { const n = parseInt(e.target.value, 10); if (n >= 1 && n <= 31) set(buildRule({ ...p, monthDay: n })); }} />
          <span>of the month</span>
        </div>
      )}
      <div className="sch-next">
        <span><b>Next: {next ? (next === today ? 'today' : short(next)) : '—'}</b>
          {done.length > 0 && <span className="hint"> · done {done.length} time{done.length > 1 ? 's' : ''}</span>}</span>
        {task.status === 'open' && <button type="button" className="linkbtn" title="Moves it to its next day without marking it done" onClick={skip}>Skip this one</button>}
      </div>
      <label className="switch-row">
        <input type="checkbox" className="switch" checked={!!task.showAhead} onChange={(e) => updateTask(task.id, { showAhead: e.target.checked || undefined })} />
        Show on days ahead
      </label>
      <UsualTimeRow task={task} />
      {!task.parentId && !task.repeatAfter && (
        <p className="hint" style={{ margin: 0 }}>Something you attend rather than tick off? <button type="button" className="linkbtn" onClick={() => makeRoutineOf(task)}>Make it a routine</button></p>
      )}
    </div>
  );
}

/** Days a block can go on: the do day; for a repeating task, its next seven days still to do (as on the iPhone). */
function upcomingDays(task: Task, today: string): string[] {
  if (!isRepeating(task)) return [task.doDate ?? today];
  const out: string[] = [];
  let d: string | undefined = nextOpenDay(task, today, today);
  while (d && out.length < 7) {
    out.push(d);
    d = task.repeatAfter ? undefined : nextOpenDay(task, addDays(d, 1), today);
  }
  return out.length ? out : [today];
}

function Blocks({ task, today, blocks, len: given, onDays }: { task: Task; today: string; blocks: TimeBlock[]; len: number; onDays?: string[] }) {
  // A repeating task can be blocked on any of its next few days (to plan several days ahead).
  // A part can go on its parent's days (`onDays`), and blocking it doesn't give it a day.
  const days = onDays?.length ? onDays : isMultiDay(task) ? spanDays(task) : upcomingDays(task, today);
  const [day, setDay] = useState(days.includes(today) ? today : days[0]);
  const [time, setTime] = useState('');
  // A new block is the task's length on the chosen day, in quarter hours (spec/RULES.md §13).
  const len = task.estimate && !isMultiDay(task) ? roundUpQuarter(given) : blockLength(task.id, day);
  useEffect(() => { if (!days.includes(day)) setDay(days.includes(today) ? today : days[0]); }, [days.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const label = (d: string) => `${dayName(d)} ${+d.slice(8)}${d === today ? ' · today' : ''}`;
  // The block whose editor is open: one at a time; "Edit time…" on the calendar opens one here.
  const { editBlock } = useUI();
  const [openId, setOpenId] = useState<string | null>(editBlock && blocks.some((b) => b.id === editBlock) ? editBlock : null);
  useEffect(() => { if (editBlock) setUI({ editBlock: undefined }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  /** A block's new day or times, saved now, with Undo in the message. */
  const change = (b: TimeBlock, start: string, end: string) => {
    const before = { start: b.start, end: b.end };
    moveBlock(b.id, start, end);
    toast(`Block now ${dayName(start.slice(0, 10))} ${fmtRange(start.slice(11, 16), end.slice(11, 16))}`, () => moveBlock(b.id, before.start, before.end));
  };
  const add = () => {
    if (!time) return;
    store.write('blocks', newId(), { taskId: task.id, start: `${day}T${time}`, end: `${day}T${fromMinutes(Math.min(toMinutes(time) + len, 1439))}` });
    if (!task.doDate && !onDays) updateTask(task.id, { doDate: day });
    setTime('');
  };
  return (
    <div className="sch-group">
      <div className="small-h">Time blocks{blocks.length > 1 && blocks.some((b) => b.doneAt) ? ` · ${blocks.filter((b) => b.doneAt).length} of ${blocks.length} done` : ''}</div>
      {blocks.map((b) => {
        const open = openId === b.id;
        const s = toMinutes(b.start.slice(11, 16)), e = toMinutes(b.end.slice(11, 16)), d = b.start.slice(0, 10);
        return (
        <div key={b.id} className={`sch-blk${open ? ' open' : ''}`}>
        <div className={`sch-block${b.doneAt ? ' done' : ''}`}>
          <Checkbox checked={!!b.doneAt} onChange={() => (b.doneAt ? untickBlock(b) : tickBlock(b))} label={`${b.doneAt ? 'Not done' : 'Done'}: ${fmtRange(b.start.slice(11, 16), b.end.slice(11, 16))}`} />
          {/* The block as one line: click it to open its editor under it. */}
          <button type="button" className="sch-btext sch-bopen" aria-expanded={open} onClick={() => setOpenId(open ? null : b.id)}>
            <span className="sch-bday">{label(d)}</span>
            <span className="num">{fmtRange(b.start.slice(11, 16), b.end.slice(11, 16))}</span>
            <span className="muted num">{fmtMinutes(e - s)}</span>
            <span className="sch-grow" />
            <span className="sch-bedit">{open ? 'Close' : 'Edit'}</span>
          </button>
          <button type="button" className="iconbtn" aria-label={`Remove block ${fmtRange(b.start.slice(11, 16), b.end.slice(11, 16))}`} onClick={() => removeBlock(b)}><X {...ic} size={14} /></button>
        </div>
        {open && (
          <div className="sch-bedit-panel">
            <span className="muted">Day</span>
            <select className="input" value={d} aria-label="Block's day" onChange={(ev) => change(b, `${ev.target.value}T${fromMinutes(s)}`, `${ev.target.value}T${fromMinutes(e)}`)}>
              {[...new Set([d, ...days])].sort().map((x) => <option key={x} value={x}>{label(x)}</option>)}
            </select>
            <span className="muted">Starts</span>
            <TimeField value={b.start.slice(11, 16)} ariaLabel="Block start (keeps its length)" style={{ width: 120 }}
              onChange={(t) => change(b, `${d}T${t}`, `${d}T${fromMinutes(Math.min(toMinutes(t) + (e - s), 1439))}`)} />
            <span className="muted">Ends</span>
            <TimeField value={b.end.slice(11, 16)} ariaLabel="Block end" style={{ width: 120 }}
              onChange={(t) => {
                // At least 15 minutes after the start (spec/RULES.md §13).
                const e2 = atLeastQuarter(s, toMinutes(t));
                if (e2 !== toMinutes(t)) toast('Blocks are 15 minutes at least');
                change(b, b.start, `${d}T${fromMinutes(e2)}`);
              }} />
            <span className="muted">Length</span>
            <span className="sch-chips">{[30, 45, 60, 90, 120].map((m) => (
              <button key={m} type="button" className="chip" aria-pressed={e - s === m} onClick={() => change(b, b.start, `${d}T${fromMinutes(Math.min(s + m, 1439))}`)}>{fmtMinutes(m)}</button>
            ))}</span>
            <span className="sch-bacts">
              <button type="button" className="btn small" onClick={() => (b.doneAt ? untickBlock(b) : tickBlock(b))}><Check {...ic} size={13} /> {b.doneAt ? 'Not done' : 'Done'}</button>
              <button type="button" className="btn small" onClick={() => toggleBlockTimer(b.taskId)}>Start timer</button>
              <button type="button" className="btn small" onClick={() => duplicateBlock(b)}>Duplicate</button>
              <button type="button" className="btn small danger" onClick={() => { setOpenId(null); removeBlock(b); }}>Remove</button>
            </span>
          </div>
        )}
        </div>
        );
      })}
      <div className="sch-block add">
        <Plus {...ic} size={14} />
        {days.length > 1
          ? <select className="input" value={day} aria-label="Block on" onChange={(e) => setDay(e.target.value)}>{days.map((d) => <option key={d} value={d}>{label(d)}</option>)}</select>
          : <span className="sch-bday">{label(days[0])}</span>}
        <span className="muted">at</span>
        <TimeField value={time} ariaLabel="Block start time" onChange={setTime} style={{ width: 120 }} />
        <span className="muted">for {fmtMinutes(len)}</span>
        <span className="sch-grow" />
        <button type="button" className="btn primary small" disabled={!time} onClick={add}>Add block</button>
      </div>
    </div>
  );
}

/** The weekdays a repeating parent is on (0 = Sunday): a weekly rule's days, else every day. */
function parentWeekdays(parent: Task): number[] {
  const p = ruleParts(parent.recurrence);
  return p?.freq === 'WEEKLY' && p.days.length ? p.days : [0, 1, 2, 3, 4, 5, 6];
}

/**
 * A part's Schedule: the same as its parent's (the default), or its own within the parent's
 * days: some of a repeating parent's weekdays, or one day of a multi-day parent. A one-day
 * parent's parts are on that day.
 */
function PartSchedule({ task, parent, today }: { task: Task; parent: Task; today: string }) {
  const settings = useSettings();
  const blocks = useStore((s) => s.all('blocks')).filter((b) => b.taskId === task.id && !b.deletedAt).sort((a, b) => a.start.localeCompare(b.start));
  const kind = isRepeating(parent) ? 'repeat' : isMultiDay(parent) ? 'span' : 'one';
  const own = !!task.partWeekdays?.length || task.partDay !== undefined;
  const allowed = parentWeekdays(parent);
  const span = isMultiDay(parent) ? spanDays(parent) : [];
  const setOwn = () => {
    if (kind === 'repeat') updateTask(task.id, { partWeekdays: [allowed.includes(weekday(today)) ? weekday(today) : allowed[0]], partDay: undefined });
    if (kind === 'span') updateTask(task.id, { partDay: Math.max(0, span.indexOf(today)), partWeekdays: undefined });
  };
  const follow = kind === 'repeat' ? describeRepeat(parent).toLowerCase() : kind === 'span' ? `each of its days (${short(parent.doDate!)} – ${short(parent.doEnd!)})` : parent.doDate ? short(parent.doDate) : 'its day, once it has one';
  // Days a block can go on: the parent's coming days that this part is on.
  const parentDays = kind === 'span' ? span : kind === 'repeat' ? upcomingDays(parent, today) : parent.doDate ? [parent.doDate] : [today];
  const onDays = parentDays.filter((d) => partOnDay(task, parent, d));
  return (
    <div className="schedule">
      <div className="sch-card">
        <div className="sch-modes" role="tablist" aria-label="Its schedule">
          <button type="button" role="tab" aria-selected={!own} onClick={() => updateTask(task.id, { partWeekdays: undefined, partDay: undefined })}>Same as {parent.title}</button>
          <button type="button" role="tab" aria-selected={own} disabled={kind === 'one'} onClick={setOwn} title={kind === 'one' ? `${parent.title} is on one day, so its parts are too` : undefined}>Own schedule</button>
        </div>
        {!own && <p className="hint">Follows {parent.title}: {follow}.{kind === 'one' ? ' Plan it by blocking time that day.' : ''}</p>}
        {own && kind === 'repeat' && <>
          <div className="daypick" role="group" aria-label="Days it's on">
            {[1, 2, 3, 4, 5, 6, 0].map((d) => {
              const on = !!task.partWeekdays?.includes(d);
              return (
                <button key={d} type="button" aria-pressed={on} disabled={!allowed.includes(d)} title={allowed.includes(d) ? undefined : `${parent.title} isn't on ${WEEKDAY_SHORT[d]}`}
                  onClick={() => { const days = on ? task.partWeekdays!.filter((x) => x !== d) : [...(task.partWeekdays ?? []), d]; if (days.length) updateTask(task.id, { partWeekdays: days.sort() }); }}>
                  {WEEKDAY_SHORT[d].slice(0, 2)}
                </button>
              );
            })}
          </div>
          <p className="hint">Shown under {parent.title} on these days only.</p>
        </>}
        {own && kind === 'span' && <>
          <div className="sch-days" role="group" aria-label="Day it's on">
            {span.map((d, i) => <button key={d} type="button" className={`sch-day${d === today ? ' now' : ''}`} aria-pressed={task.partDay === i} onClick={() => updateTask(task.id, { partDay: i })}>{dayName(d)} {+d.slice(8)}</button>)}
          </div>
          <p className="hint">Day {(task.partDay ?? 0) + 1} of {parent.title}'s {span.length}: moving {parent.title} takes it along.</p>
        </>}
      </div>
      <Blocks task={task} today={today} blocks={blocks} len={task.estimate ?? settings.defaultBlockMinutes} onDays={onDays.length ? onDays : [today]} />
    </div>
  );
}

export function ScheduleEditor({ task, today }: { task: Task; today: string }) {
  const parent = useStore((s) => (task.parentId ? s.get('tasks', task.parentId) : undefined));
  if (parent && !parent.deletedAt && isPart(task)) return <PartSchedule task={task} parent={parent} today={today} />;
  return <TaskScheduleEditor task={task} today={today} />;
}

function TaskScheduleEditor({ task, today }: { task: Task; today: string }) {
  const settings = useSettings();
  const blocks = useStore((s) => s.all('blocks')).filter((b) => b.taskId === task.id).sort((a, b) => a.start.localeCompare(b.start));
  const [mode, setMode] = useState<Mode>(modeOf(task));
  const [anchor, setAnchor] = useState<string | null>(null); // picking a range: its first day, waiting for the last
  const [month, setMonth] = useState(((isRepeating(task) ? nextOpenDay(task, today, today) : task.doDate) ?? today).slice(0, 7));
  // Follow changes made elsewhere (quick add, the calendar), except mid-way through picking a range.
  const actual = modeOf(task);
  useEffect(() => { if (!anchor && !(mode === 'span' && actual === 'one')) setMode(actual); }, [actual]); // eslint-disable-line react-hooks/exhaustive-deps

  const clearRepeat = { recurrence: undefined, repeatAfter: undefined };
  const switchTo = (m: Mode) => {
    setAnchor(null);
    setMode(m);
    if (m === 'one') updateTask(task.id, { ...clearRepeat, doEnd: undefined, doDate: task.doDate ?? today }, { keepBlocks: true });
    if (m === 'span') {
      const start = task.doDate ?? today;
      const due = task.dueAt?.slice(0, 10);
      const end = task.doEnd ?? (due && due > start ? due : addDays(start, 2));
      updateTask(task.id, { ...clearRepeat, doDate: start, doEnd: end }, { keepBlocks: true });
    }
    if (m === 'repeat' && !isRepeating(task)) updateTask(task.id, { recurrence: 'FREQ=DAILY', doEnd: undefined, doDate: task.doDate && task.doDate >= today ? task.doDate : today }, { keepBlocks: true });
    if (m === 'none') updateTask(task.id, { ...clearRepeat, doDate: undefined, doEnd: undefined });
  };

  const due = task.dueAt?.slice(0, 10);
  const blockDays = new Set(blocks.map((b) => b.start.slice(0, 10)));
  const missed = new Set(task.status === 'open' ? missedDays(task, today) : []);
  // A repeating task's next day still to do, and the days after it on a fixed schedule (skips and
  // moves included). Its do day is only where the series starts.
  const nextDay = mode === 'repeat' ? nextOpenDay(task, today, today) : undefined;
  const mark = (d: string): DayMark => {
    const inSpan = mode === 'span' && isMultiDay(task) && d >= task.doDate! && d <= task.doEnd!;
    return {
      pick: mode === 'repeat' ? d === nextDay : d === task.doDate && !isMultiDay(task),
      inRange: inSpan, first: inSpan && d === task.doDate, last: inSpan && d === task.doEnd,
      done: (inSpan || mode === 'repeat') && doneDaysOf(task).has(d),
      missed: missed.has(d), block: blockDays.has(d), due: d === due,
      next: !!nextDay && !!task.recurrence && d > nextDay && occursOn(task, d, today) && !doneDaysOf(task).has(d),
    };
  };
  const pick = (d: string) => {
    if (mode === 'one' || mode === 'none') { setMode('one'); updateTask(task.id, { ...clearRepeat, doDate: d, doEnd: undefined }); return; }
    if (mode === 'repeat') {
      // Moves just the next time, with Undo; the series stays put. One counted from when it's done
      // has no other days: its due day itself moves.
      if (d < today) return;
      if (task.repeatAfter) updateTask(task.id, { doDate: d }); else moveRepeatDay(task, d);
      return;
    }
    // Several days: the first click starts a new range, the second sets its last day.
    if (!anchor) { setAnchor(d); updateTask(task.id, { doDate: d, doEnd: undefined }, { keepBlocks: true }); return; }
    setAnchor(null);
    if (d > anchor) updateTask(task.id, { doDate: anchor, doEnd: d }, { keepBlocks: true });
    else if (d < anchor) updateTask(task.id, { doDate: d, doEnd: anchor }, { keepBlocks: true });
  };

  const quick = [0, 1, 2, 3].map((n) => addDays(today, n));
  const len = task.estimate ?? settings.defaultBlockMinutes;
  const p = spanProgress(task, today);

  return (
    <div className="schedule">
      <div className="sch-modes" role="tablist" aria-label="Kind of schedule">
        {MODES.map(([m, label]) => <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => switchTo(m)}>{label}</button>)}
      </div>
      {mode === 'none' ? (
        <div className="sch-group">
          <p className="muted" style={{ margin: 0 }}>Not planned yet: it waits in {task.dueAt ? 'Needs a day' : 'the Inbox'}. Pick a day to plan it:</p>
          <div className="row">
            {quick.map((d, i) => <button key={d} type="button" className="chip" onClick={() => pick(d)}>{i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : dayName(d)}</button>)}
          </div>
        </div>
      ) : (
        <div className="sch-row">
          <MonthGrid month={month} setMonth={setMonth} today={today} weekStart={settings.weekStart} mark={mark} onPick={pick} />
          <div className="sch-aside">
            {mode === 'one' && task.doDate && <>
              <div className="small-h">Day</div>
              <div className="sch-big">{short(task.doDate)}{task.doDate === today ? ' · today' : ''}</div>
              <div className="row">
                {quick.map((d, i) => <button key={d} type="button" className="chip" aria-pressed={task.doDate === d} onClick={() => pick(d)}>{i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : dayName(d)}</button>)}
              </div>
            </>}
            {mode === 'span' && task.doDate && <>
              <div className="small-h">Days</div>
              <div className="sch-big">{isMultiDay(task) ? `${short(task.doDate)} – ${short(task.doEnd!)}` : short(task.doDate)}</div>
              <p className="hint">{anchor ? 'Now click the last day.' : `${isMultiDay(task) ? `${p.of} days · ` : ''}click a day to start a new range, then its last day.`}</p>
              {isMultiDay(task) && (
                <div className="sch-days" role="group" aria-label="Days done">
                  {spanDays(task).map((d) => {
                    const ok = doneDaysOf(task).has(d);
                    return (
                      <button key={d} type="button" className={`sch-day${ok ? ' ok' : ''}${missed.has(d) ? ' missed' : ''}${d === today ? ' now' : ''}`} disabled={d > today || task.status === 'done'}
                        aria-pressed={ok} title={ok ? 'Done: click to undo' : missed.has(d) ? 'Missed: click if you did it' : d > today ? 'Still to come' : 'Mark done'}
                        onClick={() => setDayDone(task.id, d, !ok)}>
                        {dayName(d)}{ok && <Check {...ic} size={11} strokeWidth={3} />}
                      </button>
                    );
                  })}
                </div>
              )}
            </>}
            {mode === 'repeat' ? <>
              <RepeatRules task={task} today={today} />
            </> : null}
          </div>
        </div>
      )}
      {(mode !== 'none' || blocks.length > 0) && <Blocks task={task} today={today} blocks={blocks} len={len} />}
    </div>
  );
}
