// What is being dragged right now. Browsers hide dataTransfer contents until the drop,
// so drop previews (calendar ghost block, list insertion line) read this instead.
export const drag: { taskId?: string; blockId?: string; minutes?: number; grabOffset?: number; eventId?: string; orig?: string; from?: string; key?: string;
  /** What goes with the pointer instead of the item's own picture; null for nothing. */
  picture?: HTMLElement | null } = {};

export function startDrag(d: typeof drag) {
  Object.assign(drag, { taskId: undefined, blockId: undefined, minutes: undefined, grabOffset: 0, eventId: undefined, orig: undefined, from: undefined, key: undefined, picture: undefined }, d);
}
export function endDrag() {
  startDrag({});
}
