// My week's line (spec/SCHEDULE.md §7): a block per mix of terms, as wide as it is long, with custom
// days as bars inside. Under it, a block's own days to click or drag when adding custom days.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from 'react';
import { spaceById } from '../data/app';
import { blockName } from '../data/termBlocks';
import type { FocusOverride } from '../data/types';
import { addDays, daysBetween, fmtMonthDay, startOfWeek } from '../lib/dates';
import { ALL_KEY, blockOn, type TermBlock } from '../lib/termBlocks';
import { fmtDay } from '../lib/termWeek';
import { sc } from './common';
import { DateField } from './Pickers';
import { ChevronLeft, ChevronRight, ic } from './icons';
import { noteDismiss } from './state';

/** Pixels a day. */
const DAY = 8;
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
export const daysIn = (b: { from: string; to: string }) => daysBetween(b.from, b.to) + 1;
/** "8 weeks", or days when that says it better. */
export const howLong = (b: { from: string; to: string }) => { const n = daysIn(b); return n < 7 ? plural(n, 'day') : plural(Math.round(n / 7), 'week'); };
/** "Jan 18 – Mar 14"; an open end says only the one it has. */
export function blockDates(b: TermBlock): string {
  if (b.open === 'both') return '';
  if (b.open === 'start') return `until ${fmtMonthDay(b.to)}`;
  if (b.open === 'end') return `from ${fmtMonthDay(b.from)}`;
  return `${fmtMonthDay(b.from)} – ${fmtMonthDay(b.to)}`;
}
const max = (a: string, b: string) => (a > b ? a : b), min = (a: string, b: string) => (a < b ? a : b);

/** The part of a block that's drawn: an open end goes on for a while, past today and any custom days. */
function drawn(b: TermBlock, today: string, lastCustom: string) {
  const from = b.open === 'start' || b.open === 'both' ? max(b.from, addDays(min(today, b.open === 'both' ? today : b.to), -14)) : b.from;
  const to = b.open === 'end' || b.open === 'both' ? min(b.to, [addDays(max(today, b.open === 'both' ? today : b.from), b.open === 'both' ? 140 : 56), addDays(lastCustom, 14)].sort()[1]) : b.to;
  return { from, to };
}

/** The second space's colour (and a third's) fades in over the first's, left to right. */
const fade = (i: number, n: number): CSSProperties => {
  const mask = `linear-gradient(100deg, transparent ${((i - 1) / (n - 1)) * 100}%, #000 ${(i / (n - 1)) * 100}%)`;
  return { maskImage: mask, WebkitMaskImage: mask };
};

export function TermLine({ blocks, customs, today, block, custom, showBlock, showCustom }: {
  blocks: TermBlock[]; customs: FocusOverride[]; today: string; block: TermBlock; custom?: FocusOverride;
  showBlock: (key: string) => void; showCustom: (id: string) => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState({ left: false, right: false });
  const last = customs.reduce((d, c) => max(d, c.to), today);
  // Blocks over for more than a year are left out.
  const list = blocks.filter((b) => b.to >= addDays(today, -365)).map((b) => ({ b, ...drawn(b, today, last) })).filter((x) => x.from <= x.to && !(x.b.open === 'start' && x.to < today));
  const start = list[0].from, end = list[list.length - 1].to;
  const x = (d: string) => daysBetween(start, d) * DAY;
  const width = x(addDays(end, 1));
  const months: string[] = [];
  for (let d = `${start.slice(0, 8)}01`; d <= end; d = `${addDays(d, 31).slice(0, 8)}01`) if (d >= start) months.push(d);

  // A month's name that would sit under "Today" moves past it.
  const now = x(today) + DAY / 2, clear = (l: number) => (l > now - 50 && l < now + 24 ? (l < now - 24 ? now - 50 : now + 24) : l);

  const look = () => { const s = scroller.current; if (s) setMore({ left: s.scrollLeft > 4, right: s.scrollLeft + s.clientWidth < s.scrollWidth - 4 }); };
  // Opens on today, a little of what came before in view; then follows what's picked, if it's out of view.
  const first = useRef(true);
  const at = custom ?? list.find((i) => i.b.key === block.key);
  const from = at ? x(max(at.from, start)) : 0, to = at ? x(addDays(at.to, 1)) : 0;
  useLayoutEffect(() => {
    const s = scroller.current;
    if (!s) return;
    const mine = blockOn(today, blocks);
    if (first.current && !custom && mine.key === block.key) s.scrollLeft = Math.max(x(max(mine.from, start)) - 180, x(today) - s.clientWidth * 0.4);
    else if (to < s.scrollLeft + 60 || from > s.scrollLeft + s.clientWidth - 60) s.scrollLeft = from - 180;
    first.current = false;
    look();
    // Only when something else is picked: not each time the line changes.
  }, [from, to]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { addEventListener('resize', look); return () => removeEventListener('resize', look); }, []);
  const page = (by: number) => scroller.current?.scrollBy({ left: by * scroller.current.clientWidth * 0.7, behavior: 'smooth' });

  return (
    <div className={`tl${more.left ? ' before' : ''}`}>
      <div className="tl-scroll" ref={scroller} onScroll={look}>
        <div className="tl-in" role="group" aria-label="Your terms and breaks" style={{ width }}>
          {months.map((d) => <span key={d} className="tl-mo" style={{ left: clear(x(d)) }}>{fmtMonthDay(d).split(' ')[0]}{d.slice(5, 7) === '01' ? ` ${d.slice(0, 4)}` : ''}</span>)}
          {list.map(({ b, from: f, to: t }) => {
            const name = blockName(b), w = x(addDays(t, 1)) - x(f) - 3;
            return (
              <button key={b.key} type="button" className={`tl-b${b.spaces.length ? '' : ' brk'}${b.to < today ? ' past' : ''}${w < 76 ? ' tight' : ''}`} style={{ ...sc(spaceById(b.spaces[0])?.color), left: x(f), width: w }}
                aria-pressed={!custom && b.key === block.key} title={[name, blockDates(b)].filter(Boolean).join(' · ')} onClick={() => showBlock(b.key)}>
                {b.spaces.slice(1).map((s, i) => <i key={s} style={{ ...sc(spaceById(s)?.color), ...fade(i + 1, b.spaces.length) }} />)}
                <span><b dir="auto">{name}</b>{b.open ? null : <small>{howLong(b)}</small>}</span>
              </button>
            );
          })}
          {customs.filter((c) => c.to >= start).map((c) => {
            const one = c.from === c.to, l = x(max(c.from, start)), w = x(addDays(c.to, 1)) - l;
            return (
              <button key={c.id} type="button" className={`tl-c${w < 44 ? ' small' : ''}`} style={{ left: l - (one ? 1 : 0), width: one ? DAY + 2 : w - 2 }} aria-pressed={custom?.id === c.id}
                aria-label={`${c.label}, ${fmtRangeOf(c)}`} title={`${c.label} · ${fmtRangeOf(c)}`} onClick={() => showCustom(c.id)}>{w < 44 ? '' : <span dir="auto">{c.label}</span>}</button>
            );
          })}
          <div className="tl-now" style={{ left: x(today) + DAY / 2 - 1 }} aria-hidden><span>Today</span></div>
        </div>
      </div>
      {more.left && <button type="button" className="tl-go left" aria-label="Earlier" onClick={() => page(-1)}><ChevronLeft {...ic} size={18} /></button>}
      {more.right && <button type="button" className="tl-go right" aria-label="Later" onClick={() => page(1)}><ChevronRight {...ic} size={18} /></button>}
    </div>
  );
}

/** "Tue, Feb 2" or "Feb 8 – Mar 9". */
export const fmtRangeOf = (o: { from: string; to: string }) => (o.from === o.to ? fmtDay(o.from) : `${fmtMonthDay(o.from)} – ${fmtMonthDay(o.to)}`);

export interface NewDays { label: string; from: string; to: string; copy: boolean }

/** A block opened into its days: click one, or drag across several (a finger taps the first; the end is set in the card). */
export function DayRuler({ block, customs, today, weekStart, onAdd, close }: {
  block: TermBlock; customs: FocusOverride[]; today: string; weekStart: 0 | 1; onAdd: (d: NewDays) => void; close: () => void;
}) {
  const { from, to } = drawn(block, today, customs.reduce((d, c) => max(d, c.to), today));
  const days = Array.from({ length: Math.min(daysBetween(from, to) + 1, 800) }, (_, i) => addDays(from, i));
  const weeks: string[][] = [];
  for (const d of days) if (!weeks.length || d === startOfWeek(d, weekStart)) weeks.push([d]); else weeks[weeks.length - 1].push(d);
  const [sel, setSel] = useState<{ a: string; b: string } | null>(null);
  const [asking, setAsking] = useState(false);
  const begin = today >= from && today <= to ? today : from;
  const [cursor, setCursor] = useState(begin);
  const box = useRef<HTMLDivElement>(null);
  const lo = sel && min(sel.a, sel.b), hi = sel && max(sel.a, sel.b);
  useLayoutEffect(() => {
    const el = box.current?.querySelector<HTMLElement>(`[data-day="${startOfWeek(begin, weekStart)}"]`);
    if (el && box.current) box.current.scrollLeft = el.offsetLeft - 8;
  }, [block.key]); // eslint-disable-line react-hooks/exhaustive-deps

  const down = (e: RPointerEvent) => {
    const day = (e.target as HTMLElement).closest<HTMLElement>('[data-day]')?.dataset.day;
    if (!day || e.button !== 0 || e.pointerType === 'touch') return; // a finger scrolls; its tap is a click
    setAsking(false);
    setSel({ a: day, b: day });
    const move = (ev: PointerEvent) => {
      const s = box.current, r = s?.getBoundingClientRect();
      if (!s || !r) return;
      if (ev.clientX > r.right - 16) s.scrollLeft += 12; else if (ev.clientX < r.left + 16) s.scrollLeft -= 12;
      // By x alone, so a drag that slips off the row still counts.
      const d = document.elementFromPoint(Math.min(Math.max(ev.clientX, r.left + 2), r.right - 2), r.bottom - 14)?.closest<HTMLElement>('[data-day]')?.dataset.day;
      if (d) setSel((o) => (o && o.b !== d ? { ...o, b: d } : o));
    };
    const up = (ev: PointerEvent) => { if (ev.type === 'pointerup') move(ev); else setSel(null); off(); if (ev.type === 'pointerup') setAsking(true); };
    const off = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  };
  const cancel = useCallback(() => { setAsking(false); setSel(null); }, []);
  const pick = (d: string) => { setSel({ a: d, b: d }); setAsking(true); };

  return (
    <div className="dr" role="group" aria-label={`Days in ${blockName(block)}`}>
      <div className="dr-scroll" ref={box} onPointerDown={down}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && !asking) { e.preventDefault(); e.stopPropagation(); close(); return; }
          const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
          if (!by) return;
          e.preventDefault();
          const d = addDays(cursor, by);
          if (d < from || d > days[days.length - 1]) return;
          setCursor(d);
          box.current?.querySelector<HTMLElement>(`[data-day="${d}"]`)?.focus();
        }}>
        {weeks.map((w) => (
          <div key={w[0]} className="dr-w"><u>{fmtMonthDay(w[0])}</u><span>{w.map((d) => {
            const c = customs.find((o) => o.from <= d && o.to >= d);
            return (
              <button key={d} type="button" data-day={d} tabIndex={d === cursor ? 0 : -1} aria-label={`${fmtDay(d)}${c ? `, ${c.label}` : ''}`} title={c?.label}
                className={`${d === today ? 'today' : d < today ? 'past' : ''}${c ? ' has' : ''}${lo && hi && d >= lo && d <= hi ? ' sel' : ''}`}
                onClick={(e) => { if (e.detail === 0 || (e.nativeEvent as unknown as PointerEvent).pointerType === 'touch') pick(d); }}>{+d.slice(8)}</button>
            );
          })}</span></div>
        ))}
      </div>
      {asking && lo && hi && <DaysCard ruler={box} from={lo} to={hi} canCopy={block.key === ALL_KEY ? 'your week' : 'this block'}
        change={(a, b) => setSel({ a, b })} add={onAdd} cancel={cancel} />}
    </div>
  );
}

function DaysCard({ ruler, from, to, canCopy, change, add, cancel }: {
  ruler: React.RefObject<HTMLDivElement | null>; from: string; to: string; canCopy: string; change: (from: string, to: string) => void; add: (d: NewDays) => void; cancel: () => void;
}) {
  const card = useRef<HTMLFormElement>(null);
  const [label, setLabel] = useState(''), [copy, setCopy] = useState(true), [left, setLeft] = useState(0);
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (card.current?.contains(e.target as Node)) return;
      if (ruler.current?.contains(e.target as Node)) return; // picking other days
      noteDismiss(); cancel();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || card.current?.querySelector('[aria-expanded="true"]')) return; // the date picker's own Esc
      e.stopPropagation(); e.preventDefault(); cancel();
    };
    document.addEventListener('mousedown', onDown); document.addEventListener('keydown', onKey, true);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey, true); };
  }, [cancel, ruler]);
  useLayoutEffect(() => {
    const box = ruler.current, day = box?.querySelector<HTMLElement>(`[data-day="${to}"]`), w = card.current?.offsetWidth ?? 300;
    if (!box) return;
    const x = day ? day.getBoundingClientRect().left - box.getBoundingClientRect().left : box.clientWidth;
    setLeft(Math.max(0, Math.min(x - w / 2, box.clientWidth - w)));
  }, [ruler, to]);
  const n = daysBetween(from, to) + 1;
  return (
    <form ref={card} className="dr-card" style={{ left }} role="dialog" aria-label="Custom days"
      onSubmit={(e) => { e.preventDefault(); add({ label: label.trim() || (n === 1 ? 'Custom day' : 'Custom days'), from, to, copy }); }}>
      <div className="dr-h"><b>{n === 1 ? 'Custom day' : 'Custom days'}</b><span className="muted">{n === 1 ? 'one day' : plural(n, 'day')}</span></div>
      <input className="input" autoFocus dir="auto" value={label} placeholder="Name, like Finals or Ramadan" aria-label="Name" onChange={(e) => setLabel(e.target.value)} />
      <div className="dr-dates"><DateField value={from} ariaLabel="From" onChange={(d) => change(d, d > to ? d : to)} /><span className="muted">to</span><DateField value={to} min={from} ariaLabel="To" onChange={(d) => change(d < from ? d : from, d)} /></div>
      <span className="tc-k">Focus hours start as</span>
      <div className="seg" role="group" aria-label="Focus hours start as">
        <button type="button" aria-pressed={copy} onClick={() => setCopy(true)}>Copy of {canCopy}</button>
        <button type="button" aria-pressed={!copy} onClick={() => setCopy(false)}>Empty</button>
      </div>
      <div className="dr-f"><button type="button" className="btn small" onClick={cancel}>Cancel</button><button className="btn small primary">Add</button></div>
    </form>
  );
}
