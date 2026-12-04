// Backups: export everything as JSON, and restore from such a file.
import { now, store } from './app';
import { KINDS, type Kind } from './types';
import { ymd } from '../lib/dates';

export async function downloadBackup() {
  await store.flush();
  const blob = new Blob([JSON.stringify({ app: 'planner', version: 1, exportedAt: new Date().toISOString(), ...store.exportAll() }, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `planner-backup-${ymd(now())}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

export interface RestorePlan { counts: Partial<Record<Kind, number>>; total: number; exportedAt?: string }

/** Check a backup file and count what it holds. Throws a readable error if it isn't one. */
export function readBackup(text: string): { plan: RestorePlan; data: Record<string, unknown[]> } {
  let data: Record<string, unknown>;
  try { data = JSON.parse(text); } catch { throw new Error("That file isn't a Planner backup (it isn't JSON)."); }
  if (!data || typeof data !== 'object' || !KINDS.some((k) => Array.isArray(data[k]))) {
    throw new Error("That file isn't a Planner backup (no tasks, events or settings in it).");
  }
  const counts: RestorePlan['counts'] = {};
  let total = 0;
  for (const k of KINDS) {
    const rows = data[k];
    if (!Array.isArray(rows)) continue;
    const ok = rows.filter((r) => r && typeof r === 'object' && typeof (r as { id?: unknown }).id === 'string');
    if (ok.length) { counts[k] = ok.length; total += ok.length; }
  }
  return { plan: { counts, total, exportedAt: typeof data.exportedAt === 'string' ? data.exportedAt : undefined }, data: data as Record<string, unknown[]> };
}

/**
 * Restore: each item in the backup is written back as it was (and syncs to your other devices).
 * Items created after the backup are kept; items deleted since come back.
 */
export function applyBackup(data: Record<string, unknown[]>): number {
  let n = 0;
  for (const k of KINDS) {
    const rows = data[k];
    if (!Array.isArray(rows)) continue;
    for (const r of rows) {
      if (!r || typeof r !== 'object') continue;
      const { id, updatedAt: _u, ...fields } = r as Record<string, unknown>;
      if (typeof id !== 'string') continue;
      store.write(k, id, { ...fields, deletedAt: undefined } as never);
      n++;
    }
  }
  return n;
}
