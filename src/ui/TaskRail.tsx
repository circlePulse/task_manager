import { useEffect, useRef, useState } from 'react';
import { now, placeTask, store, useNow, useTasks } from '../data/app';
import { groupTasks, type RailItem } from '../lib/group';
import { ymd } from '../lib/dates';
import { SpaceFilter } from './common';
import { drag } from './drag';
import { QuickAdd } from './QuickAdd';
import { TaskCard } from './TaskCard';
import { useUI } from './state';

function Group({ title, note, items, today, showDoDay, empty }: { title: string; note?: string; items: RailItem[]; today: string; showDoDay?: boolean; empty?: string }) {
  if (!items.length && !empty) return null;
  return (
    <section aria-label={title}>
      <div className="group-h"><h2>{title}</h2>{note && <small>{note}</small>}</div>
      {items.length ? items.map((i) => <TaskCard key={i.task.id} task={i.task} today={today} rolledFrom={i.rolledFrom} showDoDay={showDoDay} />) : <div className="empty">{empty}</div>}
    </section>
  );
}

/** Today, with drag to reorder. Dropping a task from another list here plans it for today. */
function TodayGroup({ items, today }: { items: RailItem[]; today: string }) {
  const [drop, setDrop] = useState<number | null>(null);
  const refs = useRef<(HTMLDivElement | null)[]>([]);
  const open = items.filter((i) => i.task.status === 'open');
  const done = items.filter((i) => i.task.status === 'done');
  useEffect(() => {
    const clear = () => setDrop(null);
    window.addEventListener('dragend', clear);
    return () => window.removeEventListener('dragend', clear);
  }, []);

  const indexAt = (clientY: number) => {
    for (let i = 0; i < open.length; i++) {
      const r = refs.current[i]?.getBoundingClientRect();
      if (r && clientY < r.top + r.height / 2) return i;
    }
    return open.length;
  };
  const onOver = (e: React.DragEvent) => {
    if (!drag.taskId || !e.dataTransfer.types.includes('text/task-id')) return;
    e.preventDefault();
    const i = indexAt(e.clientY);
    if (i !== drop) setDrop(i);
  };
  const onDrop = (e: React.DragEvent) => {
    const id = drag.taskId;
    if (!id) return;
    e.preventDefault();
    let i = indexAt(e.clientY);
    setDrop(null);
    const from = open.findIndex((x) => x.task.id === id);
    if (from >= 0 && from < i) i--;
    const rest = open.filter((x) => x.task.id !== id).map((x) => x.task);
    const t = store.get('tasks', id);
    const patch = t && (!t.doDate || t.doDate > today) ? { doDate: today } : {};
    placeTask(id, rest[i - 1], rest[i], patch);
  };

  return (
    <section aria-label="Today" onDragOver={onOver} onDrop={onDrop} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrop(null); }}>
      <div className="group-h"><h2>Today</h2><small>{open.length} left</small></div>
      {open.map((i, k) => (
        <div key={i.task.id} ref={(el) => { refs.current[k] = el; }} className="reorder">
          {drop === k && <div className="drop-line" aria-hidden />}
          <TaskCard task={i.task} today={today} rolledFrom={i.rolledFrom} />
        </div>
      ))}
      {drop === open.length && <div className="drop-line" aria-hidden />}
      {!items.length && <div className="empty">Nothing planned for today. Drag a task here to plan it.</div>}
      {done.map((i) => <TaskCard key={i.task.id} task={i.task} today={today} />)}
    </section>
  );
}

export function TaskGroups() {
  useNow(60000);
  const tasks = useTasks();
  const { filter } = useUI();
  const today = ymd(now());
  const g = groupTasks(tasks, today, filter);
  const nothing = !g.today.length && !g.needsDay.length && !g.later.length && !g.inbox.length;
  if (nothing) {
    return <p className="empty" style={{ padding: '16px 4px' }}>No tasks yet. Type one above and press Enter. Only the title is needed; add <b>due fri</b> or <b>do sun</b> to give it dates.</p>;
  }
  return (
    <>
      <TodayGroup items={g.today} today={today} />
      <Group title="Needs a day" note="soonest due first" items={g.needsDay} today={today} />
      <Group title="Later" note="by do day" items={g.later} today={today} showDoDay />
      <Group title="Inbox" note="no dates yet" items={g.inbox} today={today} />
    </>
  );
}

export function TaskRail() {
  return (
    <aside className="rail" aria-label="Tasks">
      <div className="rail-head">
        <h2>Tasks</h2>
        <SpaceFilter />
        <QuickAdd />
      </div>
      <div className="rail-body"><TaskGroups /></div>
    </aside>
  );
}
