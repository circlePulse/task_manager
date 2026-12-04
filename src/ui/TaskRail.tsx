import { now, useNow, useTasks } from '../data/app';
import { groupTasks, type RailItem } from '../lib/group';
import { ymd } from '../lib/dates';
import { SpaceFilter } from './common';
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

export function TaskGroups() {
  useNow(60000);
  const tasks = useTasks();
  const { filter } = useUI();
  const today = ymd(now());
  const g = groupTasks(tasks, today, filter);
  const left = g.today.filter((i) => i.task.status === 'open').length;
  const nothing = !g.today.length && !g.needsDay.length && !g.later.length && !g.inbox.length;
  if (nothing) {
    return <p className="empty" style={{ padding: '16px 4px' }}>No tasks yet. Type one above and press Enter. Only the title is needed; add <b>due fri</b> or <b>do sun</b> to give it dates.</p>;
  }
  return (
    <>
      <Group title="Today" note={`${left} left`} items={g.today} today={today} empty="Nothing planned for today." />
      <Group title="Needs a day" note="soonest due first" items={g.needsDay} today={today} />
      <Group title="Later" note="by do day" items={g.later} today={today} showDoDay />
      <Group title="Inbox" note="no dates" items={g.inbox} today={today} />
    </>
  );
}

export function TaskRail() {
  return (
    <aside className="rail" aria-label="Tasks">
      <SpaceFilter />
      <QuickAdd />
      <TaskGroups />
    </aside>
  );
}
