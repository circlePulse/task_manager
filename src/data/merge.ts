// Per-field last-write-wins. Every field of a record has its own timestamp in `clock`.
// Cleared fields are stored as null so the clear itself syncs.
import type { Kind } from './types';

export type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
export type Data = Record<string, Json>;
export type Clock = Record<string, string>;

export interface WireRecord {
  kind: Kind;
  id: string;
  data: Data;
  clock: Clock;
  seq?: number; // server order, for pulls
}

let last = 0;
/** Monotonic ISO timestamp for this device. */
export function stamp(): string {
  const now = Math.max(Date.now(), last + 1);
  last = now;
  return new Date(now).toISOString();
}

/**
 * Merge `incoming` into `base`. A field from `incoming` wins when its stamp is newer,
 * or equal and `incomingWinsTies` (used when applying the server's copy, so client and
 * server settle on the same value).
 */
export function mergeRecord(base: WireRecord | undefined, incoming: WireRecord, incomingWinsTies: boolean): WireRecord {
  if (!base) return { ...incoming, data: { ...incoming.data }, clock: { ...incoming.clock } };
  const data: Data = { ...base.data };
  const clock: Clock = { ...base.clock };
  for (const [k, ts] of Object.entries(incoming.clock)) {
    const cur = clock[k];
    if (cur === undefined || ts > cur || (ts === cur && incomingWinsTies)) {
      data[k] = k in incoming.data ? incoming.data[k] : null;
      clock[k] = ts;
    }
  }
  return { kind: base.kind, id: base.id, data, clock, seq: incoming.seq ?? base.seq };
}

/** Same rule as the SQL function push_records: incoming strictly newer wins. */
export function serverMerge(base: WireRecord | undefined, incoming: WireRecord): WireRecord {
  return mergeRecord(base, incoming, false);
}

export function latest(clock: Clock): string {
  let m = '';
  for (const v of Object.values(clock)) if (v > m) m = v;
  return m;
}

/** Turn a stored record into the object the UI reads: nulls dropped, id and updatedAt set. */
export function materialize<T>(r: WireRecord): T {
  const out: Record<string, unknown> = { id: r.id };
  for (const [k, v] of Object.entries(r.data)) if (v !== null) out[k] = v;
  out.updatedAt = latest(r.clock);
  return out as T;
}

export const key = (kind: Kind, id: string) => `${kind}:${id}`;
