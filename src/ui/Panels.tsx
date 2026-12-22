// The desktop's two panel bars. Each icon opens a panel beside the calendar ("docked", which
// makes room for it) with a click, or floats it over the calendar while you hover. Left: plan
// (tasks, deadlines, classes, done). Right: now (timer, up next, today, time log, this week).
// Year view has no bars: Help, Settings and a running timer sit in its bottom bar (FootMenu, FootTimer).
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { now, useTimer } from '../data/app';
import { ymd } from '../lib/dates';
import { drag } from './drag';
import { DoneList, TasksPanel } from './TaskRail';
import { FocusNote, TodayStats, Trends, WeekStats } from './SidePanel';
import { MiniTimer, TimerPanel } from './Timer';
import { ClassesPanel, DeadlinesPanel, TimeLogPanel, UpNextPanel } from './NewPanels';
import {
  CalendarRange, CircleCheck, CircleHelp, Flag, ListChecks, BookOpen, Clock, Activity, ChartColumn, Settings as SettingsIcon, TimerIcon, X, ic,
} from './icons';
import { DEFAULT_DOCK, getUI, setUI, useUI, type PanelId } from './state';
import { LeftBadge, LeftPill } from './LeftToday';

type Side = 'left' | 'right';
interface PanelDef { id: PanelId; side: Side; label: string; Icon: ComponentType<{ size?: number; strokeWidth?: number }>; Body: ComponentType; ready: boolean }

function TodayPanel() {
  return (
    <>
      <TodayStats date={ymd(now())} />
      <div className="dpanel-pad">
        <FocusNote />
        <button className="btn" style={{ width: '100%' }} onClick={() => setUI({ review: true })}>End-of-day review</button>
      </div>
    </>
  );
}
function WeekPanel() { return <div className="dpanel-pad"><WeekStats /><Trends /></div>; }

export const PANELS: PanelDef[] = [
  { id: 'tasks', side: 'left', label: 'Tasks', Icon: ListChecks, Body: TasksPanel, ready: true },
  { id: 'deadlines', side: 'left', label: 'Deadlines', Icon: Flag, Body: DeadlinesPanel, ready: true },
  { id: 'classes', side: 'left', label: 'Classes', Icon: BookOpen, Body: ClassesPanel, ready: true },
  { id: 'done', side: 'left', label: 'Done', Icon: CircleCheck, Body: DoneList, ready: true },
  { id: 'timer', side: 'right', label: 'Timer', Icon: TimerIcon, Body: TimerPanel, ready: true },
  { id: 'upnext', side: 'right', label: 'Up next', Icon: Clock, Body: UpNextPanel, ready: true },
  { id: 'today', side: 'right', label: 'Today so far', Icon: ChartColumn, Body: TodayPanel, ready: true },
  { id: 'timelog', side: 'right', label: 'Time log', Icon: Activity, Body: TimeLogPanel, ready: true },
  { id: 'week', side: 'right', label: 'This week', Icon: CalendarRange, Body: WeekPanel, ready: true },
];
const byId = new Map(PANELS.map((p) => [p.id, p]));

/** Docked panels on a side, in the bar's order. */
export function useDocked(side: Side): PanelDef[] {
  const { dock } = useUI();
  return PANELS.filter((p) => p.side === side && p.ready && dock[side].includes(p.id));
}

export function toggleDock(id: PanelId) {
  const p = byId.get(id)!;
  const { dock } = getDock();
  const on = dock[p.side].includes(id);
  const next = { ...dock, [p.side]: on ? dock[p.side].filter((x) => x !== id) : [...dock[p.side], id] };
  setUI({ dock: next });
}
let snapshot = { dock: DEFAULT_DOCK, openTask: undefined as string | undefined };
const getDock = () => snapshot;

function PanelFrame({ p, children, floating, keep = true }: { p: PanelDef; children: ReactNode; floating?: boolean; keep?: boolean }) {
  return (
    <section className={`dpanel dpanel-${p.id}`} aria-label={p.label}>
      <header className="dpanel-h">
        <p.Icon {...ic} size={14} />
        <h2>{p.label}</h2>
        {p.id === 'tasks' && <LeftPill />}
        <span className="grow" />
        {keep && <button className="dpanel-x" onClick={() => toggleDock(p.id)} aria-label={floating ? `Keep ${p.label} open` : `Hide ${p.label}`} title={floating ? 'Keep it open (dock it)' : 'Hide this panel'}>
          {floating ? <span className="label">Keep open</span> : <X {...ic} size={14} />}
        </button>}
      </header>
      <div className="dpanel-body">{children}</div>
    </section>
  );
}

const VARS = { left: '--rail-width', right: '--side-width' } as const;

/** Puts dragged panel widths into the CSS variables the layout uses (unset: the stylesheet's default). */
export function useDockWidths() {
  const { widths } = useUI();
  useEffect(() => {
    const root = document.documentElement.style;
    for (const side of ['left', 'right'] as const) {
      const w = widths[side];
      if (w) root.setProperty(VARS[side], `${w}px`); else root.removeProperty(VARS[side]);
    }
  }, [widths]);
}

/** The inner edge of a docked column: drag to resize, double-click for the default width. */
export function DockResize({ side }: { side: Side }) {
  const [on, setOn] = useState(false);
  const clamp = (w: number) => Math.round(Math.max(200, Math.min(w, 560, window.innerWidth * 0.42)));
  return (
    <div className={`dock-resize ${side}${on ? ' on' : ''}`} role="separator" aria-orientation="vertical" aria-label={`Resize the ${side} panels`}
      title="Drag to resize · double-click to reset"
      onDoubleClick={() => setUI({ widths: { ...getUI().widths, [side]: undefined } })}
      onPointerDown={(e) => {
        e.preventDefault();
        const el = e.currentTarget;
        el.setPointerCapture(e.pointerId);
        const root = document.documentElement;
        const start = parseFloat(getComputedStyle(root).getPropertyValue(VARS[side])) || 240;
        const x0 = e.clientX;
        let w = start;
        setOn(true);
        document.body.classList.add('resizing');
        // Live while dragging (straight to the CSS variable), saved once on release.
        const move = (ev: PointerEvent) => { w = clamp(start + (side === 'left' ? ev.clientX - x0 : x0 - ev.clientX)); root.style.setProperty(VARS[side], `${w}px`); };
        const up = () => {
          el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
          setOn(false);
          document.body.classList.remove('resizing');
          if (w !== start) setUI({ widths: { ...getUI().widths, [side]: w } });
        };
        el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
      }}
      onKeyDown={(e) => {
        const d = e.key === 'ArrowLeft' ? -16 : e.key === 'ArrowRight' ? 16 : 0;
        if (!d) return;
        e.preventDefault();
        const cur = parseFloat(getComputedStyle(document.documentElement).getPropertyValue(VARS[side])) || 240;
        setUI({ widths: { ...getUI().widths, [side]: clamp(cur + (side === 'left' ? d : -d)) } });
      }}
      tabIndex={0} />
  );
}

/** A docked column: the open panels of one side, stacked. */
export function Dock({ side, hidden }: { side: Side; hidden?: boolean }) {
  const panels = useDocked(side);
  if (!panels.length || hidden) return null;
  // The left column keeps the "rail" look (and class) of the old task list.
  return (
    <aside className={`dock dock-${side}${side === 'left' ? ' rail' : ' side'}`} aria-label={side === 'left' ? 'Plan' : 'Now'}>
      {panels.map((p) => <PanelFrame key={p.id} p={p}><p.Body /></PanelFrame>)}
    </aside>
  );
}

/** Hover state for the floating panel, shared by both bars. */
function usePeek() {
  const [peek, setPeek] = useState<PanelId | null>(null);
  // Where it opens from: the bar's icons at the top, or the running timer at the foot of the bar.
  const [low, setLow] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const later = (f: () => void, ms: number) => { clearTimeout(timer.current); timer.current = setTimeout(f, ms); };
  const show = (id: PanelId, fromBottom = false) => later(() => { setPeek(id); setLow(fromBottom); }, peek ? 0 : 140);
  // Stay open while something is being dragged out of it (a task onto the calendar).
  const hide = () => later(function tryHide() { if (drag.taskId || drag.blockId) later(tryHide, 300); else setPeek(null); }, 220);
  const keep = () => clearTimeout(timer.current);
  const close = useCallback(() => { clearTimeout(timer.current); setPeek(null); }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  return { peek, low, show, hide, keep, close };
}

function Bar({ side, peekApi, children }: { side: Side; peekApi: ReturnType<typeof usePeek>; children?: ReactNode }) {
  const { dock } = useUI();
  return (
    <nav className={`pbar pbar-${side}`} aria-label={side === 'left' ? 'Plan panels' : 'Now panels'}>
      {PANELS.filter((p) => p.side === side && p.ready).map((p) => {
        const docked = dock[side].includes(p.id);
        return (
          <button key={p.id} aria-label={p.label} title={p.label} aria-pressed={docked} data-peek={peekApi.peek === p.id || undefined}
            onClick={() => { peekApi.close(); toggleDock(p.id); }}
            onMouseEnter={() => (docked ? peekApi.hide() : peekApi.show(p.id))}
            onMouseLeave={peekApi.hide}>
            <p.Icon {...ic} size={18} />
            {p.id === 'tasks' && <LeftBadge />}
          </button>
        );
      })}
      <span className="grow" />
      {children}
    </nav>
  );
}

const PeekContext = createContext<ReturnType<typeof usePeek> | null>(null);

function HelpAndSettings({ size }: { size: number }) {
  const ui = useUI();
  return (
    <>
      <button aria-label="Help" title="Help (?)" aria-pressed={ui.help} onClick={() => setUI({ help: true })}><CircleHelp {...ic} size={size} /></button>
      <button aria-label="Settings" title="Settings" aria-pressed={!!ui.settings} onClick={() => setUI({ settings: 'spaces' })}><SettingsIcon {...ic} size={size} /></button>
    </>
  );
}

/** Help and Settings in a view's bottom bar, in the corner the left bar has them. */
export const FootMenu = () => <div className="foot-menu" role="group" aria-label="Help and settings"><HelpAndSettings size={16} /></div>;

/** A running timer in a view's bottom bar; pointing at it floats the Timer panel above it. */
export function FootTimer() {
  const peek = useContext(PeekContext), timer = useTimer();
  if (!peek || timer.mode === 'idle') return null;
  return <div className="foot-timer" onMouseEnter={() => peek.show('timer', true)} onMouseLeave={peek.hide}><MiniTimer onOpen={() => peek.show('timer', true)} /></div>;
}

/** Both bars around the main area, plus the floating panel while you hover an icon. */
export function PanelBars({ children }: { children: ReactNode }) {
  const ui = useUI();
  snapshot = { dock: ui.dock, openTask: ui.openTask };
  const peekApi = usePeek();
  const [dragging, setDragging] = useState(false);
  const timer = useTimer();
  const p = peekApi.peek ? byId.get(peekApi.peek) : undefined;
  const bare = ui.view === 'year';
  const timerShown = ui.dock.right.includes('timer');
  const { close } = peekApi;
  useEffect(() => { close(); }, [bare, close]);
  useEffect(() => {
    if (!peekApi.peek) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') peekApi.close(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [peekApi]);
  return (
    <div className={`workspace${bare ? ' bare' : ''}`}>
      {!bare && <Bar side="left" peekApi={peekApi}><HelpAndSettings size={18} /></Bar>}
      <div className="workspace-main">
        <PeekContext.Provider value={peekApi}>{children}</PeekContext.Provider>
        {p && (
          // Dragging a task out of it: fade it and let the calendar under it take the drop. The
          // fade waits a tick: Safari cancels a drag whose source changes style during dragstart.
          <div className={`peek peek-${p.side}${peekApi.low ? ' peek-low' : ''}${dragging ? ' dragging' : ''}`} onMouseEnter={peekApi.keep} onMouseLeave={peekApi.hide}
            onDragStart={() => { setTimeout(() => { if (drag.taskId || drag.blockId) setDragging(true); }, 0); }} onDragEnd={() => { setDragging(false); peekApi.close(); }}>
            <PanelFrame p={p} floating keep={!bare}><p.Body /></PanelFrame>
          </div>
        )}
      </div>
      {!bare && <Bar side="right" peekApi={peekApi}>
        {/* Hovering the running timer floats the Timer panel out beside it, as its icon above does. */}
        {timer.mode !== 'idle' && !timerShown && (
          <div onMouseEnter={() => peekApi.show('timer', true)} onMouseLeave={peekApi.hide}>
            <MiniTimer onOpen={() => { peekApi.close(); toggleDock('timer'); }} />
          </div>
        )}
      </Bar>}
    </div>
  );
}
