import { parseWithMarks, type Mark, type ParseCtx } from './parse';
// Several tasks in one line of quick add: " + " starts another task, "->" or "→" adds a part
// (a subtask) to the last task before it. "a -> b -> c + d -> e" is a (with b and c) and d (with e).
export interface BatchItem { text: string; child: boolean }

export function splitBatch(input: string): BatchItem[] {
  const out: BatchItem[] = [];
  let child = false;
  // Separators need a space on each side, so "C++" or "a->b" inside a title stay as they are.
  for (const piece of input.trim().replace(/^(\+|->|→)\s+/, '').split(/\s+(\+|->|→)\s+/)) {
    if (piece === '+') { child = false; continue; }
    if (piece === '->' || piece === '→') { child = true; continue; }
    const text = piece.trim();
    // The first item is always a task; a part needs a task before it.
    if (text) out.push({ text, child: child && out.length > 0 });
  }
  return out;
}

/**
 * The colours for a whole batch line: each piece is read on its own (so the second task's class
 * is coloured too, though a line only has one class per task), and the separators as keywords.
 */
export function batchMarks(input: string, ctx: ParseCtx): Mark[] {
  const out: Mark[] = [];
  let from = 0;
  const piece = (to: number) => {
    for (const m of parseWithMarks(input.slice(from, to), ctx).marks) out.push({ ...m, from: m.from + from, to: m.to + from });
  };
  // A separator with a space on each side, or at the very start.
  for (const m of input.matchAll(/(?:^\s*|\s+)(\+|->|→)\s+/g)) {
    piece(m.index);
    const at = m.index + m[0].indexOf(m[1]);
    out.push({ from: at, to: at + m[1].length, kind: 'key' });
    from = m.index + m[0].length;
  }
  piece(input.length);
  return out;
}
