import { useEffect, useState, type CSSProperties } from 'react';
import { setUI, useUI } from './state';
import { useSpaces } from '../data/app';
import { darkOf } from './colors';
import { Calendar, X, ic } from './icons';

/** Space-colour CSS variables; the stylesheet picks the light or dark version per theme. */
export const sc = (color?: string) =>
  (color ? { '--sc-l': color, '--sc-d': darkOf(color) } : {}) as CSSProperties;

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

export function Toast() {
  const { toast } = useUI();
  if (!toast) return null;
  return (
    <div className="toast" role="status">
      <span>{toast.text}</span>
      {toast.undo && <button onClick={() => { toast.undo!(); setUI({ toast: undefined }); }}>{toast.action ?? 'Undo'}</button>}
      <button aria-label="Dismiss" onClick={() => setUI({ toast: undefined })} style={{ color: 'inherit', opacity: .6, display: 'flex' }}><X {...ic} /></button>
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
