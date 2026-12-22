// Adding from Month view: a card beside the day, with the cursor in its title. Like the draft on
// the hours (AddDraft.tsx), but a day has no hours here, so the time comes from the words
// ("lunch 12-1pm"), and a task needs none.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { addTask, store, useSettings, useSpaces } from '../data/app';
import { addEventFromParsed } from '../data/convert';
import { clampRange, MIN_LEN, parseDraft, placeCard, timeKey, timesFromText, type Rect } from '../lib/draft';
import { dayName, daysBetween, fmtLongDate, fmtMinutes, fmtMonthDay, fmtRange, fmtTime, fromMinutes, toMinutes } from '../lib/dates';
import type { Parsed } from '../lib/parse';
import { draftSpace, lastKind, rememberAdd } from './AddDraft';
import { sc } from './common';
import { TimeField } from './Pickers';
import { SmartInput, useParseCtx } from './SmartInput';
import { noteDismiss, toast } from './state';

export interface DayAddAt { from: string; to: string; rect: Rect }

export function DayAdd({ at, bounds, onClose }: { at: DayAddAt; bounds: () => Rect; onClose: () => void }) {
  const ctx = useParseCtx();
  const spaces = useSpaces();
  const { defaultBlockMinutes } = useSettings();
  const range = at.to > at.from; // several days: a multi-day task
  const [text, setText] = useState('');
  const [picked, setPicked] = useState<'task' | 'event'>(range ? 'task' : lastKind());
  const [spaceId, setSpaceId] = useState<string | undefined>();
  const [time, setTime] = useState<{ s: number; e: number } | null>(null);
  const [nudge, setNudge] = useState(0);
  const p = useMemo(() => parseDraft(text, ctx), [text, ctx]);
  const kind = p?.event && !range ? 'event' : picked;
  const card = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement | null>(null);
  // Shake (a class restarted by hand: remounting the card would lose the cursor's place).
  useEffect(() => {
    const c = card.current;
    if (!nudge || !c) return;
    c.classList.remove('nudge'); void c.offsetWidth; c.classList.add('nudge');
  }, [nudge]);
  const refocus = () => requestAnimationFrame(() => input.current?.focus());

  const nine = { s: 9 * 60, e: 9 * 60 + defaultBlockMinutes };
  // A time in the title sets the time, once, when those words change; taking it out clears it.
  const said = p?.block || p?.usualAt ? timeKey(p) : '';
  const lastSaid = useRef('');
  useEffect(() => {
    if (said === lastSaid.current) return;
    lastSaid.current = said;
    setTime(said ? timesFromText(p, time ?? nine) ?? null : null);
  }, [said]); // eslint-disable-line react-hooks/exhaustive-deps
  const times = time ?? (kind === 'event' ? nine : null);

  const space = draftSpace({ spaceId }, p, kind);
  const fromText = kind === 'task' && !!(p?.spaceId || p?.courseId);
  const course = p?.courseId ? store.get('courses', p.courseId) : undefined;

  // Beside the day, inside the view.
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const c = card.current;
    if (!c) return;
    const to = placeCard(at.rect, { w: c.offsetWidth, h: c.offsetHeight }, bounds());
    setPos((o) => (o && o.left === to.left && o.top === to.top ? o : { left: to.left, top: to.top }));
  });

  // A press anywhere else drops an empty card; one with a title stays and shakes.
  const typed = useRef(false);
  typed.current = !!text.trim();
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if ((e.target as HTMLElement).closest('.add-card, .time-list, .smart-list')) return;
      if (typed.current) setNudge((n) => n + 1);
      else { noteDismiss(); onClose(); }
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('pointerdown', onDown, true); document.removeEventListener('keydown', onKey); };
  }, [onClose]);

  const change = (which: 's' | 'e', t: string) => {
    if (!t) { if (which === 's' && kind === 'task') setTime(null); return; }
    const m = toMinutes(t), cur = times ?? { s: m, e: m + defaultBlockMinutes };
    setTime(which === 's' ? clampRange(m, m + (cur.e - cur.s)) : { s: cur.s, e: Math.min(1439, Math.max(cur.s + MIN_LEN, m)) });
  };

  const save = () => {
    if (!p?.title) { setNudge((n) => n + 1); refocus(); return; }
    const block = times ? { start: `${at.from}T${fromMinutes(times.s)}`, end: `${at.from}T${fromMinutes(times.e)}` } : undefined;
    const when = `${dayName(at.from)}, ${fmtMonthDay(at.from)}`;
    const clock = times ? ` · ${fmtRange(fromMinutes(times.s), fromMinutes(times.e))}` : '';
    if (kind === 'event') {
      const r = addEventFromParsed({ title: p.title, courseId: p.courseId, spaceId: space, ...(p.recurrence ? { recurrence: p.recurrence, doDate: at.from, usualAt: fromMinutes(times!.s), estimate: times!.e - times!.s } : { block }) });
      if (!r) { toast('Add a space in Settings first.'); return; }
      toast(`Added event "${p.title}" · ${when}${clock}`, r.undo);
    } else {
      const q: Parsed = { ...p, event: undefined, doDate: at.from, doEnd: range ? at.to : undefined, block: undefined, usualAt: undefined };
      if (!q.spaceId && !q.courseId) q.spaceId = space;
      if (q.recurrence) { if (times) { q.usualAt = fromMinutes(times.s); q.estimate = times.e - times.s; } } else q.block = block;
      const id = addTask(q);
      toast(`Added task "${q.title}" · ${range ? `${when} – ${fmtMonthDay(at.to)}` : when}${clock}`, () => {
        for (const b of store.all('blocks')) if (b.taskId === id) store.remove('blocks', b.id);
        store.remove('tasks', id);
      });
    }
    rememberAdd(kind, space);
    onClose();
  };

  return createPortal(
    <div ref={card} className="add-card day-add" style={{ width: 300, left: pos?.left ?? -9999, top: pos?.top ?? -9999 }} role="dialog" aria-label={`Add on ${fmtLongDate(at.from)}`}>
      <SmartInput value={text} onChange={setText} autoFocus inputRef={(x) => { input.current = x; }} id="day-add" className="day-add-title"
        ariaLabel={`New ${kind} on ${fmtLongDate(at.from)}`} placeholder={kind === 'event' ? 'New event, e.g. lunch 12-1pm' : 'New task…'}
        onEnter={save}
        onKeyDown={(e) => {
          if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); }
          else if (e.key === 'Tab' && !range) { e.preventDefault(); setPicked(kind === 'task' ? 'event' : 'task'); }
        }} />
      {!range && (
        <div className="seg-kind" role="group" aria-label="Kind">
          {(['task', 'event'] as const).map((k) => (
            <button key={k} type="button" aria-pressed={kind === k} disabled={!!p?.event && k === 'task'} onClick={() => { setPicked(k); refocus(); }}>{k === 'task' ? 'Task' : 'Event'}</button>
          ))}
        </div>
      )}
      <div className="ac-row"><span className="ac-k">When</span>
        <span className="ac-day">{range ? `${fmtMonthDay(at.from)} – ${fmtMonthDay(at.to)}` : `${dayName(at.from)}, ${fmtMonthDay(at.from)}`}</span>
        {range && <span className="ac-len">· {daysBetween(at.from, at.to) + 1} days</span>}
        {!range && times && <span className="ac-len">· {fmtMinutes(times.e - times.s)}</span>}
      </div>
      {!range && (
        <div className="ac-row"><span className="ac-k">Time</span>
          <TimeField value={times ? fromMinutes(times.s) : ''} onChange={(t) => change('s', t)} ariaLabel="Starts" placeholder="No time" className="input time-field ac-time" />
          {times && <><span className="ac-dash">–</span><TimeField value={fromMinutes(times.e)} onChange={(t) => change('e', t)} ariaLabel="Ends" className="input time-field ac-time" /></>}
          {time && kind === 'task' && !said && <button type="button" className="linkbtn ac-clear" onClick={() => { setTime(null); refocus(); }}>Clear</button>}
        </div>
      )}
      <div className="ac-row"><span className="ac-k">Space</span>
        {fromText
          ? <span className="ac-space" style={sc(spaces.find((s) => s.id === space)?.color)}><i className="dot" />{course?.name ?? spaces.find((s) => s.id === space)?.name} <small>from the title</small></span>
          : (
            <select className="input ac-select" value={space ?? ''} aria-label="Space" onChange={(e) => { setSpaceId(e.target.value || undefined); refocus(); }}>
              {kind === 'task' && <option value="">No space</option>}
              {spaces.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          )}
      </div>
      {p?.recurrence && !range && <div className="ac-row"><span className="ac-k">Repeat</span><span className="ac-text">as the title says{times ? `, at ${fmtTime(fromMinutes(times.s))}` : ''}</span></div>}
      <div className="ac-foot">
        <span>{!range && <><kbd>Tab</kbd> kind · </>}<kbd>Esc</kbd> drop</span>
        <button type="button" className="btn small primary" disabled={!p?.title} onClick={save}>Add ↵</button>
      </div>
    </div>, document.body);
}
