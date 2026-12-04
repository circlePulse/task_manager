import { useDialogFocus } from './common';
import { addDays, fmtDuration, minutesOf, ymd } from '../lib/dates';
import { now, trackedMs, updateTask, useStore } from '../data/app';
import { isMultiDay, lastDoDay } from '../lib/span';
import type { Task } from '../data/types';
import { setUI, toast, useUI } from './state';
import { X, ic } from './icons';

/** End-of-day review: planned vs tracked, and one-tap moves for unfinished tasks (spec §5.4). */
export function Review() {
  const { review } = useUI();
  return review ? <ReviewBody /> : null;
}

function ReviewBody() {
  const dialog = useDialogFocus<HTMLDivElement>();
  const { review } = useUI();
  const tasks = useStore((s) => s.all('tasks'));
  const blocks = useStore((s) => s.all('blocks'));
  const entries = useStore((s) => s.all('entries'));
  if (!review) return null;
  const at = now();
  const today = ymd(at);
  const rows = tasks
    .map((t) => {
      const planned = blocks.filter((b) => b.taskId === t.id && b.start.startsWith(today)).reduce((a, b) => a + (minutesOf(b.end) - minutesOf(b.start)) * 60000, 0);
      const tracked = trackedMs(t.id, at, entries, today);
      return { t, planned, tracked };
    })
    .filter((r) => r.planned || r.tracked || (r.t.status === 'open' && r.t.doDate && r.t.doDate <= today));
  const max = Math.max(1, ...rows.map((r) => Math.max(r.planned, r.tracked)));
  // A multi-day task counts once its last day is today or past.
  const unfinished = tasks.filter((t) => t.status === 'open' && t.doDate && lastDoDay(t)! <= today);
  const tomorrow = addDays(today, 1);
  // Moving a multi-day task to tomorrow gives it one more day rather than restarting it.
  const toTomorrow = (t: Task) => (isMultiDay(t) ? { doEnd: tomorrow } : { doDate: tomorrow });
  const close = () => setUI({ review: false });
  const move = (id: string, patch: Parameters<typeof updateTask>[1], msg: string) => { updateTask(id, patch); toast(msg); };
  return (
    <div className="scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div ref={dialog} className="modal" role="dialog" aria-modal="true" aria-label="End-of-day review" style={{ gridTemplateColumns: '1fr', width: 'min(640px, 100%)' }}>
        <div className="content">
          <div className="row" style={{ justifyContent: 'space-between' }}><h2>End of day</h2><button className="btn ghost" onClick={close}><X {...ic} /> Close</button></div>
          <p className="lead">Planned (light) vs tracked (solid) for today.</p>
          {unfinished.length > 1 && (
            <div className="subcard row" style={{ justifyContent: 'space-between' }}>
              <span>{unfinished.length} tasks left for today</span>
              <button className="btn primary small" onClick={() => {
                const was = unfinished.map((t) => [t.id, { doDate: t.doDate, doEnd: t.doEnd }] as const);
                unfinished.forEach((t) => updateTask(t.id, toTomorrow(t)));
                toast(`Moved ${was.length} tasks to tomorrow`, () => was.forEach(([id, p]) => updateTask(id, p)));
              }}>Move all to tomorrow</button>
            </div>
          )}
          {!rows.length && <p className="empty">Nothing planned or tracked today.</p>}
          {rows.map(({ t, planned, tracked }) => (
            <div key={t.id} className="review-row">
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <b dir="auto" style={t.status === 'done' ? { textDecoration: 'line-through', color: 'var(--muted)' } : undefined}>{t.title}</b>
                <span className="muted num">{fmtDuration(planned)} planned · {fmtDuration(tracked)} tracked</span>
              </div>
              <div className="bars">
                <div className="bar plan"><i style={{ width: `${(planned / max) * 100}%` }} /></div>
                <div className="bar track"><i style={{ width: `${(tracked / max) * 100}%` }} /></div>
              </div>
              {t.status === 'open' && (
                <div className="row">
                  {lastDoDay(t)! <= today && <button className="btn small" onClick={() => move(t.id, toTomorrow(t), isMultiDay(t) ? 'One more day: through tomorrow' : 'Moved to tomorrow')}>{isMultiDay(t) ? 'Add tomorrow' : 'Move to tomorrow'}</button>}
                  <label className="btn small" style={{ position: 'relative' }}>Pick a day
                    <input type="date" style={{ position: 'absolute', inset: 0, opacity: 0 }} onChange={(e) => e.target.value && move(t.id, { doDate: e.target.value }, 'Moved')} />
                  </label>
                  <button className="btn small" onClick={() => move(t.id, { doDate: undefined }, t.dueAt ? 'Back to Needs a day' : 'Back to Inbox')}>Back to {t.dueAt ? 'Needs a day' : 'Inbox'}</button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
