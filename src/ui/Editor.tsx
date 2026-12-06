// The task page body: a block editor with "/" commands (spec §3.8).
// Every block gets dir="auto" (TipTap's textDirection), so Arabic lays out right to left.
import { useEffect, useMemo, useRef, useState } from 'react';
import { EditorContent, Extension, Node, NodeViewWrapper, ReactNodeViewRenderer, mergeAttributes, useEditor, type Editor as TEditor, type NodeViewProps } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { TaskList } from '@tiptap/extension-task-list';
import { TaskItem } from '@tiptap/extension-task-item';
import { Placeholder } from '@tiptap/extension-placeholder';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import { Plugin } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { fmtSize, openAttachment, uploadAttachment } from '../data/files';
import { BlockHandle } from './BlockHandle';
import { courseById, now, spaceById, store, useStore } from '../data/app';
import { searchTasks } from '../lib/search';
import { canonical } from '../lib/doc';
import { doLabel, ymd } from '../lib/dates';
import { setUI, toast } from './state';
import { ArrowUpRight, FileText, Link2, ic } from './icons';
import { askText } from './dialog';

// ---------- what taps on links, files and task references do ----------

/** The laptop opens these in place; the phone's embedded editor (src/embed) hands them to the app. */
export const editorHooks = {
  openTask: (id: string) => setUI({ openTask: id }),
  openFile: (attachmentId: string) => { openAttachment(attachmentId).catch((e) => toast(String(e.message ?? e))); },
};

// ---------- link cards ----------

const SOURCES: [RegExp, string][] = [
  [/edstem\.org/, 'Ed Discussion'], [/canvas\./, 'Canvas'], [/piazza\.com/, 'Piazza'], [/gradescope\./, 'Gradescope'],
  [/docs\.google\./, 'Google Docs'], [/drive\.google\./, 'Google Drive'], [/youtube\.com|youtu\.be/, 'YouTube'],
  [/github\.com/, 'GitHub'], [/notion\.(so|site)/, 'Notion'], [/uci\.edu/, 'UCI'], [/wikipedia\.org/, 'Wikipedia'],
];
export function sourceOf(href: string): string {
  try {
    const host = new URL(href).hostname.replace(/^www\./, '');
    return SOURCES.find(([re]) => re.test(host))?.[1] ?? host;
  } catch {
    return '';
  }
}
export function titleOf(href: string): string {
  try {
    const u = new URL(href);
    const last = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() ?? '');
    return last ? last.replace(/[-_]+/g, ' ').replace(/\.\w+$/, '') : u.hostname.replace(/^www\./, '');
  } catch {
    return href;
  }
}

function LinkCardView({ node, updateAttributes, selected }: NodeViewProps) {
  const { href, title, source } = node.attrs as { href: string; title: string; source: string };
  return (
    <NodeViewWrapper>
      <a className="linkcard" href={href || undefined} target="_blank" rel="noreferrer" contentEditable={false}
        onClick={(e) => { if (!href) e.preventDefault(); }}
        onDoubleClick={async (e) => {
          e.preventDefault();
          const t = await askText({ title: 'Rename link', label: 'Title', initial: title, ok: 'Rename' });
          if (t !== null) updateAttributes({ title: t });
        }}>
        <span className="tile" aria-hidden><ArrowUpRight {...ic} size={15} /></span>
        <span className="t" dir="auto">{title || href}</span>
        <span className="s">{source}</span>
        {selected && <span className="s">double-click to rename</span>}
      </a>
    </NodeViewWrapper>
  );
}

const LinkCard = Node.create({
  name: 'linkCard',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes: () => ({ href: { default: '' }, title: { default: '' }, source: { default: '' } }),
  parseHTML: () => [{ tag: 'div[data-link-card]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-link-card': '' })],
  addNodeView: () => ReactNodeViewRenderer(LinkCardView),
});

// ---------- file cards ----------

function FileCardView({ node }: NodeViewProps) {
  const { name, size, attachmentId } = node.attrs as { name: string; size: string; attachmentId: string };
  return (
    <NodeViewWrapper>
      <div className="filecard" contentEditable={false} role="button" tabIndex={0}
        onClick={() => attachmentId ? editorHooks.openFile(attachmentId) : toast('Sample file: nothing to open.')}>
        <span className="tile" aria-hidden><FileText {...ic} size={15} /></span>
        <span className="t">{name}</span>
        <span className="s">{size}</span>
      </div>
    </NodeViewWrapper>
  );
}

const FileCard = Node.create({
  name: 'fileCard',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes: () => ({ name: { default: '' }, size: { default: '' }, attachmentId: { default: '' } }),
  parseHTML: () => [{ tag: 'div[data-file-card]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-file-card': '' })],
  addNodeView: () => ReactNodeViewRenderer(FileCardView),
});

// ---------- references to other tasks ----------

function TaskRefView({ node }: NodeViewProps) {
  const { id, title } = node.attrs as { id: string; title: string };
  const t = useStore((s) => s.get('tasks', id));
  return (
    <NodeViewWrapper as="span" className="taskref-wrap">
      <span className={`taskref${t?.status === 'done' ? ' done' : ''}${t ? '' : ' gone'}`} contentEditable={false} dir="auto"
        role="link" tabIndex={-1} title={t ? 'Open this task' : 'This task was deleted'}
        onClick={() => { if (t) editorHooks.openTask(id); }}>
        <Link2 {...ic} size={12} />{t?.title ?? title}
      </span>
    </NodeViewWrapper>
  );
}

const TaskRef = Node.create({
  name: 'taskRef',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addAttributes: () => ({ id: { default: '' }, title: { default: '' } }),
  parseHTML: () => [{ tag: 'span[data-task-ref]' }],
  renderHTML: ({ HTMLAttributes, node }) => ['span', mergeAttributes(HTMLAttributes, { 'data-task-ref': '' }), node.attrs.title],
  renderText: ({ node }) => `[[${node.attrs.title}]]`,
  addNodeView: () => ReactNodeViewRenderer(TaskRefView),
});

/** "[[query" typed just before the cursor: pick a task to refer to. */
export function refQuery(e: TEditor): { query: string; from: number; to: number } | null {
  const { $from, empty } = e.state.selection;
  if (!empty) return null;
  const text = $from.parent.textBetween(0, $from.parentOffset, undefined, '￼');
  const m = /\[\[([^[\]￼]{0,60})$/.exec(text);
  if (!m) return null;
  return { query: m[1], from: $from.pos - m[0].length, to: $from.pos };
}

/** Tasks to offer for a reference: matches for the query, or open tasks soonest first. */
function refCandidates(query: string, selfId: string): Cmd[] {
  const today = ymd(now());
  const items = store.all('tasks').filter((t) => t.id !== selfId)
    .map((task) => ({ task, className: courseById(task.courseId)?.name, spaceName: spaceById(task.spaceId)?.name }));
  const found = query.trim()
    ? searchTasks(items, query, today, 8).map((r) => r.task)
    : items.map((i) => i.task).filter((t) => t.status === 'open')
      .sort((a, b) => (a.doDate ?? '9').localeCompare(b.doDate ?? '9') || (a.dueAt ?? '9').localeCompare(b.dueAt ?? '9')).slice(0, 8);
  return found.map((t) => ({
    id: t.id,
    label: t.title,
    hint: t.status === 'done' ? 'done' : t.doDate ? doLabel(t.doDate, today) : courseById(t.courseId)?.alias ?? '',
    run: (e: TEditor) => e.chain().focus().insertContent([{ type: 'taskRef', attrs: { id: t.id, title: t.title } }, { type: 'text', text: ' ' }]).run(),
  }));
}

// ---------- "x of y" above each checklist ----------

const ChecklistCount = Extension.create({
  name: 'checklistCount',
  addProseMirrorPlugins() {
    return [new Plugin({
      props: {
        decorations(state) {
          const decos: Decoration[] = [];
          state.doc.descendants((node, pos) => {
            if (node.type.name !== 'taskList') return true;
            let done = 0, all = 0;
            node.forEach((item) => { all++; if (item.attrs.checked) done++; });
            // Like "Checklist 2 of 4": put the count after a heading right above the list.
            const $pos = state.doc.resolve(pos);
            const prev = $pos.index() > 0 ? $pos.parent.child($pos.index() - 1) : null;
            const inline = prev?.type.name === 'heading';
            decos.push(Decoration.widget(inline ? pos - 1 : pos, () => {
              const el = document.createElement(inline ? 'span' : 'div');
              el.className = inline ? 'checkcount-inline' : 'checkcount';
              el.textContent = inline ? `${done} of ${all}` : `${done} of ${all} done`;
              el.contentEditable = 'false';
              return el;
            }, { side: inline ? 1 : -1, key: `cc-${pos}-${done}-${all}-${inline}` }));
            return false;
          });
          return DecorationSet.create(state.doc, decos);
        },
      },
    })];
  },
});

// ---------- slash menu ----------

interface Cmd { id: string; label: string; hint: string; run: (e: TEditor) => void }

function slashCommands(onFile: () => void): Cmd[] {
  return [
    { id: 'heading', label: 'Heading', hint: 'h', run: (e) => e.chain().focus().setNode('heading', { level: 2 }).run() },
    { id: 'subheading', label: 'Subheading', hint: 'h3', run: (e) => e.chain().focus().setNode('heading', { level: 3 }).run() },
    { id: 'checklist', label: 'Checklist', hint: '[]', run: (e) => e.chain().focus().toggleTaskList().run() },
    { id: 'bullets', label: 'Bulleted list', hint: '-', run: (e) => e.chain().focus().toggleBulletList().run() },
    { id: 'numbers', label: 'Numbered list', hint: '1.', run: (e) => e.chain().focus().toggleOrderedList().run() },
    {
      id: 'link', label: 'Link', hint: 'card',
      run: async (e) => {
        const raw = await askText({ title: 'Add a link', label: 'Link', placeholder: 'https://…', ok: 'Add link' });
        if (!raw) return;
        const href = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
        e.chain().focus().insertContent({ type: 'linkCard', attrs: { href, title: titleOf(href), source: sourceOf(href) } }).run();
      },
    },
    { id: 'file', label: 'File', hint: 'attach', run: () => onFile() },
    { id: 'task', label: 'Link to a task', hint: '[[', run: (e) => e.chain().focus().insertContent('[[').run() },
    { id: 'quote', label: 'Quote', hint: '>', run: (e) => e.chain().focus().toggleBlockquote().run() },
    { id: 'table', label: 'Table', hint: '3×3', run: (e) => e.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run() },
    { id: 'divider', label: 'Divider', hint: '---', run: (e) => e.chain().focus().setHorizontalRule().run() },
  ];
}

/** The "/query" typed at the start of the current block, if any. */
function slashQuery(e: TEditor): { query: string; from: number; to: number } | null {
  const { $from, empty } = e.state.selection;
  if (!empty) return null;
  const text = $from.parent.textBetween(0, $from.parentOffset, undefined, '￼');
  const m = /^\/(\w*)$/.exec(text);
  if (!m) return null;
  return { query: m[1].toLowerCase(), from: $from.start(), to: $from.pos };
}

// ---------- editor ----------

/** The notes' blocks and marks: the same on the laptop and in the phone's embedded editor. */
export function noteExtensions(placeholder: string, openOnClick = true) {
  return [
    StarterKit.configure({ heading: { levels: [2, 3] }, link: { openOnClick, autolink: true } }),
    TaskList,
    TaskItem.configure({ nested: true }),
    Placeholder.configure({ placeholder }),
    Table.configure({ resizable: false }),
    TableRow, TableHeader, TableCell,
    LinkCard, FileCard, ChecklistCount, TaskRef,
  ];
}

export function DocEditor({ taskId, doc, onChange }: { taskId: string; doc: unknown; onChange: (json: unknown) => void }) {
  const fileInput = useRef<HTMLInputElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<{ kind: 'slash' | 'ref'; query: string; from: number; to: number; x: number; y: number } | null>(null);
  const [sel, setSel] = useState(0);
  const [isEmpty, setIsEmpty] = useState(true);
  const [conflict, setConflict] = useState(false);
  /** The other device's version, while you decide (undefined: no conflict). */
  const conflictRef = useRef<unknown>(undefined);
  // What this device saved (canonical form). An incoming version that matches one of these is
  // our own save coming back from the server, not an edit from another device.
  const lastSaved = useRef<string>(canonical(doc ?? null));
  const recentSaves = useRef<string[]>([]);
  const remember = (json: unknown) => {
    lastSaved.current = canonical(json);
    recentSaves.current = [lastSaved.current, ...recentSaves.current].slice(0, 20);
  };
  const saveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const commands = useMemo(() => slashCommands(() => fileInput.current?.click()), []);
  const filtered = !menu ? [] : menu.kind === 'ref' ? refCandidates(menu.query, taskId)
    : commands.filter((c) => c.label.toLowerCase().includes(menu.query) || c.id.startsWith(menu.query));
  // Keep the chosen item in view as ↑ ↓ move through a long list.
  useEffect(() => { wrap.current?.querySelector<HTMLElement>('.slash-menu [aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [sel, menu]);
  const menuRef = useRef({ menu, filtered, sel });
  menuRef.current = { menu, filtered, sel };

  const runCmd = (e: TEditor, c: Cmd) => {
    const m = menuRef.current.menu;
    if (m) e.chain().focus().deleteRange({ from: m.from, to: m.to }).run();
    setMenu(null);
    c.run(e);
  };

  const editor = useEditor({
    textDirection: 'auto',
    extensions: noteExtensions('Type / to add a heading, link, checklist, file, table or quote'),
    content: (doc as object) ?? '',
    editorProps: {
      handleKeyDown: (_view, ev) => {
        const { menu: m, filtered: f, sel: s } = menuRef.current;
        if (!m || !f.length) return false;
        if (ev.key === 'ArrowDown') { setSel((s + 1) % f.length); return true; }
        if (ev.key === 'ArrowUp') { setSel((s - 1 + f.length) % f.length); return true; }
        if (ev.key === 'Enter' || ev.key === 'Tab') { runCmd(editorRef.current!, f[s]); return true; }
        if (ev.key === 'Escape') { setMenu(null); return true; }
        return false;
      },
      handlePaste: (_view, ev) => {
        // A bare URL pasted on an empty line becomes a link card.
        const text = ev.clipboardData?.getData('text/plain')?.trim();
        const e = editorRef.current;
        if (!e || !text || !/^https?:\/\/\S+$/.test(text)) return false;
        if (e.state.selection.$from.parent.textContent.length) return false;
        e.chain().focus().insertContent({ type: 'linkCard', attrs: { href: text, title: titleOf(text), source: sourceOf(text) } }).run();
        return true;
      },
    },
    onCreate: ({ editor: e }) => setIsEmpty(e.isEmpty),
    onUpdate: ({ editor: e }) => {
      setIsEmpty(e.isEmpty);
      const slash = slashQuery(e);
      const ref = slash ? null : refQuery(e);
      const q = slash ? { ...slash, kind: 'slash' as const } : ref ? { ...ref, kind: 'ref' as const } : null;
      if (q && wrap.current) {
        const c = e.view.coordsAtPos(q.to);
        const r = wrap.current.getBoundingClientRect();
        setMenu({ ...q, x: c.left - r.left, y: c.bottom - r.top + 6 });
        setSel(0);
      } else setMenu(null);
      clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => {
        if (conflictRef.current !== undefined) return; // wait for a decision before saving
        const json = e.getJSON();
        remember(json);
        onChange(json);
      }, 400);
    },
    onBlur: () => setTimeout(() => setMenu(null), 150),
  });
  const editorRef = useRef<TEditor | null>(null);
  editorRef.current = editor;

  // Save pending edits when the page closes.
  useEffect(() => () => {
    // With an undecided conflict, leave the other device's version in place.
    if (saveTimer.current && editorRef.current && !editorRef.current.isDestroyed && conflictRef.current === undefined) {
      clearTimeout(saveTimer.current);
      onChange(editorRef.current.getJSON());
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // A change from another device: apply it if you're not typing here. If you are, hold your
  // saves and ask which version to keep, so neither edit silently overwrites the other.
  useEffect(() => {
    if (!editor) return;
    const incoming = canonical(doc ?? null);
    if (incoming === lastSaved.current || recentSaves.current.includes(incoming)) return;
    // Already showing exactly this (say, the same edit made on both devices): nothing to ask.
    if (incoming === canonical(editor.getJSON())) { lastSaved.current = incoming; return; }
    if (!editor.isFocused && !conflictRef.current) {
      lastSaved.current = incoming;
      editor.commands.setContent((doc as object) ?? '', { emitUpdate: false });
    } else {
      conflictRef.current = doc ?? null;
      setConflict(true);
    }
  }, [doc, editor]);
  const resolve = (keep: 'mine' | 'theirs') => {
    const theirs = conflictRef.current;
    conflictRef.current = undefined;
    setConflict(false);
    if (!editor) return;
    if (keep === 'theirs') {
      lastSaved.current = canonical(theirs);
      editor.commands.setContent((theirs as object) ?? '', { emitUpdate: false });
    } else {
      const json = editor.getJSON();
      remember(json);
      onChange(json);
    }
  };

  const onFile = async (files: FileList | null) => {
    if (!files || !editor) return;
    for (const f of Array.from(files)) {
      try {
        toast(`Uploading ${f.name}…`);
        const id = await uploadAttachment(taskId, f);
        editor.chain().focus().insertContent({ type: 'fileCard', attrs: { name: f.name, size: fmtSize(f.size), attachmentId: id } }).run();
        toast(`Attached ${f.name}`);
      } catch (e) {
        toast(`Couldn't attach ${f.name}: ${(e as Error).message}`);
      }
    }
  };

  return (
    <div className="editor" ref={wrap} style={{ position: 'relative' }}
      onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); }}
      onDrop={(e) => { if (e.dataTransfer.files.length) { e.preventDefault(); void onFile(e.dataTransfer.files); } }}>
      {conflict && (
        <div className="conflict" role="alert">
          <span>These notes changed on another device while you were editing. Your edits here aren't saved until you choose.</span>
          <div className="row">
            <button className="btn small" onClick={() => resolve('theirs')}>Use the other version</button>
            <button className="btn small primary" onClick={() => resolve('mine')}>Keep mine</button>
          </div>
        </div>
      )}
      <EditorContent editor={editor} />
      {/* Hover a block for its handle: drag to move it, click to turn it into another kind. */}
      <BlockHandle editor={editor} wrap={wrap} />
      <input ref={fileInput} type="file" multiple hidden onChange={(e) => { void onFile(e.target.files); e.target.value = ''; }} />
      {menu && (filtered.length > 0 || menu.kind === 'ref') && (
        <div className={`slash-menu${menu.kind === 'ref' ? ' ref-menu' : ''}`} role="listbox" aria-label={menu.kind === 'ref' ? 'Link to a task' : 'Add a block'}
          style={{ left: Math.max(0, Math.min(menu.x, (wrap.current?.clientWidth ?? 300) - (menu.kind === 'ref' ? 300 : 230))), top: menu.y }}>
          {menu.kind === 'ref' && <div className="menu-h">{filtered.length ? 'Link to a task' : 'No task matches'}</div>}
          {filtered.map((c, i) => (
            <button key={c.id} role="option" aria-selected={i === sel} onMouseDown={(ev) => { ev.preventDefault(); runCmd(editor!, c); }} onMouseEnter={() => setSel(i)}>
              <span dir="auto" className="opt-label">{c.label}</span><small>{c.hint}</small>
            </button>
          ))}
        </div>
      )}
      {/* The space under the notes: a click there starts a new line at the end. */}
      {!isEmpty && <div className="editor-tail" aria-hidden onMouseDown={(ev) => {
        if (!editor) return;
        ev.preventDefault();
        const last = editor.state.doc.lastChild;
        const blankEnd = last?.type.name === 'paragraph' && !last.content.size;
        editor.chain().focus('end').run();
        if (!blankEnd) editor.chain().insertContentAt(editor.state.doc.content.size, { type: 'paragraph' }).focus('end').run();
      }} />}
    </div>
  );
}
