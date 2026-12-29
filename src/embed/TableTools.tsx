// A table's own buttons in the phone's notes (Omar's pick 2): while the cursor is in a table, a +
// strip along its end and its bottom adds a column or a row there, and a small handle on the
// cursor's row and column opens a menu to insert beside it or delete it.
import { useEffect, useRef, useState, type RefObject } from 'react';
import { Extension, type Editor } from '@tiptap/react';
import { Plugin, Selection, type EditorState, type Transaction } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { TableMap, addColumn, addRow, isInTable, removeColumn, removeRow, selectedRect } from '@tiptap/pm/tables';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, EllipsisVertical, Plus, Trash2, ic } from '../ui/icons';
import type { HandleBridge } from '../ui/BlockHandle';

/** Marks the table and the box the cursor is in, for their looks (notes.css). */
export const ActiveTable = Extension.create({
  name: 'activeTable',
  addProseMirrorPlugins: () => [new Plugin({ props: { decorations: (state) => {
    const { $from } = state.selection;
    const decos: Decoration[] = [];
    for (let d = $from.depth; d > 0; d--) {
      const n = $from.node(d), role = n.type.spec.tableRole;
      const mark = role === 'table' ? 'table-on' : role === 'cell' || role === 'header_cell' ? 'box-on' : null;
      if (mark) decos.push(Decoration.node($from.before(d), $from.after(d), { class: mark }));
    }
    return DecorationSet.create(state.doc, decos);
  } } })],
});

type Op = 'insertRow' | 'insertColumn' | 'deleteRow' | 'deleteColumn';

/** Change the cursor's table at row or column `n`, with the cursor going to the new one. */
export function tableOp(state: EditorState, op: Op, n: number): Transaction | null {
  if (!isInTable(state)) return null;
  const rect = selectedRect(state), { map, tableStart: start, table } = rect, tr = state.tr;
  // The last row or column goes with its table.
  if ((op === 'deleteRow' && map.height === 1) || (op === 'deleteColumn' && map.width === 1)) return tr.delete(start - 1, start - 1 + table.nodeSize);
  if (op === 'insertRow') addRow(tr, rect, n);
  if (op === 'insertColumn') addColumn(tr, rect, n);
  if (op === 'deleteRow') removeRow(tr, rect, n);
  if (op === 'deleteColumn') removeColumn(tr, rect, n);
  const now = tr.doc.nodeAt(start - 1)!, m = TableMap.get(now);
  const row = Math.min(op === 'insertRow' ? n : rect.top, m.height - 1), col = Math.min(op === 'insertColumn' ? n : rect.left, m.width - 1);
  return tr.setSelection(Selection.near(tr.doc.resolve(start + m.positionAt(row, col, now) + 1)));
}

/** Where the table, and the cursor's row and column in it, are on the page. */
interface Spot {
  left: number; top: number; width: number; height: number;
  rowMid: number; colMid: number;
  row: number; col: number; rows: number; cols: number;
  /** Its top row is headings: nothing goes above it. */
  heads: boolean;
}

function spotOf(editor: Editor, wrap: HTMLElement): Spot | null {
  if (!editor.isFocused || !isInTable(editor.state)) return null;
  const { top, left, map, tableStart, table } = selectedRect(editor.state);
  const box = editor.view.nodeDOM(tableStart + map.map[top * map.width + left]);
  const t = box instanceof HTMLElement ? box.closest('table') : null;
  if (!(box instanceof HTMLElement) || !t) return null;
  const w = wrap.getBoundingClientRect(), r = t.getBoundingClientRect(), b = box.getBoundingClientRect(), line = box.parentElement!.getBoundingClientRect();
  return {
    left: r.left - w.left, top: r.top - w.top, width: r.width, height: r.height,
    rowMid: line.top - w.top + line.height / 2, colMid: b.left - w.left + b.width / 2,
    row: top, col: left, rows: map.height, cols: map.width,
    heads: table.firstChild?.firstChild?.type.spec.tableRole === 'header_cell',
  };
}

export function TableTools({ editor, wrap, bridge }: { editor: Editor | null; wrap: RefObject<HTMLDivElement | null>; bridge?: HandleBridge }) {
  const [at, setAt] = useState<Spot | null>(null);
  const [menu, setMenu] = useState<'row' | 'column' | null>(null);
  const tools = useRef<HTMLDivElement>(null);
  const menuEl = useRef<HTMLDivElement>(null);

  // Follow the cursor, and the table as it grows. Typing or moving the cursor puts the menu away.
  useEffect(() => {
    const el = wrap.current;
    if (!editor || !el) return;
    let last = '';
    const place = () => {
      const s = spotOf(editor, el), key = JSON.stringify(s);
      if (key !== last) { last = key; setAt(s); }
    };
    const moved = () => { setMenu(null); place(); };
    const blur = () => setTimeout(moved, 0);
    editor.on('selectionUpdate', moved);
    editor.on('update', moved);
    editor.on('focus', place);
    editor.on('blur', blur);
    const ro = new ResizeObserver(place);
    ro.observe(editor.view.dom);
    return () => { editor.off('selectionUpdate', moved); editor.off('update', moved); editor.off('focus', place); editor.off('blur', blur); ro.disconnect(); };
  }, [editor, wrap]);

  // Touching a button mustn't take the cursor out of the notes (the keyboard would drop).
  useEffect(() => {
    const el = tools.current;
    if (!el) return;
    const stop = (e: Event) => e.preventDefault();
    el.addEventListener('touchstart', stop, { passive: false });
    el.addEventListener('mousedown', stop);
    return () => { el.removeEventListener('touchstart', stop); el.removeEventListener('mousedown', stop); };
  });

  // The open menu stays in view above the keyboard, and closes on a touch elsewhere.
  useEffect(() => {
    if (!menu || !menuEl.current) return;
    const r = menuEl.current.getBoundingClientRect();
    bridge?.reveal?.(r.top + window.scrollY, r.bottom + window.scrollY);
    const close = (e: Event) => { if (!tools.current?.contains(e.target as Node)) setMenu(null); };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [menu, bridge]);

  if (!editor || !at) return null;

  const run = (op: Op, n: number) => {
    const tr = tableOp(editor.state, op, n);
    if (tr) editor.view.dispatch(tr.scrollIntoView());
    setMenu(null);
  };
  /** A button: it acts on lifting the finger (touches don't click here). */
  const act = (fn: () => void) => ({ onPointerUp: (e: React.PointerEvent) => { e.preventDefault(); fn(); } });
  const { left, top, width, height, row, col, rows, cols } = at;
  const right = left + width, bottom = top + height;
  const menuW = 224, wrapW = wrap.current?.clientWidth ?? 353;
  const items = menu === 'row' ? [
    ...(row === 0 && at.heads ? [] : [{ name: 'Insert row above', icon: <ArrowUp {...ic} size={17} />, run: () => run('insertRow', row) }]),
    { name: 'Insert row below', icon: <ArrowDown {...ic} size={17} />, run: () => run('insertRow', row + 1) },
    { name: 'Delete row', icon: <Trash2 {...ic} size={17} />, danger: true, run: () => run('deleteRow', row) },
  ] : [
    { name: 'Insert column left', icon: <ArrowLeft {...ic} size={17} />, run: () => run('insertColumn', col) },
    { name: 'Insert column right', icon: <ArrowRight {...ic} size={17} />, run: () => run('insertColumn', col + 1) },
    { name: 'Delete column', icon: <Trash2 {...ic} size={17} />, danger: true, run: () => run('deleteColumn', col) },
  ];

  return (
    <div ref={tools} className="table-tools" contentEditable={false}>
      <button type="button" aria-label="Add a column" className="add-strip" style={{ left: right + 3, top, width: 15, height }} {...act(() => run('insertColumn', cols))}><Plus {...ic} size={13} /></button>
      <button type="button" aria-label="Add a row" className="add-strip row" style={{ left, top: bottom + 4, width, height: 22 }} {...act(() => run('insertRow', rows))}><Plus {...ic} size={13} /></button>
      <button type="button" aria-label="Row options" aria-expanded={menu === 'row'} className="grip" style={{ left: left - 12, top: at.rowMid - 13 }}
        {...act(() => setMenu(menu === 'row' ? null : 'row'))}><EllipsisVertical {...ic} size={13} /></button>
      <button type="button" aria-label="Column options" aria-expanded={menu === 'column'} className="grip column" style={{ left: at.colMid - 15, top: top - 8 }}
        {...act(() => setMenu(menu === 'column' ? null : 'column'))}><EllipsisVertical {...ic} size={13} /></button>
      {menu && (
        <div ref={menuEl} className="slash-menu block-menu touch table-menu" role="menu"
          style={{ width: menuW, left: Math.max(0, Math.min(menu === 'row' ? left + 14 : at.colMid - menuW / 2, wrapW - menuW)), top: menu === 'row' ? at.rowMid + 20 : top + 14 }}>
          {items.map((i) => <button key={i.name} type="button" role="menuitem" className={i.danger ? 'danger' : ''} {...act(i.run)}>{i.icon}{i.name}</button>)}
        </div>
      )}
    </div>
  );
}
