// A small month calendar for jumping to a date (the top bar's date), instead of the browser's picker.
import { useEffect, useRef, useState, type RefObject } from 'react';
import { addDays, startOfWeek, ymd } from '../lib/dates';
import { ChevronLeft, ChevronRight, ic } from './icons';
import { noteDismiss } from './state';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const INITIALS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

/** Close a popover on a click outside `ref` or on Esc. */
export function useDismiss(ref: RefObject<HTMLElement | null>, close: () => void) {
  useEffect(() => {
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) { noteDismiss(); close(); } };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey, true);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey, true); };
  }, [ref, close]);
}

interface Props {
  value: string; // YYYY-MM-DD
  today: string;
  weekStart: 0 | 1;
  /** Highlight the whole week of `value` (Week view). */
  week?: boolean;
  /** Days before this can't be picked. */
  min?: string;
  /** The dialog's name for screen readers. */
  label?: string;
  onPick: (date: string) => void;
}

export function MonthPicker({ value, today, weekStart, week, min, label, onPick }: Props) {
  const [month, setMonth] = useState((value || today).slice(0, 7)); // YYYY-MM shown
  const first = `${month}-01`;
  const gridStart = startOfWeek(first, weekStart);
  const days = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
  // Drop a last row that is entirely next month.
  const shown = days[35].slice(0, 7) !== month ? days.slice(0, 35) : days;
  const step = (n: number) => {
    const d = new Date(+month.slice(0, 4), +month.slice(5, 7) - 1 + n, 1);
    setMonth(ymd(d).slice(0, 7));
  };
  const ws = startOfWeek(value, weekStart);
  const inWeek = (d: string) => week && d >= ws && d <= addDays(ws, 6);
  const grid = useRef<HTMLDivElement>(null);
  useEffect(() => { grid.current?.querySelector<HTMLElement>('[aria-current="date"], [aria-selected="true"]')?.focus(); }, []);
  return (
    <div className="month-picker" role="dialog" aria-label={label ?? 'Go to date'}>
      <div className="mp-head">
        <button className="icon-btn" aria-label="Previous month" onClick={() => step(-1)}><ChevronLeft {...ic} /></button>
        <b>{MONTHS[+month.slice(5, 7) - 1]} {month.slice(0, 4)}</b>
        <button className="icon-btn" aria-label="Next month" onClick={() => step(1)}><ChevronRight {...ic} /></button>
      </div>
      <div className="mp-grid" ref={grid} role="grid">
        {Array.from({ length: 7 }, (_, i) => <span key={i} className="mp-wd" aria-hidden>{INITIALS[(i + weekStart) % 7]}</span>)}
        {shown.map((d) => (
          <button key={d} role="gridcell" aria-label={new Date(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8)).toDateString()}
            aria-selected={d === value} aria-current={d === today ? 'date' : undefined}
            className={`${d.slice(0, 7) !== month ? 'out' : ''}${inWeek(d) ? ' wk' : ''}`}
            disabled={!!min && d < min}
            onClick={() => onPick(d)}
            onKeyDown={(e) => {
              const move = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
              if (!move) return;
              e.preventDefault();
              const next = addDays(d, move);
              if (next.slice(0, 7) !== month) setMonth(next.slice(0, 7));
              requestAnimationFrame(() => grid.current?.querySelector<HTMLElement>(`[data-d="${next}"]`)?.focus());
            }}
            data-d={d}>{+d.slice(8)}</button>
        ))}
      </div>
      <div className="mp-foot"><button className="btn small" disabled={!!min && today < min} onClick={() => onPick(today)}>Today</button></div>
    </div>
  );
}
