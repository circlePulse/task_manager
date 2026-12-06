// The notes editor's block handle, as in Notion: hover a block (a paragraph, a heading, one item of
// a list, a card) and a ⋮⋮ handle appears at its left. Drag it to move the block; click it for a
// menu to turn the block into another kind, duplicate it or delete it.
import { useEffect, useRef, useState, type RefObject } from 'react';
import type { Editor } from '@tiptap/react';
import type { Node as PMNode } from '@tiptap/pm/model';
import { NodeSelection, Selection } from '@tiptap/pm/state';
import { Check, Copy, GripVertical, Trash2, ic } from './icons';

const LIST_ITEMS = new Set(['listItem', 'taskItem']);

/** The block at a document position: the innermost list item it's in, else the top-level block. */
function blockAt(doc: PMNode, pos: number): number | null {
  const $p = doc.resolve(Math.min(pos, doc.content.size));
  for (let d = $p.depth; d >= 1; d--) if (LIST_ITEMS.has($p.node(d).type.name)) return $p.before(d);
  if ($p.depth >= 1) return $p.before(1);
  return $p.nodeAfter ? pos : null;
}

/** What a block is now, for the menu's tick. */
function kindOf(doc: PMNode, pos: number): string {
  const n = doc.nodeAt(pos);
  if (!n) return '';
  if (n.type.name === 'taskItem') return 'checklist';
  if (n.type.name === 'listItem') return doc.resolve(pos).parent.type.name === 'orderedList' ? 'numbered' : 'bullets';
  if (n.type.name === 'heading') return n.attrs.level === 3 ? 'subheading' : 'heading';
  if (n.type.name === 'blockquote') return 'quote';
  if (n.type.name === 'paragraph') return 'text';
  return n.type.name;
}

type Chain = ReturnType<Editor['chain']>;
const TURN_INTO: { id: string; label: string; run: (c: Chain) => Chain }[] = [
  { id: 'text', label: 'Text', run: (c) => c.clearNodes() },
  { id: 'heading', label: 'Heading', run: (c) => c.clearNodes().setNode('heading', { level: 2 }) },
  { id: 'subheading', label: 'Subheading', run: (c) => c.clearNodes().setNode('heading', { level: 3 }) },
  { id: 'checklist', label: 'Checklist', run: (c) => c.clearNodes().toggleTaskList() },
  { id: 'bullets', label: 'Bulleted list', run: (c) => c.clearNodes().toggleBulletList() },
  { id: 'numbered', label: 'Numbered list', run: (c) => c.clearNodes().toggleOrderedList() },
  { id: 'quote', label: 'Quote', run: (c) => c.clearNodes().toggleBlockquote() },
];
/** Blocks that hold text can be turned into another kind; cards, tables and dividers can't. */
const TEXT_KINDS = new Set(['text', 'heading', 'subheading', 'checklist', 'bullets', 'numbered', 'quote']);

export function BlockHandle({ editor, wrap }: { editor: Editor | null; wrap: RefObject<HTMLDivElement | null> }) {
  const [at, setAt] = useState<{ pos: number; top: number } | null>(null);
  const [menu, setMenu] = useState<{ pos: number; top: number } | null>(null);
  const menuEl = useRef<HTMLDivElement>(null);
  const menuOpen = useRef(false);
  menuOpen.current = !!menu;

  // Follow the mouse: the block under it gets the handle.
  useEffect(() => {
    const el = wrap.current;
    if (!el || !editor) return;
    const onMove = (e: MouseEvent) => {
      if (menuOpen.current || !editor.isEditable) return;
      const view = editor.view;
      const r = (view.dom as HTMLElement).getBoundingClientRect();
      if (e.clientY < r.top || e.clientY > r.bottom) return;
      // Measure at the text's left edge, so hovering the margin by a block still finds it.
      const hit = view.posAtCoords({ left: Math.min(Math.max(e.clientX, r.left + 8), r.right - 8), top: e.clientY });
      if (!hit) return;
      const pos = blockAt(view.state.doc, hit.inside >= 0 ? hit.inside : hit.pos);
      if (pos === null) return;
      const dom = view.nodeDOM(pos);
      if (!(dom instanceof HTMLElement)) return;
      const top = dom.getBoundingClientRect().top - el.getBoundingClientRect().top;
      setAt((a) => (a && a.pos === pos && a.top === top ? a : { pos, top }));
    };
    const onLeave = () => { if (!menuOpen.current) setAt(null); };
    el.addEventListener('mousemove', onMove);
    el.addEventListener('mouseleave', onLeave);
    return () => { el.removeEventListener('mousemove', onMove); el.removeEventListener('mouseleave', onLeave); };
  }, [editor, wrap]);

  // The menu closes on a click elsewhere or Escape.
  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => { if (!menuEl.current?.contains(e.target as Node)) setMenu(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(null); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [menu]);

  // Content changed under the handle (typing, a move): place it again on the next mouse move.
  useEffect(() => {
    if (!editor) return;
    const reset = () => { if (!menuOpen.current) setAt(null); };
    editor.on('update', reset);
    return () => { editor.off('update', reset); };
  }, [editor]);

  if (!editor) return null;

  const onDragStart = (e: React.DragEvent) => {
    if (!at) return;
    const view = editor.view;
    const sel = NodeSelection.create(view.state.doc, at.pos);
    view.dispatch(view.state.tr.setSelection(sel));
    const slice = sel.content();
    const { dom, text } = view.serializeForClipboard(slice);
    e.dataTransfer.clearData();
    e.dataTransfer.setData('text/html', dom.innerHTML);
    e.dataTransfer.setData('text/plain', text);
    e.dataTransfer.effectAllowed = 'copyMove';
    const node = view.nodeDOM(at.pos);
    if (node instanceof HTMLElement) e.dataTransfer.setDragImage(node, 0, 0);
    // ProseMirror moves the block where it's dropped, and removes it from here.
    (view as unknown as { dragging: unknown }).dragging = { slice, move: true, node: sel };
    setMenu(null);
  };

  /** Put the cursor in the block, then run a change on it. */
  const onBlock = (pos: number, change: (c: Chain) => Chain) => {
    const view = editor.view;
    view.dispatch(view.state.tr.setSelection(Selection.near(view.state.doc.resolve(pos + 1))));
    change(editor.chain().focus()).run();
    setMenu(null);
  };

  const node = menu ? editor.state.doc.nodeAt(menu.pos) : null;
  const kind = menu ? kindOf(editor.state.doc, menu.pos) : '';

  return (
    <>
      {at && (
        <button type="button" className="block-handle" style={{ top: at.top }} draggable
          aria-label="Drag to move this block, or click for options" title="Drag to move · click for options"
          onDragStart={onDragStart} onDragEnd={() => setAt(null)}
          onClick={() => setMenu(menu ? null : at)}>
          <GripVertical {...ic} size={14} />
        </button>
      )}
      {menu && node && (
        <div ref={menuEl} className="slash-menu block-menu" role="menu" style={{ left: 0, top: menu.top + 24 }}>
          {TEXT_KINDS.has(kind) && <>
            <div className="menu-h">Turn into</div>
            {TURN_INTO.map((t) => (
              <button key={t.id} role="menuitem" onMouseDown={(ev) => { ev.preventDefault(); onBlock(menu.pos, t.run); }}>
                <span className="opt-label">{t.label}</span>{t.id === kind && <Check {...ic} size={13} />}
              </button>
            ))}
            <div className="menu-sep" />
          </>}
          <button role="menuitem" onMouseDown={(ev) => {
            ev.preventDefault();
            editor.chain().focus().insertContentAt(menu.pos + node.nodeSize, node.toJSON()).run();
            setMenu(null);
          }}><span className="opt-label"><Copy {...ic} size={13} /> Duplicate</span></button>
          <button role="menuitem" className="danger" onMouseDown={(ev) => {
            ev.preventDefault();
            editor.chain().focus().deleteRange({ from: menu.pos, to: menu.pos + node.nodeSize }).run();
            setMenu(null); setAt(null);
          }}><span className="opt-label"><Trash2 {...ic} size={13} /> Delete</span></button>
        </div>
      )}
    </>
  );
}
