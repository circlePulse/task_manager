import { useEffect, useRef } from 'react';
import { focusOnDate, now, useSettings, useStore } from '../data/app';
import { useSession } from '../data/auth';
import { cloudConfigured } from '../data/supabase';
import { addDays, fmtLongDate, fmtMonthDay, startOfWeek, ymd } from '../lib/dates';
import { pillText } from '../lib/focus';
import { Logo, SpaceFilter, shortSpace } from './common';
import { AlertCircle, ChevronLeft, ChevronRight, CloudOff, PanelRight, Plus, ic } from './icons';
import { QuickAdd } from './QuickAdd';
import { setUI, useUI } from './state';
import { TimerPill } from './Timer';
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

function AddTaskPopover() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setUI({ adding: false }); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setUI({ adding: false }); };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); window.removeEventListener('keydown', onKey); };
  }, []);
  return <div className="add-pop" ref={ref}><QuickAdd autoFocus /></div>;
}

export function TopBar() {
  const { date, view, openTask, showFocus, adding, sideOpen, filter } = useUI();
  const settings = useSettings();
  const ranges = useStore((s) => focusOnDate(date, s));
  const today = ymd(now());
  const step = view === 'week' ? 7 : 1;
  const ws = startOfWeek(date, settings.weekStart);
  const we = addDays(ws, 6);
  const weekTitle = ws.slice(5, 7) === we.slice(5, 7) ? `${fmtMonthDay(ws)} – ${+we.slice(8)}` : `${fmtMonthDay(ws)} – ${fmtMonthDay(we)}`;
  const title = view === 'week' ? weekTitle : view === 'routine' ? 'Weekly routine' : fmtLongDate(date);
  // Narrow screens get "Wed, Jan 13" instead of "Wednesday, Jan 13".
  const shortTitle = view === 'day' ? title.replace(/^(\w{3})\w*/, '$1') : title;
  const short = pillText(ranges).split(' · ');
  // Today, Yesterday and Tomorrow lead in Day view, with the date smaller beside them.
  const relative = view !== 'day' ? undefined : date === today ? 'Today' : date === addDays(today, -1) ? 'Yesterday' : date === addDays(today, 1) ? 'Tomorrow' : undefined;
  const isCurrent = view === 'week' ? startOfWeek(today, settings.weekStart) === ws : date === today;
  const boardOnly = view === 'week' && !openTask; // the task rail is hidden
  const filterSpace = useStore((s) => (filter ? s.get('spaces', filter) : undefined));
  const scope = filterSpace ? shortSpace(filterSpace) : 'All spaces';
  return (
    <header className={`topbar${boardOnly ? ' has-tools' : ''}`}>
      <Logo />
      <div className="breadcrumb">
        <b>Planner</b><span className="sep">/</span>
        {view !== 'routine' && <><span className="scope">{scope}</span><span className="sep">/</span></>}
        {relative ? (
          <>
            <h1 title={title}>{relative}</h1>
            <span className="date-sub">{shortTitle}</span>
          </>
        ) : (
          <h1 title={title}><span className="long">{title}</span><span className="short" aria-hidden>{shortTitle}</span></h1>
        )}
      </div>
      {view !== 'routine' && (
        <div className="nav">
          <button aria-label={view === 'week' ? 'Previous week' : 'Previous day'} onClick={() => setUI({ date: addDays(date, -step) })}><ChevronLeft {...ic} /></button>
          <button onClick={() => setUI({ date: today })} aria-current={isCurrent}>{view === 'week' ? 'This week' : 'Today'}</button>
          <button aria-label={view === 'week' ? 'Next week' : 'Next day'} onClick={() => setUI({ date: addDays(date, step) })}><ChevronRight {...ic} /></button>
        </div>
      )}
      {boardOnly && (
        <div className="week-tools">
          <SpaceFilter />
          <span className="spacer" />
          <div style={{ position: 'relative' }}>
            <button className="btn" aria-expanded={adding} onClick={() => setUI({ adding: !adding })}><Plus {...ic} /> Add task</button>
            {adding && <AddTaskPopover />}
          </div>
          <button className="pill-focus" aria-pressed={showFocus} onClick={() => setUI({ showFocus: !showFocus })}>
            {showFocus ? 'Hide focus hours' : 'Show focus hours'}
          </button>
        </div>
      )}
      <span className="spacer" />
      <SyncBadge />
      <SearchButton />
      <div className="seg" role="group" aria-label="View">
        <button aria-pressed={view === 'day'} onClick={() => setUI({ view: 'day' })}>Day</button>
        <button aria-pressed={view === 'week'} onClick={() => setUI({ view: 'week' })}>Week</button>
        <button aria-pressed={view === 'routine'} onClick={() => setUI({ view: 'routine', openTask: undefined })} title="Classes, routines and focus hours, without tasks">Routine</button>
      </div>
      {view === 'day' && ranges.length > 0 && (
        <button className="pill-focus day-focus" onClick={() => setUI({ view: 'routine' })} title={`Focus ${pillText(ranges)} · edit focus hours`}>
          <span className="long">Focus {pillText(ranges)}</span>
          <span className="short" aria-hidden>Focus {short[0]}{short.length > 1 ? ` +${short.length - 1}` : ''}</span>
        </button>
      )}
      {view === 'day' && !openTask && (
        <button className="btn side-toggle" aria-pressed={sideOpen} onClick={() => setUI({ sideOpen: !sideOpen })} title="Timer, today so far and focus hours">
          <PanelRight {...ic} /> Today
        </button>
      )}
      <TimerPill />
    </header>
  );
}
