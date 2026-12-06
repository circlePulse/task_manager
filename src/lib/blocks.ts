// Time blocks as sessions: each can be ticked off on its own. A task's last block on a day
// ticked means that day is done; finishing a day or a task early ticks the blocks already
// under way and drops the ones still to come.

interface Span { start: string; end?: string }
interface Block { id: string; taskId: string; start: string; end: string; doneAt?: string }

const ms = (s: string) => new Date(s).getTime();

/** How much of [a0, a1) overlaps [b0, b1), in ms. */
export const overlap = (a0: number, a1: number, b0: number, b1: number) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));

/** Time tracked inside a block's window by these entries (a running one counts up to `now`). */
export function trackedIn(b: { start: string; end: string }, entries: Span[], now: string): number {
  const b0 = ms(b.start), b1 = ms(b.end), n = ms(now);
  return entries.reduce((sum, e) => sum + overlap(ms(e.start), e.end ? ms(e.end) : n, b0, b1), 0);
}

/** The parts of [from, to) no entry covers, as [start, end) ms pairs. */
export function gaps(from: number, to: number, entries: Span[], now: string): [number, number][] {
  const n = ms(now);
  const cover = entries.map((e) => [ms(e.start), e.end ? ms(e.end) : n] as [number, number])
    .filter(([a, b]) => b > from && a < to).sort((x, y) => x[0] - y[0]);
  const out: [number, number][] = [];
  let at = from;
  for (const [a, b] of cover) {
    if (a > at) out.push([at, Math.min(a, to)]);
    at = Math.max(at, b);
    if (at >= to) break;
  }
  if (at < to) out.push([at, to]);
  return out.filter(([a, b]) => b - a >= 60000);
}

/** A task's blocks on one day. */
export const blocksOn = <B extends Block>(blocks: B[], taskId: string, day: string) => blocks.filter((b) => b.taskId === taskId && b.start.slice(0, 10) === day);

/** Every block of the task on that day ticked (and there is at least one). */
export const dayBlocksDone = (blocks: Block[], taskId: string, day: string) => {
  const mine = blocksOn(blocks, taskId, day);
  return mine.length > 0 && mine.every((b) => b.doneAt);
};

/**
 * Finishing early: blocks already under way (started by `now`) and not ticked get ticked;
 * blocks still to come are dropped. For a day, only that day's blocks; for the whole task,
 * every block from now on.
 */
export function settlePlan(blocks: Block[], taskId: string, scope: { day: string } | 'task', now: string): { tick: string[]; remove: string[] } {
  const mine = blocks.filter((b) => b.taskId === taskId && (scope === 'task' || b.start.slice(0, 10) === scope.day));
  return {
    // Every block that has started (from any day, for the whole task) is ticked.
    tick: mine.filter((b) => !b.doneAt && b.start <= now).map((b) => b.id),
    remove: mine.filter((b) => !b.doneAt && b.start > now).map((b) => b.id),
  };
}
