// Hovering a time block on the calendar shows a small toolbar (Start, Pomodoro, Done, Remove, ⋯); ⋯ or a
// right-click opens a card with the task's details and every action. While hovering a block,
// S starts its timer, D ticks it off and Backspace removes it.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { courseById, getTimer, now, spaceById, store, trackedMs, useStore, useTimer } from '../data/app';
import { askConfirm, asking } from './dialog';
import { isRunning } from '../data/timer';
import type { TimeBlock } from '../data/types';
import { dueLabel, fmtDuration, localDTs, ymd } from '../lib/dates';
import { trackedIn } from '../lib/blocks';
import { isRepeating } from '../lib/repeat';
import { BODY, toolbarSpot, WORDS, type Box, type Cover } from '../lib/toolbarSpot';
import { doneOnDay, isMultiDay, onDoDay, spanDay } from '../lib/span';
import { blockTime, blockToTomorrow, duplicateBlock, removeBlock, startPomodoro, tickBlock, toggleBlockTimer, untickBlock } from './blockActions';
import { sc } from './common';
import { useDismiss } from './DatePicker';
import { ArrowRight, ArrowUpRight, Check, Clock, Copy, Pause, Play, RotateCcw, TimerIcon, X, ic } from './icons';
import { setUI } from './state';
import { completeWithUndo } from './TaskCard';

/** Start / Pause / Resume, for this task's timer. */
function useTimerLabel(taskId: string): { label: string; Icon: typeof Play } {
  const timer = useTimer();
  if (timer.mode === 'idle' || timer.taskId !== taskId) return { label: 'Start', Icon: Play };
  return isRunning(timer) ? { label: 'Pause', Icon: Pause } : { label: 'Resume', Icon: Play };
}

/** The words in an item, as drawn: a title's own width, not its line's. */
function wordsIn(item: Element): Box[] {
  const own = item.getBoundingClientRect(), out: Box[] = [];
  for (const el of item.querySelectorAll('b, small, .bparent')) {
    const range = document.createRange();
    range.selectNodeContents(el);
    const r = range.getBoundingClientRect();
    const box = { left: Math.max(r.left, own.left), right: Math.min(r.right, own.right), top: Math.max(r.top, own.top), bottom: Math.min(r.bottom, own.bottom) };
    if (box.right > box.left && box.bottom > box.top) out.push(box);
  }
  return out;
}

/** The element whose scrolling moves the calendar's hours. */
export function scrollerOf(el: HTMLElement): HTMLElement | null {
  let p = el.parentElement;
  while (p && !/(auto|scroll)/.test(getComputedStyle(p).overflowY)) p = p.parentElement;
  return p;
}
const HEADS = '.cal-head, .day-head, .week-head';
/** What shows of a scroller, less its scrollbars; `hours`: less the heading stuck to its top too. */
export function barView(scroller: HTMLElement, hours: boolean): Box {
  const s = scroller.getBoundingClientRect(), heads = hours ? [...scroller.querySelectorAll(HEADS)].map((e) => e.getBoundingClientRect().bottom) : [];
  return { left: s.left, right: s.left + scroller.clientWidth, top: Math.max(s.top, ...heads), bottom: s.top + scroller.clientHeight };
}
const DIGITS = 3 * WORDS; // a day's number or a bar's 3/6: little ink that says a lot
/** What a toolbar beside `own`, something in the strip above the hours, could hide: the strip's own words and buttons, then what's on the hours below it. */
export function coversIn(scroller: HTMLElement, own: HTMLElement): Cover[] {
  const covers: Cover[] = [], under = barView(scroller, true).top;
  const add = (r: Box, weight: number) => covers.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom, weight });
  for (const el of scroller.querySelectorAll('.day-head :is(.dh-label, .dh-nums, .dh-span, .dh-chip, .dh-due button), .week-head :is(.wd, .dn, .day-cap, .day-more, .span-chip:not(.gap), .day-chip, .due-chip)')) {
    // A multi-day bar's own other days only count along (4/6, 5/6): the best thing to lie on.
    if (el !== own && own.dataset.strip && (el as HTMLElement).dataset.strip === own.dataset.strip) continue;
    const r = el.getBoundingClientRect(), range = document.createRange();
    if (el !== own) add(r, BODY);
    range.selectNodeContents(el);
    const w = range.getBoundingClientRect();
    add({ left: Math.max(w.left, r.left), right: Math.min(w.right, r.right), top: r.top, bottom: r.bottom }, el.matches('.dn, .span-chip') ? DIGITS : WORDS);
  }
  for (const el of scroller.querySelectorAll('.day-head .zoom')) add(el.getBoundingClientRect(), WORDS);
  for (const el of scroller.querySelectorAll('.col .item')) if (el.getBoundingClientRect().top >= under) for (const w of wordsIn(el)) add(w, WORDS);
  return covers;
}

/** The best place now for a block's toolbar, in its column's own coordinates. */
function placeToolbar(col: HTMLElement, bar: HTMLElement, blockId: string): CSSProperties | null {
  const block = [...col.querySelectorAll<HTMLElement>('[data-block-id]')].find((e) => e.dataset.blockId === blockId);
  const scroller = scrollerOf(col);
  if (!block || !scroller) return null;
  // What shows of the hours: the scroller, less its scrollbars and the heading stuck to its top.
  const view = barView(scroller, true);
  const covers: Cover[] = [];
  for (const el of scroller.querySelectorAll('.col .item, .hours div')) {
    const r = el.getBoundingClientRect();
    if (r.bottom < view.top || r.top > view.bottom) continue;
    if (!el.matches('.item')) { covers.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom, weight: WORDS }); continue; }
    if (el !== block) covers.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom, weight: BODY });
    for (const w of wordsIn(el)) covers.push({ ...w, weight: WORDS });
  }
  const width = bar.offsetWidth, spot = toolbarSpot(block.getBoundingClientRect(), { width, height: bar.offsetHeight }, view, covers);
  if (!spot) return null;
  const c = col.getBoundingClientRect();
  return { top: spot.top - c.top, ...(spot.anchor === 'left' ? { left: spot.left - c.left } : { right: c.right - spot.left - width }) };
}

export function BlockToolbar({ b, compact, col, placeKey, onEnter, onLeave, onMore }: {
  b: TimeBlock; compact: boolean; /** The day's column, which it's drawn in. */ col: RefObject<HTMLDivElement | null>; /** Changes when the block moves or the hours zoom. */ placeKey: string; onEnter: () => void; onLeave: () => void; onMore: (x: number, y: number) => void;
}) {
  const { label, Icon } = useTimerLabel(b.taskId);
  // It shows at once, but for a moment lets the pointer through: sweeping up a stack of short blocks
  // reaches each one, instead of catching on the toolbar that covers the next.
  const [ready, setReady] = useState(false);
  useEffect(() => { const id = setTimeout(() => setReady(true), 150); return () => clearTimeout(id); }, []);
  // Hidden until it's measured and placed, before anything is painted; placed again after a scroll.
  const bar = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<CSSProperties | null>(null);
  useLayoutEffect(() => {
    const place = () => { if (col.current && bar.current) setStyle(placeToolbar(col.current, bar.current, b.id)); };
    place();
    let rest: ReturnType<typeof setTimeout> | undefined;
    const onScroll = () => { clearTimeout(rest); rest = setTimeout(place, 120); };
    window.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () => { clearTimeout(rest); window.removeEventListener('scroll', onScroll, { capture: true }); };
  }, [col, b.id, placeKey]);
  const btn = (text: string, icon: React.ReactNode, run: () => void, cls = '') => (
    <button type="button" className={cls} title={text} aria-label={text} onMouseDown={(e) => e.preventDefault()} onClick={(e) => { e.stopPropagation(); run(); }}>
      {icon}{!compact && <span>{text}</span>}
    </button>
  );
  return (
    <div className="btools" style={style ?? { visibility: 'hidden', left: 0, top: 0 }} onMouseEnter={onEnter} onMouseLeave={onLeave} onClick={(e) => e.stopPropagation()} role="toolbar" aria-label="Block actions">
      <div ref={bar} className="btools-bar" style={ready ? undefined : { pointerEvents: 'none' }}>
        {btn(label, <Icon {...ic} size={13} fill={label === 'Pause' ? 'none' : 'currentColor'} />, () => toggleBlockTimer(b.taskId), 'go')}
        {label === 'Start' && <button type="button" className="go" title="Start a pomodoro" aria-label="Start a pomodoro" onMouseDown={(e) => e.preventDefault()} onClick={(e) => { e.stopPropagation(); startPomodoro(b.taskId); }}><TimerIcon {...ic} size={13} /></button>}
        {b.doneAt ? btn('Not done', <RotateCcw {...ic} size={13} />, () => untickBlock(b)) : btn('Done', <Check {...ic} size={13} />, () => tickBlock(b))}
        {btn('Remove', <X {...ic} size={13} />, () => removeBlock(b))}
        <span className="sep" />
        <button type="button" title="More" aria-label="More actions" onClick={(e) => { e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); onMore(r.right, r.bottom); }}>⋯</button>
      </div>
    </div>
  );
}

export function BlockCard({ blockId, x, y, onClose }: { blockId: string; x: number; y: number; onClose: () => void }) {
  const b = useStore((s) => s.get('blocks', blockId));
  const t = useStore((s) => (b ? s.get('tasks', b.taskId) : undefined));
  const entries = useStore((s) => s.all('entries'));
  const kids = useStore((s) => s.all('tasks')).filter((k) => k.parentId === t?.id);
  const ref = useRef<HTMLDivElement>(null);
  const close = useCallback(() => onClose(), [onClose]);
  useDismiss(ref, close);
  const [pos, setPos] = useState({ left: x, top: y });
  // Keep it on screen.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const w = el.offsetWidth, h = el.offsetHeight;
    setPos({ left: Math.max(8, Math.min(x, window.innerWidth - w - 8)), top: Math.max(8, Math.min(y, window.innerHeight - h - 8)) });
  }, [x, y]);
  const { label, Icon } = useTimerLabel(b?.taskId ?? '');
  if (!b || !t) return null;
  const today = ymd(now());
  const day = b.start.slice(0, 10);
  const space = spaceById(t.spaceId);
  const course = courseById(t.courseId);
  const sd = spanDay(t, day);
  const mine = entries.filter((e) => e.taskId === t.id);
  const inBlock = trackedIn(b, mine, localDTs(now()));
  const total = trackedMs(t.id, now(), entries);
  const kidsDone = kids.filter((k) => k.status === 'done').length;
  const act = (run: () => void) => () => { run(); onClose(); };
  const multiDay = isMultiDay(t) && onDoDay(t, day) && day !== t.doEnd && t.status === 'open';
  return (
    <div ref={ref} className="bcard" style={{ left: pos.left, top: pos.top }} role="dialog" aria-label={`${t.title} ${blockTime(b)}`} onClick={(e) => e.stopPropagation()}>
      <div className="bcard-h" style={sc(space?.color)}><i className="dot" /><b dir="auto">{t.title}</b>{b.doneAt && <span className="bcard-done"><Check {...ic} size={12} /> done</span>}</div>
      <div className="bcard-m">{[course?.name ?? space?.name, blockTime(b), sd ? `Day ${sd.n} of ${sd.of}` : '', isRepeating(t) ? 'repeats' : ''].filter(Boolean).join(' · ')}</div>
      <div className="bcard-m">
        {[inBlock > 60000 ? `${fmtDuration(inBlock)} tracked in this block` : total > 60000 ? `Tracked ${fmtDuration(total)}` : 'Nothing tracked yet', kids.length ? `${kidsDone}/${kids.length} subtasks` : ''].filter(Boolean).join(' · ')}
        {t.dueAt && <> · <span className="due">{dueLabel(t.dueAt, today)}</span></>}
      </div>
      <div className="bcard-acts">
        <button type="button" className="btn small primary" title={label === 'Start' ? 'A plain timer: it counts up' : undefined} onClick={act(() => toggleBlockTimer(t.id))}><Icon {...ic} size={13} fill={label === 'Pause' ? 'none' : 'currentColor'} /> {label}</button>
        {label === 'Start' && <button type="button" className="btn small icon-only" title="Start a pomodoro" aria-label="Start a pomodoro" onClick={act(() => startPomodoro(t.id))}><TimerIcon {...ic} size={14} /></button>}
        {b.doneAt
          ? <button type="button" className="btn small" onClick={act(() => untickBlock(b))}><RotateCcw {...ic} size={13} /> Not done</button>
          : <button type="button" className="btn small" onClick={act(() => tickBlock(b))}><Check {...ic} size={13} /> Done</button>}
      </div>
      <div className="bcard-list">
        {t.status === 'open' && (multiDay
          ? !doneOnDay(t, day) && <button type="button" onClick={act(() => completeWithUndo(t, { day, forDay: true }))}><Check {...ic} size={13} /> Done for {day === today ? 'today' : 'the day'}<small>ticks this day’s blocks</small></button>
          : <button type="button" onClick={act(() => completeWithUndo(t, { finish: !isRepeating(t) }))}><Check {...ic} size={13} /> {isRepeating(t) ? 'Done for today' : 'Finish task'}</button>)}
        {multiDay && <button type="button" onClick={act(() => completeWithUndo(t, { finish: true }))}><Check {...ic} size={13} /> Finish task</button>}
        <button type="button" onClick={act(() => removeBlock(b))}><X {...ic} size={13} /> Remove this block<kbd>⌫</kbd></button>
        <button type="button" onClick={act(() => blockToTomorrow(b))}><ArrowRight {...ic} size={13} /> Move to tomorrow, same time</button>
        <button type="button" onClick={act(() => duplicateBlock(b))}><Copy {...ic} size={13} /> Duplicate block<small>right after it</small></button>
        <button type="button" onClick={act(() => setUI({ openTask: t.id, editBlock: b.id }))}><Clock {...ic} size={13} /> Edit time…<small>day, start, end</small></button>
        <button type="button" onClick={act(() => setUI({ openTask: t.id }))}><ArrowUpRight {...ic} size={13} /> Open task</button>
      </div>
      <p className="bcard-keys">While hovering a block: <kbd>S</kbd> start · <kbd>P</kbd> pomodoro · <kbd>D</kbd> done · <kbd>⌫</kbd> remove</p>
    </div>
  );
}

/**
 * The timer ticks blocks off, with a question first: once the time tracked on a task inside one
 * of today's blocks reaches 80% of it (and the block is over, or the timer stopped), ask.
 */
export function BlockChecker() {
  const timer = useTimer();
  const asked = useRef(new Set<string>());
  useEffect(() => {
    let busy = false;
    const check = async () => {
      if (busy || asking() || document.querySelector('.scrim')) return;
      const at = now();
      const nowS = localDTs(at);
      const today = ymd(at);
      const t = getTimer();
      const entries = store.all('entries');
      for (const b of store.all('blocks')) {
        if (b.doneAt || asked.current.has(b.id) || b.start.slice(0, 10) !== today || b.start > nowS) continue;
        // Still inside the block with the timer going: wait for the block to end or the timer to stop.
        if (t.mode !== 'idle' && isRunning(t) && t.taskId === b.taskId && b.end > nowS.slice(0, 16)) continue;
        const len = new Date(b.end).getTime() - new Date(b.start).getTime();
        const tracked = trackedIn(b, entries.filter((e) => e.taskId === b.taskId && !e.blockId), nowS);
        if (len <= 0 || tracked < 0.8 * len) continue;
        asked.current.add(b.id);
        const task = store.get('tasks', b.taskId);
        if (!task || task.status === 'done') continue;
        busy = true;
        const ok = await askConfirm({
          title: `Tick off ${task.title}, ${blockTime(b)}?`,
          body: `You tracked ${fmtDuration(tracked)} of this ${fmtDuration(len)} block.`,
          ok: 'Tick it off', cancel: 'Not yet',
        });
        busy = false;
        const fresh = store.get('blocks', b.id);
        if (ok && fresh && !fresh.doneAt) tickBlock(fresh, { log: false });
        return; // one question at a time
      }
    };
    check();
    const id = setInterval(check, 30000);
    return () => clearInterval(id);
  }, [timer]);
  return null;
}

/**
 * Phones have no hover or right-click: holding a block for half a second opens its card.
 * Moving the finger (a scroll) cancels it, and the tap that ends a long press doesn't also
 * open the task. One instance serves a whole list: `bind` gives each item its handlers.
 */
export function useLongPress(onLong: (id: string, x: number, y: number) => void) {
  const press = useRef<{ id: string; x: number; y: number; timer: ReturnType<typeof setTimeout> } | null>(null);
  const cancel = () => { if (press.current) clearTimeout(press.current.timer); press.current = null; };
  useEffect(() => cancel, []);
  return {
    bind: (id: string) => ({
      onPointerDown: (e: React.PointerEvent) => {
        if (e.pointerType === 'mouse') return;
        cancel();
        const { clientX: x, clientY: y } = e;
        press.current = { id, x, y, timer: setTimeout(() => {
          press.current = null;
          // Lifting the finger can send a mouse press and click; they'd close the card at once.
          // Ignore those until just after the finger is up.
          const kinds = ['mousedown', 'mouseup', 'click'];
          const swallow = (ev: Event) => { ev.stopPropagation(); ev.preventDefault(); };
          const done = () => kinds.forEach((t) => window.removeEventListener(t, swallow, true));
          kinds.forEach((t) => window.addEventListener(t, swallow, true));
          window.addEventListener('pointerup', () => setTimeout(done, 350), { once: true, capture: true });
          setTimeout(done, 4000);
          navigator.vibrate?.(8);
          onLong(id, x, y);
        }, 500) };
      },
      onPointerMove: (e: React.PointerEvent) => {
        const p = press.current;
        if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 10) cancel();
      },
      onPointerUp: cancel,
      onPointerCancel: cancel,
      // Android also fires a context menu on a long press: keep the browser's away.
      onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    }),
  };
}
