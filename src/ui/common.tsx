import { Fragment, useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { setUI, useUI } from './state';
import { useSpaces } from '../data/app';
import { darkOf } from './colors';
import { Calendar, Check as Tick, X, ic } from './icons';

/** Space-colour CSS variables; the stylesheet picks the light or dark version per theme. */
export const sc = (color?: string) =>
  (color ? { '--sc-l': color, '--sc-d': darkOf(color) } : {}) as CSSProperties;

/** The top of a task's card (the Tasks list's, the strip's, a time block's): its title, then the space's dot beside the details, which break onto a new row between one another. */
export function CardHead({ title, color, done, details }: { title: string; color?: string; done?: boolean; details: (string | undefined)[] }) {
  return <>
    <div className="bcard-h"><b dir="auto" title={title}>{title}</b>{done && <span className="bcard-done"><Tick {...ic} size={12} /> done</span>}</div>
    <div className="bcard-m bcard-where" style={sc(color)}><i className="dot" /><span>{details.filter(Boolean).map((d, i, all) => <Fragment key={i}><span>{d}{i < all.length - 1 && ' ·'}</span> </Fragment>)}</span></div>
  </>;
}

export function useMedia(q: string) {
  const [m, setM] = useState(() => typeof matchMedia !== 'undefined' && matchMedia(q).matches);
  useEffect(() => {
    const mq = matchMedia(q);
    const f = () => setM(mq.matches);
    mq.addEventListener('change', f);
    return () => mq.removeEventListener('change', f);
  }, [q]);
  return m;
}

/** Short label for a space chip: first word, e.g. "Institute". */
export const shortSpace = (s: { name: string; short?: string }) => s.short?.trim() || s.name.split(/[\s,]+/)[0];

export function SpaceFilter() {
  const spaces = useSpaces();
  const { filter } = useUI();
  if (!spaces.length) return null;
  return (
    <div className="filters" role="group" aria-label="Space filter">
      <button className="chip" aria-pressed={!filter} onClick={() => setUI({ filter: undefined })}>All</button>
      {spaces.map((s) => (
        <button key={s.id} className="chip" aria-pressed={filter === s.id} style={sc(s.color)} onClick={() => setUI({ filter: filter === s.id ? undefined : s.id })} title={s.name}>
          <span className="dot" /> {shortSpace(s)}
        </button>
      ))}
    </div>
  );
}

/** How long a toast stays (its bar drains over this). */
export const TOAST_MS = 5000;

export function Toast() {
  const { toast } = useUI();
  const [held, setHeld] = useState(false);
  const left = useRef(TOAST_MS);
  // Counts down while not held; a new toast starts again from full.
  useEffect(() => { left.current = TOAST_MS; setHeld(false); }, [toast?.id]);
  useEffect(() => {
    if (!toast || toast.sticky || held) return;
    const from = Date.now();
    const t = setTimeout(() => setUI({ toast: undefined }), left.current);
    return () => { clearTimeout(t); left.current -= Date.now() - from; };
  }, [toast, held]);
  if (!toast) return null;
  return (
    <div className={`toast${toast.through ? ' through' : ''}`} role="status" key={toast.id} onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)}>
      <span className="toast-text">{toast.text}{toast.sub && <small>{toast.sub}</small>}</span>
      {toast.more && <button className="toast-more" onClick={() => { const { run } = toast.more!; setUI({ toast: undefined }); run(); }}>{toast.more.label}</button>}
      {toast.undo && <button onClick={() => { toast.undo!(); setUI({ toast: undefined }); }}>{toast.action ?? 'Undo'}</button>}
      <button aria-label="Dismiss" onClick={() => setUI({ toast: undefined })} style={{ color: 'inherit', opacity: .6, display: 'flex' }}><X {...ic} /></button>
      {!toast.sticky && <i className="toast-bar" style={{ animationDuration: `${TOAST_MS}ms`, animationPlayState: held ? 'paused' : 'running' }} />}
    </div>
  );
}

export function Check({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      className="check" role="checkbox" aria-checked={checked} aria-label={label}
      onClick={(e) => { e.stopPropagation(); onChange(!checked); }}
    >
      {checked && <svg width="11" height="11" viewBox="0 0 12 12" aria-hidden><path d="M2 6.5 5 9l5-6" fill="none" stroke="var(--on-accent)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>}
    </button>
  );
}

/** The app mark: a green tile with a calendar. */
export function Logo() {
  return <span className="logo" aria-hidden><Calendar {...ic} size={15} strokeWidth={2.4} /></span>;
}

/**
 * Keep keyboard focus inside an open dialog: Tab and Shift+Tab cycle through its controls, focus
 * moves in when it opens (unless something inside already took it) and returns where it was on close.
 */
/** Open dialogs, newest last: only the top one keeps Tab inside itself. */
const dialogStack: HTMLElement[] = [];

/**
 * Esc closes a window, wherever focus is (an inner dialog stops Esc from reaching it). Given the
 * window's element, only when it's the top one, so Settings opened over another window closes alone.
 */
export function useEscape(close: () => void, dialog?: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (dialog && dialogStack.length && dialogStack[dialogStack.length - 1] !== dialog.current) return;
      close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close, dialog]);
}

/** Is `el` the newest open dialog (so Esc there should close it, not what's under it)? */
export const isTopDialog = (el: Element | null) => !dialogStack.length || dialogStack[dialogStack.length - 1] === el;

export function useDialogFocus<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const before = document.activeElement as HTMLElement | null;
    const focusables = () => [...el.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select, textarea, [tabindex]:not([tabindex="-1"]), [contenteditable="true"]')]
      .filter((x) => x.offsetParent !== null || x === document.activeElement);
    if (!el.contains(document.activeElement)) (focusables()[0] ?? el).focus();
    dialogStack.push(el);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || dialogStack[dialogStack.length - 1] !== el) return;
      const f = focusables();
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && (document.activeElement === first || !el.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (document.activeElement === last || !el.contains(document.activeElement))) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      dialogStack.splice(dialogStack.indexOf(el), 1);
      // preventScroll: giving focus back to a long element (the notes) mustn't scroll to its top.
      if (before && document.contains(before)) before.focus({ preventScroll: true });
    };
  }, []);
  return ref;
}
