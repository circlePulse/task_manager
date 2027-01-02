// Search (⌘K): one box with three modes. Plain typing searches tasks, classes, events and
// commands; "+" adds a task (with the quick-add suggestions); ">" runs a command, and commands
// that need details ask for them in the same box (see commands.tsx).
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { now, spaceById, store, useActiveCourses, useSpaces, useStore } from '../data/app';
import { searchTasks, fold, type SearchItem } from '../lib/search';
import { spaceTag } from '../lib/parse';
import { defaultTerm } from '../lib/terms';
import { doLabel, dueLabel, ymd } from '../lib/dates';
import { sc, useDialogFocus } from './common';
import { filterRows, eventSummary, meetingSummary, useCommands, useEventCommands, type Flow, type Outcome, type Row, type Values } from './commands';
import {
  ArrowRight, BookOpen, Calendar, CalendarDays, Flag, Hash, Hourglass, Plus, Repeat, Search as SearchIcon, SquareCheckBig, Terminal, TextQuote, X, ic,
} from './icons';
import { BatchPreview, submitBatch, useBatch } from './QuickAdd';
import { SmartInput } from './SmartInput';
import { getUI, setUI, useUI } from './state';

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
export const searchKey = isMac ? '⌘K' : 'Ctrl K';
const modKey = isMac ? '⌘' : 'Ctrl ';
export const settingsKey = isMac ? '⌘,' : 'Ctrl+,';

/** The top bar's search button. */
export function SearchButton() {
  return (
    <button className="search-btn" onClick={() => setUI({ search: true })} aria-label="Search" title={`Search, add a task with +, or run a command with > (${searchKey})`}>
      <SearchIcon {...ic} size={15} /><span className="search-label">Search…</span><span className="kbd">{searchKey}</span>
    </button>
  );
}

/** ⌘K / Ctrl+K anywhere, or / when not typing, opens search. */
export function useSearchShortcut() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setUI({ search: !getUI().search });
        return;
      }
      const el = e.target as HTMLElement;
      if (e.key === '/' && !e.metaKey && !e.ctrlKey && !el.closest('input, textarea, select, [contenteditable="true"], .ProseMirror')) {
        e.preventDefault();
        setUI({ search: true });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

export function SearchDialog() {
  const { search } = useUI();
  if (!search) return null;
  return <Palette />;
}

// ---------- recent items ----------

const RECENT = 'palette-recent';
function recents(): string[] {
  try { return JSON.parse(localStorage.getItem(RECENT) ?? '[]'); } catch { return []; }
}
function remember(key: string) {
  try { localStorage.setItem(RECENT, JSON.stringify([key, ...recents().filter((k) => k !== key)].slice(0, 6))); } catch { /* ignore */ }
}

// ---------- search rows ----------

function useSearchRows(q: string): Row[] {
  const tasks = useStore((s) => s.all('tasks'));
  const courses = useStore((s) => s.all('courses'));
  const events = useStore((s) => s.all('events'));
  const spaces = useStore((s) => s.all('spaces'));
  const terms = useStore((s) => s.all('terms'));
  const commands = useCommands();
  const eventCommands = useEventCommands(q);
  const today = ymd(now());

  return useMemo(() => {
    const cm = new Map(courses.map((c) => [c.id, c.name]));
    const sm = new Map(spaces.map((s) => [s.id, s]));
    const taskRow = (t: (typeof tasks)[number], snippet?: string, group = 'Tasks'): Row => {
      const sp = sm.get(t.spaceId ?? '');
      const where = [sp?.name, t.courseId ? cm.get(t.courseId) : undefined].filter(Boolean).join(' › ');
      return {
        key: `task:${t.id}`, group, icon: <SquareCheckBig {...ic} />, color: sp?.color ?? '', title: <span dir="auto">{t.title}</span>,
        sub: snippet ? <span dir="auto">{snippet}</span> : where || undefined,
        meta: t.status === 'done' ? <span className="badge">Done</span>
          : t.doDate ? <span className="mono">{doLabel(t.doDate, today)}</span>
          : t.dueAt ? <span className="due">{dueLabel(t.dueAt, today)}</span>
          : <span className="mono">Inbox</span>,
        run: () => { remember(`task:${t.id}`); setUI({ openTask: t.id }); },
      };
    };
    const classRow = (c: (typeof courses)[number]): Row => {
      const sp = sm.get(c.spaceId);
      const mine = terms.filter((t) => c.termIds?.includes(t.id));
      const term = defaultTerm(mine, today);
      const times = meetingSummary(c.id);
      return {
        key: `class:${c.id}`, group: 'Classes', icon: <BookOpen {...ic} />, title: <span dir="auto">{c.name}</span>,
        sub: [sp?.name, term?.name].filter(Boolean).join(' · '),
        meta: <>{times}{times ? ' · ' : ''}<span className="mono">{c.alias}</span><span className="pal-tag">Edit</span></>,
        run: () => { remember(`class:${c.id}`); setUI({ settings: `class:${c.id}` }); },
      };
    };
    const eventRow = (e: (typeof events)[number]): Row => {
      const sp = sm.get(e.spaceId);
      return {
        key: `event:${e.id}`, group: 'Events', icon: <Calendar {...ic} />, title: <span dir="auto">{e.title}</span>,
        sub: [sp?.name, e.rrule ? 'weekly' : 'one-off', e.location].filter(Boolean).join(' · '),
        meta: <>{eventSummary(e)}<span className="pal-tag">Open</span></>,
        run: () => { remember(`event:${e.id}`); setUI({ eventPop: { id: e.id } }); },
      };
    };

    if (!q.trim()) {
      const rows: Row[] = [
        { key: 'start-add', group: 'Start here', icon: <Plus {...ic} />, title: 'Add a task', keys: '+', run: () => ({ mode: 'add' }) },
        { key: 'start-cmd', group: 'Start here', icon: <Terminal {...ic} />, title: 'Run a command', keys: '>', run: () => ({ mode: 'cmd' }) },
      ];
      const recent = recents().map((k) => {
        const [kind, id] = k.split(':');
        if (kind === 'task') { const t = store.get('tasks', id); return t && !t.deletedAt ? taskRow(t, undefined, 'Recent') : null; }
        if (kind === 'class') { const c = store.get('courses', id); return c ? { ...classRow(c), group: 'Recent' } : null; }
        if (kind === 'event') { const e = store.get('events', id); return e ? { ...eventRow(e), group: 'Recent' } : null; }
        return null;
      }).filter((r): r is Row => !!r);
      if (recent.length) return [...rows, ...recent];
      const open = tasks.filter((t) => t.status === 'open' && !t.deletedAt)
        .sort((a, b) => (a.doDate ?? '9').localeCompare(b.doDate ?? '9') || (a.dueAt ?? '9').localeCompare(b.dueAt ?? '9'))
        .slice(0, 6).map((t) => taskRow(t, undefined, 'Open tasks'));
      return [...rows, ...open];
    }

    const words = fold(q).split(/\s+/).filter(Boolean);
    const has = (text: string) => { const f = fold(text); return words.every((w) => f.includes(w)); };
    const items: SearchItem[] = tasks.map((t) => ({ task: t, className: t.courseId ? cm.get(t.courseId) : undefined, spaceName: sm.get(t.spaceId ?? '')?.name }));
    const found = searchTasks(items, q, today, 8).map((r) => taskRow(r.task, r.snippet));
    const classes = courses.filter((c) => !c.archived && has(`${c.name} ${c.alias} ${sm.get(c.spaceId)?.name ?? ''}`)).slice(0, 4).map(classRow);
    const evs = events.filter((e) => !e.courseId && has(`${e.title} ${e.location ?? ''}`)).slice(0, 4).map(eventRow);
    const cmds: Row[] = [
      { key: 'add-q', group: 'Commands', icon: <Plus {...ic} />, title: <>Add a task: <b dir="auto">{q.trim()}</b></>, keys: '+', run: () => ({ mode: 'add', text: q.trim() }) },
      ...filterRows(commands, q).slice(0, 4).map((r) => ({ ...r, group: 'Commands' })),
      ...eventCommands.slice(0, 2).map((r) => ({ ...r, group: 'Commands' })),
    ];
    return [...found, ...classes, ...evs, ...cmds];
  }, [q, tasks, courses, events, spaces, terms, commands, eventCommands, today]);
}

// ---------- the "+" cheat sheet ----------

function CheatSheet({ onInsert }: { onInsert: (text: string) => void }) {
  const courses = useActiveCourses();
  const spaces = useSpaces();
  const aliases = [...new Map(courses.map((c) => [c.alias.toLowerCase(), c])).values()];
  const ins = (text: string) => <button type="button" className="pal-code" onMouseDown={(e) => e.preventDefault()} onClick={() => onInsert(text)}>{text}</button>;
  const line = (icon: ReactNode, label: string, body: ReactNode, note?: string) => (
    <div className="pal-cheat-row">{icon}<b>{label}</b><span className="pal-cheat-opts">{body}{note && <span className="muted">{note}</span>}</span></div>
  );
  return (
    <div className="pal-group">
      <div className="pal-gh">You can type</div>
      {line(<BookOpen {...ic} />, 'Class', aliases.length ? aliases.map((c) => (
        <button key={c.id} type="button" className="pal-code" style={sc(spaceById(c.spaceId)?.color)} onMouseDown={(e) => e.preventDefault()} onClick={() => onInsert(c.alias.toLowerCase())} title={c.name}>
          <i className="dot" />{c.alias.toLowerCase()}
        </button>)) : <span className="muted">Classes you add get a short alias to type here.</span>)}
      {line(<Hash {...ic} />, 'Space', spaces.map((s) => <span key={s.id}>{ins(`#${spaceTag(s.name)}`)}</span>))}
      {line(<CalendarDays {...ic} />, 'Do', <>{ins('do fri')}{ins('do mon-wed')}{ins('fri 7pm')}{ins('3:30pm')}</>, 'a time also blocks it; without a day it\'s today')}
      {line(<Flag {...ic} />, 'Due', <>{ins('due tue')}{ins('due dec 12 5pm')}</>)}
      {line(<Hourglass {...ic} />, 'How long', <>{ins('for 30m')}{ins('for 2h')}</>)}
      {line(<Repeat {...ic} />, 'Repeats', <>{ins('every day')}{ins('every 3 days')}{ins('every mon wed fri')}</>)}
      {line(<TextQuote {...ic} />, 'Title as typed', ins('"Weekly review"'), 'quotes keep words from being read')}
    </div>
  );
}

// ---------- the palette ----------

type Mode = 'search' | 'add' | 'cmd';
const MODES: Mode[] = ['search', 'add', 'cmd'];
/** What's typed in each mode, kept while the app is open; the add text also on this device. */
const ADD_DRAFT = 'palette-add-draft';
const drafts: Record<Mode, string> = { search: '', cmd: '', add: (() => { try { return localStorage.getItem(ADD_DRAFT) ?? ''; } catch { return ''; } })() };
interface FlowState { f: Flow; step: number; values: Values; error?: string }

function Palette() {
  const dialog = useDialogFocus<HTMLDivElement>();
  const [mode, setMode] = useState<Mode>(() => getUI().searchMode ?? 'search');
  useEffect(() => { if (getUI().searchMode) setUI({ searchMode: undefined }); }, []);
  // Each mode keeps its own text, so Tab (or a click) to another mode and back loses nothing; the
  // add text is also kept on this device until the task is added, so closing doesn't lose it.
  const [q, setQ] = useState(() => drafts[getUI().searchMode ?? 'search'] ?? '');
  useEffect(() => {
    drafts[mode] = q;
    if (mode === 'add') { try { if (q) localStorage.setItem(ADD_DRAFT, q); else localStorage.removeItem(ADD_DRAFT); } catch { /* not kept */ } }
  }, [q, mode]);
  const [sel, setSel] = useState(0);
  const [flow, setFlow] = useState<FlowState | null>(null);
  const [cheat, setCheat] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const addInput = useRef<HTMLTextAreaElement>(null);
  const list = useRef<HTMLDivElement>(null);

  const searchRows = useSearchRows(mode === 'search' ? q : '');
  const commandRows = useCommands();
  const eventCommands = useEventCommands(mode === 'cmd' && !flow ? q : '');
  const batch = useBatch(mode === 'add' ? q : '');

  const close = () => setUI({ search: false });
  const focusLater = () => requestAnimationFrame(() => (mode === 'add' ? addInput : input).current?.focus());
  const switchMode = (m: Mode, text = '') => { drafts[mode] = q; setMode(m); setQ(text || drafts[m] || ''); setFlow(null); setSel(0); setCheat(false); requestAnimationFrame(() => (m === 'add' ? addInput : input).current?.focus()); };
  const cycle = (back = false) => switchMode(MODES[(MODES.indexOf(mode) + (back ? 2 : 1)) % 3]);

  const step = flow?.f.steps[flow.step];
  const options = step?.options ? step.options(q, flow!.values) : [];
  const canFinish = (v: Values) => !!flow && flow.f.steps.every((s) => s.optional || v[s.key] !== undefined);

  // The rows on screen, by mode.
  let rows: Row[];
  if (flow && step) {
    rows = step.options
      ? options.map((o) => ({ key: o.key, group: step.label, icon: o.icon ?? <SquareCheckBig {...ic} />, color: o.color, title: o.title, sub: o.sub, meta: o.meta, run: () => { choose(o.value); return 'stay' as const; } }))
      : flowActions();
  } else if (mode === 'cmd') {
    rows = [...filterRows(commandRows, q), ...eventCommands];
  } else if (mode === 'search') rows = searchRows;
  else rows = [];
  const safeSel = Math.min(sel, Math.max(0, rows.length - 1));

  useEffect(() => setSel(0), [q, mode, flow?.step]);
  useEffect(() => { list.current?.querySelector<HTMLElement>(`[data-i="${safeSel}"]`)?.scrollIntoView({ block: 'nearest' }); }, [safeSel]);

  function startFlow(f: Flow) { setFlow({ f, step: 0, values: {} }); setQ(f.steps[0].initial?.({}) ?? ''); setSel(0); focusLater(); }
  function advance(values: Values) {
    if (!flow) return;
    const next = flow.step + 1;
    if (next >= flow.f.steps.length) { flow.f.finish(values); close(); return; }
    setFlow({ f: flow.f, step: next, values });
    setQ(flow.f.steps[next].initial?.(values) ?? '');
  }
  function choose(value: unknown) { if (flow && step) advance({ ...flow.values, [step.key]: value }); }
  /** Enter in a flow: take what's typed (or the highlighted option), then go on, or finish now. */
  function flowEnter(finishNow: boolean) {
    if (!flow || !step) return;
    let values = flow.values;
    if (step.options) {
      const o = options[safeSel];
      if (!o) return;
      values = { ...values, [step.key]: o.value };
    } else if (q.trim()) {
      const r = step.read ? step.read(q, values) : { value: q.trim() };
      if ('error' in r) { setFlow({ ...flow, error: r.error }); return; }
      if (step.many) {
        values = { ...values, [step.key]: [...((values[step.key] as unknown[]) ?? []), r.value] };
        if (!finishNow) { setFlow({ ...flow, values, error: undefined }); setQ(''); return; }
      } else values = { ...values, [step.key]: r.value };
    } else if (!step.optional) { setFlow({ ...flow, error: 'This one is needed.' }); return; }
    if (finishNow && canFinish(values)) { flow.f.finish(values); close(); return; }
    advance(values);
  }
  function flowActions(): Row[] {
    if (!flow || !step) return [];
    const next = flow.f.steps[flow.step + 1];
    const typed = !!q.trim();
    const adding = !!step.many && typed; // Enter adds this one and stays
    const out: Row[] = [];
    if (adding) out.push({ key: 'more', group: 'Then', icon: <Plus {...ic} />, title: `Add this ${step.label.toLowerCase().replace(/s$/, '')}`, keys: '↵', run: () => { flowEnter(false); return 'stay'; } });
    if (next) out.push({ key: 'next', group: 'Then', icon: <ArrowRight {...ic} />, title: `Next: ${next.label.toLowerCase()}${next.optional ? ' (optional)' : ''}`, keys: adding ? undefined : '↵', run: () => { flowEnter(false); return 'stay'; } });
    const here = flow.values[step.key] !== undefined || typed || step.optional;
    if (!next || canFinish({ ...flow.values, [step.key]: here ? true : undefined })) {
      out.push({ key: 'done', group: 'Then', icon: <SquareCheckBig {...ic} />, title: `Done: ${flow.f.done.toLowerCase()}`, keys: next || adding ? `${modKey}↵` : '↵', run: () => { flowEnter(true); return 'stay'; } });
    }
    return out;
  }
  function back() {
    if (!flow) { switchMode('search'); return; }
    if (flow.step === 0) { setFlow(null); setQ(''); return; }
    const prev = flow.f.steps[flow.step - 1];
    const values = { ...flow.values };
    const old = values[prev.key];
    delete values[prev.key];
    setFlow({ f: flow.f, step: flow.step - 1, values });
    setQ(typeof old === 'string' && !prev.options ? old : '');
  }

  function run(r: Row | undefined) {
    if (!r) return;
    const out: Outcome = r.run();
    if (out === 'stay') return;
    if (out && 'flow' in out) { if (mode !== 'cmd') setMode('cmd'); startFlow(out.flow); return; }
    if (out && 'mode' in out) { switchMode(out.mode, out.text ?? ''); return; }
    close();
  }

  function addNow(open: boolean) {
    const id = submitBatch(batch);
    if (!id) return;
    // Added: the kept text is done with (closing doesn't keep it for next time).
    drafts.add = '';
    try { localStorage.removeItem(ADD_DRAFT); } catch { /* not kept */ }
    setQ('');
    if (open) setUI({ openTask: id, routine: false });
    close();
  }
  const insert = (text: string) => {
    setQ((cur) => `${cur}${cur && !cur.endsWith(' ') ? ' ' : ''}${text} `);
    requestAnimationFrame(() => { const el = addInput.current; if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } });
  };

  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setSel(Math.min(rows.length - 1, safeSel + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSel(Math.max(0, safeSel - 1)); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      if (flow) flowEnter(e.metaKey || e.ctrlKey);
      else run(rows[safeSel]);
    } else if (e.key === 'Tab' && !flow) { e.preventDefault(); cycle(e.shiftKey); }
    else if (e.key === 'Backspace' && !q && mode !== 'search') { e.preventDefault(); back(); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
  };

  const placeholder = flow && step ? step.placeholder : mode === 'cmd' ? 'Type a command…' : 'Search, or type + to add a task, > for a command';
  const groupCount = (g: string) => rows.filter((r) => r.group === g).length;

  return (
    <div className="scrim search-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div ref={dialog} className="search-pop palette" role="dialog" aria-modal="true" aria-label="Search">
        <div className="pal-modes" role="tablist" aria-label="Mode">
          {([['search', <SearchIcon {...ic} size={14} />, 'Search', ''], ['add', <Plus {...ic} size={14} />, 'Add task', '+'], ['cmd', <Terminal {...ic} size={14} />, 'Command', '>']] as const).map(([m, icon, label, key]) => (
            <button key={m} role="tab" aria-selected={mode === m} className="pal-mode" onMouseDown={(e) => e.preventDefault()} onClick={() => switchMode(m)}>{icon}{label}{key && <kbd>{key}</kbd>}</button>
          ))}
          <span className="pal-hint"><kbd>Tab</kbd> switches</span>
          <button className="iconbtn pal-close" aria-label="Close search" title="Close (Esc)" onClick={close}><X {...ic} size={15} /></button>
        </div>
        {flow && step && (
          <div className="pal-crumbs">
            <span>&gt; {flow.f.title}</span><span aria-hidden>›</span><b>{step.label}</b><span className="spacer" />
            <span className="mono">{flow.step + 1} of {flow.f.steps.length}</span>
          </div>
        )}
        {mode === 'add' ? (
          <div className="search-input pal-input">
            <Plus {...ic} size={17} />
            <SmartInput
              id="palette-add" value={q} onChange={setQ} autoFocus ariaLabel="Add a task" placeholder="Read chapter 3 do fri for 1h wr39" inputRef={addInput}
              onEnter={(e) => addNow(e.metaKey || e.ctrlKey)}
              onKeyDown={(e) => {
                if (e.key === 'Backspace' && !q) { e.preventDefault(); switchMode('search'); }
                else if (e.key === 'Tab') { e.preventDefault(); cycle(e.shiftKey); }
                else if (e.key === '/' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); setCheat(!cheat); }
                else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
              }}
            />
          </div>
        ) : (
          <div className="search-input pal-input">
            {flow && step ? step.icon : mode === 'cmd' ? <Terminal {...ic} size={17} /> : <SearchIcon {...ic} size={17} />}
            <input
              ref={input} autoFocus value={q} dir="auto" autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} placeholder={placeholder} aria-label={flow && step ? step.label : mode === 'cmd' ? 'Command' : 'Search'}
              role="combobox" aria-expanded="true" aria-controls="pal-list" aria-activedescendant={rows[safeSel] ? `pal-${safeSel}` : undefined}
              onChange={(e) => {
                const v = e.target.value;
                if (mode === 'search' && !q && (v === '+' || v === '>')) { switchMode(v === '+' ? 'add' : 'cmd'); return; }
                if (mode === 'search' && v.startsWith('>') && !q) { switchMode('cmd', v.slice(1)); return; }
                setQ(v);
                if (flow?.error) setFlow({ ...flow, error: undefined });
              }}
              onKeyDown={onKey}
            />
          </div>
        )}
        {flow?.error && <p className="pal-error" role="alert">{flow.error}</p>}

        <div className="pal-body" ref={list} id="pal-list" role="listbox">
          {flow && step && <div className="pal-preview">{flow.f.preview(flow.values, q, step)}</div>}
          {mode === 'add' && (!q.trim() || cheat) && <CheatSheet onInsert={insert} />}
          {mode === 'add' && q.trim() && (
            <div className="pal-preview">
              <div className="pal-card"><div className="pal-card-h">Will add</div><BatchPreview items={batch} /></div>
              {!cheat && <p className="pal-also">Also: <code>due tue 5pm</code> <code>every mon wed</code> <code>#space</code> <code>"quoted title"</code> · <button type="button" className="linklike" onMouseDown={(e) => e.preventDefault()} onClick={() => setCheat(true)}>all options</button></p>}
            </div>
          )}
          {rows.map((r, i) => (
            <div key={r.key}>
              {(i === 0 || rows[i - 1].group !== r.group) && (
                <div className="pal-gh">{r.group}{r.group === 'Tasks' && <b>{groupCount('Tasks')}</b>}</div>
              )}
              <div id={`pal-${i}`} data-i={i} role="option" aria-selected={i === safeSel} className="pal-row"
                onMouseMove={() => i !== safeSel && setSel(i)} onMouseDown={(e) => e.preventDefault()} onClick={() => run(r)}>
                {r.color !== undefined ? <i className="dot" style={sc(r.color || undefined)} /> : <span className="pal-ri">{r.icon}</span>}
                <span className="pal-main"><span className="pal-title">{r.title}</span>{r.sub && <small>{r.sub}</small>}</span>
                {r.meta && <span className="pal-meta">{r.meta}</span>}
                {r.keys && <kbd>{r.keys}</kbd>}
              </div>
            </div>
          ))}
          {mode === 'search' && q.trim() && !rows.some((r) => r.group !== 'Commands') && (
            <p className="search-empty">Nothing matches “{q}”. Search ignores accents, so “hadith” finds Ḥadīth.</p>
          )}
          {mode === 'cmd' && !flow && !rows.length && <p className="search-empty">No command matches “{q}”.</p>}
        </div>

        <div className="search-foot">
          {mode === 'add' ? <>
            <span><kbd>↵</kbd> add</span><span><kbd>{modKey}↵</kbd> add and open</span><span><kbd>Tab</kbd> complete</span>
            <span><kbd>{modKey}/</kbd> all options</span>
          </> : flow ? <>
            <span><kbd>↵</kbd> {step?.options ? 'choose' : 'next'}</span><span><kbd>⌫</kbd> on empty: back a step</span><span><kbd>Esc</kbd> cancel</span>
          </> : <>
            <span><kbd>↑↓</kbd> move</span><span><kbd>↵</kbd> {mode === 'cmd' ? 'run' : 'open'}</span>
            {mode === 'search' ? <><span><kbd>+</kbd> add a task</span><span><kbd>&gt;</kbd> commands</span></> : <span><kbd>⌫</kbd> on empty: back to search</span>}
          </>}
        </div>
      </div>
    </div>
  );
}
