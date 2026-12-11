import { splitBatch } from '../lib/batch';
import { useMemo, useState } from 'react';
import { SmartInput } from './SmartInput';
import { addEventFromParsed } from '../data/convert';
import { addTask, store, now, useActiveCourses, useSettings, useSpaces } from '../data/app';
import { parseQuickAdd, type Parsed } from '../lib/parse';
import { describeRepeat } from '../lib/repeat';
import { fromMinutes, toMinutes, doLabel, fmtMinutes, fmtMonthDay, fmtTime, dayName, ymd } from '../lib/dates';
import { sc } from './common';
import { toast, useUI } from './state';
import { Plus, ic } from './icons';

export function useParse(text: string, useFilter = true): Parsed | null {
  const courses = useActiveCourses();
  const spaces = useSpaces();
  const settings = useSettings();
  const { filter } = useUI();
  return useMemo(() => {
    if (!text.trim()) return null;
    const p = parseQuickAdd(text, { today: ymd(now()), courses, spaces, defaultBlockMinutes: settings.defaultBlockMinutes });
    // With a space filter on, new tasks land in that space unless the text says otherwise.
    if (!p.spaceId && filter && useFilter) p.spaceId = filter;
    return p;
  }, [text, courses, spaces, settings.defaultBlockMinutes, filter, useFilter]);
}

/** A line that may hold several tasks (" + ") and parts ("->"), each parsed like quick add. */
export function useBatch(text: string, useFilter = true): { p: Parsed; child: boolean }[] | null {
  const courses = useActiveCourses();
  const spaces = useSpaces();
  const settings = useSettings();
  const { filter } = useUI();
  return useMemo(() => {
    if (!text.trim()) return null;
    const ctx = { today: ymd(now()), courses, spaces, defaultBlockMinutes: settings.defaultBlockMinutes };
    return splitBatch(text).map(({ text: t, child }) => {
      const p = parseQuickAdd(t, ctx);
      if (!p.spaceId && filter && useFilter && !child) p.spaceId = filter;
      return { p, child };
    });
  }, [text, courses, spaces, settings.defaultBlockMinutes, filter, useFilter]);
}

/** What a line will add: one task's chips, or each task with its parts indented under it. */
export function BatchPreview({ items }: { items: { p: Parsed; child: boolean }[] | null }) {
  if (!items?.length) return null;
  if (items.length === 1) return <ParseChips p={items[0].p} />;
  return (
    <div className="batch" aria-live="polite">
      {items.map((x, i) => <div key={i} className={`batch-row${x.child ? ' child' : ''}`}>{x.child && <span className="batch-arrow" aria-hidden>↳</span>}<ParseChips p={x.p} /></div>)}
    </div>
  );
}

/** Adds every task and part in a line at once. Returns the first task's id, if anything was added. */
export function submitBatch(items: { p: Parsed; child: boolean }[] | null): string | undefined {
  if (!items?.length || items.some((x) => !x.p.title)) return undefined;
  if (items.length === 1) return items[0].p.event ? addEventAndSay(items[0].p) : (() => { const id = addTask(items[0].p); toast(`Added to ${whereItWent(items[0].p)}`); return id; })();
  let parent: string | undefined, first: string | undefined;
  for (const x of items) {
    // An event can't hold parts: its parts are skipped.
    if (x.p.event && !x.child) { parent = undefined; addEventFromParsed(x.p); continue; }
    if (x.child && !parent) continue;
    const id = addTask(x.p, x.child ? parent : undefined);
    if (!x.child) parent = id;
    first ??= id;
  }
  const tasks = items.filter((x) => !x.child).length, parts = items.length - tasks;
  toast(`Added ${tasks} task${tasks > 1 ? 's' : ''}${parts ? ` and ${parts} part${parts > 1 ? 's' : ''}` : ''}`);
  return first;
}

/** Adds the event a "@" line describes and says where it went, with Undo. */
function addEventAndSay(p: Parsed): string | undefined {
  const r = addEventFromParsed(p);
  if (!r) { toast('Add a space in Settings first.'); return undefined; }
  const ev = store.get('events', r.id)!;
  toast(`Added ${p.recurrence ? 'routine' : 'event'} "${p.title}": ${p.recurrence ? describeRepeat(p).toLowerCase() : dayName(ev.start.slice(0, 10))} ${fmtTime(ev.start.slice(11, 16))}`, r.undo);
  return r.id;
}

export function ParseChips({ p }: { p: Parsed | null }) {
  const spaces = useSpaces();
  const courses = useActiveCourses();
  if (!p) return null;
  const today = ymd(now());
  const space = spaces.find((s) => s.id === p.spaceId);
  const course = courses.find((c) => c.id === p.courseId);
  return (
    <div className="parse-chips" aria-live="polite">
      {p.event && <span className="pchip ev">{p.recurrence ? 'Routine' : 'Event'}</span>}
      <span className="pchip" dir="auto">{p.title || <em className="muted">Title needed</em>}</span>
      {(course || space) && <span className="pchip space" style={sc(space?.color)}>{course?.name ?? space?.name}</span>}
      {p.dueAt && <span className="pchip due">Due {dayName(p.dueAt)} {+p.dueAt.slice(8, 10)}{p.dueAt.length > 10 ? ` · ${fmtTime(p.dueAt.slice(11))}` : ''}</span>}
      {p.doDate && <span className="pchip do">Do {doLabel(p.doDate, today) === 'Today' ? 'today' : `${dayName(p.doDate)} ${fmtMonthDay(p.doDate).split(' ')[1]}`}{p.doEnd ? ` – ${dayName(p.doEnd)} ${fmtMonthDay(p.doEnd).split(' ')[1]}` : ''}{p.block ? ` · ${fmtTime(p.block.start.slice(11))}–${fmtTime(p.block.end.slice(11))}` : ''}</span>}
      {p.recurrence && <span className="pchip do">↻ {describeRepeat(p)}{p.usualAt ? ` · ${fmtTime(p.usualAt)}${p.estimate ? `–${fmtTime(fromMinutes(Math.min(toMinutes(p.usualAt) + p.estimate, 1439)))}` : ''}` : ''}</span>}
      {p.estimate && !p.block && !p.usualAt && <span className="pchip">~{fmtMinutes(p.estimate)}</span>}
    </div>
  );
}

export function whereItWent(p: Parsed) {
  const today = ymd(now());
  if (p.doDate) return p.doDate <= today ? 'Today' : doLabel(p.doDate, today);
  if (p.dueAt) return 'Needs a day';
  return 'Inbox';
}

/** Returns true when a task was added. */
export function submitQuickAdd(p: Parsed | null): boolean {
  if (!p || !p.title) return false;
  if (p.event) return !!addEventAndSay(p);
  addTask(p);
  toast(`Added to ${whereItWent(p)}`);
  return true;
}

export function QuickAdd({ autoFocus }: { autoFocus?: boolean }) {
  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);
  const items = useBatch(text);
  return (
    <div className="quickadd">
      <span className="plus" aria-hidden><Plus {...ic} size={16} strokeWidth={2.75} /></span>
      <SmartInput
        id="quick-add" value={text} onChange={setText} autoFocus={autoFocus} ariaLabel="Add a task" placeholder="Add a task…"
        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
        onEnter={() => { if (submitBatch(items)) setText(''); }}
        onKeyDown={(e) => { if (e.key === 'Escape') { setText(''); e.currentTarget.blur(); } }}
      />
      {!text && !focused && <span className="kbd" aria-hidden>N</span>}
      <BatchPreview items={items} />
      {!items && focused && <p className="hint">Try <b>read ch 3 due wed</b> or <b>call home fri 7pm</b>. Only the title is needed. Start with <b>@</b> for an event: <b>@ dentist thu 2pm</b>.</p>}
    </div>
  );
}
