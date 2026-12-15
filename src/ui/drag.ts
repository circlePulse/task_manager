// What is being dragged right now. Browsers hide dataTransfer contents until the drop,
// so drop previews (calendar ghost block, list insertion line) read this instead.
export const drag: { taskId?: string; blockId?: string; minutes?: number; grabOffset?: number; eventId?: string; orig?: string; from?: string; key?: string } = {};

export function startDrag(d: typeof drag) {
  Object.assign(drag, { taskId: undefined, blockId: undefined, minutes: undefined, grabOffset: 0, eventId: undefined, orig: undefined, from: undefined, key: undefined }, d);
}
export function endDrag() {
  startDrag({});
}
