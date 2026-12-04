import { useEffect, useMemo, useRef, useState } from 'react';
import { now, useStore } from '../data/app';
import { searchTasks, type SearchItem } from '../lib/search';
import { doLabel, dueLabel, ymd } from '../lib/dates';
import { sc, useDialogFocus } from './common';
import { Search as SearchIcon, X, ic } from './icons';
import { getUI, setUI, useUI } from './state';

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
export const searchKey = isMac ? '⌘K' : 'Ctrl K';

/** The top bar's search button. */
export function SearchButton() {
  return (
    <button className="search-btn" onClick={() => setUI({ search: true })} aria-label="Search tasks" title={`Search tasks (${searchKey})`}>
      <SearchIcon {...ic} size={15} /><span className="search-label">Search tasks…</span><span className="kbd">{searchKey}</span>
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
  return <SearchPanel />;
}

function SearchPanel() {
  const dialog = useDialogFocus<HTMLDivElement>();
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const list = useRef<HTMLUListElement>(null);
  const tasks = useStore((s) => s.all('tasks'));
  const courses = useStore((s) => s.all('courses'));
  const spaces = useStore((s) => s.all('spaces'));
  const today = ymd(now());

  const items: SearchItem[] = useMemo(() => {
    const cm = new Map(courses.map((c) => [c.id, c.name]));
    const sm = new Map(spaces.map((s) => [s.id, s.name]));
    return tasks.map((t) => ({ task: t, className: t.courseId ? cm.get(t.courseId) : undefined, spaceName: t.spaceId ? sm.get(t.spaceId) : undefined }));
  }, [tasks, courses, spaces]);

  const results = useMemo(() => {
    if (q.trim()) return searchTasks(items, q, today);
    // Nothing typed yet: open tasks, soonest do day first, as a jump list.
    return items
      .filter((i) => i.task.status === 'open')
      .sort((a, b) => (a.task.doDate ?? '9').localeCompare(b.task.doDate ?? '9') || (a.task.dueAt ?? '9').localeCompare(b.task.dueAt ?? '9'))
      .slice(0, 8)
      .map((i) => ({ task: i.task, score: 0, snippet: undefined as string | undefined }));
  }, [items, q, today]);

  useEffect(() => setSel(0), [q]);
  useEffect(() => { list.current?.querySelector<HTMLElement>(`[data-i="${sel}"]`)?.scrollIntoView({ block: 'nearest' }); }, [sel]);

  const close = () => setUI({ search: false });
  const open = (id: string) => {
    const ui = getUI();
    setUI({ search: false, openTask: id, view: ui.view === 'routine' ? 'day' : ui.view });
  };
  const courseName = (id?: string) => courses.find((c) => c.id === id)?.name;
  const space = (id?: string) => spaces.find((s) => s.id === id);

  return (
    <div className="scrim search-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div ref={dialog} className="search-pop" role="dialog" aria-modal="true" aria-label="Search tasks">
        <div className="search-input">
          <SearchIcon {...ic} size={16} />
          <input
            autoFocus value={q} dir="auto" placeholder="Search tasks, notes, classes…" aria-label="Search tasks"
            role="combobox" aria-expanded="true" aria-controls="search-results" aria-activedescendant={results[sel] ? `sr-${results[sel].task.id}` : undefined}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(results.length - 1, s + 1)); }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
              else if (e.key === 'Enter' && results[sel]) { e.preventDefault(); open(results[sel].task.id); }
              else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
            }}
          />
          <button className="iconbtn" aria-label="Close search" onClick={close}><X {...ic} size={15} /></button>
        </div>
        <div className="label search-h">{q.trim() ? `${results.length} ${results.length === 1 ? 'task' : 'tasks'}` : 'Open tasks'}</div>
        <ul className="search-results" id="search-results" role="listbox" ref={list}>
          {results.map((r, i) => {
            const t = r.task;
            const sp = space(t.spaceId);
            return (
              <li key={t.id} id={`sr-${t.id}`} data-i={i} role="option" aria-selected={i === sel}
                className={t.status === 'done' ? 'done' : ''} onMouseMove={() => setSel(i)} onClick={() => open(t.id)}>
                <span className="dot" style={sc(sp?.color)} />
                <span className="sr-main">
                  <span className="sr-title" dir="auto">{t.title}</span>
                  {r.snippet && <span className="sr-snippet" dir="auto">{r.snippet}</span>}
                </span>
                <span className="sr-meta">
                  {courseName(t.courseId) ?? sp?.name}
                  {t.status === 'done' ? <span className="badge">Done</span>
                    : t.doDate ? <span className="mono">{doLabel(t.doDate, today)}</span>
                    : t.dueAt ? <span className="due">{dueLabel(t.dueAt, today)}</span>
                    : <span className="mono">Inbox</span>}
                </span>
              </li>
            );
          })}
          {!results.length && <li className="search-empty">No tasks match “{q}”. Search ignores accents, so “hadith” finds Ḥadīth.</li>}
        </ul>
        <div className="search-foot"><span><span className="kbd">↑</span> <span className="kbd">↓</span> to move</span><span><span className="kbd">Enter</span> to open</span><span><span className="kbd">Esc</span> to close</span></div>
      </div>
    </div>
  );
}
