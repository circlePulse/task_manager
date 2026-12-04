// Development only: load the sample week from the handoff so screens match the mockups.
// Open /?seed=sample&now=2027-01-15T15:10 in `npm run dev`. Never imported in production.
import sample from './sample-data.json';
import type { Store } from '../data/store';
import { SINGLETON, type Kind } from '../data/types';

type Sketch = { notes?: string[]; links?: { title: string; source: string }[]; checklist?: { done: boolean; text: string }[]; files?: { name: string; size: string }[] };

const text = (t: string) => ({ type: 'text', text: t });
const para = (t: string) => ({ type: 'paragraph', content: [text(t)] });
const h = (t: string) => ({ type: 'heading', attrs: { level: 2 }, content: [text(t)] });

/** The sample's plain sketch of a task page, as editor JSON. */
function sketchToDoc(s: Sketch) {
  const content: unknown[] = [];
  if (s.notes?.length) content.push(h('Notes'), ...s.notes.map(para));
  if (s.links?.length) {
    content.push(h('Links'));
    for (const l of s.links) content.push({ type: 'linkCard', attrs: { href: '', title: l.title, source: l.source } });
  }
  if (s.checklist?.length) {
    content.push(h('Checklist'), {
      type: 'taskList',
      content: s.checklist.map((c) => ({ type: 'taskItem', attrs: { checked: c.done }, content: [para(c.text)] })),
    });
  }
  if (s.files?.length) {
    content.push(h('Files'));
    for (const f of s.files) content.push({ type: 'fileCard', attrs: { name: f.name, size: f.size, attachmentId: '' } });
  }
  content.push(para('هذا مثال لملاحظة بالعربية: ابدأ بقراءة الدرس ثم حل التمارين.'));
  content.push(para('The Arabic line above should read right to left without disturbing this English line.'));
  return { type: 'doc', content };
}

export function seedSample(store: Store) {
  if (store.all('spaces').length || store.all('tasks').length) return;
  const put = (kind: Kind, rows: { id: string }[]) => rows.forEach((r) => store.write(kind, r.id, r as never));
  put('spaces', sample.spaces);
  put('courses', sample.courses);
  put('events', sample.events);
  put('tasks', sample.tasks.map((t) => ('doc' in t && t.doc ? { ...t, doc: sketchToDoc(t.doc as Sketch) } : t)));
  put('blocks', sample.timeBlocks);
  const work = sample.settings.pomodoro.work * 60000;
  put('entries', sample.timeEntries.map((e) => ({
    ...e,
    completesPomodoro: e.end ? new Date(e.end).getTime() - new Date(e.start).getTime() >= work : undefined,
  })));
  store.write('focus', SINGLETON, { ranges: sample.focusTemplate.ranges } as never);
  store.write('settings', SINGLETON, { ...sample.settings, setupDone: true } as never);
  const running = sample.timeEntries.find((e) => !('end' in e));
  if (running) {
    store.write('timer', SINGLETON, {
      mode: 'pomodoro', taskId: running.taskId, phase: 'work', round: 3,
      phaseStartedAt: new Date(running.start).toISOString(), elapsedBeforeMs: 0, entryId: running.id,
    });
  }
}
