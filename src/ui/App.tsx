import { Suspense, useEffect, useState } from 'react';
import { HelpModal, RoutineModal, SettingsModal, Setup, TaskPage } from './lazy';
import { useSettings, useStore } from '../data/app';
import { LOCAL_ONLY_KEY, useAuthReady, useSession } from '../data/auth';
import { cloudConfigured } from '../data/supabase';
import { getTimer } from '../data/app';
import { isRunning, pauseTimer, resumeTimer } from '../data/timer';
import { ymd } from '../lib/dates';
import { now } from '../data/app';
import { DayView } from './Calendar';
import { Logo, Toast, useMedia } from './common';
import { PhoneApp } from './Phone';
import { Review } from './Review';
import { SignInForm } from './SignIn';
import { getUI, setUI, useUI } from './state';
import { ReminderTicker, TimerTicker } from './Timer';
import { TopBar } from './TopBar';
import { Dock, PanelBars, useDocked } from './Panels';
import { setZoom } from './zoom';
import { SearchDialog, useSearchShortcut } from './Search';
import { WeekBoard } from './WeekBoard';
import { EventPopover } from './EventPopover';
import { Dialogs } from './dialog';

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
      if (e.metaKey || e.ctrlKey || e.altKey || el.closest('input, textarea, select, [contenteditable="true"], .ProseMirror')) return;
      if (e.key === 'n') {
        e.preventDefault();
        const input = document.getElementById('quick-add');
        if (input) input.focus();
        // No quick-add box on screen (the Tasks panel is closed): add from search.
        else setUI({ search: true, searchMode: 'add' });
      }
      else if (e.key === 't') setUI({ date: ymd(now()) });
      else if (e.key === 'w') setUI({ view: getUI().view === 'week' ? 'day' : 'week' });
      else if (e.key === 'r') setUI({ routine: !getUI().routine });
      else if (e.key === '?') setUI({ help: true });
      else if (e.key === '=' || e.key === '+' || e.key === '-') {
        const el = document.querySelector<HTMLElement>('.zoom button[aria-label="Zoom ' + (e.key === '-' ? 'out' : 'in') + '"]');
        el?.click();
      } else if (e.key === '0') setZoom(null);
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

function Desktop() {
  const { view, openTask } = useUI();
  const docked = useDocked('right').length > 0;
  const left = useDocked('left').length > 0;
  return (
    <div className="shell">
      <TopBar />
      <PanelBars>
        <div className={`main${left ? ' has-left' : ''}${docked && !openTask ? ' has-right' : ''}${openTask ? ' drawer-open' : ''}`}>
          <Dock side="left" />
          {view === 'week' ? <WeekBoard /> : <DayView />}
          {openTask ? <Suspense fallback={<aside className="drawer" />}><TaskPage key={openTask} id={openTask} /></Suspense> : <Dock side="right" />}
        </div>
      </PanelBars>
    </div>
  );
}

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
    return <Suspense fallback={null}><Setup /><Toast /><Dialogs /></Suspense>;
  }

  return (
    <>
      <TimerTicker />
      <ReminderTicker />
      {phone ? <PhoneApp /> : <Desktop />}
      {phone && openTask && <Suspense fallback={<aside className="drawer" />}><TaskPage key={openTask} id={openTask} /></Suspense>}
      {!phone && routine && <Suspense fallback={null}><RoutineModal /></Suspense>}
      <Suspense fallback={null}><SettingsModal /></Suspense>
      <Suspense fallback={null}><HelpModal /></Suspense>
      <EventPopover />
      <SearchDialog />
      <Review />
      <Toast />
      <Dialogs />
    </>
  );
}
