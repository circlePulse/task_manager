// The notes editor's block handle, as in Notion: hover a block (a paragraph, a heading, one item of
// a list, a card) and a ⋮⋮ handle appears at its left. Drag it to move the block; click it for a
// menu to turn the block into another kind, duplicate it or delete it.
// On a touch screen (the phone's notes) there's no hover: the handle sits by the block you're
// typing in, drags with a finger, and its menu can also move the block up or down.
import { Fragment as Fragment2, forwardRef, useEffect, useRef, useState, type RefObject } from 'react';
import type { Editor } from '@tiptap/react';
import { Fragment, Slice, type Node as PMNode } from '@tiptap/pm/model';
import { NodeSelection, Selection } from '@tiptap/pm/state';
import { dropPoint } from '@tiptap/pm/transform';
import { ArrowDown, ArrowUp, Check, Copy, GripVertical, Pencil, Trash2, ic } from './icons';
import { askLink, askText } from './dialog';
import { fullHref, sourceOf, titleOf } from './Editor';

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
/** Shorter names for the phone's grid, as its Aa menu says them (Title, Heading, Text). */
const SHORT: Record<string, string> = { heading: 'Title', subheading: 'Heading', bullets: 'Bullets', numbered: 'Numbers' };
const TEXT_KINDS = new Set(['text', 'heading', 'subheading', 'checklist', 'bullets', 'numbered', 'quote']);

/** Move the block at `from` to just before or after the block under (x, y), as a drop would. */
function moveBlock(editor: Editor, from: number, x: number, y: number): boolean {
  const view = editor.view;
  const r = (view.dom as HTMLElement).getBoundingClientRect();
  const hit = view.posAtCoords({ left: Math.min(Math.max(x, r.left + 8), r.right - 8), top: Math.min(Math.max(y, r.top + 2), r.bottom - 2) });
  if (!hit) return false;
  const target = dropTarget(editor, hit.inside >= 0 ? hit.inside : hit.pos, y);
  if (target === null) return false;
  return moveTo(editor, from, target);
}

/** Where a block lands for a finger at y over the block at `pos`: before it, or after it below its middle. */
function dropTarget(editor: Editor, pos: number, y: number): number | null {
  const view = editor.view;
  const b = blockAt(view.state.doc, pos);
  if (b === null) return null;
  const n = view.state.doc.nodeAt(b);
  const dom = view.nodeDOM(b);
  if (!n || !(dom instanceof HTMLElement)) return null;
  const rect = dom.getBoundingClientRect();
  return y > rect.top + rect.height / 2 ? b + n.nodeSize : b;
}

function moveTo(editor: Editor, from: number, to: number): boolean {
  const view = editor.view;
  const doc = view.state.doc;
  const node = doc.nodeAt(from);
  if (!node || (to >= from && to <= from + node.nodeSize)) return false;
  const $from = doc.resolve(from);
  const list = LIST_ITEMS.has(node.type.name) ? $from.parent : null;
  // The last item of a list takes its list with it, so no empty list is left behind.
  const [delFrom, delTo] = list && list.childCount === 1 ? [$from.before(), $from.after()] : [from, from + node.nodeSize];
  const tr = view.state.tr.delete(delFrom, delTo);
  const pos = tr.mapping.map(to);
  // An item dropped outside a list of its kind stays the same kind (a numbered item stays numbered).
  const $to = tr.doc.resolve(pos);
  const slice = list && $to.parent.type !== list.type
    ? new Slice(Fragment.from(list.type.create(list.attrs, node)), 0, 0)
    : new Slice(Fragment.from(node), 0, 0);
  const at = dropPoint(tr.doc, pos, slice);
  if (at === null) return false;
  tr.replaceRange(at, at, slice);
  const $p = tr.doc.resolve(Math.min(tr.mapping.map(at, -1) + 1, tr.doc.content.size));
  tr.setSelection(Selection.near($p)).scrollIntoView();
  view.dispatch(tr);
  return true;
}

export interface HandleBridge {
  /** A finger is on the handle: the page around must not scroll it away. */
  holding?: (on: boolean) => void;
  /** The phone edits a link card (address, title) or renames a file card in its own dialog. */
  editCard?: (pos: number, kind: 'link' | 'file', attrs: Record<string, string>) => void;
  /** Keep this part of the page in view (the open menu), in the page's coordinates. */
  reveal?: (top: number, bottom: number) => void;
}

export function BlockHandle({ editor, wrap, touch = false, bridge }: { editor: Editor | null; wrap: RefObject<HTMLDivElement | null>; touch?: boolean; bridge?: HandleBridge }) {
  const [at, setAt] = useState<{ pos: number; top: number } | null>(null);
  const [menu, setMenu] = useState<{ pos: number; top: number } | null>(null);
  /** While dragging by finger: where the line shows the block will land. */
  const [line, setLine] = useState<number | null>(null);
  const menuEl = useRef<HTMLDivElement>(null);
  const handleEl = useRef<HTMLButtonElement>(null);
  const menuOpen = useRef(false);
  menuOpen.current = !!menu;
  const press = useRef<{ x: number; y: number; dragging: boolean } | null>(null);

  // Touch: the handle sits by the block the cursor is in, while you're editing.
  useEffect(() => {
    const el = wrap.current;
    if (!touch || !el || !editor) return;
    const place = () => {
      if (menuOpen.current || press.current) return;
      if (!editor.isFocused) { setAt(null); return; }
      const view = editor.view;
      const pos = blockAt(view.state.doc, view.state.selection.from);
      const dom = pos === null ? null : view.nodeDOM(pos);
      if (pos === null || !(dom instanceof HTMLElement)) { setAt(null); return; }
      // A table has row handles at its side (embed/TableTools.tsx): this one goes under them, by its + strip.
      const table = dom.querySelector(':scope > table');
      const top = (table ? table.getBoundingClientRect().bottom + 3 : dom.getBoundingClientRect().top) - el.getBoundingClientRect().top;
      setAt((a) => (a && a.pos === pos && a.top === top ? a : { pos, top }));
    };
    const blur = () => setTimeout(place, 0);
    editor.on('selectionUpdate', place);
    editor.on('update', place);
    editor.on('focus', place);
    editor.on('blur', blur);
    return () => { editor.off('selectionUpdate', place); editor.off('update', place); editor.off('focus', place); editor.off('blur', blur); };
  }, [editor, wrap, touch]);

  // Touching the handle or the menu mustn't take the cursor out of the notes (the keyboard would drop).
  useEffect(() => {
    if (!touch) return;
    const stop = (e: Event) => e.preventDefault();
    const els: HTMLElement[] = [];
    if (handleEl.current) els.push(handleEl.current);
    if (menuEl.current) els.push(menuEl.current);
    for (const x of els) x.addEventListener('touchstart', stop, { passive: false });
    return () => { for (const x of els) x.removeEventListener('touchstart', stop); };
  });

  // The open menu stays in view above the keyboard.
  useEffect(() => {
    if (!menu || !menuEl.current) return;
    const r = menuEl.current.getBoundingClientRect();
    bridge?.reveal?.(r.top + window.scrollY, r.bottom + window.scrollY);
  }, [menu, bridge]);

  // Follow the mouse: the block under it gets the handle.
  useEffect(() => {
    const el = wrap.current;
    if (touch || !el || !editor) return;
    // A block's hover row runs the full width of the page it's on (margins included), so the
    // mouse can travel left to the handle without losing it.
    let page: HTMLElement = el.parentElement ?? el;
    for (let p: HTMLElement | null = el.parentElement; p; p = p.parentElement) {
      const o = getComputedStyle(p).overflowY;
      if (o === 'auto' || o === 'scroll') { page = p; break; }
    }
    const onMove = (e: MouseEvent) => {
      if (menuOpen.current || !editor.isEditable) return;
      const view = editor.view;
      const r = (view.dom as HTMLElement).getBoundingClientRect();
      const pr = page.getBoundingClientRect();
      if (e.clientY < r.top || e.clientY > r.bottom || e.clientX < pr.left || e.clientX > pr.right) {
        if (!(e.target instanceof Node && handleEl.current?.contains(e.target))) setAt(null);
        return;
      }
      // Only the height matters: each line's row spans the whole page, so moving left across a
      // nested list's indents to reach the handle keeps the same item (measured at the right edge,
      // which is always inside the innermost item on that line).
      const hit = view.posAtCoords({ left: r.right - 4, top: e.clientY });
      if (!hit) return;
      const pos = blockAt(view.state.doc, hit.inside >= 0 ? hit.inside : hit.pos);
      if (pos === null) return;
      const dom = view.nodeDOM(pos);
      if (!(dom instanceof HTMLElement)) return;
      const top = dom.getBoundingClientRect().top - el.getBoundingClientRect().top;
      setAt((a) => (a && a.pos === pos && a.top === top ? a : { pos, top }));
    };
    const onLeave = () => { if (!menuOpen.current) setAt(null); };
    // Right-click on a link or file card: its block menu (edit, rename, duplicate, delete).
    const onContext = (e: MouseEvent) => {
      const card = (e.target as HTMLElement).closest?.('.linkcard, .filecard');
      if (!card) return;
      e.preventDefault();
      const view = editor.view;
      const cr = card.getBoundingClientRect();
      const hit = view.posAtCoords({ left: cr.left + cr.width / 2, top: cr.top + cr.height / 2 });
      if (!hit) return;
      const pos = blockAt(view.state.doc, hit.inside >= 0 ? hit.inside : hit.pos);
      const dom = pos === null ? null : view.nodeDOM(pos);
      if (pos === null || !(dom instanceof HTMLElement)) return;
      const top = dom.getBoundingClientRect().top - el.getBoundingClientRect().top;
      setAt({ pos, top });
      setMenu({ pos, top });
    };
    el.addEventListener('contextmenu', onContext);
    document.addEventListener('mousemove', onMove);
    page.addEventListener('mouseleave', onLeave);
    return () => { el.removeEventListener('contextmenu', onContext); document.removeEventListener('mousemove', onMove); page.removeEventListener('mouseleave', onLeave); };
  }, [editor, wrap, touch]);

  // The menu closes on a click elsewhere or Escape.
  useEffect(() => {
    if (!menu) return;
    const close = (e: Event) => {
      const t = e.target as Node;
      if (!menuEl.current?.contains(t) && !handleEl.current?.contains(t)) setMenu(null);
    };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(null); };
    document.addEventListener(touch ? 'pointerdown' : 'mousedown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener(touch ? 'pointerdown' : 'mousedown', close); document.removeEventListener('keydown', esc); };
  }, [menu]);

  // Content changed under the handle (typing, a move): place it again on the next mouse move.
  useEffect(() => {
    if (!editor) return;
    if (touch) return;
    const reset = () => { if (!menuOpen.current) setAt(null); };
    editor.on('update', reset);
    return () => { editor.off('update', reset); };
  }, [editor, touch]);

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

  // Touch: a tap opens the menu; a drag moves the block, with a line where it will land.
  const onPointerDown = (e: React.PointerEvent) => {
    if (!touch || !at) return;
    e.preventDefault();
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* a pointer that's already gone */ }
    press.current = { x: e.clientX, y: e.clientY, dragging: false };
    bridge?.holding?.(true);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const p = press.current;
    if (!touch || !p || !at) return;
    if (!p.dragging && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 6) return;
    p.dragging = true;
    setMenu(null);
    const view = editor.view;
    const r = (view.dom as HTMLElement).getBoundingClientRect();
    const hit = view.posAtCoords({ left: r.left + 12, top: Math.min(Math.max(e.clientY, r.top + 2), r.bottom - 2) });
    const to = hit ? dropTarget(editor, hit.inside >= 0 ? hit.inside : hit.pos, e.clientY) : null;
    if (to === null || !wrap.current) return;
    const $to = view.state.doc.resolve(to);
    const before = $to.nodeAfter ? view.nodeDOM(to) : null;
    const after = $to.nodeBefore ? view.nodeDOM(to - $to.nodeBefore.nodeSize) : null;
    const wr = wrap.current.getBoundingClientRect();
    const y = before instanceof HTMLElement ? before.getBoundingClientRect().top : after instanceof HTMLElement ? after.getBoundingClientRect().bottom : null;
    setLine(y === null ? null : y - wr.top - 1);
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const p = press.current;
    if (!touch || !p) return;
    press.current = null;
    bridge?.holding?.(false);
    setLine(null);
    if (!at) return;
    if (p.dragging) { moveBlock(editor, at.pos, editor.view.dom.getBoundingClientRect().left + 12, e.clientY); setAt(null); }
    else setMenu(menu ? null : at);
  };

  /** A menu item: on a touch screen it acts on lifting the finger (touches don't click here). */
  const act = (fn: () => void) => touch
    ? { onPointerUp: (ev: React.PointerEvent) => { ev.preventDefault(); fn(); } }
    : { onMouseDown: (ev: React.MouseEvent) => { ev.preventDefault(); fn(); } };

  const node = menu ? editor.state.doc.nodeAt(menu.pos) : null;
  const kind = menu ? kindOf(editor.state.doc, menu.pos) : '';
  const $menu = menu ? editor.state.doc.resolve(menu.pos) : null;
  const prevSize = $menu?.nodeBefore?.nodeSize;
  const nextAt = menu && node ? menu.pos + node.nodeSize : 0;
  const nextSize = menu && node ? editor.state.doc.resolve(nextAt).nodeAfter?.nodeSize : undefined;

  return (
    <>
      {at && (
        <button type="button" ref={handleEl} className={`block-handle${touch ? ' touch' : ''}${line !== null ? ' dragging' : ''}`} style={{ top: at.top }} draggable={!touch}
          aria-label="Drag to move this block, or click for options" title="Drag to move · click for options"
          onDragStart={onDragStart} onDragEnd={() => setAt(null)}
          onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp}
          onPointerCancel={() => { press.current = null; setLine(null); bridge?.holding?.(false); }}
          onClick={() => { if (!touch) setMenu(menu ? null : at); }}>
          <GripVertical {...ic} size={touch ? 16 : 14} />
        </button>
      )}
      {line !== null && <div className="block-drop-line" style={{ top: line }} />}
      {menu && node && touch && (
        // The phone: small enough to fit above the keyboard. The kinds of block in a grid, then
        // move up, move down, duplicate and delete.
        <div ref={menuEl} className="slash-menu block-menu touch" role="menu" style={{ left: 0, top: menu.top + 30 }}>
          {TEXT_KINDS.has(kind) && <>
            <div className="menu-h">Turn into</div>
            <div className="turn-grid">
              {TURN_INTO.map((t) => (
                <button key={t.id} role="menuitemradio" aria-checked={t.id === kind} className={t.id === kind ? 'on' : ''} {...act(() => onBlock(menu.pos, t.run))}>
                  {SHORT[t.id] ?? t.label}
                </button>
              ))}
            </div>
            <div className="menu-sep" />
          </>}
          {bridge?.editCard && (node.type.name === 'linkCard' || node.type.name === 'fileCard') && (
            <button role="menuitem" className="card-edit" {...act(() => {
              const isLink = node.type.name === 'linkCard';
              bridge.editCard!(menu.pos, isLink ? 'link' : 'file', isLink ? { href: node.attrs.href, title: node.attrs.title } : { name: node.attrs.name });
              setMenu(null);
            })}><Pencil {...ic} size={15} /> {node.type.name === 'linkCard' ? 'Edit link' : 'Rename'}</button>
          )}
          <div className="act-row">
            <button role="menuitem" aria-label="Move up" disabled={prevSize === undefined}
              {...act(() => { if (prevSize !== undefined) { moveTo(editor, menu.pos, menu.pos - prevSize); setMenu(null); } })}><ArrowUp {...ic} size={17} /></button>
            <button role="menuitem" aria-label="Move down" disabled={nextSize === undefined}
              {...act(() => { if (nextSize !== undefined) { moveTo(editor, menu.pos, nextAt + nextSize); setMenu(null); } })}><ArrowDown {...ic} size={17} /></button>
            <button role="menuitem" aria-label="Duplicate" {...act(() => {
              editor.chain().focus().insertContentAt(menu.pos + node.nodeSize, node.toJSON()).run();
              setMenu(null);
            })}><Copy {...ic} size={17} /></button>
            <button role="menuitem" aria-label="Delete" className="danger" {...act(() => {
              editor.chain().focus().deleteRange({ from: menu.pos, to: menu.pos + node.nodeSize }).run();
              setMenu(null); setAt(null);
            })}><Trash2 {...ic} size={17} /></button>
          </div>
        </div>
      )}
      {menu && node && !touch && <DeskMenu ref={menuEl} top={menu.top + 24} items={[
        ...(TEXT_KINDS.has(kind) ? TURN_INTO.map((t) => ({ id: t.id, label: t.label, group: 'Turn into', on: t.id === kind, run: () => onBlock(menu.pos, t.run) })) : []),
        ...(node.type.name === 'linkCard' ? [{ id: 'edit', label: 'Edit link…', group: 'Actions', icon: <Pencil {...ic} size={13} />, run: async () => {
          const at = menu.pos;
          setMenu(null);
          const got = await askLink({ title: 'Edit link', href: node.attrs.href, name: node.attrs.title, ok: 'Save' });
          if (!got) return;
          const href = fullHref(got.href);
          editor.chain().focus().command(({ tr }) => { tr.setNodeMarkup(at, undefined, { ...node.attrs, href, title: got.name || titleOf(href), source: sourceOf(href) }); return true; }).run();
        } }] : []),
        ...(node.type.name === 'fileCard' ? [{ id: 'rename', label: 'Rename…', group: 'Actions', icon: <Pencil {...ic} size={13} />, run: async () => {
          const at = menu.pos;
          setMenu(null);
          const name = await askText({ title: 'Rename file', label: 'Name', initial: node.attrs.name, ok: 'Rename' });
          if (name) editor.chain().focus().command(({ tr }) => { tr.setNodeMarkup(at, undefined, { ...node.attrs, name }); return true; }).run();
        } }] : []),
        { id: 'duplicate', label: 'Duplicate', group: 'Actions', icon: <Copy {...ic} size={13} />, run: () => {
          editor.chain().focus().insertContentAt(menu.pos + node.nodeSize, node.toJSON()).run();
          setMenu(null);
        } },
        { id: 'delete', label: 'Delete', group: 'Actions', danger: true, icon: <Trash2 {...ic} size={13} />, run: () => {
          editor.chain().focus().deleteRange({ from: menu.pos, to: menu.pos + node.nodeSize }).run();
          setMenu(null); setAt(null);
        } },
      ]} onClose={() => { setMenu(null); editor.commands.focus(); }} />}
    </>
  );
}

interface DeskItem { id: string; label: string; group: string; on?: boolean; danger?: boolean; icon?: React.ReactNode; run: () => void }

/** The laptop's block menu: type to search, ↑ ↓ and Enter to choose; the list scrolls inside a fixed height. */
const DeskMenu = forwardRef<HTMLDivElement, { top: number; items: DeskItem[]; onClose: () => void }>(function DeskMenu({ top, items, onClose }, ref) {
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const shown = items.filter((i) => i.label.toLowerCase().includes(q.trim().toLowerCase()));
  useEffect(() => { setSel(0); }, [q]);
  useEffect(() => { list.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [sel, q]);
  let group = '';
  return (
    <div ref={ref} className="slash-menu block-menu desk" role="menu" style={{ left: 0, top }}>
      <input className="menu-search" autoFocus placeholder="Search" value={q} aria-label="Search the block menu"
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => (s + 1) % Math.max(1, shown.length)); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => (s - 1 + shown.length) % Math.max(1, shown.length)); }
          else if (e.key === 'Enter') { e.preventDefault(); shown[sel]?.run(); }
          else if (e.key === 'Escape') { e.preventDefault(); onClose(); }
        }} />
      <div className="menu-scroll" ref={list}>
        {!shown.length && <div className="empty">Nothing matches</div>}
        {shown.map((i, n) => {
          const head = i.group !== group ? (group = i.group) : null;
          return (
            <Fragment2 key={i.id}>
              {head && <div className="menu-h">{head}</div>}
              <button role="menuitem" aria-selected={n === sel} className={i.danger ? 'danger' : ''}
                onMouseEnter={() => setSel(n)} onMouseDown={(ev) => { ev.preventDefault(); i.run(); }}>
                <span className="opt-label">{i.icon}{i.label}</span>{i.on && <Check {...ic} size={13} />}
              </button>
            </Fragment2>
          );
        })}
      </div>
    </div>
  );
});
