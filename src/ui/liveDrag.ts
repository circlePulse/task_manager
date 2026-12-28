// Dragging tasks, blocks and events with a mouse or trackpad. The browser's own drag tells the page
// where the pointer is only now and then, and in Safari's engine (the Mac app) late, so the preview
// trailed it. Here the browser's drag stops at its start and the pointer is followed directly
// (ui/pointerDrag.ts), sending the same events (dragover, drop…) at every move. What can be dragged
// and what takes a drop is written as for any drag. Touch keeps the browser's own.
import { drag, endDrag } from './drag';
import { followPointer } from './pointerDrag';

const KINDS = ['text/task-id', 'text/block-id', 'text/event-id'];

/** What tells the page the pointer is passing over things: held back, as in any drag, so nothing opens on the way. */
const HOVER = ['mouseover', 'mouseout', 'pointerover', 'pointerout'];
const hold = (e: Event) => e.stopPropagation();

/** A still picture of an element, as it looks now, wherever it's put. The pointer goes through it. */
function pictureOf(el: HTMLElement): HTMLElement {
  const copy = el.cloneNode(true) as HTMLElement;
  const from = [el, ...el.querySelectorAll<HTMLElement>('*')], to = [copy, ...copy.querySelectorAll<HTMLElement>('*')];
  from.forEach((a, i) => {
    const look = getComputedStyle(a), b = to[i];
    for (const at of [...b.attributes]) if (/^(id|class|title|role|tabindex|draggable|data-.*|aria-.*)$/.test(at.name)) b.removeAttribute(at.name);
    for (let k = 0; k < look.length; k++) b.style.setProperty(look[k], look.getPropertyValue(look[k]));
    b.style.transition = b.style.animation = b.style.pointerEvents = 'none';
  });
  return copy;
}

/** The picture that goes with the pointer, held where the item was picked up. */
function carry(source: HTMLElement, x: number, y: number): HTMLElement | null {
  if (drag.picture === null) return null;
  const el = drag.picture ?? source, r = source.getBoundingClientRect();
  const pic = pictureOf(el);
  const [left, top] = drag.picture ? [x + 10, y + 6] : [r.left, r.top];
  pic.setAttribute('aria-hidden', 'true');
  Object.assign(pic.style, {
    position: 'fixed', left: `${left}px`, top: `${top}px`, right: 'auto', bottom: 'auto', margin: '0', zIndex: '9999',
    width: `${el.offsetWidth}px`, height: `${el.offsetHeight}px`, boxSizing: 'border-box',
    opacity: '.7', willChange: 'transform',
  });
  document.body.append(pic);
  return pic;
}

export function installLiveDrag() {
  let down: PointerEvent | undefined, last: PointerEvent | undefined;
  addEventListener('pointerdown', (e) => { down = last = e; }, true);
  addEventListener('pointermove', (e) => { last = e; }, { capture: true, passive: true });
  // (after the item's own dragstart, which says what is being dragged)
  addEventListener('dragstart', (e) => {
    const source = e.target as HTMLElement, given = e.dataTransfer;
    if (!e.isTrusted || e.defaultPrevented || !given || down?.pointerType !== 'mouse' || !given.types.some((t) => KINDS.includes(t))) return;
    e.preventDefault();
    const data = new DataTransfer();
    for (const t of given.types) data.setData(t, given.getData(t));
    const pic = carry(source, down.clientX, down.clientY);

    let over: Element | null = null, takes = false, x = down.clientX, y = down.clientY, alt = false;
    const send = (type: string, to: Element | null, from: Element | null = null) => !!to
      && !to.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, composed: true, dataTransfer: data, relatedTarget: from, clientX: x, clientY: y, altKey: alt }));
    const move = (nx: number, ny: number, nalt: boolean) => {
      x = nx; y = ny; alt = nalt;
      if (pic) pic.style.transform = `translate(${x - down!.clientX}px, ${y - down!.clientY}px)`;
      const now = document.elementFromPoint(x, y);
      if (now !== over) {
        const was = over;
        over = now;
        send('dragenter', now, was);
        send('dragleave', was, now);
      }
      takes = send('dragover', now);
    };
    for (const t of HOVER) addEventListener(t, hold, true);
    const end = (drop: boolean) => {
      for (const t of HOVER) removeEventListener(t, hold, true);
      pic?.remove();
      // A move since the last one (the calendar changed under a pointer at rest) is caught up with here.
      if (drop) move(x, y, alt);
      if (drop && takes) send('drop', over); else send('dragleave', over);
      send('dragend', source.isConnected ? source : document.body);
      endDrag();
    };
    followPointer(down, {
      el: source, cursor: 'grabbing', from: last,
      over: () => over,
      onMove: move, onEnd: () => end(true), onCancel: () => end(false),
    });
  });
}
