// Year view, Rows: a wall planner. One row per month with the days lined up by weekday, so names can
// be written out; dragging across days adds something that lasts. Which line each name goes on is in
// lib/year.ts.
import { memo, useCallback, useMemo, useRef, useState, type CSSProperties, type MouseEvent as RMouse, type PointerEvent as RPointer } from 'react';
import type { Space, Task, Term } from '../data/types';
import { addDays, dayName, daysBetween, fmtLongDate, fmtMonthDay, startOfWeek, weekday } from '../lib/dates';
import type { Rect } from '../lib/draft';
import { MONTHS, aboutDay, daysOfMonth, monthTitle, type Bar } from '../lib/month';
import { monthThings, placeMarks, type Thing } from '../lib/year';
import { sc } from './common';
import { DayAdd, type DayAddAt } from './DayAdd';
import { Flag } from './icons';
import { openBar } from './MonthView';
import { justDismissed, setUI } from './state';
import { AboutCard, colorOf, nameWidth, openTerms, rectOf, useWidth, type YearProps } from './yearParts';
import { useAvailableHeight } from './zoom';

const INITIALS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
/** Six days to line up the weekday, and up to 31. */
const COLS = 37;
const LABEL = 74, HEAD = 26;

/** From one space's term line to the next. */
const termGap = (n: number) => (n > 2 ? 3 : 4);

export const openThing = (t: Thing) => { if (t.bar) openBar(t.bar); else if (t.task) setUI({ openTask: t.task.id }); else openTerms(); };

interface RowProps { month: string; bars: Bar[]; dues: Task[]; terms: Term[]; rows: Space[]; spaces: Space[]; today: string; weekStart: 0 | 1; dayW: number; height: number; top: number; lanes: number; gap: number; ghostFrom?: string; ghostTo?: string; ghostText?: string }

const Row = memo(function Row({ month, bars, dues, terms, rows, spaces, today, weekStart, dayW, height, top, lanes, gap, ghostFrom, ghostTo, ghostText }: RowProps) {
  const days = daysOfMonth(month), first = days[0], last = days[days.length - 1];
  const lead = daysBetween(startOfWeek(first, weekStart), first);
  const X = (d: string) => (lead + daysBetween(first, d)) * dayW;
  const width = COLS * dayW;
  const things = useMemo(() => monthThings(bars, terms, dues, month), [bars, terms, dues, month]);
  const places = placeMarks(things.map((t) => (t.kind === 'bar'
    ? { x: X(t.from) + 2, w: X(t.to) + dayW - X(t.from) - 4, text: nameWidth(t.title), holds: true }
    : { x: X(t.from) + 2, w: t.kind === 'due' ? 11 : 2, text: nameWidth(t.title) })), { lanes, right: width });
  const flags = new Set(things.filter((t, i) => t.kind === 'due' && !places[i]).map((t) => t.from));
  const hidden = things.filter((t, i) => t.kind === 'bar' && !places[i]).length;
  const m = +month.slice(5, 7), name = MONTHS[m - 1];
  const goMonth = () => setUI({ view: 'month', goTo: first });
  const ghost = ghostFrom && ghostTo ? { x: X(ghostFrom) + 2, w: X(ghostTo) + dayW - X(ghostFrom) - 4, text: nameWidth(ghostText ?? '') } : null;
  const ghostLabel = ghost && ghostText ? placeMarks([{ ...ghost, holds: true }], { lanes: 1, right: width })[0]?.label : undefined;
  return (
    <div className={`yr-row${today.startsWith(month) ? ' now' : ''}`} style={{ height }}>
      <h3>
        <button type="button" onClick={goMonth} title={`Open ${monthTitle(month)}`} aria-label={monthTitle(month)}>{name.slice(0, 3)}</button>
        {(m === 1 || m === 8) && <em>{month.slice(0, 4)}</em>}
        {hidden > 0 && <button type="button" className="yr-more" onClick={goMonth}>+{hidden} more</button>}
      </h3>
      <div className="yr-days">
        {Array.from({ length: COLS }, (_, c) => {
          const d = c >= lead ? days[c - lead] : undefined;
          if (!d) return <i key={c} className="off" />;
          const wd = weekday(d);
          return (
            <button key={c} type="button" tabIndex={-1} data-day={d} aria-label={fmtLongDate(d)}
              className={`yr-day${wd === 0 || wd === 6 ? ' we' : ''}${d < today ? ' past' : ''}${d === today ? ' today' : ''}${flags.has(d) ? ' flagged' : ''}`}>
              <span>{c - lead + 1}</span>
              {flags.has(d) && <Flag className="yr-flag" size={8} strokeWidth={2.5} fill="currentColor" aria-label="Due" />}
            </button>
          );
        })}
        {rows.map((s, r) => terms.filter((t) => t.spaceId === s.id && t.start <= last && t.end >= first).flatMap((t) => {
          // Dim until finals, then bright; dimmer once it's past.
          const piece = (a: string, b: string, finals: boolean) => {
            const f = a < first ? first : a, e = b > last ? last : b;
            if (f > e) return [];
            const l = X(f) + (f === t.start ? 3 : 0), w = X(e) + dayW - (e === t.end ? 3 : 0) - l;
            return [<i key={`${t.id}${finals ? 'f' : ''}`} className={`yr-term${finals ? ' finals' : ''}${e < today ? ' past' : ''}`} style={{ ...sc(s.color), left: l, width: w, top: 19 + r * termGap(rows.length) }} />];
          };
          return t.finals && t.finals <= t.end ? [...piece(t.start, addDays(t.finals, -1), false), ...piece(t.finals, t.end, true)] : piece(t.start, t.end, false);
        }))}
        {things.map((t, i) => {
          const p = places[i];
          if (!p) return null;
          const x = X(t.from) + 2, w = t.kind === 'bar' ? X(t.to) + dayW - X(t.from) - 4 : t.kind === 'due' ? 11 : 2;
          return (
            <button key={t.key} type="button" className={`yr-item is-${t.kind} ${p.label}${t.to < today ? ' past' : ''}${t.bar?.done ? ' done' : ''}`} title={t.title} onClick={() => openThing(t)}
              style={{ ...colorOf(spaces, t.spaceId), top: top + p.lane * gap, '--w': `${w}px`, left: p.label === 'before' ? undefined : x, right: p.label === 'before' ? width - x - w : undefined } as CSSProperties}>
              {t.kind === 'due' ? <Flag size={11} strokeWidth={2.5} fill="currentColor" aria-label="Due" /> : <i />}
              <span dir="auto">{t.title}</span>
            </button>
          );
        })}
        {ghost && <div className={`yr-ghost ${ghostLabel ?? ''}`} style={{ left: ghost.x, width: ghost.w, top: top - 1 }}>{ghostText && <span>{ghostText}</span>}</div>}
      </div>
    </div>
  );
});

export function YearRows({ data, bars, dues, terms, rows, spaces, months, today, weekStart, filter }: YearProps) {
  const scroller = useRef<HTMLDivElement>(null), body = useRef<HTMLDivElement>(null);
  const avail = useAvailableHeight(scroller), width = useWidth(scroller);
  const dayW = Math.max(10, (width - LABEL) / COLS);
  // Room under the numbers and term lines for at least two lines of names, three on a tall screen.
  const top = 20 + termGap(rows.length) * rows.length;
  const height = Math.max(top + 31, Math.floor((avail - HEAD) / 12));
  const lanes = Math.max(2, Math.floor((height - top) / 18)), gap = Math.min(21, (height - top - 1) / lanes);

  const [over, setOver] = useState<{ day: string; rect: Rect; bounds: Rect } | null>(null);
  const about = useMemo(() => (over ? aboutDay(data, over.day, { today, filter }) : []), [data, over?.day, today, filter]); // eslint-disable-line react-hooks/exhaustive-deps
  const [range, setRange] = useState<{ from: string; to: string } | null>(null);
  const [adding, setAdding] = useState<DayAddAt | null>(null);
  const dragged = useRef(false);
  const cell = (d: string) => body.current?.querySelector(`[data-day="${d}"]`);
  const bounds = useCallback((): Rect => rectOf(scroller.current!), []);
  const closeAdd = useCallback(() => { setAdding(null); setRange(null); }, []);

  /** The day at a point, or the nearest one in that month's row. */
  const dayAt = (x: number, y: number) => {
    const r = body.current!.getBoundingClientRect();
    const days = daysOfMonth(months[Math.max(0, Math.min(11, Math.floor((y - r.top) / height)))]);
    const lead = daysBetween(startOfWeek(days[0], weekStart), days[0]);
    return days[Math.max(0, Math.min(days.length - 1, Math.floor((x - r.left - LABEL) / dayW) - lead))];
  };

  const onDown = (e: RPointer) => {
    dragged.current = false;
    const start = (e.target as HTMLElement).closest<HTMLElement>('[data-day]')?.dataset.day;
    if (!start || e.button || e.pointerType === 'touch' || adding || justDismissed()) return;
    let end = start;
    const move = (ev: PointerEvent) => {
      const d = dayAt(ev.clientX, ev.clientY);
      if (d === end) return;
      end = d; dragged.current = true;
      setOver(null);
      setRange(d < start ? { from: d, to: start } : { from: start, to: d });
    };
    const stop = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', cancel); removeEventListener('keydown', key, true); };
    const cancel = () => { stop(); setRange(null); };
    const key = (ev: KeyboardEvent) => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); dragged.current = true; cancel(); } };
    const up = () => {
      if (end === start) { cancel(); return; }
      stop();
      const from = end < start ? end : start, to = end < start ? start : end;
      // Beside the part of it in the last month it reaches.
      const a = rectOf(cell(from.slice(0, 7) === to.slice(0, 7) ? from : `${to.slice(0, 7)}-01`)!), b = rectOf(cell(to)!);
      setAdding({ from, to, rect: { ...a, right: b.right } });
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', cancel); addEventListener('keydown', key, true);
  };
  const onClick = (e: RMouse) => {
    const d = (e.target as HTMLElement).closest<HTMLElement>('[data-day]')?.dataset.day;
    if (d && !dragged.current && !adding && !justDismissed()) setUI({ date: d, view: 'day' });
  };
  const onMove = (e: RMouse) => {
    if (range || (e.target as HTMLElement).closest('h3')) { if (over) setOver(null); return; }
    const d = (e.target as HTMLElement).closest('.off') ? undefined : dayAt(e.clientX, e.clientY);
    if (d === over?.day) return;
    const el = d && cell(d);
    setOver(el ? { day: d, rect: rectOf(el), bounds: bounds() } : null);
  };

  // The label goes on the month holding most of the range.
  const most = range && months.map((m) => { const ds = daysOfMonth(m); const a = range.from > ds[0] ? range.from : ds[0], b = range.to < ds[ds.length - 1] ? range.to : ds[ds.length - 1]; return { m, a, b, n: daysBetween(a, b) + 1 }; }).filter((p) => p.n > 0);
  const labelled = most?.reduce((x, y) => (y.n > x.n ? y : x)).m;
  const same = range && range.from.slice(0, 7) === range.to.slice(0, 7);
  const text = range ? `${fmtMonthDay(range.from)} – ${same ? +range.to.slice(8) : fmtMonthDay(range.to)} · ${daysBetween(range.from, range.to) + 1} days` : '';

  return (
    <div className="yr-scroll" ref={scroller} tabIndex={-1} onScroll={() => setOver(null)}>
      <div className="yr-head" aria-hidden style={{ height: HEAD, paddingLeft: LABEL }}>
        {Array.from({ length: COLS }, (_, i) => { const d = (i + weekStart) % 7; return <span key={i} className={d === 0 || d === 6 ? 'we' : ''}>{INITIALS[d]}</span>; })}
      </div>
      <div ref={body} onPointerDown={onDown} onClick={onClick} onMouseMove={onMove} onMouseLeave={() => setOver(null)} style={{ '--label': `${LABEL}px` } as CSSProperties}>
        {width > 0 && avail > 0 && months.map((m) => {
          const g = most?.find((p) => p.m === m);
          return <Row key={m} month={m} bars={bars} dues={dues} terms={terms} rows={rows} spaces={spaces} today={today} weekStart={weekStart}
            dayW={dayW} height={height} top={top} lanes={lanes} gap={gap} ghostFrom={g?.a} ghostTo={g?.b} ghostText={g && labelled === m ? text : undefined} />;
        })}
      </div>
      {over && !range && <AboutCard title={`${dayName(over.day)}, ${fmtMonthDay(over.day)}`} rows={about} rect={over.rect} bounds={over.bounds} spaces={spaces} />}
      {adding && <DayAdd key={adding.from + adding.to} at={adding} bounds={bounds} onClose={closeAdd} />}
    </div>
  );
}
