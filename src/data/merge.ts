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
let skew = 0;
/**
 * How far this device's clock is behind the server's, in ms. Edits are stamped with server time
 * so a device whose clock runs fast can't win over a genuinely newer edit from another device.
 * Differences under 2 seconds are network noise and ignored.
 */
export function setServerSkew(ms: number) {
  skew = Math.abs(ms) < 2000 ? 0 : Math.round(ms);
}
export const serverSkew = () => skew;
/** Monotonic ISO timestamp for this device, corrected to server time. */
export function stamp(): string {
  const now = Math.max(Date.now() + skew, last + 1);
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

/** Is `merged` (from mergeRecord on `base`) the same record: no field newer or different? Its place in line (seq) may differ. */
export function sameRecord(base: WireRecord, merged: WireRecord): boolean {
  const keys = Object.keys(merged.clock);
  if (keys.length !== Object.keys(base.clock).length || Object.keys(merged.data).length !== Object.keys(base.data).length) return false;
  for (const k of keys) if (merged.clock[k] !== base.clock[k]) return false;
  for (const [k, v] of Object.entries(merged.data)) if (!sameJson(v, base.data[k])) return false;
  return true;
}
/** Equal values, whatever the order of their keys (the server stores jsonb, which reorders them). */
function sameJson(a: Json | undefined, b: Json | undefined): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b || Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => k in b && sameJson((a as Data)[k], (b as Data)[k]));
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
