// Local-first store. Every write lands in memory, then IndexedDB, then the outbox.
// The outbox is pushed to the remote when one is attached and the device is online;
// remote changes arrive by pull and by realtime, and are merged per field.
import { openDB, type IDBPDatabase } from 'idb';
import { key, materialize, mergeRecord, stamp, type Data, type Json, type WireRecord } from './merge';
import type { Kind, Tables } from './types';
import { KINDS } from './types';

export interface Remote {
  push(items: WireRecord[]): Promise<WireRecord[]>;
  /** Rows with seq greater than `since`, oldest first. */
  pull(since: number): Promise<WireRecord[]>;
  /** Live changes. Calls onReady each time the channel (re)connects. */
  subscribe(onRow: (r: WireRecord) => void, onReady: () => void): () => void;
}

export type SyncStatus = 'local' | 'offline' | 'syncing' | 'synced' | 'error';

type Listener = () => void;

const PULL_OVERLAP = 200;
const PURGE_AFTER_DAYS = 90; // re-read a few rows behind the cursor; merging is idempotent

/**
 * Fields a record can't be drawn without. A record missing one (a partial row that arrived before
 * the rest of it) is left out until it's whole, rather than breaking the screen.
 */
const REQUIRED: Partial<Record<Kind, string[]>> = {
  blocks: ['taskId', 'start', 'end'],
  entries: ['start'],
  events: ['start', 'end'],
  tasks: ['title'],
  terms: ['start', 'end'],
};
const complete = (r: WireRecord) => (REQUIRED[r.kind] ?? []).every((f) => typeof r.data[f] === 'string');

export class Store {
  private db!: IDBPDatabase;
  private recs = new Map<string, WireRecord>();
  private outbox = new Set<string>();
  private listeners = new Set<Listener>();
  private cache = new Map<Kind, unknown[]>();
  private persistChain: Promise<unknown> = Promise.resolve();
  private remote?: Remote;
  private unsub?: () => void;
  private pushTimer?: ReturnType<typeof setTimeout>;
  private syncing?: Promise<void>;
  private cursor = 0;
  /** Other tabs of the app on this device: they share every local edit so none overwrites another. */
  private channel?: BroadcastChannel;
  version = 0;
  status: SyncStatus = 'local';
  lastError?: string;

  constructor(readonly dbName = 'planner') {}

  async init() {
    this.db = await openDB(this.dbName, 1, {
      upgrade(db) {
        db.createObjectStore('records');
        db.createObjectStore('outbox');
        db.createObjectStore('meta');
        db.createObjectStore('blobs');
      },
    });
    const [vals, pending, cursor] = await Promise.all([
      this.db.getAll('records') as Promise<WireRecord[]>,
      this.db.getAllKeys('outbox'),
      this.db.get('meta', 'cursor'),
    ]);
    for (const k of pending) this.outbox.add(String(k));
    // Items deleted more than 90 days ago (and already synced) are dropped from this device too.
    const cutoff = new Date(Date.now() - PURGE_AFTER_DAYS * 86400000).toISOString();
    const purge: string[] = [];
    for (const r of vals) {
      const k = key(r.kind, r.id);
      const del = r.data.deletedAt;
      if (typeof del === 'string' && del < cutoff && !this.outbox.has(k)) { purge.push(k); continue; }
      this.recs.set(k, r);
    }
    if (purge.length) {
      const tx = this.db.transaction('records', 'readwrite');
      for (const k of purge) void tx.store.delete(k);
      await tx.done;
    }
    if (typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel(`planner-store:${this.dbName}`);
      this.channel.onmessage = (e: MessageEvent) => {
        const msg = e.data as { type: 'write'; rec: WireRecord } | { type: 'wipe' };
        if (msg.type === 'wipe') { this.recs.clear(); this.outbox.clear(); this.emit(); return; }
        const k = key(msg.rec.kind, msg.rec.id);
        this.recs.set(k, mergeRecord(this.recs.get(k), msg.rec, false));
        // The other tab already saved it and queued it; queue it here too in case that tab closes first.
        this.outbox.add(k);
        this.emit();
        this.schedulePush();
      };
    }
    this.cursor = typeof cursor === 'number' ? cursor : 0;
    this.emit();
  }

  /**
   * Replace every record of a kind in memory only, with no database or sync: the phone's notes
   * editor borrows the phone's tasks this way, so links to tasks show their titles.
   */
  loadMemory<K extends Kind>(kind: K, rows: Partial<Tables[K]>[]) {
    for (const k of [...this.recs.keys()]) if (this.recs.get(k)!.kind === kind) this.recs.delete(k);
    for (const row of rows) {
      const id = String(row.id);
      const data: Data = {};
      const clock: Record<string, string> = {};
      for (const [f, v] of Object.entries(row)) { if (f !== 'id') { data[f] = v as Json; clock[f] = ''; } }
      this.recs.set(key(kind, id), { kind, id, data, clock });
    }
    this.emit();
  }

  // ---------- reading ----------

  subscribe = (fn: Listener) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  getVersion = () => this.version;

  private emit() {
    this.version++;
    this.cache.clear();
    for (const fn of this.listeners) fn();
  }

  get<K extends Kind>(kind: K, id: string): Tables[K] | undefined {
    const r = this.recs.get(key(kind, id));
    if (!r || r.data.deletedAt) return undefined;
    return materialize<Tables[K]>(r);
  }

  /** A record as stored, deleted or not (undefined if there's none). */
  peek<K extends Kind>(kind: K, id: string): (Tables[K] & { deletedAt?: string }) | undefined {
    const r = this.recs.get(key(kind, id));
    return r ? materialize<Tables[K] & { deletedAt?: string }>(r) : undefined;
  }

  /** Live (not deleted) records of a kind. The array is stable until the next change. */
  all<K extends Kind>(kind: K): Tables[K][] {
    let arr = this.cache.get(kind) as Tables[K][] | undefined;
    if (!arr) {
      arr = [];
      for (const r of this.recs.values()) if (r.kind === kind && !r.data.deletedAt && complete(r)) arr.push(materialize<Tables[K]>(r));
      this.cache.set(kind, arr);
    }
    return arr;
  }

  get pendingCount() {
    return this.outbox.size;
  }

  // ---------- writing ----------

  /** Set fields on a record (creating it if needed). `undefined` clears a field. */
  write<K extends Kind>(kind: K, id: string, patch: Partial<Tables[K]>, { at }: { at?: string } = {}) {
    // `at`: an older stamp, so any real change (here or on another device) wins over this write.
    const ts = at ?? stamp();
    const data: Data = {};
    const clock: Record<string, string> = {};
    for (const [k, v] of Object.entries(patch)) {
      if (k === 'id' || k === 'updatedAt') continue;
      data[k] = v === undefined ? null : (v as Json);
      clock[k] = ts;
    }
    const k = key(kind, id);
    const merged = mergeRecord(this.recs.get(k), { kind, id, data, clock }, true);
    this.recs.set(k, merged);
    this.outbox.add(k);
    this.persist([merged], [k], []);
    this.channel?.postMessage({ type: 'write', rec: { kind, id, data, clock } });
    this.emit();
    this.schedulePush();
  }

  remove(kind: Kind, id: string) {
    this.write(kind, id, { deletedAt: new Date().toISOString() } as never);
  }

  private persist(put: WireRecord[], addOutbox: string[], delOutbox: string[], cursor?: number) {
    this.persistChain = this.persistChain.then(async () => {
      const tx = this.db.transaction(['records', 'outbox', 'meta'], 'readwrite');
      const rs = tx.objectStore('records');
      const ob = tx.objectStore('outbox');
      for (const r of put) rs.put(r, key(r.kind, r.id));
      for (const k of addOutbox) ob.put(1, k);
      for (const k of delOutbox) ob.delete(k);
      if (cursor !== undefined) tx.objectStore('meta').put(cursor, 'cursor');
      await tx.done;
    }).catch((e) => console.error('persist failed', e));
  }

  /** Wait for pending IndexedDB writes (tests, export). */
  flush() {
    return this.persistChain;
  }

  // ---------- local blobs (attachments without a cloud account) ----------

  putBlob(path: string, blob: Blob) {
    return this.db.put('blobs', blob, path);
  }
  getBlob(path: string): Promise<Blob | undefined> {
    return this.db.get('blobs', path);
  }

  // ---------- sync ----------

  attach(remote: Remote) {
    this.detach();
    this.remote = remote;
    this.setStatus(navigator.onLine === false ? 'offline' : 'syncing');
    this.unsub = remote.subscribe(
      (row) => this.applyRemote([row]),
      () => void this.sync(),
    );
    void this.sync();
  }

  detach() {
    this.unsub?.();
    this.unsub = undefined;
    this.remote = undefined;
    this.setStatus('local');
  }

  private setStatus(s: SyncStatus) {
    if (this.status !== s) {
      this.status = s;
      this.emit();
    }
  }

  private schedulePush() {
    if (!this.remote) return;
    clearTimeout(this.pushTimer);
    this.pushTimer = setTimeout(() => void this.sync(), 250);
  }

  /** Push the outbox, then pull anything newer than the cursor. */
  sync(): Promise<void> {
    if (!this.remote) return Promise.resolve();
    if (this.syncing) return this.syncing.then(() => (this.outbox.size ? this.sync() : undefined));
    const remote = this.remote;
    this.syncing = (async () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        this.setStatus('offline');
        return;
      }
      this.setStatus('syncing');
      try {
        await this.pushOutbox(remote);
        const rows = await remote.pull(Math.max(0, this.cursor - PULL_OVERLAP));
        this.applyRemote(rows);
        this.lastError = undefined;
        this.setStatus(this.outbox.size ? 'syncing' : 'synced');
      } catch (e) {
        this.lastError = e instanceof Error ? e.message : String(e);
        this.setStatus(navigator.onLine === false ? 'offline' : 'error');
      }
    })().finally(() => {
      this.syncing = undefined;
      if (this.outbox.size && this.status === 'syncing') this.schedulePush();
    });
    return this.syncing;
  }

  private async pushOutbox(remote: Remote) {
    while (this.outbox.size) {
      const keys = [...this.outbox].slice(0, 200);
      const sent = keys.map((k) => this.recs.get(k)).filter((r): r is WireRecord => !!r);
      const sentStamp = new Map(sent.map((r) => [key(r.kind, r.id), JSON.stringify(r.clock)]));
      const merged = await remote.push(sent.map(({ seq: _seq, ...r }) => r));
      // Only clear an outbox entry if the record didn't change while the push was in flight.
      const done = keys.filter((k) => !this.recs.has(k) || JSON.stringify(this.recs.get(k)!.clock) === sentStamp.get(k));
      for (const k of done) this.outbox.delete(k);
      this.applyRemote(merged, done);
    }
  }

  private applyRemote(rows: WireRecord[], clearedOutbox: string[] = []) {
    if (!rows.length && !clearedOutbox.length) return;
    const put: WireRecord[] = [];
    let cursor = this.cursor;
    for (const row of rows) {
      if (!KINDS.includes(row.kind)) continue;
      const k = key(row.kind, row.id);
      const merged = mergeRecord(this.recs.get(k), row, true);
      this.recs.set(k, merged);
      put.push(merged);
      if (row.seq && row.seq > cursor) cursor = row.seq;
    }
    this.cursor = cursor;
    this.persist(put, [], clearedOutbox, cursor);
    this.emit();
  }

  /** Everything, for the JSON export. */
  exportAll() {
    const out: Record<string, unknown[]> = {};
    for (const k of KINDS) out[k] = this.all(k);
    return out;
  }

  /** Drop all local data (sign-out on a shared device, or a different account). */
  async wipe() {
    this.recs.clear();
    this.outbox.clear();
    this.cursor = 0;
    const tx = this.db.transaction(['records', 'outbox', 'meta', 'blobs'], 'readwrite');
    await Promise.all(['records', 'outbox', 'meta', 'blobs'].map((s) => tx.objectStore(s as 'records').clear()));
    await tx.done;
    this.channel?.postMessage({ type: 'wipe' });
    this.emit();
  }

  async getMeta<T>(k: string): Promise<T | undefined> {
    return this.db.get('meta', k);
  }
  async setMeta(k: string, v: unknown) {
    await this.db.put('meta', v, k);
  }
}
