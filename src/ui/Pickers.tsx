// The app's own date and time fields, used everywhere instead of the browser's pickers (which look
// different in every browser and can't be styled). A date opens the month calendar; a time is typed
// ("3pm", "15:30", "930a") or picked from a list.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { now, useSettings } from '../data/app';
import { fmtMonthDay, fmtTimeFull, ymd, dayName } from '../lib/dates';
import { MonthPicker } from './DatePicker';
import { noteDismiss } from './state';

/** Open state for a popover under `anchor`, placed with fixed positioning so scrolling boxes don't clip it. */
function usePopover(wrap: React.RefObject<HTMLElement | null>, anchor: React.RefObject<HTMLElement | null>, height: number) {
  const [open, setOpen] = useState(false);
  // Hidden until placed: in the flow it would push its own anchor around before being measured.
  const hidden: CSSProperties = { position: 'fixed', top: 0, left: 0, visibility: 'hidden', zIndex: 120 };
  const [pos, setPos] = useState<CSSProperties>(hidden);
  useLayoutEffect(() => {
    if (!open) { setPos(hidden); return; }
    const place = () => {
      const r = anchor.current?.getBoundingClientRect();
      if (!r) return;
      const below = window.innerHeight - r.bottom;
      const top = below < height + 12 && r.top > below ? Math.max(8, r.top - height - 6) : r.bottom + 6;
      setPos({ position: 'fixed', top, left: Math.min(r.left, window.innerWidth - 276), zIndex: 120 });
    };
    place();
    const onDown = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) { noteDismiss(); setOpen(false); } };
    const onScroll = (e: Event) => { if (!(e.target instanceof Node && wrap.current?.contains(e.target))) setOpen(false); };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', place);
    return () => { document.removeEventListener('mousedown', onDown); window.removeEventListener('scroll', onScroll, true); window.removeEventListener('resize', place); };
  }, [open, wrap, anchor, height]);
  return { open, setOpen, pos };
}

/** "Sun, Dec 6", with the year when it isn't this year. */
export function fmtDateField(d: string): string {
  const y = d.slice(0, 4) !== ymd(now()).slice(0, 4) ? `, ${d.slice(0, 4)}` : '';
  return `${dayName(d)}, ${fmtMonthDay(d)}${y}`;
}

interface DateFieldProps {
  value?: string; // YYYY-MM-DD or empty
  onChange: (date: string) => void;
  min?: string;
  ariaLabel: string;
  placeholder?: string;
  /** Styles the button (default: an input box). */
  className?: string;
  /** What the button shows instead of the date. */
  children?: ReactNode;
  pressed?: boolean;
  disabled?: boolean;
  style?: CSSProperties;
}

/** A date: a button that opens the month calendar. */
export function DateField({ value, onChange, min, ariaLabel, placeholder = 'Pick a date', className = 'input date-field', children, pressed, disabled, style }: DateFieldProps) {
  const wrap = useRef<HTMLSpanElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const { weekStart } = useSettings();
  const { open, setOpen, pos } = usePopover(wrap, btn, 330);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); btn.current?.focus(); } };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [open, setOpen]);
  return (
    <span className="picker-wrap" ref={wrap}>
      <button ref={btn} type="button" className={className} style={style} disabled={disabled} aria-label={ariaLabel} aria-haspopup="dialog" aria-expanded={open}
        aria-pressed={pressed} data-value={value || undefined} onClick={() => setOpen(!open)}>
        {children ?? (value ? fmtDateField(value) : <span className="ph">{placeholder}</span>)}
      </button>
      {open && (
        <div style={pos} onClick={(e) => e.preventDefault()}>
          <MonthPicker value={value ?? ''} today={ymd(now())} weekStart={weekStart} min={min} label={ariaLabel}
            onPick={(d) => { setOpen(false); onChange(d); btn.current?.focus(); }} />
        </div>
      )}
    </span>
  );
}

/** Reads a typed time: "3pm", "3:30 p", "930am", "15:30", "0900". A bare hour from 1 to 6 means PM. */
export function parseTime(text: string): string | undefined {
  const t = text.toLowerCase().replace(/[\s.]/g, '');
  if (!t) return undefined;
  if (t === 'noon') return '12:00';
  if (t === 'midnight') return '00:00';
  const m = t.match(/^(\d{1,2})(?::?(\d{2}))?(a|am|p|pm)?$/);
  if (!m) return undefined;
  let h = +m[1];
  const min = m[2] ? +m[2] : 0;
  if (min > 59) return undefined;
  if (m[3]) {
    if (h < 1 || h > 12) return undefined;
    h = (h % 12) + (m[3].startsWith('p') ? 12 : 0);
  } else if (h > 23) return undefined;
  else if (!m[1].startsWith('0') && h >= 1 && h <= 6) h += 12;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

interface TimeFieldProps {
  value: string; // HH:MM or ''
  onChange: (time: string) => void;
  ariaLabel: string;
  /** Minutes between the listed times. */
  step?: number;
  placeholder?: string;
  disabled?: boolean;
  autoFocus?: boolean;
  className?: string;
  style?: CSSProperties;
}

/** A time: type it, or pick one from the list. */
export function TimeField({ value, onChange, ariaLabel, step = 15, placeholder = 'Time', disabled, autoFocus, className = 'input time-field', style }: TimeFieldProps) {
  const wrap = useRef<HTMLSpanElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [hi, setHi] = useState(-1);
  const { open, setOpen, pos } = usePopover(wrap, input, 260);
  const times = Array.from({ length: Math.ceil(1440 / step) }, (_, i) => {
    const m = i * step;
    return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  });
  const typed = draft !== null ? parseTime(draft) : undefined;
  // While typing, the list jumps to what's typed; otherwise to the value, or the next time from now.
  const target = typed ?? (value || `${String(now().getHours()).padStart(2, '0')}:00`);
  const nearest = Math.max(0, times.findIndex((t) => t >= target));
  const active = hi >= 0 ? hi : nearest;
  useEffect(() => {
    if (!open) return;
    // Scroll the list itself (scrollIntoView would also scroll the page under it).
    const l = list.current, el = l?.querySelector<HTMLElement>(`[data-i="${active}"]`);
    if (l && el) l.scrollTop = el.offsetTop - l.clientHeight / 2 + el.offsetHeight / 2;
  }, [open, active]);

  const commit = (t?: string) => {
    if (t !== undefined && t !== value) onChange(t);
    setDraft(null); setHi(-1); setOpen(false);
  };
  return (
    <span className="picker-wrap" ref={wrap}>
      <input ref={input} className={className} style={style} disabled={disabled} autoFocus={autoFocus} aria-label={ariaLabel}
        role="combobox" aria-expanded={open} aria-autocomplete="list" placeholder={placeholder} inputMode="text" autoComplete="off" spellCheck={false}
        value={draft ?? (value ? fmtTimeFull(value) : '')}
        onFocus={(e) => { e.target.select(); setOpen(true); }}
        onClick={() => setOpen(true)}
        onChange={(e) => { setDraft(e.target.value); setHi(-1); setOpen(true); }}
        onBlur={(e) => {
          // A click on the list commits there; leaving the field keeps what was typed, if it reads as a time.
          if (wrap.current?.contains(e.relatedTarget as Node)) return;
          commit(draft !== null ? typed : undefined);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault(); setOpen(true);
            setHi(Math.min(times.length - 1, Math.max(0, active + (e.key === 'ArrowDown' ? 1 : -1)))); setDraft(null);
          } else if (e.key === 'Enter' && (open || draft !== null)) {
            // The first Enter takes the time; with the list closed, Enter submits the form as usual.
            e.preventDefault();
            commit(draft !== null ? typed : times[active]);
          } else if (e.key === 'Escape' && (open || draft !== null)) {
            e.preventDefault(); e.stopPropagation(); setDraft(null); setHi(-1); setOpen(false);
          }
        }} />
      {open && (
        <div ref={list} className="time-list" role="listbox" aria-label={ariaLabel} style={pos} onMouseDown={(e) => e.preventDefault()} onClick={(e) => e.preventDefault()}>
          {times.map((t, i) => (
            <button key={t} type="button" tabIndex={-1} role="option" data-i={i} aria-selected={t === value} className={i === active ? 'hi' : undefined}
              onClick={() => { commit(t); input.current?.blur(); }}>{fmtTimeFull(t)}</button>
          ))}
        </div>
      )}
    </span>
  );
}
