// Paint focus hours on a week grid (spec §5.5). Used by setup, settings and the Routine window,
// where class and routine events are drawn on top of the grid for reference.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { spaceById, useSettings, useSpaces } from '../data/app';
import { EMPTY_FOCUS, type FocusTemplate, type Weekday } from '../data/types';
import { WEEKDAY_SHORT, fmtTime, fromMinutes, toMinutes } from '../lib/dates';
import { SLOT, brushPaints, cleanTag, copyText, downtimeLines, exactLines, hasTag, noteRoom, rangesToTags, stretches, tagsToRanges, weeklyMinutes, type FocusTag } from '../lib/focus';
import { sc } from './common';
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
  /** In edit mode: drag it to move it (to another day, too), its bottom edge to change its end. */
  movable?: boolean;
  /** Drawn with a ring: the one open in the side panel. */
  selected?: boolean;
  /** Shares its time with others: which column it's in, of how many (they sit side by side). */
  col?: number;
  cols?: number;
  /** No time of its own (a repeating task without a usual time): a chip in the Any time row on
   * its day; dragged into the hours, it gets that time (onMove). `end - start` is its length. */
  anytime?: boolean;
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
  /**
   * 'paint' (the default): dragging paints and erases focus hours, with the space and note picked
   * in the bar above the grid. 'edit' (My week): dragging an
   * empty spot makes something new (onCreate), dragging a movable overlay moves or resizes it
   * (onMove); focus hours stay, unpaintable.
   */
  mode?: 'paint' | 'edit';
  /** The focus layer switched off: painted hours aren't drawn. */
  hideFocus?: boolean;
  onCreate?: (day: Weekday, start: number, end: number) => void;
  onMove?: (o: Overlay, day: Weekday, start: number, end: number) => void;
  /** Shown beside the grid in place of the Screen Time panel (an editor, in edit mode). */
  /** Beside the grid instead of the Screen Time panel; null: nothing beside it (the grid takes the width). */
  aside?: ReactNode | null;
}

const fmtH = (m: number) => (m % 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m / 60}h`);

export function FocusEditor({ ranges, onCommit, cellH = 13, overlays = [], dayLabel, enabled, title = 'For Screen Time', mode = 'paint', hideFocus, onCreate, onMove, aside }: Props) {
  const settings = useSettings();
  // Edit mode: a new span being dragged out, or an overlay being moved or resized (in slots).
  const [made, setMade] = useState<{ d: Weekday; a: number; b: number } | null>(null);
  const [drag, setDrag] = useState<{ o: Overlay; how: 'move' | 'end'; d: Weekday; s0: number; grab: number; start: number; end: number } | null>(null);
  const [draft, showDraft] = useState(ranges);
  const [painting, setPainting] = useState(false);
  const paint = useRef<{ on: boolean } | null>(null);
  /** The space and note that what's painted next carries. */
  const [picked, setBrush] = useState<FocusTag>({});
  const brush = cleanTag(picked);
  // Kept as it's painted, not as it's drawn: letting go right after the last cell saves that cell too.
  const draftRef = useRef(ranges);
  const setDraft = (x: Ranges) => { draftRef.current = x; showDraft(x); };
  useEffect(() => { if (!paint.current) setDraft(ranges); }, [ranges]);

  // Show the whole day range, widened to include any overlay outside it.
  let a = toMinutes(settings.dayStart), b = toMinutes(settings.dayEnd);
  for (const o of overlays) if (!o.anytime) { a = Math.min(a, Math.floor(o.start / 60) * 60); b = Math.max(b, Math.ceil(o.end / 60) * 60); }
  const startSlot = Math.floor(a / SLOT), endSlot = Math.ceil(b / SLOT);
  const slots = Array.from({ length: endSlot - startSlot }, (_, i) => startSlot + i);
  const order = (settings.weekStart === 1 ? [1, 2, 3, 4, 5, 6, 0] : [0, 1, 2, 3, 4, 5, 6]) as Weekday[];
  const cells = Object.fromEntries(order.map((d) => [d, rangesToTags(draft[d] ?? [])])) as Record<Weekday, Map<number, FocusTag>>;

  const set = (d: Weekday, slot: number, on: boolean) => {
    if (enabled && !enabled.has(d)) return;
    const x = draftRef.current, c = rangesToTags(x[d] ?? []);
    if (on ? !brushPaints(c.get(slot), brush) : !c.has(slot) || brushPaints(c.get(slot), brush)) return;
    if (on) c.set(slot, brush); else c.delete(slot);
    setDraft({ ...x, [d]: tagsToRanges(c) });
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
    <div className={`fe${aside === null ? ' solo' : ''}`}>
      {mode === 'paint' && <Brush brush={picked} set={setBrush} />}
      <div className={`fp${painting ? ' painting' : ''}`} style={{ '--cell': `${cellH}px` } as CSSProperties}>
        <div className="fp-row fp-head">
          <div />
          {order.map((d) => <div key={d} className={enabled && !enabled.has(d) ? 'off' : ''}>{dayLabel?.(d) ?? WEEKDAY_SHORT[d]}</div>)}
        </div>
        {overlays.some((o) => o.anytime) && (
          <div className="fp-row fp-any">
            <div className="fp-any-k">Any<br />time</div>
            {order.map((d) => (
              <div key={d} className="fp-any-col">
                {overlays.filter((o) => o.anytime && o.day === d && !(drag?.o.key === o.key && !Number.isNaN(drag.start))).map((o) => (
                  <button key={o.key} type="button" data-key={o.key} className={`any-chip ${o.className ?? ''}${o.selected ? ' sel' : ''}`} style={o.style} title={o.title}
                    onClick={o.onClick}
                    onPointerDown={mode === 'edit' && onMove ? (e) => {
                      if (e.button !== 0) return;
                      (e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId);
                      // Picked up: it shows in the hours once the pointer is over them.
                      setDrag({ o, how: 'move', d: o.day, s0: 0, grab: 0, start: NaN, end: NaN });
                      const up = () => { removeEventListener('pointerup', up); setTimeout(() => setDrag((x) => (x?.o.key === o.key ? null : x)), 0); };
                      addEventListener('pointerup', up);
                    } : undefined}>{o.node}</button>
                ))}
              </div>
            ))}
          </div>
        )}
        <div className={`fp-row fp-body${mode === 'edit' ? (onCreate ? ' editing' : ' looking') : ''}`}
          onPointerMove={(e) => {
            const c = cellAt(e.clientX, e.clientY);
            if (made && c && c.d === made.d) { setMade({ ...made, b: c.s }); return; }
            if (drag && c) {
              const len = drag.o.end - drag.o.start;
              if (drag.how === 'move') { const st = (c.s - drag.grab) * SLOT; setDrag({ ...drag, d: c.d, start: st, end: st + len }); }
              else setDrag({ ...drag, end: Math.max(drag.start + SLOT, (c.s + 1) * SLOT) });
              return;
            }
            if (!paint.current) return; if (c) set(c.d, c.s, paint.current.on);
          }}
          onPointerUp={() => {
            if (made) { const a2 = Math.min(made.a, made.b), b2 = Math.max(made.a, made.b) + 1; setMade(null); onCreate?.(made.d, a2 * SLOT, Math.max(b2, a2 + 2) * SLOT); return; }
            if (drag) {
              const x = drag; setDrag(null);
              if (Number.isNaN(x.start)) return; // an Any time chip let go before it reached the hours
              if (x.o.anytime || x.d !== x.o.day || x.start !== x.o.start || x.end !== x.o.end) onMove?.(x.o, x.d, x.start, x.end); else x.o.onClick?.();
              return;
            }
            commit();
          }}
          onPointerLeave={() => { setMade(null); setDrag(null); commit(); }} onPointerCancel={() => { setMade(null); setDrag(null); commit(); }}>
          <div className="fp-times">
            {slots.map((s) => <div key={s} style={{ height: cellH }}>{(s * SLOT) % 60 === 0 ? fmtTime(fromMinutes(s * SLOT)).replace(' AM', 'a').replace(' PM', 'p') : ''}</div>)}
          </div>
          {order.map((d) => (
            <div key={d} className={`fp-col${enabled && !enabled.has(d) ? ' off' : ''}`}>
              {slots.map((s) => {
                const color = hideFocus ? undefined : spaceById(cells[d].get(s)?.spaceId)?.color;
                return (
                <div key={s} data-d={d} data-s={s} style={sc(color)} title={mode === 'edit' && !hideFocus ? cells[d].get(s)?.note : undefined} className={`c${color ? ' of-space' : ''}${(s * SLOT) % 60 === 0 ? ' hr' : ''}${cells[d].has(s) && !hideFocus ? ' on' : ''}${made && made.d === d && s >= Math.min(made.a, made.b) && s <= Math.max(made.a, made.b) ? ' making' : ''}`}
                  onPointerDown={(e) => {
                    if (enabled && !enabled.has(d)) return;
                    e.preventDefault();
                    if (mode === 'edit') { (e.target as HTMLElement).releasePointerCapture?.(e.pointerId); if (onCreate) setMade({ d, a: s, b: s }); return; }
                    (e.target as HTMLElement).releasePointerCapture?.(e.pointerId);
                    paint.current = { on: brushPaints(cells[d].get(s), brush) };
                    setPainting(true);
                    set(d, s, paint.current.on);
                  }} />
                );
              })}
              {!hideFocus && stretches(draft[d] ?? []).map((r) => {
                const space = spaceById(r.spaceId), label = r.note ?? space?.name;
                const s = Math.max(toMinutes(r.start), startSlot * SLOT), e = Math.min(toMinutes(r.end), endSlot * SLOT);
                const room = label ? noteRoom(s, e, Math.min(SLOT, (15 / cellH) * SLOT), overlays.filter((o) => !o.anytime && o.day === d).map((o) => ({ s: o.start, e: o.end, lane: o.col ?? 0, lanes: o.cols ?? 1 }))) : 0;
                return room === 1 && <b key={r.start} className="fp-note" dir="auto" style={{ ...sc(space?.color), top: top(s), maxWidth: 'calc(100% - 8px)', ...(space ? {} : { color: 'var(--focus-ink)' }) }}>{label}</b>;
              })}
              {overlays.filter((o) => (drag?.o.key === o.key ? drag.d === d && !Number.isNaN(drag.start) : !o.anytime && o.day === d)).map((o) => {
                const moving = drag?.o.key === o.key;
                const st = moving ? drag.start : o.start, en = moving ? drag.end : o.end;
                const grabbable = mode === 'edit' && o.movable && onMove;
                return (
                  <div key={o.key} data-key={o.key} className={`ov ${o.className ?? ''}${o.selected ? ' sel' : ''}${moving ? ' moving' : ''}${grabbable ? ' grab' : ''}`} title={o.title}
                    style={{ ...o.style, ...(!moving && o.cols && o.cols > 1 ? { left: `calc(3px + (100% - 6px) * ${(o.col ?? 0) / o.cols})`, right: 'auto', width: `calc((100% - 6px) / ${o.cols} - 1px)` } : {}), top: top(st), height: Math.max(cellH, top(en) - top(st) - 2) }}
                    onPointerDown={grabbable ? (e) => {
                      e.preventDefault(); e.stopPropagation();
                      (e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId);
                      const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                      const how = e.clientY >= r.bottom - Math.min(12, r.height * 0.4) ? 'end' : 'move'; // (as .ov-end)
                      const c = cellAt(e.clientX, e.clientY);
                      const s0 = Math.floor(o.start / SLOT);
                      setDrag({ o, how, d: o.day, s0, grab: c ? c.s - s0 : 0, start: o.start, end: o.end });
                    } : undefined}
                    onClick={grabbable ? undefined : o.onClick}>{o.node}{grabbable && <i className="ov-end" aria-hidden />}</div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
      {aside === null ? null : aside ?? <div className="fe-out panel screen-time" style={{ margin: 0 }}>
        <h3>{title}</h3>
        <div className="muted">Exact hours</div>
        <ul>{exactLines(draft, weekStart).map((l) => <li key={l.label}><b>{l.label}</b>{l.text}</li>)}</ul>
        <div className="muted">As one downtime window per day</div>
        <ul>{downtimeLines(draft, weekStart).map((l) => <li key={l.label}><b>{l.label}</b>{l.text}</li>)}</ul>
        {!weeklyMinutes(draft) && <p className="empty">Nothing painted yet. Drag across the grid to paint, and over painted cells to erase.</p>}
        <div className="row">
          <button className="btn primary" onClick={() => navigator.clipboard.writeText(text).then(() => toast('Focus hours copied'), () => toast("Couldn't copy"))}><Copy {...ic} /> Copy hours</button>
          <button className="btn" onClick={async () => { if (await askConfirm({ title: 'Clear these focus hours?', body: 'Every day in this grid is emptied.', ok: 'Clear', danger: true })) { setDraft(EMPTY_FOCUS); onCommit(EMPTY_FOCUS); } }}><RotateCcw {...ic} /> Reset</button>
        </div>
        <ul className="stats" style={{ marginTop: 12 }}><li><span>Focus hours a week</span><b>{fmtH(weeklyMinutes(draft))}</b></li></ul>
      </div>}
    </div>
  );
}

/** What the next hours painted are for. Neither is needed: without them, plain focus hours. */
function Brush({ brush, set }: { brush: FocusTag; set: (t: FocusTag) => void }) {
  const spaces = useSpaces();
  return (
    <div className="fp-brush" role="group" aria-label="Paint with">
      <span className="label">Paint with</span>
      <button type="button" className="chip" aria-pressed={!brush.spaceId} onClick={() => set({ ...brush, spaceId: undefined })}>No space</button>
      {spaces.map((s) => (
        <button key={s.id} type="button" className="chip" aria-pressed={brush.spaceId === s.id} style={sc(s.color)} onClick={() => set({ ...brush, spaceId: s.id })}><i className="dot" /> <span dir="auto">{s.name}</span></button>
      ))}
      <input className="input" dir="auto" maxLength={80} value={brush.note ?? ''} placeholder="Note to yourself, like Review reading" aria-label="Note" onChange={(e) => set({ ...brush, note: e.target.value })} />
      <small className="muted">{hasTag(cleanTag(brush)) ? 'Drag to paint, also over hours you already have. Drag over the same hours again to erase.' : 'Drag to paint, and over painted hours to erase.'}</small>
    </div>
  );
}
