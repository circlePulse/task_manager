// The iPhone app's notes editor: the laptop's editor (same blocks, marks, task links and cards),
// shown in a web view on the phone's task page, so notes keep everything the laptop wrote.
// The app talks to it through `window.planner` and hears back on webkit.messageHandlers.planner:
//   app → page: setDoc(json), setTasks([{id, title, status}]), setTheme('dark'|'light'),
//               run(command, arg?, title?), setCard(pos, attrs), insertRef(id, title), insertFiles([{name, size, attachmentId}]), focus(), blur(), flush() → json
//   page → app: ready, change {doc}, height {h}, state {...}, focus {on}, caret {top, bottom},
//               ref {query} (typed "[["), holding {on}, editCard {pos, kind, href, title | name},
//               openTask {id}, openUrl {href}, openFile {id}
// The bar above the keyboard is native (ios/Planner/NotesEditor.swift) and sends commands here.
import { StrictMode, useEffect, useMemo, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import { NodeSelection, Selection, TextSelection } from '@tiptap/pm/state';
import '../styles/app.css';
import './notes.css';
import { store } from '../data/app';
import type { Task } from '../data/types';
import { editorHooks, noteExtensions, refQuery, sourceOf, titleOf } from '../ui/Editor';
import { BlockHandle, type HandleBridge } from '../ui/BlockHandle';
import { canonical as canon } from '../lib/doc';

/** The notes compared by content, without the empty line the editor keeps after a last list or card. */
function canonical(doc: unknown): string {
  const d = doc as { content?: { type?: string; content?: unknown[] }[] } | null;
  const last = d?.content?.[d.content.length - 1];
  if (d?.content && d.content.length > 1 && last?.type === 'paragraph' && !last.content?.length) return canon({ ...d, content: d.content.slice(0, -1) });
  return canon(doc ?? null);
}

type Msg = Record<string, unknown> & { type: string };
const post = (m: Msg) => {
  const h = (window as unknown as { webkit?: { messageHandlers?: { planner?: { postMessage: (m: unknown) => void } } } }).webkit?.messageHandlers?.planner;
  if (h) h.postMessage(m);
  else (window as unknown as { plannerLog?: Msg[] }).plannerLog?.push(m);
};

editorHooks.openTask = (id) => post({ type: 'openTask', id });
editorHooks.openFile = (id) => post({ type: 'openFile', id });

/** Words chosen (not a whole card): a link goes on them. */
const wordsChosen = (e: Editor) => e.state.selection instanceof TextSelection && !e.state.selection.empty;

/** In a table's first row, where a row above would go over its headings. */
function inTopRow(e: Editor): boolean {
  const { $from } = e.state.selection;
  for (let d = $from.depth; d > 0; d--) if ($from.node(d).type.name === 'tableRow') return $from.index(d - 1) === 0;
  return false;
}

/** What the bar shows as on: the kind of block the cursor is in, and the marks there. */
function stateOf(e: Editor): Msg {
  return {
    type: 'state',
    block: e.isActive('heading', { level: 2 }) ? 'title' : e.isActive('heading', { level: 3 }) ? 'heading' : 'text',
    bold: e.isActive('bold'), italic: e.isActive('italic'), strike: e.isActive('strike'), link: e.isActive('link'),
    checklist: e.isActive('taskList'), bullets: e.isActive('bulletList'), numbered: e.isActive('orderedList'), quote: e.isActive('blockquote'),
    selection: wordsChosen(e),
    table: e.isActive('table'), tableTop: inTopRow(e),
  };
}

function tableSize(e: Editor): { rows: number; columns: number } {
  const { $from } = e.state.selection;
  for (let d = $from.depth; d > 0; d--) {
    const n = $from.node(d);
    if (n.type.name === 'table') return { rows: n.childCount, columns: n.firstChild?.childCount ?? 0 };
  }
  return { rows: 0, columns: 0 };
}

function run(e: Editor, cmd: string, arg?: string, title?: string) {
  const c = e.chain().focus();
  switch (cmd) {
    case 'title': (e.isActive('heading', { level: 2 }) ? c.setParagraph() : c.clearNodes().setNode('heading', { level: 2 })).run(); break;
    case 'heading': (e.isActive('heading', { level: 3 }) ? c.setParagraph() : c.clearNodes().setNode('heading', { level: 3 })).run(); break;
    case 'text': c.setParagraph().run(); break;
    case 'bold': c.toggleBold().run(); break;
    case 'italic': c.toggleItalic().run(); break;
    case 'strike': c.toggleStrike().run(); break;
    case 'checklist': c.toggleTaskList().run(); break;
    case 'bullets': c.toggleBulletList().run(); break;
    case 'numbered': c.toggleOrderedList().run(); break;
    case 'quote': c.toggleBlockquote().run(); break;
    case 'divider': insertBlocks(e, [{ type: 'horizontalRule' }]); e.commands.focus(); break;
    // As "/" Table makes on the laptop: 3 by 3, the first row for headings, the cursor in its first box.
    case 'table': {
      const row = (type: string) => ({ type: 'tableRow', content: [0, 1, 2].map(() => ({ type, content: [{ type: 'paragraph' }] })) });
      insertBlocks(e, [{ type: 'table', content: [row('tableHeader'), row('tableCell'), row('tableCell')] }], true);
      e.commands.focus();
      break;
    }
    case 'rowAbove': c.addRowBefore().run(); break;
    case 'rowBelow': c.addRowAfter().run(); break;
    case 'columnBefore': c.addColumnBefore().run(); break;
    case 'columnAfter': c.addColumnAfter().run(); break;
    // The last row or column goes with its table.
    case 'deleteRow': if (tableSize(e).rows > 1) c.deleteRow().run(); else c.deleteTable().run(); break;
    case 'deleteColumn': if (tableSize(e).columns > 1) c.deleteColumn().run(); else c.deleteTable().run(); break;
    case 'deleteTable': c.deleteTable().run(); break;
    case 'unlink': c.extendMarkRange('link').unsetLink().run(); break;
    case 'link': {
      if (!arg) return;
      const href = /^[a-z][\w+.-]*:/i.test(arg) ? arg : `https://${arg}`;
      // Words chosen: they become the link. Nothing chosen: a link card, as "/" Link makes on the laptop.
      if (wordsChosen(e)) c.extendMarkRange('link').setLink({ href }).run();
      else {
        const card = { type: 'linkCard', attrs: { href, title: title?.trim() || titleOf(href), source: sourceOf(href) } };
        // A card is selected: the new one goes after it, not in its place.
        if (e.state.selection instanceof NodeSelection) c.insertContentAt(e.state.selection.to, card).run();
        else c.insertContent(card).run();
      }
      break;
    }
  }
}

/**
 * Put whole blocks (cards) in by the cursor: in place of the empty line it's on, else after the
 * block it's in, so a line, list or table is never split. The cursor goes to the line after them
 * (or, for a table, inside it).
 */
function insertBlocks(e: Editor, blocks: object[], inside = false) {
  const { $to } = e.state.selection;
  const top = $to.depth ? $to.node(1) : null;
  const end = $to.depth ? $to.after(1) : $to.pos, last = end >= e.state.doc.content.size;
  const empty = top?.type.name === 'paragraph' && !top.content.size;
  const from = empty ? $to.before(1) : end;
  e.chain()
    .insertContentAt({ from, to: end }, last ? [...blocks, { type: 'paragraph' }] : blocks)
    .command(({ tr }) => {
      const after = Math.min(tr.mapping.map(end), tr.doc.content.size);
      tr.setSelection(inside ? Selection.near(tr.doc.resolve(from + 1)) : Selection.near(tr.doc.resolve(after), last ? -1 : 1));
      return true;
    })
    .run();
}

function Notes({ initial }: { initial: unknown }) {
  const wrap = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const inRef = useRef(false);

  /** What the app has (canonical form): opening the notes, or a change that makes no difference, saves nothing. */
  const saved = useRef(canonical(initial ?? null));
  const save = (e: Editor) => {
    clearTimeout(saveTimer.current);
    saveTimer.current = undefined;
    const json = e.getJSON();
    const c = canonical(json);
    if (c === saved.current) return;
    saved.current = c;
    post({ type: 'change', doc: json });
  };
  const caret = (e: Editor) => {
    if (!e.isFocused) return;
    try {
      const c = e.view.coordsAtPos(e.state.selection.head);
      post({ type: 'caret', top: c.top + window.scrollY, bottom: c.bottom + window.scrollY });
    } catch { /* not laid out yet */ }
  };

  const editor = useEditor({
    textDirection: 'auto',
    extensions: noteExtensions('Write notes, a checklist, links…', false),
    content: (initial as object) ?? '',
    editorProps: { attributes: { spellcheck: 'true', autocorrect: 'on', autocapitalize: 'sentences' } },
    // The editor fills in defaults (a list's start number…): that's not an edit.
    onCreate: ({ editor: e }) => { saved.current = canonical(e.getJSON()); },
    onUpdate: ({ editor: e }) => {
      clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => save(e), 300);
      // "[[" typed: the app opens its Link a task sheet.
      const q = refQuery(e);
      if (q && !inRef.current) post({ type: 'ref', query: q.query });
      inRef.current = !!q;
    },
    onSelectionUpdate: ({ editor: e }) => { post(stateOf(e)); caret(e); },
    onTransaction: ({ editor: e }) => post(stateOf(e)),
    onFocus: ({ editor: e }) => { post({ type: 'focus', on: true }); post(stateOf(e)); setTimeout(() => caret(e), 50); },
    onBlur: ({ editor: e }) => { post({ type: 'focus', on: false }); if (saveTimer.current) save(e); },
  });

  const bridge = useMemo<HandleBridge>(() => ({
    holding: (on) => post({ type: 'holding', on }),
    reveal: (top, bottom) => post({ type: 'caret', top, bottom }),
    editCard: (pos, kind, attrs) => post({ type: 'editCard', pos, kind, ...attrs }),
  }), []);

  // The app's handle on the editor.
  useEffect(() => {
    if (!editor) return;
    const api = {
      setDoc: (doc: unknown) => {
        if (editor.isFocused) return; // never pull the text out from under the cursor
        saved.current = canonical(doc ?? null);
        editor.commands.setContent((doc as object) ?? '', { emitUpdate: false });
      },
      setTasks: (rows: Partial<Task>[]) => store.loadMemory('tasks', rows),
      setTheme: (t: 'dark' | 'light') => { document.documentElement.dataset.theme = t; },
      run: (cmd: string, arg?: string, title?: string) => run(editor, cmd, arg, title),
      /** The app's Edit link / Rename dialog answered: change the card at `pos`. */
      setCard: (pos: number, attrs: { href?: string; title?: string; name?: string }) => {
        const node = editor.state.doc.nodeAt(pos);
        if (!node || (node.type.name !== 'linkCard' && node.type.name !== 'fileCard')) return;
        const next = { ...node.attrs };
        if (node.type.name === 'linkCard' && attrs.href) {
          const href = /^[a-z][\w+.-]*:/i.test(attrs.href) ? attrs.href : `https://${attrs.href}`;
          Object.assign(next, { href, title: attrs.title?.trim() || titleOf(href), source: sourceOf(href) });
        }
        if (node.type.name === 'fileCard' && attrs.name?.trim()) next.name = attrs.name.trim();
        editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, next));
      },
      insertRef: (id: string, title: string) => {
        const q = refQuery(editor);
        const c = editor.chain().focus();
        if (q) c.deleteRange({ from: q.from, to: q.to });
        c.insertContent([{ type: 'taskRef', attrs: { id, title } }, { type: 'text', text: ' ' }]).run();
      },
      /** Files attached in the app: their cards, saved at once (the page may close right after). */
      insertFiles: (files: { name: string; size: string; attachmentId: string }[]) => {
        insertBlocks(editor, files.map((attrs) => ({ type: 'fileCard', attrs })));
        save(editor);
      },
      focus: () => editor.commands.focus('end'),
      blur: () => { editor.commands.blur(); (document.activeElement as HTMLElement | null)?.blur(); },
      /** Save now (the page is closing) and hand back the notes. */
      flush: () => { if (saveTimer.current) save(editor); return editor.getJSON(); },
      getJSON: () => editor.getJSON(),
    };
    (window as unknown as { planner: typeof api }).planner = api;
    post({ type: 'ready' });
  }, [editor]);

  // Tell the app how tall the notes are (it sizes the web view to fit, inside its own scrolling page).
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    let last = 0, frame = 0;
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        let h = el.getBoundingClientRect().bottom;
        for (const m of el.querySelectorAll('.block-menu')) h = Math.max(h, m.getBoundingClientRect().bottom + 12);
        h = Math.ceil(h + window.scrollY);
        if (h !== last) { last = h; post({ type: 'height', h }); }
      });
    };
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    const mo = new MutationObserver(measure);
    mo.observe(el, { childList: true, subtree: true });
    measure();
    return () => { ro.disconnect(); mo.disconnect(); };
  }, []);

  // Links open in the app (Safari for web links), not inside this view.
  useEffect(() => {
    const onClick = (ev: MouseEvent) => {
      const a = (ev.target as HTMLElement).closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a) return;
      ev.preventDefault();
      ev.stopPropagation();
      post({ type: 'openUrl', href: a.getAttribute('href') });
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, []);

  return (
    <div className="embed" ref={root}>
      <div className="editor" ref={wrap} style={{ position: 'relative' }}>
        <EditorContent editor={editor} />
        <BlockHandle editor={editor} wrap={wrap} touch bridge={bridge} />
      </div>
    </div>
  );
}

// The app can put the first notes in before the page loads (window.plannerInitial), to show at once.
const w = window as unknown as { plannerInitial?: { doc?: unknown; tasks?: Partial<Task>[]; theme?: string } };
const init = w.plannerInitial ?? {};
if (init.theme) document.documentElement.dataset.theme = init.theme;
if (init.tasks) store.loadMemory('tasks', init.tasks);
createRoot(document.getElementById('root')!).render(<StrictMode><Notes initial={init.doc ?? null} /></StrictMode>);
