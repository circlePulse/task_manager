// Year view (docs/handoff/mockups/calendar-views.html): a school year, August to July. Its first
// layout is the Grid: twelve small months. Lines under the days are terms, shading is anything that
// lasts several days, and a red flag is a due date; pointing at a day says what's on it. What each
// day holds is in lib/month.ts.
import { memo, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNow, useSettings, useSpaces } from '../data/app';
import type { Space, Term } from '../data/types';
import { addDays, dayName, fmtLongDate, fmtMonthDay, fmtTime, startOfWeek, weekday, daysBetween, ymd } from '../lib/dates';
import { placeCard, type Rect } from '../lib/draft';
import { MONTHS, aboutDay, daysOfMonth, monthTitle, schoolMonths, schoolYearOf, termOn, yearDays, type MonthData, type YearDay } from '../lib/month';
import { sc, shortSpace } from './common';
import { Flag } from './icons';
import { useMonthData } from './MonthView';
import { setUI, useUI } from './state';
import { useAvailableHeight } from './zoom';

const INITIALS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

interface MonthProps { month: string; days: Map<string, YearDay>; terms: Term[]; rows: Space[]; spaces: Space[]; today: string; weekStart: 0 | 1 }

const SmallMonth = memo(function SmallMonth({ month, days, terms, rows, spaces, today, weekStart }: MonthProps) {
  const list = daysOfMonth(month);
  const lead = daysBetween(startOfWeek(list[0], weekStart), list[0]);
  const m = +month.slice(5, 7);
  const color = (id?: string) => spaces.find((s) => s.id === id)?.color;
  return (
    <div className={`yv-month${today.startsWith(month) ? ' now' : ''}`}>
      <h3>
        <button type="button" onClick={() => setUI({ view: 'month', goTo: list[0] })} title={`Open ${monthTitle(month)}`}>{MONTHS[m - 1]}</button>
        {(m === 1 || m === 8) && <em>{month.slice(0, 4)}</em>}
      </h3>
      <div className="yv-grid">
        {Array.from({ length: 7 }, (_, i) => <span key={i} className="yv-wd" aria-hidden>{INITIALS[(i + weekStart) % 7]}</span>)}
        {lead > 0 && <span style={{ gridColumn: `span ${lead}` }} />}
        {list.map((d, i) => {
          const col = (lead + i) % 7, wd = weekday(d), x = days.get(d);
          // A piece is rounded where it starts and ends: there, and at each week's and month's edge.
          const starts = (same: boolean) => (!same || col === 0 || i === 0 ? ' s' : '');
          const ends = (same: boolean) => (!same || col === 6 || i === list.length - 1 ? ' e' : '');
          return (
            <button key={d} type="button" tabIndex={-1} data-day={d} aria-label={fmtLongDate(d)}
              className={`yv-day${wd === 0 || wd === 6 ? ' we' : ''}${d < today ? ' past' : ''}${d === today ? ' today' : ''}`}
              onClick={() => setUI({ date: d, view: 'day' })}>
              {x?.bar && <i className={`yv-bar${starts(days.get(addDays(d, -1))?.bar === x.bar)}${ends(days.get(addDays(d, 1))?.bar === x.bar)}`} style={sc(color(x.bar.spaceId))} />}
              <span className="yv-n">{i + 1}</span>
              {!!x?.due.length && <Flag className="yv-flag" size={9} strokeWidth={2.5} fill="currentColor" aria-hidden />}
              {rows.map((s, r) => {
                const t = termOn(terms, s.id, d);
                if (!t) return null;
                const same = (o: string) => termOn(terms, s.id, o)?.term === t.term;
                return <i key={s.id} className={`yv-term${t.finals ? ' finals' : ''}${starts(same(addDays(d, -1)))}${ends(same(addDays(d, 1)))}`} style={{ ...sc(s.color), '--row': r } as React.CSSProperties} />;
              })}
            </button>
          );
        })}
      </div>
    </div>
  );
});

/** What's on the day under the pointer. */
function AboutCard({ day, rect, bounds, data, spaces, today, filter }: { day: string; rect: Rect; bounds: Rect; data: MonthData; spaces: Space[]; today: string; filter?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const rows = useMemo(() => aboutDay(data, day, { today, filter }), [data, day, today, filter]);
  useLayoutEffect(() => {
    const c = ref.current;
    if (c) setPos(placeCard(rect, { w: c.offsetWidth, h: c.offsetHeight }, bounds));
  }, [rect, bounds, rows]);
  const shown = rows.length > 9 ? rows.slice(0, 8) : rows;
  return createPortal(
    <div ref={ref} className="day-card about" role="tooltip" style={{ left: pos?.left ?? -9999, top: pos?.top ?? -9999 }}>
      <header><b>{dayName(day)}, {fmtMonthDay(day)}</b></header>
      {shown.map((r) => (
        <div key={r.key} className="about-row" style={sc(spaces.find((s) => s.id === r.spaceId)?.color)}>
          {r.kind === 'due' ? <Flag size={12} strokeWidth={2.5} fill="currentColor" aria-hidden /> : r.kind === 'task' ? <i className="mv-ck" /> : <i className="dot" />}
          <span dir="auto">{r.title}</span>
          <small>{r.kind === 'due' ? `due${r.note ? ` ${fmtTime(r.note)}` : ''}` : /^\d\d:\d\d$/.test(r.note) ? fmtTime(r.note) : r.note}</small>
        </div>
      ))}
      {rows.length > shown.length && <div className="about-row muted">+{rows.length - shown.length} more</div>}
      {!rows.length && <div className="about-row muted">Nothing planned</div>}
    </div>, document.body);
}

export function YearView() {
  const { date, yearAt, filter } = useUI();
  const { weekStart } = useSettings();
  const today = ymd(useNow(60000));
  const spaces = useSpaces();
  const data = useMonthData();
  const year = yearAt || schoolYearOf(date);
  const months = useMemo(() => schoolMonths(year), [year]);
  const from = `${months[0]}-01`, to = `${months[11]}-31`;
  const days = useMemo(() => yearDays(data, from, to, filter), [data, from, to, filter]);
  const terms = useMemo(() => data.terms.filter((t) => t.start <= to && t.end >= from && (!filter || t.spaceId === filter)), [data.terms, from, to, filter]);
  // A line per space with terms this year, the first three in the spaces' order.
  const rows = useMemo(() => spaces.filter((s) => terms.some((t) => t.spaceId === s.id)).slice(0, 3), [spaces, terms]);
  const scroller = useRef<HTMLDivElement>(null);
  const avail = useAvailableHeight(scroller);
  // Three rows of months, each a name, the weekday letters and up to six weeks.
  const cell = Math.max(28, Math.min(42, Math.floor(((avail - 28) / 3 - 46) / 6) || 34));
  const [over, setOver] = useState<{ day: string; rect: Rect; bounds: Rect } | null>(null);
  const legend = filter ? spaces.filter((s) => s.id === filter) : spaces;
  return (
    <section className="year-view" aria-label="Year">
      <div className="yv-scroll" ref={scroller} tabIndex={-1} onScroll={() => setOver(null)}
        onMouseOver={(e) => {
          const el = (e.target as HTMLElement).closest<HTMLElement>('[data-day]');
          if (!el) { if (over) setOver(null); return; }
          if (el.dataset.day === over?.day) return;
          const r = el.getBoundingClientRect(), b = scroller.current!.getBoundingClientRect();
          setOver({ day: el.dataset.day!, rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom }, bounds: { left: b.left, top: b.top, right: b.right, bottom: b.bottom } });
        }}
        onMouseLeave={() => setOver(null)}>
        <div className="yv-months" style={{ '--cell': `${cell}px` } as React.CSSProperties}>
          {months.map((m) => <SmallMonth key={m} month={m} days={days} terms={terms} rows={rows} spaces={spaces} today={today} weekStart={weekStart} />)}
        </div>
      </div>
      <div className="mv-foot">
        <div className="mv-legend">{legend.map((s) => <span key={s.id} style={sc(s.color)}><i className="dot" />{shortSpace(s)}</span>)}</div>
        <span className="grow" />
        <div className="mv-legend">
          <span className="k-due"><Flag size={11} strokeWidth={2.5} fill="currentColor" aria-hidden />Due</span>
          <span><i className="k-bar" />Several days</span>
          {rows.length > 0 && <span style={sc(rows[0].color)}><i className="k-term" />Term</span>}
          {terms.some((t) => t.finals) && <span style={sc(rows[0]?.color)}><i className="k-term finals" />Finals</span>}
        </div>
      </div>
      {over && <AboutCard {...over} data={data} spaces={spaces} today={today} filter={filter} />}
    </section>
  );
}
