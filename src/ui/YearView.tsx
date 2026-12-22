// Year view (docs/handoff/mockups/calendar-views.html): a school year, August to July, in one of three
// layouts: the Grid here, Rows (YearRows.tsx) and Timeline (YearTimeline.tsx). The Grid is twelve
// small months. Lines under the days are terms, shading is anything that lasts several days, and a
// red flag is a due date; pointing at a day says what's on it. What each day holds is in lib/month.ts.
import { memo, useMemo, useRef, useState } from 'react';
import { useNow, useSettings, useSpaces } from '../data/app';
import type { Space, Term } from '../data/types';
import { addDays, dayName, fmtLongDate, fmtMonthDay, startOfWeek, weekday, daysBetween, ymd } from '../lib/dates';
import type { Rect } from '../lib/draft';
import { MONTHS, aboutDay, barsOf, daysOfMonth, duesIn, monthTitle, schoolMonths, schoolYearOf, termOn, yearDays, type YearDay } from '../lib/month';
import { sc, shortSpace } from './common';
import { Flag } from './icons';
import { useMonthData } from './MonthView';
import { FootMenu, FootTimer } from './Panels';
import { setUI, useUI } from './state';
import { YearRows } from './YearRows';
import { YearTimeline } from './YearTimeline';
import { AboutCard, rectOf, type YearProps } from './yearParts';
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

function YearGrid({ data, terms, rows, spaces, months, from, to, today, weekStart, filter }: YearProps) {
  const days = useMemo(() => yearDays(data, from, to, filter), [data, from, to, filter]);
  const scroller = useRef<HTMLDivElement>(null);
  const avail = useAvailableHeight(scroller);
  // Three rows of months, each a name, the weekday letters and up to six weeks.
  const cell = Math.max(28, Math.min(42, Math.floor(((avail - 28) / 3 - 46) / 6) || 34));
  const [over, setOver] = useState<{ day: string; rect: Rect; bounds: Rect } | null>(null);
  const about = useMemo(() => (over ? aboutDay(data, over.day, { today, filter }) : []), [data, over?.day, today, filter]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="yv-scroll" ref={scroller} tabIndex={-1} onScroll={() => setOver(null)}
      onMouseOver={(e) => {
        const el = (e.target as HTMLElement).closest<HTMLElement>('[data-day]');
        if (!el) { if (over) setOver(null); return; }
        if (el.dataset.day !== over?.day) setOver({ day: el.dataset.day!, rect: rectOf(el), bounds: rectOf(scroller.current!) });
      }}
      onMouseLeave={() => setOver(null)}>
      <div className="yv-months" style={{ '--cell': `${cell}px` } as React.CSSProperties}>
        {months.map((m) => <SmallMonth key={m} month={m} days={days} terms={terms} rows={rows} spaces={spaces} today={today} weekStart={weekStart} />)}
      </div>
      {over && <AboutCard title={`${dayName(over.day)}, ${fmtMonthDay(over.day)}`} rows={about} rect={over.rect} bounds={over.bounds} spaces={spaces} />}
    </div>
  );
}

const LAYOUT = { grid: YearGrid, rows: YearRows, timeline: YearTimeline };

export function YearView() {
  const { date, yearAt, filter, yearLayout, showTracked } = useUI();
  const { weekStart } = useSettings();
  const today = ymd(useNow(60000));
  const spaces = useSpaces();
  const data = useMonthData();
  const year = yearAt || schoolYearOf(date);
  const months = useMemo(() => schoolMonths(year), [year]);
  const from = `${months[0]}-01`, to = `${months[11]}-31`;
  const bars = useMemo(() => barsOf(data, filter), [data, filter]);
  const dues = useMemo(() => duesIn(data.tasks, from, to, filter), [data.tasks, from, to, filter]);
  const terms = useMemo(() => data.terms.filter((t) => !t.deletedAt && t.start <= to && t.end >= from && (!filter || t.spaceId === filter)), [data.terms, from, to, filter]);
  // A line per space with terms this year, the first three in the spaces' order.
  const rows = useMemo(() => spaces.filter((s) => terms.some((t) => t.spaceId === s.id)).slice(0, 3), [spaces, terms]);
  const legend = filter ? spaces.filter((s) => s.id === filter) : spaces;
  const Layout = LAYOUT[yearLayout], line = yearLayout !== 'timeline';
  const props: YearProps = { data, bars, dues, terms, rows, spaces, months, from, to, today, weekStart, filter };
  return (
    <section className="year-view" aria-label="Year">
      <Layout key={year} {...props} />
      <div className="mv-foot">
        <FootMenu />
        <div className="mv-legend">{legend.map((s) => <span key={s.id} style={sc(s.color)}><i className="dot" />{shortSpace(s)}</span>)}</div>
        <span className="grow" />
        <div className="mv-legend">
          <span className="k-due"><Flag size={11} strokeWidth={2.5} fill="currentColor" aria-hidden />Due</span>
          {yearLayout === 'grid' && <span><i className="k-bar" />Several days</span>}
          {line && rows.length > 0 && <span style={sc(rows[0].color)}><i className="k-term" />Term</span>}
          {terms.some((t) => t.finals) && <span style={sc(rows[0]?.color)}><i className={`k-term finals${line ? '' : ' block'}`} />Finals</span>}
        </div>
        {!line && <div className="mv-show"><span>Show</span><button type="button" aria-pressed={showTracked} onClick={() => setUI({ showTracked: !showTracked })}>Tracked hours</button></div>}
        <FootTimer />
      </div>
    </section>
  );
}
