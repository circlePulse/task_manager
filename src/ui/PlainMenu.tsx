// A plain menu at the pointer: right-click on a class or an event; with a `head` it's a card, as for the
// strip above the calendar (docs/handoff/mockups/calendar-menus). Arrow keys and Enter work in it, as do the
// letters shown at the right; Esc or a click outside closes it.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useDismiss } from './DatePicker';
import { ic, type Play } from './icons';

export const MenuSep = () => <i className="pmenu-sep" role="separator" />;

export function MenuRow({ Icon, text, small, kbd, danger, checked, onClick }: {
  Icon?: typeof Play; text: ReactNode; small?: ReactNode; /** The key that runs it while the menu is open. */ kbd?: string; danger?: boolean; checked?: boolean; onClick: () => void;
}) {
  return (
    <button type="button" role={checked === undefined ? 'menuitem' : 'menuitemradio'} aria-checked={checked} className={danger ? 'danger' : undefined} data-key={kbd} onClick={onClick}>
      {Icon ? <Icon {...ic} size={13} /> : <span className="pmenu-gap" />}<span className="pmenu-t" dir="auto">{text}</span>{small && <small>{small}</small>}{kbd && <kbd>{kbd}</kbd>}
    </button>
  );
}

const PICKER = 'input, .date-pop, .picker-wrap [role="dialog"], .picker-wrap [role="listbox"]';

export function PlainMenu({ label, x, y, onClose, head, children }: { label: string; x: number; y: number; onClose: () => void; /** Details and buttons over the list. */ head?: ReactNode; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useCallback(() => onClose(), [onClose]);
  useDismiss(ref, close);
  const [pos, setPos] = useState({ left: x, top: y });
  // Keep it on screen, also when a page of it (Reminder) is taller.
  useLayoutEffect(() => {
    const el = ref.current!;
    const place = () => setPos({ left: Math.max(8, Math.min(x, window.innerWidth - el.offsetWidth - 8)), top: Math.max(8, Math.min(y, window.innerHeight - el.offsetHeight - 8)) });
    place();
    const ro = new ResizeObserver(place);
    ro.observe(el);
    return () => ro.disconnect();
  }, [x, y]);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null, el = ref.current!;
    el.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).closest?.(PICKER)) return;
      const rows = [...el.querySelectorAll<HTMLElement>('.bcard-acts button, [role^="menuitem"], .pmenu-pick button')].filter((r) => !r.closest('[role="dialog"]'));
      const at = rows.indexOf(document.activeElement as HTMLElement);
      const go = e.key === 'ArrowDown' ? (at + 1) % rows.length : e.key === 'ArrowUp' ? (at <= 0 ? rows.length : at) - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? rows.length - 1 : -1;
      const hit = go >= 0 ? undefined : rows.find((r) => r.dataset.key && (r.dataset.key === '⌫' ? ['Backspace', 'Delete'].includes(e.key) : r.dataset.key.toLowerCase() === e.key.toLowerCase()));
      // The app's own one-letter shortcuts wait while a menu is open.
      if (go >= 0 || hit || e.key.length === 1 || e.key === 'Backspace') e.stopPropagation();
      if (go >= 0) { e.preventDefault(); rows[go]?.focus(); } else if (hit) { e.preventDefault(); hit.click(); }
    };
    document.addEventListener('keydown', onKey, true);
    return () => { document.removeEventListener('keydown', onKey, true); if (el.contains(document.activeElement) || document.activeElement === document.body) before?.focus?.({ preventScroll: true }); };
  }, []);
  return (
    <div ref={ref} className={`bcard pmenu${head ? ' pcard' : ''}`} role={head ? 'dialog' : 'menu'} tabIndex={-1} aria-label={label} style={pos} onClick={(e) => e.stopPropagation()} onContextMenu={(e) => e.preventDefault()}>
      {head ? <>{head}<div className="pcard-list" role="menu" aria-label="Actions">{children}</div></> : children}
    </div>
  );
}
