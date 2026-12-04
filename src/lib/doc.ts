// Comparing task notes (editor JSON). The server stores them as Postgres jsonb, which reorders
// object keys ({"type","text"} comes back as {"text","type"}), so compare by content, not text.

/** JSON with object keys sorted at every level: equal for the same content in any key order. */
export function canonical(v: unknown): string {
  if (v === undefined) return 'null';
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`).join(',')}}`;
}
