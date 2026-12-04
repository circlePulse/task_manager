// Paint focus hours on a week grid (spec §5.5). Used by setup, settings and the Routine window,
// where class and routine events are drawn on top of the grid for reference.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useSettings } from '../data/app';
import { EMPTY_FOCUS, type FocusTemplate, type Weekday } from '../data/types';
import { WEEKDAY_SHORT, fmtTime, fromMinutes, toMinutes } from '../lib/dates';
import { SLOT, cellsToRanges, copyText, downtimeLines, exactLines, rangesToCells, weeklyMinutes } from '../lib/focus';
import { Copy, RotateCcw, ic } from './icons';
import { toast } from './state';
import { askConfirm } from './dialog';

type Ranges = FocusTemplate['ranges'];

export interface Overlay {
  key: string;
  day: Weekday;
  start: number; // minutes
  end: number;
  node: ReactNode;
  style?: CSSProperties;
  className?: string;
  onClick?: () => void;
  title?: string;
}

interface Props {
  ranges: Ranges;
  onCommit: (r: Ranges) => void;
  cellH?: number;
  overlays?: Overlay[];
  /** Header text per weekday, e.g. "Mon 15". Defaults to the weekday name. */
  dayLabel?: (d: Weekday) => string;
  /** Weekdays that can be painted (a short date range covers only some). */
  enabled?: Set<Weekday>;
  title?: string;
}

const fmtH = (m: number) => (m % 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m / 60}h`);

export function FocusEditor({ ranges, onCommit, cellH = 13, overlays = [], dayLabel, enabled, title = 'For Screen Time' }: Props) {
  const settings = useSettings();
  const [draft, setDraft] = useState(ranges);
  const [painting, setPainting] = useState(false);
  const paint = useRef<{ on: boolean } | null>(null);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  useEffect(() => { if (!paint.current) setDraft(ranges); }, [ranges]);

  // Show the whole day range, widened to include any overlay outside it.
  let a = toMinutes(settings.dayStart), b = toMinutes(settings.dayEnd);
  for (const o of overlays) { a = Math.min(a, Math.floor(o.start / 60) * 60); b = Math.max(b, Math.ceil(o.end / 60) * 60); }
  const startSlot = Math.floor(a / SLOT), endSlot = Math.ceil(b / SLOT);
  const slots = Array.from({ length: endSlot - startSlot }, (_, i) => startSlot + i);
  const order = (settings.weekStart === 1 ? [1, 2, 3, 4, 5, 6, 0] : [0, 1, 2, 3, 4, 5, 6]) as Weekday[];
  const cells = Object.fromEntries(order.map((d) => [d, rangesToCells(draft[d] ?? [])])) as Record<Weekday, Set<number>>;

  const set = (d: Weekday, slot: number, on: boolean) => {
    if (enabled && !enabled.has(d)) return;
    setDraft((x) => {
      const c = rangesToCells(x[d] ?? []);
      if (on === c.has(slot)) return x;
      if (on) c.add(slot); else c.delete(slot);
      return { ...x, [d]: cellsToRanges(c) };
    });
  };
  const commit = () => {
    if (!paint.current) return;
    paint.current = null;
    setPainting(false);
    onCommit(draftRef.current);
  };
  const cellAt = (x: number, y: number) => {
    const el = document.elementFromPoint(x, y) as HTMLElement | null;
    const d = el?.dataset.d, s = el?.dataset.s;
    return d !== undefined && s !== undefined ? { d: +d as Weekday, s: +s } : null;
  };
  const weekStart = settings.weekStart;
  const text = copyText(draft, weekStart);
  const top = (min: number) => ((min - startSlot * SLOT) / SLOT) * cellH;

  return (
    <div className="fe">
      <div className={`fp${painting ? ' painting' : ''}`} style={{ '--cell': `${cellH}px` } as CSSProperties}>
        <div className="fp-row fp-head">
          <div />
          {order.map((d) => <div key={d} className={enabled && !enabled.has(d) ? 'off' : ''}>{dayLabel?.(d) ?? WEEKDAY_SHORT[d]}</div>)}
        </div>
        <div className="fp-row fp-body"
          onPointerMove={(e) => { if (!paint.current) return; const c = cellAt(e.clientX, e.clientY); if (c) set(c.d, c.s, paint.current.on); }}
          onPointerUp={commit} onPointerLeave={commit} onPointerCancel={commit}>
          <div className="fp-times">
            {slots.map((s) => <div key={s} style={{ height: cellH }}>{(s * SLOT) % 60 === 0 ? fmtTime(fromMinutes(s * SLOT)).replace(' AM', 'a').replace(' PM', 'p') : ''}</div>)}
          </div>
          {order.map((d) => (
            <div key={d} className={`fp-col${enabled && !enabled.has(d) ? ' off' : ''}`}>
              {slots.map((s) => (
                <div key={s} data-d={d} data-s={s} className={`c${(s * SLOT) % 60 === 0 ? ' hr' : ''}${cells[d].has(s) ? ' on' : ''}`}
                  onPointerDown={(e) => {
                    if (enabled && !enabled.has(d)) return;
                    e.preventDefault();
                    (e.target as HTMLElement).releasePointerCapture?.(e.pointerId);
                    paint.current = { on: !cells[d].has(s) };
                    setPainting(true);
                    set(d, s, paint.current.on);
                  }} />
              ))}
              {overlays.filter((o) => o.day === d).map((o) => (
                <div key={o.key} className={`ov ${o.className ?? ''}`} title={o.title}
                  style={{ ...o.style, top: top(o.start), height: Math.max(cellH, top(o.end) - top(o.start) - 2) }}
                  onClick={o.onClick}>{o.node}</div>
              ))}
            </div>
          ))}
        </div>
      </div>
      <div className="fe-out panel" style={{ margin: 0 }}>
        <h3>{title}</h3>
        <div className="muted">Exact hours</div>
        <ul>{exactLines(draft, weekStart).map((l) => <li key={l.label}><b>{l.label}</b>: {l.text}</li>)}</ul>
        <div className="muted">As one downtime window per day</div>
        <ul>{downtimeLines(draft, weekStart).map((l) => <li key={l.label}><b>{l.label}</b>: {l.text}</li>)}</ul>
        {!weeklyMinutes(draft) && <p className="empty">Nothing painted yet. Drag across the grid to paint, and over painted cells to erase.</p>}
        <div className="row">
          <button className="btn primary" onClick={() => navigator.clipboard.writeText(text).then(() => toast('Focus hours copied'), () => toast("Couldn't copy"))}><Copy {...ic} /> Copy hours</button>
          <button className="btn" onClick={async () => { if (await askConfirm({ title: 'Clear these focus hours?', body: 'Every day in this grid is emptied.', ok: 'Clear', danger: true })) { setDraft(EMPTY_FOCUS); onCommit(EMPTY_FOCUS); } }}><RotateCcw {...ic} /> Reset</button>
        </div>
        <ul className="stats" style={{ marginTop: 12 }}><li><span>Focus hours a week</span><b>{fmtH(weeklyMinutes(draft))}</b></li></ul>
      </div>
    </div>
  );
}
