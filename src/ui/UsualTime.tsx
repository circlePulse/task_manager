import { setUsual } from '../data/usual';
import { useSettings } from '../data/app';
import type { Task } from '../data/types';
import { fmtRange, fromMinutes, toMinutes } from '../lib/dates';
import { TimeField } from './Pickers';
import { toast } from './state';

/** A repeating task's usual time and length, set from the week grid or its task page. */
export function UsualTimeRow({ task }: { task: Task }) {
  const { defaultBlockMinutes } = useSettings();
  const len = task.estimate || defaultBlockMinutes;
  const set = (at: string | undefined, l = len) => {
    const undo = setUsual(task.id, at, l);
    toast(at ? `${task.title}: ${fmtRange(at, fromMinutes(Math.min(toMinutes(at) + l, 1439)))} on each of its days` : `${task.title}: no usual time`, undo);
  };
  return (
    <div className="row usual-row">
      <span>Usual time</span>
      <TimeField value={task.usualAt ?? ''} ariaLabel="Usual time" placeholder="None" onChange={(v) => v && set(v)} />
      {task.usualAt && <>
        <span>for</span>
        <input className="input" type="number" min={5} max={720} step={5} style={{ width: 64 }} value={len} aria-label="Minutes"
          onChange={(e) => { const n = parseInt(e.target.value, 10); if (n >= 5 && n <= 720) set(task.usualAt, n); }} />
        <span>min</span>
        <button type="button" className="linkbtn" onClick={() => set(undefined)}>None</button>
      </>}
    </div>
  );
}

