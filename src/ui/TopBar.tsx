import { useCallback, useEffect, useRef, useState } from 'react';
import { now, useSettings, useSpaces, useStore } from '../data/app';
import { useSession } from '../data/auth';
import { cloudConfigured } from '../data/supabase';
import { addDays, fmtLongDate, fmtMonthDay, startOfWeek, ymd } from '../lib/dates';
import { monthTitle, schoolYearOf, schoolYearTitle } from '../lib/month';
import { Logo, sc, shortSpace } from './common';
import { AlertCircle, ChartGantt, Check, ChevronLeft, ChevronRight, CloudOff, LayoutGrid, Repeat, Rows3, ic } from './icons';
import { MonthPicker, useDismiss } from './DatePicker';
import { VIEWS, YEAR_LAYOUTS, setUI, setView, useUI } from './state';
import { stepCalendar } from './swipe';
import { SearchButton } from './Search';

/** Shown only when something needs attention: offline, a sync error, or not signed in. */
export function SyncBadge({ always }: { always?: boolean }) {
  const status = useStore((s) => s.status);
  const pending = useStore((s) => s.pendingCount);
  const session = useSession();
  let label = '';
  if (status === 'offline') label = `Offline${pending ? ` · ${pending} to sync` : ''}`;
  else if (status === 'error') label = 'Sync error';
  else if (cloudConfigured && !session) label = 'Not signed in';
  else if (always) label = status === 'local' ? 'Saved on this device' : status === 'syncing' ? 'Syncing…' : 'Synced';
  if (!label) return null;
  const Icon = status === 'error' ? AlertCircle : status === 'offline' ? CloudOff : null;
  return (
    <button className="sync" data-s={status} title={label} onClick={() => setUI({ settings: 'account' })}>
      {Icon ? <Icon {...ic} size={14} /> : <i className="dot" />}{label}
    </button>
  );
}

/** "All spaces ▾": pick which space the lists and calendar show. */
function ScopeMenu({ label }: { label: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  const close = useCallback(() => setOpen(false), []);
  const spaces = useSpaces();
  const { filter } = useUI();
  const pick = (id?: string) => { setUI({ filter: id }); setOpen(false); };
  return (
    <span className="crumb-pop scope" ref={ref}>
      <button className="crumb-btn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)} title="Choose which space to show">
        {label}
      </button>
      {open && <ScopeList spaces={spaces} filter={filter} pick={pick} anchor={ref} close={close} />}
    </span>
  );
}
function ScopeList({ spaces, filter, pick, anchor, close }: { spaces: ReturnType<typeof useSpaces>; filter?: string; pick: (id?: string) => void; anchor: React.RefObject<HTMLSpanElement | null>; close: () => void }) {
  useDismiss(anchor, close);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => { list.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus(); }, []);
  return (
    <div className="menu crumb-menu" role="menu" ref={list}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
        e.preventDefault();
        const items = [...(list.current?.querySelectorAll<HTMLElement>('button') ?? [])];
        const i = items.indexOf(document.activeElement as HTMLElement);
        items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus();
      }}>
      <button role="menuitemradio" aria-checked={!filter} onClick={() => pick(undefined)}>
        <span className="dot" style={{ background: 'var(--muted)' }} /> All spaces{!filter && <Check {...ic} size={14} className="tick" />}
      </button>
      {spaces.map((sp) => (
        <button key={sp.id} role="menuitemradio" aria-checked={filter === sp.id} style={sc(sp.color)} onClick={() => pick(sp.id)}>
          <span className="dot" /> <span dir="auto">{sp.name}</span>{filter === sp.id && <Check {...ic} size={14} className="tick" />}
        </button>
      ))}
    </div>
  );
}

/** The date (or week) in the title: click for a month calendar. */
function DateTitle({ children, title, value, today, week, weekStart, size }: { children: React.ReactNode; title: string; value: string; today: string; week: boolean; weekStart: 0 | 1; size: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  const close = useCallback(() => setOpen(false), []);
  return (
    <span className="crumb-pop" ref={ref}>
      <button className={`crumb-btn date-btn is-${size}`} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)} title={`${title} · choose a date`}>
        {children}
      </button>
      {open && <DatePop anchor={ref} close={close} value={value} today={today} week={week} weekStart={weekStart} />}
    </span>
  );
}
function DatePop({ anchor, close, ...p }: { anchor: React.RefObject<HTMLSpanElement | null>; close: () => void; value: string; today: string; week: boolean; weekStart: 0 | 1 }) {
  useDismiss(anchor, close);
  return <div className="date-pop"><MonthPicker {...p} onPick={(d) => { setUI({ date: d }); close(); }} /></div>;
}

const LAYOUT_ICON = { grid: LayoutGrid, rows: Rows3, timeline: ChartGantt };
const LAYOUT_NAME = { grid: 'Grid', rows: 'Rows', timeline: 'Timeline' };

export function TopBar() {
  const { date, view, filter, dock, monthAt, yearAt, yearLayout } = useUI();
  const settings = useSettings();
  const today = ymd(now());
  const ws = startOfWeek(date, settings.weekStart);
  const we = addDays(ws, 6);
  const weekTitle = ws.slice(5, 7) === we.slice(5, 7) ? `${fmtMonthDay(ws)} – ${+we.slice(8)}` : `${fmtMonthDay(ws)} – ${fmtMonthDay(we)}`;
  const month = monthAt || (date || today).slice(0, 7), year = yearAt || schoolYearOf(date || today);
  const title = view === 'week' ? weekTitle : view === 'month' ? monthTitle(month) : view === 'year' ? schoolYearTitle(year) : fmtLongDate(date);
  // Narrow screens get "Wed, Jan 13" instead of "Wednesday, Jan 13".
  const shortTitle = view === 'day' || view === 'month' ? title.replace(/^(\w{3})\w*/, '$1') : title;
  // Today, Yesterday and Tomorrow lead in Day view, with the date smaller beside them.
  const relative = view !== 'day' ? undefined : date === today ? 'Today' : date === addDays(today, -1) ? 'Yesterday' : date === addDays(today, 1) ? 'Tomorrow' : undefined;
  // Green while today is the day shown (in Week and Month view, the day in focus; in Year, this year).
  const isCurrent = view === 'month' ? month === today.slice(0, 7) && (date || today) === today : view === 'year' ? year === schoolYearOf(today) : (date || today) === today;
  // Without the Tasks panel, the title's space is the only space filter on screen, so it stays on narrow windows.
  const boardOnly = view === 'year' || (view !== 'day' && !dock.left.includes('tasks'));
  const filterSpace = useStore((s) => (filter ? s.get('spaces', filter) : undefined));
  const scope = filterSpace ? shortSpace(filterSpace) : 'All spaces';
  return (
    <header className={`topbar${boardOnly ? ' has-tools' : ''}`}>
      <Logo />
      <div className="breadcrumb">
        <b>Planner</b><span className="sep">/</span>
        <ScopeMenu label={scope} /><span className="sep">/</span>
        <h1>
          <DateTitle title={title} value={view === 'month' && date.slice(0, 7) !== month ? `${month}-01` : date} today={today} week={view === 'week'} size={view} weekStart={settings.weekStart}>
            {relative ? (
              <><span className="rel">{relative}</span><span className="date-sub">{shortTitle}</span></>
            ) : (
              <><span className="long">{title}</span><span className="short" aria-hidden>{shortTitle}</span></>
            )}
          </DateTitle>
        </h1>
      </div>
      {/* The title keeps a minimum width, so these stay put while you click through days. */}
      <div className="nav">
        <button aria-label={`Previous ${view}`} onClick={() => stepCalendar(-1)}><ChevronLeft {...ic} /></button>
        <button className="nav-today" onClick={() => setUI({ date: today })} aria-current={isCurrent}>Today</button>
        <button aria-label={`Next ${view}`} onClick={() => stepCalendar(1)}><ChevronRight {...ic} /></button>
      </div>
      {view === 'year' && (
        <div className="seg seg-layout" role="group" aria-label="Year layout">
          {YEAR_LAYOUTS.map((l) => { const Icon = LAYOUT_ICON[l], name = LAYOUT_NAME[l]; return (
            <button key={l} type="button" aria-pressed={yearLayout === l} aria-label={name} title={`${name} (4 for the next one)`} onClick={() => setUI({ yearLayout: l })}><Icon size={14} strokeWidth={2.25} aria-hidden /><span>{name}</span></button>); })}
        </div>
      )}
      <span className="spacer" />
      <SyncBadge />
      <SearchButton />
      <div className="seg" role="group" aria-label="View">
        {VIEWS.map((v, i) => (
          <button key={v} aria-pressed={view === v} title={`${v[0].toUpperCase()}${v.slice(1)} view (${i + 1})`} onClick={() => setView(v, today)}>{v[0].toUpperCase()}{v.slice(1)}</button>
        ))}
      </div>
      <button className="btn routine-btn" onClick={() => setUI({ routine: true })} title="My week: classes, routines, events and focus hours (R)"><Repeat {...ic} /> My week</button>
    </header>
  );
}
