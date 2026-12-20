// Calendar zoom, shared by the Day and Week views; My week's grid has its own (weekZoom). "Fit" (the
// default) stretches the day's hours to fill the available height; zooming sets a fixed height per
// hour. Each choice is remembered on this device.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import { Minus, Plus } from 'lucide-react';
import { ic } from './icons';

export const MIN_HOUR = 20;
export const MAX_HOUR = 200;
const STEPS = [24, 32, 40, 52, 64, 80, 100, 128, 160, 200];
export interface ZoomStore { get: () => number | null; set: (px: number | null) => void; use: () => number | null }

/** A zoom setting kept under its own key: pixels per hour, or null to fit the screen. */
function zoomStore(key: string): ZoomStore {
  let hourPx: number | null = (() => {
    try { const v = Number(localStorage.getItem(key)); return v >= MIN_HOUR && v <= MAX_HOUR ? v : null; } catch { return null; }
  })();
  const subs = new Set<() => void>();
  return {
    get: () => hourPx,
    set: (px) => {
      hourPx = px === null ? null : Math.round(Math.min(MAX_HOUR, Math.max(MIN_HOUR, px)));
      try { if (hourPx === null) localStorage.removeItem(key); else localStorage.setItem(key, String(hourPx)); } catch { /* ignore */ }
      subs.forEach((f) => f());
    },
    use: () => useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => hourPx),
  };
}

/** The calendar's zoom (Day and Week views). */
const calZoom = zoomStore('cal-zoom');
export const setZoom = calZoom.set;
export const useZoom = calZoom.use;
/** My week's grid: zoomed on its own, so it never changes the calendar's. */
export const weekZoom = zoomStore('week-zoom');

/** The next zoom step in a direction from the current size. */
export function zoomStep(current: number, dir: 1 | -1): number {
  if (dir > 0) return STEPS.find((s) => s > current + 1) ?? MAX_HOUR;
  return [...STEPS].reverse().find((s) => s < current - 1) ?? MIN_HOUR;
}

/** Height available inside an element, kept up to date as the window resizes. */
export function useAvailableHeight(ref: RefObject<HTMLElement | null>): number {
  const [h, setH] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setH(el.clientHeight));
    ro.observe(el);
    setH(el.clientHeight);
    return () => ro.disconnect();
  }, [ref]);
  return h;
}

/** Pixels per hour: the zoom level, or what fits `hours` into `available` minus `reserved`. */
export function useHourHeight(available: number, hours: number, reserved: number, minFit = 28): number {
  const zoom = useZoom();
  if (zoom !== null) return zoom;
  if (!available) return 40;
  return Math.max(minFit, Math.floor(((available - reserved) / Math.max(1, hours)) * 10) / 10);
}

/**
 * Ctrl/⌘ + scroll (and trackpad pinch, which browsers report the same way) zooms around the
 * pointer, keeping the time under it in place. `topOffset` is where the hour grid starts inside
 * the scroller's content.
 */
export function useWheelZoom(scroller: RefObject<HTMLElement | null>, hourH: number, gridSelector: string) {
  const pending = useRef<{ minute: number; pointerY: number } | null>(null);
  const hourRef = useRef(hourH);
  hourRef.current = hourH;
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const grid = el.querySelector<HTMLElement>(gridSelector);
      if (!grid) return;
      const gridTop = grid.getBoundingClientRect().top;
      const pointerY = e.clientY - el.getBoundingClientRect().top;
      // Minutes from the top of the grid to the pointer, kept in place after zooming.
      const minute = ((e.clientY - gridTop) / hourRef.current) * 60;
      pending.current = { minute, pointerY };
      // A mouse notch is ~100 units, a trackpad pinch step a few; cap so one notch is ~20%.
      const d = Math.max(-50, Math.min(50, e.deltaY));
      setZoom(hourRef.current * Math.exp(-d * 0.004));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [scroller, gridSelector]);
  useLayoutEffect(() => {
    const el = scroller.current;
    const p = pending.current;
    const grid = el?.querySelector<HTMLElement>(gridSelector);
    if (!el || !p || !grid) return;
    pending.current = null;
    const gridOffset = grid.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop;
    el.scrollTop = gridOffset + (p.minute / 60) * hourH - p.pointerY;
  }, [hourH, scroller, gridSelector]);
}

/** − / Fit / + buttons. */
export function ZoomControl({ current, className = '', store = calZoom }: { current: number; className?: string; store?: ZoomStore }) {
  const zoom = store.use();
  const setZoom = store.set;
  const out = useCallback(() => setZoom(zoomStep(current, -1)), [current, setZoom]);
  const inn = useCallback(() => setZoom(zoomStep(current, 1)), [current, setZoom]);
  return (
    <div className={`zoom ${className}`} role="group" aria-label="Zoom">
      <button onClick={out} disabled={current <= MIN_HOUR} aria-label="Zoom out" title="Zoom out (−)"><Minus {...ic} size={14} /></button>
      <button onClick={() => setZoom(null)} aria-pressed={zoom === null} title="Fit the day to the screen (0)">Fit</button>
      <button onClick={inn} disabled={current >= MAX_HOUR} aria-label="Zoom in" title="Zoom in (+)"><Plus {...ic} size={14} /></button>
    </div>
  );
}
