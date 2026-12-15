// How long the running timer has run, ticking each second: "▶ 9m" on the running task's list row
// and on its calendar block.
import { getTimer, useNow } from '../data/app';
import { elapsedMs } from '../data/timer';
import { fmtDuration } from '../lib/dates';

export function runText(at: Date) { return `▶ ${fmtDuration(elapsedMs(getTimer(), at))}`; }

export function RunTag({ className = 'run-tag num' }: { className?: string }) {
  const at = useNow(1000);
  return <span className={className}>{runText(at)}</span>;
}
