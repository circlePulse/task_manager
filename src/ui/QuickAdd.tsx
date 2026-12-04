import { useMemo, useState } from 'react';
import { SmartInput } from './SmartInput';
import { addTask, now, useActiveCourses, useSettings, useSpaces } from '../data/app';
import { parseQuickAdd, type Parsed } from '../lib/parse';
import { describeRepeat } from '../lib/repeat';
import { doLabel, fmtMinutes, fmtMonthDay, fmtTime, dayName, ymd } from '../lib/dates';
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

export function ParseChips({ p }: { p: Parsed | null }) {
  const spaces = useSpaces();
  const courses = useActiveCourses();
  if (!p) return null;
  const today = ymd(now());
  const space = spaces.find((s) => s.id === p.spaceId);
  const course = courses.find((c) => c.id === p.courseId);
  return (
    <div className="parse-chips" aria-live="polite">
      <span className="pchip" dir="auto">{p.title || <em className="muted">Title needed</em>}</span>
      {(course || space) && <span className="pchip space" style={sc(space?.color)}>{course?.name ?? space?.name}</span>}
      {p.dueAt && <span className="pchip due">Due {dayName(p.dueAt)} {+p.dueAt.slice(8, 10)}{p.dueAt.length > 10 ? ` · ${fmtTime(p.dueAt.slice(11))}` : ''}</span>}
      {p.doDate && <span className="pchip do">Do {doLabel(p.doDate, today) === 'Today' ? 'today' : `${dayName(p.doDate)} ${fmtMonthDay(p.doDate).split(' ')[1]}`}{p.doEnd ? ` – ${dayName(p.doEnd)} ${fmtMonthDay(p.doEnd).split(' ')[1]}` : ''}{p.block ? ` · ${fmtTime(p.block.start.slice(11))}–${fmtTime(p.block.end.slice(11))}` : ''}</span>}
      {p.recurrence && <span className="pchip do">↻ {describeRepeat(p)}</span>}
      {p.estimate && !p.block && <span className="pchip">~{fmtMinutes(p.estimate)}</span>}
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
  addTask(p);
  toast(`Added to ${whereItWent(p)}`);
  return true;
}

export function QuickAdd({ autoFocus }: { autoFocus?: boolean }) {
  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);
  const p = useParse(text);
  return (
    <div className="quickadd">
      <span className="plus" aria-hidden><Plus {...ic} size={16} strokeWidth={2.75} /></span>
      <SmartInput
        id="quick-add" value={text} onChange={setText} autoFocus={autoFocus} ariaLabel="Add a task" placeholder="Add a task…"
        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
        onEnter={() => { if (submitQuickAdd(p)) setText(''); }}
        onKeyDown={(e) => { if (e.key === 'Escape') { setText(''); e.currentTarget.blur(); } }}
      />
      {!text && !focused && <span className="kbd" aria-hidden>N</span>}
      {p && <ParseChips p={p} />}
      {!p && focused && <p className="hint">Try <b>read ch 3 due wed</b> or <b>call home fri 7pm</b>. Only the title is needed.</p>}
    </div>
  );
}
