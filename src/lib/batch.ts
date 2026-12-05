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
