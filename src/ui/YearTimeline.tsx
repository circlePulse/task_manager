// Year view, Timeline: a lane per space with its terms, what lasts and what's due, over the hours
// tracked each week. Pointing at a week says what it holds; clicking opens it. The rules are in lib/year.ts.
import { useMemo, useRef, useState, type CSSProperties, type MouseEvent as RMouse } from 'react';
import { store, useCourses, useNow, useStore } from '../data/app';
import type { Space, Term, TimeEntry } from '../data/types';
import { addDays, daysBetween, fmtDuration, fmtLongDate, fmtMonthDay, startOfWeek } from '../lib/dates';
import type { Rect } from '../lib/draft';
import { MONTHS, lanesOf, monthTitle } from '../lib/month';
import { SYSTEM_LABEL } from '../lib/terms';
import { aboutWeek, hourTicks, placeMarks, trackedWeeks, weeksIn, type Place, type Thing } from '../lib/year';
import { shortSpace } from './common';
import { ChartColumn, Flag } from './icons';
import { setUI, useUI } from './state';
import { openThing } from './YearRows';
import { AboutCard, colorOf, nameWidth, openTerms, rectOf, useWidth, type YearProps } from './yearParts';
import { useAvailableHeight } from './zoom';

const LABEL = 134, HEAD = 46, TERM = 42, LINE = 21, PAD = 11;
/** Lines of names a lane gets before due dates go down to bare flags. */
const MAX_LINES = 6;
const HOUR = 3600000;

interface Lane {
  id: string; space?: Space; height: number;
  terms: { term: Term; lane: number }[];
  marks: { thing: Thing; x: number; w: number; place: Place }[];
  /** Where the names start, and due dates with no room for one: a flag per week. */
  top: number; flags: { x: number; n: number }[]; flagTop: number;
  hidden: number;
}

export function YearTimeline({ data, bars, dues, terms, spaces, months, from, to, today, weekStart, filter }: YearProps) {
  const { showTracked } = useUI();
  const scroller = useRef<HTMLDivElement>(null), body = useRef<HTMLDivElement>(null);
  const avail = useAvailableHeight(scroller), width = useWidth(scroller);
  const courses = useCourses();
  const tasks = data.tasks;
  const entries = useStore((s) => s.all('entries'));
  const at = useNow(60000);

  const total = daysBetween(from, to) + 1, plot = Math.max(1, width - LABEL - 8), dayW = plot / total;
  const X = (d: string) => LABEL + Math.max(0, Math.min(total, daysBetween(from, d))) * dayW;
  const weeks = useMemo(() => weeksIn(from, to, weekStart), [from, to, weekStart]);

  const lanes = useMemo(() => {
    const known = new Set(spaces.map((s) => s.id));
    const out: Lane[] = [];
    for (const space of [...spaces, undefined]) {
      const mine = (id?: string) => (space ? id === space.id : !id || !known.has(id));
      const ts = terms.filter((t) => mine(t.spaceId)).sort((a, b) => a.start.localeCompare(b.start));
      const placed = lanesOf(ts.map((t) => ({ key: t.id, title: t.name, from: t.start, to: t.end })), from, to).map(({ bar, lane }) => ({ term: ts.find((t) => t.id === bar.key)!, lane }));
      // First pick of the lines: what lasts longest, then what's coming up, then what's overdue.
      const long = bars.filter((b) => mine(b.spaceId) && b.from <= to && b.to >= from).sort((a, b) => daysBetween(b.from, b.to) - daysBetween(a.from, a.to))
        .map((b): Thing => ({ key: b.key, kind: 'bar', title: b.title, from: b.from, to: b.to, spaceId: b.spaceId, bar: b }));
      const due = dues.filter((t) => mine(t.spaceId)).map((t): Thing => { const d = t.dueAt!.slice(0, 10); return { key: `d|${t.id}`, kind: 'due', title: t.title, from: d, to: d, spaceId: t.spaceId, task: t }; });
      const things = [...long, ...due.filter((t) => t.from >= today), ...due.filter((t) => t.from < today).reverse()];
      if (!placed.length && !things.length) continue;
      const pos = things.map((t) => (t.kind === 'due' ? { x: X(t.from) + dayW / 2 - 5, w: 11 } : { x: X(t.from), w: Math.max(6, X(addDays(t.to, 1)) - X(t.from)) }));
      const places = placeMarks(things.map((t, i) => ({ ...pos[i], text: nameWidth(t.title), holds: t.kind === 'bar' })), { lanes: MAX_LINES, right: width - 4 });
      const marks = things.flatMap((thing, i) => (places[i] ? [{ thing, ...pos[i], place: places[i] }] : []));
      const loose = new Map<string, number>();
      things.forEach((t, i) => { if (!places[i] && t.kind === 'due') { const w = startOfWeek(t.from, weekStart); loose.set(w, (loose.get(w) ?? 0) + 1); } });
      const top = PAD + (placed.length ? (Math.max(...placed.map((p) => p.lane)) + 1) * (TERM + 5) + 4 : 0);
      const flagTop = top + (marks.length ? Math.max(...marks.map((m) => m.place.lane)) + 1 : 0) * LINE;
      out.push({
        id: space?.id ?? '', space, terms: placed, marks, top, flagTop,
        flags: [...loose].map(([w, n]) => ({ x: X(w < from ? from : w), n })), hidden: things.filter((t, i) => !places[i] && t.kind === 'bar').length,
        height: Math.max(62, flagTop + (loose.size ? LINE : 0) + PAD),
      });
    }
    return out;
  }, [spaces, terms, bars, dues, from, to, today, weekStart, width]); // eslint-disable-line react-hooks/exhaustive-deps

  const taskSpace = useMemo(() => new Map(tasks.map((t) => [t.id, t.spaceId])), [tasks]);
  const tracked = useMemo(() => {
    /** The space a session counts toward: its task's, its class's, or its own. */
    const spaceOf = (e: TimeEntry) => (e.taskId ? taskSpace.get(e.taskId) ?? store.peek('tasks', e.taskId)?.spaceId : e.courseId ? store.get('courses', e.courseId)?.spaceId : e.spaceId);
    return trackedWeeks(entries, spaceOf, weeks, spaces.map((s) => s.id), at, filter);
  }, [entries, taskSpace, courses, weeks, spaces, at, filter]);

  // Spare height: up to about half goes to the hours, the rest is shared out between the lanes.
  const natural = lanes.reduce((n, l) => n + l.height, 0) + (showTracked ? 172 : 0);
  const spare = Math.max(0, avail - HEAD - natural), toHours = showTracked ? (lanes.length ? Math.min(150, spare * 0.5) : spare) : 0;
  const each = lanes.length ? Math.min(90, (spare - toHours) / lanes.length) : 0;
  const hoursH = 172 + toHours, chart = hoursH - 74;
  const top = Math.max(0, ...tracked.map((w) => w.ms)) / HOUR, ticks = hourTicks(top || 1), perHour = chart / Math.max(top, ticks[ticks.length - 1]);

  const [over, setOver] = useState<{ week: string; rect: Rect; bounds: Rect } | null>(null);
  const about = useMemo(() => (over ? aboutWeek(data, over.week, filter) : []), [data, over?.week, filter]); // eslint-disable-line react-hooks/exhaustive-deps
  const weekLeft = (w: string) => X(w), weekRight = (w: string) => X(addDays(w, 7));
  const weekUnder = (e: RMouse) => {
    const x = e.clientX - body.current!.getBoundingClientRect().left - LABEL;
    return x < 0 || x >= plot ? undefined : startOfWeek(addDays(from, Math.floor(x / dayW)), weekStart);
  };
  const onMove = (e: RMouse) => {
    const week = weekUnder(e);
    if (week === over?.week) return;
    const left = body.current!.getBoundingClientRect().left;
    setOver(week ? { week, rect: { left: left + weekLeft(week), right: left + weekRight(week), top: e.clientY, bottom: e.clientY }, bounds: rectOf(scroller.current!) } : null);
  };
  const openWeek = (w: string) => setUI({ view: 'week', date: today >= w && today <= addDays(w, 6) ? today : w });
  const onClick = (e: RMouse) => {
    if ((e.target as HTMLElement).closest('button')) return;
    const w = weekUnder(e);
    if (w) openWeek(w);
  };
  const hours = over && showTracked ? tracked.find((w) => w.start === over.week) : undefined;
  const classesOf = (t: Term) => courses.filter((c) => c.termIds?.includes(t.id)).map((c) => c.alias || c.name).join(' · ');
  const nameOf = (id?: string) => { const s = spaces.find((x) => x.id === id); return s ? shortSpace(s) : 'No space'; };
  const inYear = today >= from && today <= to;
  const end = (w: string) => { const z = addDays(w, 6); return z.slice(0, 7) === w.slice(0, 7) ? `${+z.slice(8)}` : fmtMonthDay(z); };

  return (
    <div className="yt-scroll" ref={scroller} tabIndex={-1} onScroll={() => setOver(null)}>
      {width > 0 && avail > 0 && (
        <div className="yt" ref={body} onMouseMove={onMove} onMouseLeave={() => setOver(null)} onClick={onClick} style={{ minHeight: avail, '--label': `${LABEL}px` } as CSSProperties}>
          <div className="yt-head" style={{ height: HEAD }}>
            {months.map((m) => { const n = +m.slice(5, 7); return (
              <button key={m} type="button" className={`yt-month${today.startsWith(m) ? ' now' : ''}`} style={{ left: X(`${m}-01`) }} title={`Open ${monthTitle(m)}`} aria-label={monthTitle(m)} onClick={() => setUI({ view: 'month', goTo: `${m}-01` })}>
                {MONTHS[n - 1].slice(0, 3)}{(n === 1 || n === 8) && dayW * 30 > 68 && <em>{m.slice(0, 4)}</em>}
              </button>); })}
            {weeks.map((w, i) => (w < from || (dayW * 7 < 16 && i % 2) ? null
              : <button key={w} type="button" tabIndex={-1} className="yt-week" style={{ left: X(w) }} aria-label={`Week of ${fmtLongDate(w)}`} onClick={() => openWeek(w)}>{+w.slice(8)}</button>))}
            {inYear && <span className="yt-now-tag" style={{ left: X(today) + dayW / 2 }}>{fmtMonthDay(today)}</span>}
          </div>
          {months.map((m) => <i key={m} className="yt-line" style={{ left: X(`${m}-01`) }} />)}
          {over && <i className="yt-band" style={{ left: weekLeft(over.week), width: weekRight(over.week) - weekLeft(over.week) }} />}
          {inYear && <i className="yt-now" style={{ left: X(today) + dayW / 2 }} />}
          {lanes.map((l) => (
            <section key={l.id} className="yt-lane" aria-label={l.space?.name ?? 'No space'} style={{ ...colorOf(spaces, l.id), height: l.height + each }}>
              <h3><i className="dot" /><span>{l.space ? shortSpace(l.space) : 'No space'}</span></h3>
              {(l.terms.length > 0 || l.hidden > 0) && <small>{l.terms.length > 0 && l.space?.termSystem ? SYSTEM_LABEL[l.space.termSystem].replace(/^./, (c) => c.toUpperCase()) : ''}{l.hidden > 0 && ` +${l.hidden} more`}</small>}
              {l.terms.map(({ term: t, lane }) => {
                const x = X(t.start), w = X(addDays(t.end, 1)) - x;
                return (
                  <button key={t.id} type="button" className={`yt-term${t.end < today ? ' past' : ''}${t.start < from ? ' cut-s' : ''}${t.end > to ? ' cut-e' : ''}`} onClick={openTerms}
                    title={`${t.name} · ${fmtMonthDay(t.start)} – ${fmtMonthDay(t.end)}`} style={{ left: x + 1, width: Math.max(6, w - 2), top: PAD + lane * (TERM + 5), height: TERM }}>
                    {t.finals && t.finals <= to && t.finals <= t.end && <i style={{ left: X(t.finals) - x - 1 }} />}
                    <b dir="auto">{t.name}</b><small>{classesOf(t)}</small>
                  </button>
                );
              })}
              {l.marks.map(({ thing: t, x, w, place }) => (
                <button key={t.key} type="button" className={`yr-item is-${t.kind} ${place.label}${t.to < today ? ' past' : ''}${t.bar?.done ? ' done' : ''}`} title={t.title} onClick={() => openThing(t)}
                  style={{ ...colorOf(spaces, t.spaceId), top: l.top + place.lane * LINE, '--w': `${w}px`, left: place.label === 'before' ? undefined : x, right: place.label === 'before' ? width - x - w : undefined } as CSSProperties}>
                  {t.kind === 'due' ? <Flag size={11} strokeWidth={2.5} fill="currentColor" aria-label="Due" /> : <i />}
                  <span dir="auto">{t.title}</span>
                </button>
              ))}
              {l.flags.map((f) => <span key={f.x} className="yt-flags" style={{ left: f.x + 2, top: l.flagTop }}><Flag size={10} strokeWidth={2.5} fill="currentColor" aria-label="Due" />{f.n > 1 && dayW * 7 > 20 && f.n}</span>)}
            </section>
          ))}
          {showTracked && (
            <section className="yt-lane yt-hours" aria-label="Tracked hours a week" style={{ height: hoursH }}>
              <h3><ChartColumn size={14} strokeWidth={2.25} aria-hidden /><span>Tracked</span></h3><small>hours a week</small>
              {top > 0 ? ticks.map((h) => (h * perHour <= chart + 1 ? <i key={h} className="yt-tick" style={{ bottom: 16 + h * perHour }}><em>{h}h</em></i> : null)) : <p>Nothing tracked this year</p>}
              {tracked.map((w) => {
                const x = weekLeft(w.start), ww = weekRight(w.start) - x;
                if (w.ms < 60000 || ww < 4) return null;
                return (
                  <div key={w.start} className="yt-hbar" data-week={w.start} style={{ left: x + ww / 2 - Math.min(24, ww - 4) / 2, width: Math.max(3, Math.min(24, ww - 4)) }}>
                    {w.parts.map((p) => <i key={p.spaceId ?? ''} style={{ ...colorOf(spaces, p.spaceId), height: Math.max(1.5, (p.ms / HOUR) * perHour) }} />)}
                  </div>
                );
              })}
            </section>
          )}
          {!lanes.length && !showTracked && <p className="yt-none">Nothing in this year yet</p>}
        </div>
      )}
      {over && (
        <AboutCard title={`${fmtMonthDay(over.week)} – ${end(over.week)}`} rows={about} rect={over.rect} bounds={over.bounds} spaces={spaces} empty={hours && hours.ms >= 60000 ? '' : undefined}>
          {hours && hours.ms >= 60000 && (
            <div className="about-hours">
              <div className="about-row"><ChartColumn size={12} strokeWidth={2.25} aria-hidden /><span>Tracked</span><small>{fmtDuration(hours.ms)}</small></div>
              {hours.parts.length > 1 && hours.parts.map((p) => <div key={p.spaceId ?? ''} className="about-row" style={colorOf(spaces, p.spaceId)}><i className="dot" /><span>{nameOf(p.spaceId)}</span><small>{fmtDuration(p.ms)}</small></div>)}
            </div>
          )}
        </AboutCard>
      )}
    </div>
  );
}
