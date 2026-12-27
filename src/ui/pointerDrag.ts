// A press followed until it's let go: the calendar's own drags (an edge, a new range, a draft).
// The same for all of them: a small slip of the hand is still a click; the pointer keeps its look
// and selects no text on the way; near the top or bottom of the calendar it scrolls; Esc puts
// things back.

/** How far the pointer must go before a press is a drag. */
const SLIP = 3;
/** This near the calendar's top or bottom, a drag scrolls it. */
const SCROLL_ZONE = 28;

interface Follow {
  /** Something inside the calendar: the area that scrolls is found from it. */
  el: HTMLElement;
  cursor: 'ns-resize' | 'grabbing';
  slip?: number;
  /** The pointer moved, or the calendar scrolled under it. */
  onMove: (x: number, y: number) => void;
  /** Let go. `moved` is false for a click. */
  onEnd: (moved: boolean) => void;
  /** Esc, or the press was taken away (a scroll on a touch screen, another window). */
  onCancel: () => void;
}

let following = false;
/** Whether a drag of this kind is under way. */
export const isFollowing = () => following;

function scrollerOf(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) if (/(auto|scroll)/.test(getComputedStyle(p).overflowY)) return p;
  return null;
}

export function followPointer(down: { pointerId: number; clientX: number; clientY: number }, f: Follow) {
  const scroller = scrollerOf(f.el);
  const slip = f.slip ?? SLIP;
  let x = down.clientX, y = down.clientY, moved = false, over = false, raf = 0;

  // The hours on show: the scrolling area, less the header that stays at its top.
  const edges = () => {
    const r = scroller!.getBoundingClientRect();
    const head = scroller!.querySelector<HTMLElement>('.day-head, .week-head')?.offsetHeight ?? 0;
    return { top: r.top + head, bottom: r.bottom };
  };
  const tick = () => {
    raf = 0;
    if (!scroller || !moved || over) return;
    const { top, bottom } = edges();
    const past = y > bottom - SCROLL_ZONE ? y - (bottom - SCROLL_ZONE) : y < top + SCROLL_ZONE ? y - (top + SCROLL_ZONE) : 0;
    if (!past) return;
    const before = scroller.scrollTop;
    scroller.scrollTop += Math.sign(past) * Math.min(14, 1 + Math.abs(past) / 4);
    if (scroller.scrollTop !== before) raf = requestAnimationFrame(tick); // (its scroll event moves the drag along)
  };

  const move = (e: PointerEvent) => {
    if (e.pointerId !== down.pointerId) return;
    // Let go where the page couldn't see it.
    if (e.pointerType === 'mouse' && e.buttons === 0) { release(); end(); return; }
    x = e.clientX; y = e.clientY;
    if (!moved) {
      if (Math.hypot(x - down.clientX, y - down.clientY) < slip) return;
      moved = true;
      following = true;
      document.body.classList.add('cal-drag', f.cursor);
    }
    f.onMove(x, y);
    if (!raf) raf = requestAnimationFrame(tick);
  };
  const scrolled = () => { if (moved && !over) f.onMove(x, y); };
  const finish = () => {
    if (over) return false;
    over = true;
    following = false;
    cancelAnimationFrame(raf);
    document.body.classList.remove('cal-drag', f.cursor);
    removeEventListener('pointermove', move);
    removeEventListener('keydown', key, true);
    removeEventListener('blur', cancel);
    scroller?.removeEventListener('scroll', scrolled);
    return true;
  };
  // The click a browser sends after a drag isn't a click on what's under it.
  const swallow = (e: MouseEvent) => { e.stopPropagation(); e.preventDefault(); };
  const up = (e: PointerEvent) => {
    if (e.pointerId !== down.pointerId) return;
    release();
    if (moved) {
      addEventListener('click', swallow, true);
      setTimeout(() => removeEventListener('click', swallow, true), 0);
    }
    end();
  };
  const release = () => { removeEventListener('pointerup', up); removeEventListener('pointercancel', cancel); };
  const end = () => { if (finish()) f.onEnd(moved); };
  const cancel = () => { if (finish()) f.onCancel(); };
  const key = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !moved) return;
    e.preventDefault(); e.stopPropagation();
    cancel();
  };
  addEventListener('pointermove', move);
  addEventListener('pointerup', up);
  addEventListener('pointercancel', cancel);
  addEventListener('keydown', key, true);
  addEventListener('blur', cancel);
  scroller?.addEventListener('scroll', scrolled);
}
