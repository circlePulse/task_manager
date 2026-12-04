import { useEffect, useState, type CSSProperties } from 'react';
import { setUI, useUI } from './state';
import { useSpaces } from '../data/app';

export const sc = (color?: string) => ({ '--sc': color ?? 'var(--muted)' }) as CSSProperties;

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
export const shortSpace = (name: string) => name.split(/[\s,]+/)[0];

export function SpaceFilter() {
  const spaces = useSpaces();
  const { filter } = useUI();
  if (!spaces.length) return null;
  return (
    <div className="filters" role="group" aria-label="Space filter">
      <button className="chip" aria-pressed={!filter} onClick={() => setUI({ filter: undefined })}>All</button>
      {spaces.map((s) => (
        <button key={s.id} className="chip" aria-pressed={filter === s.id} style={sc(s.color)} onClick={() => setUI({ filter: filter === s.id ? undefined : s.id })} title={s.name}>
          <span className="dot" /> {shortSpace(s.name)}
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
      {toast.undo && <button onClick={() => { toast.undo!(); setUI({ toast: undefined }); }}>Undo</button>}
      <button aria-label="Dismiss" onClick={() => setUI({ toast: undefined })} style={{ color: 'inherit', opacity: .6 }}>✕</button>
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
