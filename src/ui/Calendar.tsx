import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { getSettings, newId, now, store, updateTask, useFocus, useNow, useSettings, useStore, useTimer } from '../data/app';
import type { CalEvent, TimeBlock } from '../data/types';
import { expandEvents, type Occurrence } from '../lib/recur';
import { fmtRange, fmtTime, fromMinutes, localDT, minutesOf, toMinutes, weekday, ymd } from '../lib/dates';
import { normalize } from '../lib/focus';
import { sc } from './common';
import { setUI, useUI } from './state';

export interface Frame {
  startMin: number;
  endMin: number;
  hourH: number;
}
export const y = (f: Frame, min: number) => ((min - f.startMin) / 60) * f.hourH;

export function useFrame(hourH: number): Frame {
  const s = useSettings();
  const a = toMinutes(s.dayStart);
  const b = Math.max(a + 60, toMinutes(s.dayEnd));
  return { startMin: a, endMin: b, hourH };
}

export function HourLabels({ frame }: { frame: Frame }) {
  const hours: number[] = [];
  for (let m = Math.ceil(frame.startMin / 60) * 60; m <= frame.endMin; m += 60) hours.push(m);
  return (
    <div className="hours" style={{ height: y(frame, frame.endMin) }} aria-hidden>
      {hours.map((m) => <div key={m} style={{ top: y(frame, m) }}>{fmtTime(fromMinutes(m % 1440))}</div>)}
    </div>
  );
}

interface Placed<T> { item: T; s: number; e: number; lane: number; lanes: number }

/** Side-by-side lanes for overlapping items. */
function layout<T>(items: { item: T; s: number; e: number }[]): Placed<T>[] {
  const sorted = [...items].sort((a, b) => a.s - b.s || b.e - a.e);
  const out: Placed<T>[] = [];
  let cluster: Placed<T>[] = [];
  let laneEnds: number[] = [];
  let clusterEnd = -1;
  const close = () => { const n = laneEnds.length; cluster.forEach((p) => (p.lanes = n)); cluster = []; laneEnds = []; };
  for (const it of sorted) {
    if (it.s >= clusterEnd) { close(); clusterEnd = -1; }
    let lane = laneEnds.findIndex((end) => end <= it.s);
    if (lane < 0) { lane = laneEnds.length; laneEnds.push(it.e); } else laneEnds[lane] = it.e;
    const p = { ...it, lane, lanes: 1 };
    cluster.push(p);
    out.push(p);
    clusterEnd = Math.max(clusterEnd, it.e);
  }
  close();
  return out;
}

export function useDayData(from: string, to: string) {
  const events = useStore((s) => s.all('events'));
  const blocks = useStore((s) => s.all('blocks'));
  const tasks = useStore((s) => s.all('tasks'));
  const entries = useStore((s) => s.all('entries'));
  const occ = useMemo(() => expandEvents(events, from, to), [events, from, to]);
  const taskMap = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);
  return { occ, blocks, taskMap, entries };
}

type Item = { kind: 'event'; occ: Occurrence } | { kind: 'block'; block: TimeBlock };

const SNAP = 15;

export function DayColumn({ date, frame, compact, data }: { date: string; frame: Frame; compact?: boolean; data: ReturnType<typeof useDayData> }) {
  const { filter } = useUI();
  const focus = useFocus();
  const timer = useTimer();
  const at = useNow(30000);
  const ref = useRef<HTMLDivElement>(null);
  const [dropping, setDropping] = useState(false);
  const [drag, setDrag] = useState<{ id: string; s: number; e: number } | null>(null);

  const spaceOf = (spaceId?: string) => (spaceId ? store.get('spaces', spaceId) : undefined);
  const items: { item: Item; s: number; e: number }[] = [];
  for (const o of data.occ) if (o.date === date) items.push({ item: { kind: 'event', occ: o }, s: minutesOf(o.start), e: Math.max(minutesOf(o.end), minutesOf(o.start) + 15) });
  for (const b of data.blocks) {
    if (b.start.slice(0, 10) !== date) continue;
    const t = data.taskMap.get(b.taskId);
    if (!t) continue;
    const s = drag?.id === b.id ? drag.s : minutesOf(b.start);
    const e = drag?.id === b.id ? drag.e : Math.max(minutesOf(b.end), s + 10);
    items.push({ item: { kind: 'block', block: b }, s, e });
  }
  const placed = layout(items);

  const minAt = (clientY: number) => {
    const r = ref.current!.getBoundingClientRect();
    const m = frame.startMin + ((clientY - r.top) / frame.hourH) * 60;
    return Math.max(frame.startMin, Math.min(frame.endMin - SNAP, Math.round(m / SNAP) * SNAP));
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDropping(false);
    const taskId = e.dataTransfer.getData('text/task-id');
    const blockId = e.dataTransfer.getData('text/block-id');
    const grab = Number(e.dataTransfer.getData('text/grab-offset') || 0);
    const m = minAt(e.clientY - grab);
    if (taskId) {
      const len = getSettings().defaultBlockMinutes;
      store.write('blocks', newId(), { taskId, start: `${date}T${fromMinutes(m)}`, end: `${date}T${fromMinutes(Math.min(m + len, 1439))}` });
      const t = store.get('tasks', taskId);
      if (t && t.doDate !== date) updateTask(taskId, { doDate: date });
    } else if (blockId) {
      const b = store.get('blocks', blockId);
      if (!b) return;
      const len = (new Date(b.end).getTime() - new Date(b.start).getTime()) / 60000;
      store.write('blocks', blockId, { start: `${date}T${fromMinutes(m)}`, end: `${date}T${fromMinutes(Math.min(m + len, 1439))}` });
    }
  };

  const startResize = (ev: React.PointerEvent, b: TimeBlock) => {
    ev.stopPropagation();
    ev.preventDefault();
    const s = minutesOf(b.start);
    const move = (e: PointerEvent) => setDrag({ id: b.id, s, e: Math.max(s + SNAP, minAt(e.clientY)) });
    const up = (e: PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      const end = Math.max(s + SNAP, minAt(e.clientY));
      store.write('blocks', b.id, { end: `${date}T${fromMinutes(Math.min(end, 1439))}` });
      setDrag(null);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const todayStr = ymd(at);
  const nowMin = at.getHours() * 60 + at.getMinutes();
  const focusRanges = normalize(focus[weekday(date) as 0] ?? []);
  const dayEntries = data.entries.filter((e) => e.start.slice(0, 10) === date);

  const posStyle = (s: number, e: number): CSSProperties => {
    const top = y(frame, Math.max(s, frame.startMin));
    const bottom = y(frame, Math.min(e, frame.endMin));
    return { top, height: Math.max(compact ? 16 : 20, bottom - top - 2) };
  };

  return (
    <div
      ref={ref}
      className={`col${dropping ? ' dropping' : ''}`}
      style={{ height: y(frame, frame.endMin) }}
      onDragOver={(e) => { if (e.dataTransfer.types.includes('text/task-id') || e.dataTransfer.types.includes('text/block-id')) { e.preventDefault(); setDropping(true); } }}
      onDragLeave={() => setDropping(false)}
      onDrop={onDrop}
      aria-label={`Calendar for ${date}`}
    >
      {Array.from({ length: Math.floor((frame.endMin - frame.startMin) / 60) + 1 }, (_, i) => (
        <div key={i} className="gridline" style={{ top: y(frame, Math.ceil(frame.startMin / 60) * 60 + i * 60) }} />
      ))}
      {focusRanges.map((r) => {
        const s = Math.max(toMinutes(r.start), frame.startMin), e = Math.min(toMinutes(r.end), frame.endMin);
        if (e <= s) return null;
        return (
          <div key={r.start} className="focus-band" style={{ top: y(frame, s), height: y(frame, e) - y(frame, s) }} aria-hidden>
            {!compact && <span>Focus</span>}
          </div>
        );
      })}
      {placed.map(({ item, s, e, lane, lanes }) => {
        if (e <= frame.startMin || s >= frame.endMin) return null;
        const inset = compact ? 2 : 14;
        const width = `calc((100% - ${inset * 2}px) / ${lanes} - 2px)`;
        const left = `calc(${inset}px + (100% - ${inset * 2}px) * ${lane / lanes})`;
        const base = { ...posStyle(s, e), left, width };
        if (item.kind === 'event') {
          const ev: CalEvent = item.occ.event;
          const space = spaceOf(ev.spaceId);
          const dim = filter && ev.spaceId !== filter;
          return (
            <div key={`${ev.id}-${item.occ.date}`} className={`item ${ev.kind}${dim ? ' dim' : ''}`} style={{ ...base, ...sc(space?.color) }}
              onClick={() => setUI({ settings: `event:${ev.id}:${item.occ.date}` })} title={`${ev.title} ${fmtRange(item.occ.start.slice(11), item.occ.end.slice(11))}`}>
              <b dir="auto">{ev.title}</b>
              {!compact && e - s >= 40 && <small>{fmtRange(item.occ.start.slice(11), item.occ.end.slice(11)).replace(/ [AP]M$/, '')}{ev.location ? ` · ${ev.location}` : ''}</small>}
            </div>
          );
        }
        const b = item.block;
        const t = data.taskMap.get(b.taskId)!;
        const space = spaceOf(t.spaceId);
        const dim = filter && t.spaceId !== filter;
        const live = timer.mode !== 'idle' && timer.taskId === t.id && date === todayStr;
        return (
          <div key={b.id} className={`item block${live ? ' live' : ''}${dim ? ' dim' : ''}${t.status === 'done' ? ' done' : ''}`} style={base}
            draggable
            onDragStart={(ev) => {
              ev.dataTransfer.setData('text/block-id', b.id);
              ev.dataTransfer.setData('text/grab-offset', String(ev.clientY - (ev.currentTarget.getBoundingClientRect().top)));
            }}
            onClick={() => setUI({ openTask: t.id })} title={`${t.title} ${fmtRange(fromMinutes(s), fromMinutes(e))}`}>
            <b dir="auto"><i className="dot" style={sc(space?.color)} />{t.title}</b>
            {!compact && e - s >= 40 && <small>{fmtRange(fromMinutes(s), fromMinutes(e)).replace(/ [AP]M$/, '')}</small>}
            <div className="resize" onPointerDown={(ev) => startResize(ev, b)} onClick={(ev) => ev.stopPropagation()} aria-hidden />
          </div>
        );
      })}
      {dayEntries.map((en) => {
        const s = minutesOf(en.start);
        const e = en.end ? minutesOf(en.end) : date === todayStr ? nowMin : s;
        if (e <= frame.startMin || s >= frame.endMin || e - s < 1) return null;
        return <div key={en.id} className="stripe" style={{ top: y(frame, Math.max(s, frame.startMin)), height: Math.max(3, y(frame, Math.min(e, frame.endMin)) - y(frame, Math.max(s, frame.startMin)) - 2) }} aria-hidden />;
      })}
      {date === todayStr && nowMin >= frame.startMin && nowMin <= frame.endMin && (
        <div className="nowline" style={{ top: y(frame, nowMin) }} aria-label={`Now ${localDT(at).slice(11)}`} />
      )}
    </div>
  );
}

export function DayView() {
  const { date } = useUI();
  const frame = useFrame(40);
  const data = useDayData(date, date);
  const scroller = useRef<HTMLDivElement>(null);
  const hasAnything = data.occ.length || data.blocks.some((b) => b.start.startsWith(date));
  useEffect(() => {
    // Scroll so the current hour is in view.
    const el = scroller.current;
    if (!el) return;
    const n = now();
    const m = n.getHours() * 60 + n.getMinutes();
    el.scrollTop = Math.max(0, y(frame, m) - el.clientHeight / 3);
  }, [date]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <section className="cal" ref={scroller} aria-label="Day calendar">
      {!hasAnything && (
        <div className="cal-empty">Drag a task here to block time for it. Add classes and events in Settings.</div>
      )}
      <div className="cal-inner">
        <HourLabels frame={frame} />
        <DayColumn date={date} frame={frame} data={data} />
      </div>
    </section>
  );
}
