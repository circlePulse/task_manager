// References between tasks: a task's notes can mention other tasks ([[ in the editor), stored
// as inline taskRef nodes. Backlinks ("Referenced by") come from scanning every task's notes.

/** Ids of the tasks a page's notes refer to, in order, without repeats. */
export function refsIn(doc: unknown): string[] {
  const out: string[] = [];
  const walk = (n: unknown) => {
    if (!n || typeof n !== 'object') return;
    const node = n as { type?: string; attrs?: { id?: unknown }; content?: unknown[] };
    if (node.type === 'taskRef' && typeof node.attrs?.id === 'string' && !out.includes(node.attrs.id)) out.push(node.attrs.id);
    node.content?.forEach(walk);
  };
  walk(doc);
  return out;
}

/** For each task, the tasks whose notes refer to it. */
export function backlinkIndex(tasks: { id: string; doc?: unknown }[]): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const t of tasks) {
    if (!t.doc) continue;
    for (const id of refsIn(t.doc)) if (id !== t.id) map.set(id, [...(map.get(id) ?? []), t.id]);
  }
  return map;
}
