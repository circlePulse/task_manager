import { Suspense, memo, useEffect, useState } from 'react';
import { HelpModal, RoutineModal, SettingsModal, Setup, TaskPage } from './lazy';
import { useSettings, useStore } from '../data/app';
import { LOCAL_ONLY_KEY, useAuthReady, useSession } from '../data/auth';
import { cloudConfigured } from '../data/supabase';
import { getTimer } from '../data/app';
import { isRunning, pauseTimer, resumeTimer } from '../data/timer';
import { ymd } from '../lib/dates';
import { now } from '../data/app';
import { DayView } from './Calendar';
import { Logo, Toast, useDialogFocus, useMedia } from './common';
import { PhoneApp } from './Phone';
import { Review } from './Review';
import { SignInForm } from './SignIn';
import { VIEWS, getUI, nextYearLayout, noteDismiss, setUI, setView, useUI } from './state';
import { ReminderTicker, TimerTicker } from './Timer';
import { TopBar } from './TopBar';
import { Dock, DockResize, PanelBars, useDocked, useDockWidths } from './Panels';
import { setZoom } from './zoom';
import { SearchDialog, useSearchShortcut } from './Search';
import { useSwipeNav } from './swipe';
import { useNewDay } from './newDay';
import { WeekBoard } from './WeekBoard';
import { MonthView } from './MonthView';
import { YearView } from './YearView';
import { EventPopover } from './EventPopover';
import { Dialogs } from './dialog';
import { BlockChecker } from './BlockTools';
import { TaskMenuHost } from './TaskTools';
import { EventMenuHost } from './EventMenu';
import { StripHost } from './StripTools';
import { AppBadge } from './LeftToday';

function useTheme() {
  const { theme } = useSettings();
  useEffect(() => {
    const el = document.documentElement;
    if (theme === 'system') el.removeAttribute('data-theme');
    else el.setAttribute('data-theme', theme);
    const dark = theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#121212' : '#fcfcfc');
  }, [theme]);
}

/** Desktop shortcuts: n new task, t today, space start/pause (spec §8, phase 4). */
function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      // ⌘, (Ctrl+, elsewhere): Settings, from anywhere.
      if ((e.metaKey || e.ctrlKey) && e.key === ',') { e.preventDefault(); setUI({ settings: 'spaces' }); return; }
      if (e.metaKey || e.ctrlKey || e.altKey || el.closest('input, textarea, select, [contenteditable="true"], .ProseMirror')) return;
      if (e.key === 'n') {
        e.preventDefault();
        const input = document.getElementById('quick-add');
        if (input) input.focus();
        // No quick-add box on screen (the Tasks panel is closed): add from search.
        else setUI({ search: true, searchMode: 'add' });
      }
      // Each says it took the key (preventDefault): macOS beeps at a key an app's page didn't use.
      else if (e.key === 't') { e.preventDefault(); setUI({ date: ymd(now()) }); }
      else if (e.key === 'w') { e.preventDefault(); setView(getUI().view === 'week' ? 'day' : 'week', ymd(now())); }
      else if (e.key >= '1' && e.key <= '4') {
        e.preventDefault();
        // Year again: its next layout.
        if (e.key === '4' && getUI().view === 'year') nextYearLayout();
        else setView(VIEWS[+e.key - 1], ymd(now()));
      }
      else if (e.key === 'r') { e.preventDefault(); setUI({ routine: !getUI().routine }); }
      else if (e.key === '?') { e.preventDefault(); setUI({ help: true }); }
      else if (e.key === '=' || e.key === '+' || e.key === '-') {
        e.preventDefault();
        const el = document.querySelector<HTMLElement>('.zoom button[aria-label="Zoom ' + (e.key === '-' ? 'out' : 'in') + '"]');
        el?.click();
      } else if (e.key === '0') { e.preventDefault(); if (getUI().view === 'day' || getUI().view === 'week') setZoom(null); }
      else if (e.key === ' ' && !el.closest('button')) {
        const t = getTimer();
        if (t.mode === 'idle') return;
        e.preventDefault();
        if (isRunning(t)) pauseTimer(); else resumeTimer();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

/** Desktop: a task opens in a window over everything (the calendar, Routine), not a column. */
function TaskWindow({ id }: { id: string }) {
  const dialog = useDialogFocus<HTMLDivElement>();
  const { fullPage } = useUI();
  return (
    <div className="scrim task-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) { noteDismiss(); setUI({ openTask: undefined, fullPage: false }); } }}>
      <div ref={dialog} className={`task-window${fullPage ? ' full' : ''}`} role="dialog" aria-modal="true" aria-label="Task">
        <Suspense fallback={<aside className="drawer" />}><TaskPage key={id} id={id} windowed /></Suspense>
      </div>
    </div>
  );
}

// The parts of the screen. Each follows what it shows by itself (useStore, useUI), so it isn't drawn
// again just because something around it was: opening a task leaves the calendar and panels alone.
const Parts = {
  TopBar: memo(TopBar), Dock: memo(Dock), WeekBoard: memo(WeekBoard),
  MonthView: memo(MonthView), YearView: memo(YearView), DayView: memo(DayView),
  TimerTicker: memo(TimerTicker), BlockChecker: memo(BlockChecker), ReminderTicker: memo(ReminderTicker), AppBadge: memo(AppBadge),
  PhoneApp: memo(PhoneApp), EventPopover: memo(EventPopover), TaskMenuHost: memo(TaskMenuHost), EventMenuHost: memo(EventMenuHost),
  StripHost: memo(StripHost), SearchDialog: memo(SearchDialog), Review: memo(Review),
  Toast: memo(Toast), Dialogs: memo(Dialogs),
};

function Desktop() {
  const { view } = useUI();
  // Year takes the whole width, with no panels or bars; they come back in the other views.
  const wide = view === 'year';
  const docked = useDocked('right').length > 0 && !wide;
  const left = useDocked('left').length > 0 && !wide;
  useDockWidths();
  return (
    <div className="shell">
      <Parts.TopBar />
      <PanelBars>
        <div className={`main${left ? ' has-left' : ''}${docked ? ' has-right' : ''}`}>
          <Parts.Dock side="left" hidden={wide} />
          {view === 'week' ? <Parts.WeekBoard /> : view === 'month' ? <Parts.MonthView /> : view === 'year' ? <Parts.YearView /> : <Parts.DayView />}
          <Parts.Dock side="right" hidden={wide} />
          {left && <DockResize side="left" />}
          {docked && <DockResize side="right" />}
        </div>
      </PanelBars>
    </div>
  );
}

const DesktopPart = memo(Desktop);

function SignInScreen({ onLocal }: { onLocal: () => void }) {
  return (
    <div className="center">
      <div className="auth">
        <h1><Logo /> Planner</h1>
        <p className="muted">Sign in so your tasks, calendar and timers stay in sync between your phone and laptop.</p>
        <SignInForm />
        <hr className="sep" />
        <button className="btn ghost" style={{ paddingLeft: 0 }} onClick={onLocal}>Use on this device only for now</button>
      </div>
    </div>
  );
}

export function App() {
  useTheme();
  useShortcuts();
  useSearchShortcut();
  // A two-finger sideways swipe on the calendar moves a day or a week (ui/swipe.ts).
  useSwipeNav();
  // Left on today and opened another day: it's on the new today (ui/newDay.ts).
  useNewDay();
  const phone = useMedia('(max-width: 760px)');
  const { openTask, date, routine } = useUI();
  const session = useSession();
  const ready = useAuthReady();
  const settings = useSettings();
  const empty = useStore((s) => !s.all('spaces').length && !s.all('tasks').length);
  const [setupStarted, setSetupStarted] = useState(false);
  const [localOnly, setLocalOnly] = useState(() => { try { return localStorage.getItem(LOCAL_ONLY_KEY) === '1'; } catch { return false; } });

  useEffect(() => { if (!date) setUI({ date: ymd(now()) }); }, [date]);
  if (!date || !ready) return null;

  if (cloudConfigured && !session && !localOnly) {
    return <SignInScreen onLocal={() => { try { localStorage.setItem(LOCAL_ONLY_KEY, '1'); } catch { /* ignore */ } setLocalOnly(true); }} />;
  }
  // Setup starts on an empty app and stays until finished or skipped (or another device finished it).
  if (!settings.setupDone && (empty || setupStarted)) {
    if (!setupStarted) setSetupStarted(true);
    return <Suspense fallback={null}><Setup /><Parts.Toast /><Parts.Dialogs /></Suspense>;
  }

  return (
    <>
      <Parts.TimerTicker />
      <Parts.BlockChecker />
      <Parts.ReminderTicker />
      <Parts.AppBadge />
      {phone ? <Parts.PhoneApp /> : <DesktopPart />}
      {phone && openTask && <Suspense fallback={<aside className="drawer" />}><TaskPage key={openTask} id={openTask} /></Suspense>}
      {!phone && routine && <Suspense fallback={null}><RoutineModal /></Suspense>}
      {!phone && openTask && <TaskWindow id={openTask} />}
      <Suspense fallback={null}><SettingsModal /></Suspense>
      <Suspense fallback={null}><HelpModal /></Suspense>
      <Parts.EventPopover />
      <Parts.TaskMenuHost />
      <Parts.EventMenuHost />
      <Parts.StripHost />
      <Parts.SearchDialog />
      <Parts.Review />
      <Parts.Toast />
      <Parts.Dialogs />
    </>
  );
}
