// Shared by the Year view's three layouts: the card that says what's on a day or week, and measuring.
import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import type { Space, Task, Term } from '../data/types';
import { fmtTime } from '../lib/dates';
import { placeCard, type Rect } from '../lib/draft';
import type { AboutRow, Bar, MonthData } from '../lib/month';
import { sc } from './common';
import { Flag } from './icons';
import { setUI } from './state';

/** What every layout gets: the year's months, and what's in it. */
export interface YearProps {
  data: MonthData;
  bars: Bar[];
  dues: Task[];
  /** Terms this year, and the spaces (up to three) whose terms get a line of their own. */
  terms: Term[];
  rows: Space[];
  spaces: Space[];
  months: string[];
  from: string;
  to: string;
  today: string;
  weekStart: 0 | 1;
  filter?: string;
}

export const openTerms = () => setUI({ routine: true, routineTab: 'classes', routineFocus: undefined });
export const colorOf = (spaces: Space[], id?: string) => sc(spaces.find((s) => s.id === id)?.color);
export const rectOf = (el: Element): Rect => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; };

/** The element's inner width, as it changes. */
export function useWidth(ref: RefObject<HTMLElement | null>): number {
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, [ref]);
  return w;
}

/** The longest a name gets in Rows and Timeline (--name-max in app.css); longer ones end in "…". */
const NAME_MAX = 190;
let pen: CanvasRenderingContext2D | null | undefined;
const widths = new Map<string, number>();
/** How wide a name is drawn at 11.5px medium, as Rows and Timeline draw it. */
export function nameWidth(text: string): number {
  let w = widths.get(text);
  if (w === undefined) {
    pen ??= document.createElement('canvas').getContext('2d');
    if (pen) pen.font = `500 11.5px ${getComputedStyle(document.body).fontFamily}`;
    w = Math.min(NAME_MAX, Math.ceil(pen?.measureText(text).width ?? text.length * 6.2) + 1);
    if (document.fonts?.status !== 'loading') widths.set(text, w);
  }
  return w;
}

/** What's on the day or week under the pointer. */
export function AboutCard({ title, rows, rect, bounds, spaces, empty = 'Nothing planned', children }: { title: string; rows: AboutRow[]; rect: Rect; bounds: Rect; spaces: Space[]; empty?: string; children?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const c = ref.current;
    if (c) setPos(placeCard(rect, { w: c.offsetWidth, h: c.offsetHeight }, bounds));
  }, [rect, bounds, rows]);
  const shown = rows.length > 9 ? rows.slice(0, 8) : rows;
  return createPortal(
    <div ref={ref} className="day-card about" role="tooltip" style={{ left: pos?.left ?? -9999, top: pos?.top ?? -9999 }}>
      <header><b>{title}</b></header>
      {shown.map((r) => (
        <div key={r.key} className="about-row" style={colorOf(spaces, r.spaceId)}>
          {r.kind === 'due' ? <Flag size={12} strokeWidth={2.5} fill="currentColor" aria-hidden /> : r.kind === 'task' ? <i className="mv-ck" /> : <i className="dot" />}
          <span dir="auto">{r.title}</span>
          <small>{/^\d\d:\d\d$/.test(r.note) ? fmtTime(r.note) : r.note}</small>
        </div>
      ))}
      {rows.length > shown.length && <div className="about-row muted">+{rows.length - shown.length} more</div>}
      {!rows.length && empty && <div className="about-row muted">{empty}</div>}
      {children}
    </div>, document.body);
}
