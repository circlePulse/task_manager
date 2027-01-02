import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { Store, type Remote } from '../data/store';
import { serverMerge, type WireRecord } from '../data/merge';

/** In-memory server with the same merge rule as push_records(). */
class FakeServer {
  rows = new Map<string, WireRecord>();
  seq = 0;
  subs = new Set<(r: WireRecord) => void>();
  online = true;
  remote(): Remote {
    return {
      push: async (items) => {
        if (!this.online) throw new Error('offline');
        return items.map((it) => {
          const k = `${it.kind}:${it.id}`;
          const m = { ...serverMerge(this.rows.get(k), it), seq: ++this.seq };
          this.rows.set(k, m);
          queueMicrotask(() => this.subs.forEach((s) => s(m)));
          return m;
        });
      },
      pull: async (since) => {
        if (!this.online) throw new Error('offline');
        return [...this.rows.values()].filter((r) => r.seq! > since).sort((a, b) => a.seq! - b.seq!);
      },
      subscribe: (onRow, onReady) => {
        this.subs.add(onRow);
        queueMicrotask(onReady);
        return () => this.subs.delete(onRow);
      },
    };
  }
}

async function client(name: string, server: FakeServer) {
  const s = new Store(name);
  await s.init();
  s.attach(server.remote());
  return s;
}
const settle = async (...ss: Store[]) => {
  for (let i = 0; i < 3; i++) {
    await new Promise((r) => setTimeout(r, 300));
    await Promise.all(ss.map((s) => s.sync()));
  }
};

describe('sync', () => {
  it('a task added on one device shows on the other', async () => {
    const server = new FakeServer();
    const phone = await client('phone1', server);
    const laptop = await client('laptop1', server);
    phone.write('tasks', 't1', { title: 'Read ch 3', status: 'open', createdAt: 'x', order: 0 });
    await settle(phone, laptop);
    expect(laptop.get('tasks', 't1')?.title).toBe('Read ch 3');
    expect(phone.pendingCount).toBe(0);
  });

  it('a send that failed is tried again by itself', async () => {
    const waits = Store.retryMs;
    Store.retryMs = [400, 400];
    const server = new FakeServer();
    const laptop = await client('retry', server);
    await settle(laptop);
    server.online = false;
    laptop.write('tasks', 't1', { title: 'Read ch 3', status: 'open', createdAt: 'x', order: 0 });
    await new Promise((r) => setTimeout(r, 350));
    expect(laptop.status).toBe('error');
    server.online = true;
    // Nothing else happens: no edit, no reconnect.
    await new Promise((r) => setTimeout(r, 600));
    expect(server.rows.get('tasks:t1')?.data.title).toBe('Read ch 3');
    expect([laptop.status, laptop.pendingCount]).toEqual(['synced', 0]);
    laptop.detach();
    Store.retryMs = waits;
  });

  it('merges different fields edited on both devices (per-field LWW)', async () => {
    const server = new FakeServer();
    const a = await client('a2', server);
    const b = await client('b2', server);
    a.write('tasks', 't', { title: 'Old', status: 'open', createdAt: 'x', order: 0 });
    await settle(a, b);
    server.online = false;
    a.write('tasks', 't', { title: 'New title' });
    await new Promise((r) => setTimeout(r, 5));
    b.write('tasks', 't', { doDate: '2027-01-17' });
    await settle(a, b);
    expect(a.pendingCount).toBe(1);
    expect(a.status).toBe('error');
    server.online = true;
    await settle(a, b);
    for (const s of [a, b]) {
      expect(s.get('tasks', 't')).toMatchObject({ title: 'New title', doDate: '2027-01-17' });
    }
  });

  it('offline changes are queued, survive a reload, and sync later', async () => {
    const server = new FakeServer();
    server.online = false;
    const a = await client('a3', server);
    a.write('tasks', 'off', { title: 'Added offline', status: 'open', createdAt: 'x', order: 0 });
    await settle(a);
    expect(a.pendingCount).toBe(1);
    await a.flush();
    a.detach();
    // Reload from IndexedDB.
    const again = new Store('a3');
    await again.init();
    expect(again.pendingCount).toBe(1);
    server.online = true;
    again.attach(server.remote());
    const b = await client('b3', server);
    await settle(again, b);
    expect(b.get('tasks', 'off')?.title).toBe('Added offline');
    expect(again.pendingCount).toBe(0);
  });

  it('soft deletes sync and clearing a field syncs', async () => {
    const server = new FakeServer();
    const a = await client('a4', server);
    const b = await client('b4', server);
    a.write('tasks', 'x', { title: 'x', status: 'open', createdAt: 'x', order: 0, doDate: '2027-01-15' });
    await settle(a, b);
    a.write('tasks', 'x', { doDate: undefined });
    await settle(a, b);
    expect(b.get('tasks', 'x')?.doDate).toBeUndefined();
    a.remove('tasks', 'x');
    await settle(a, b);
    expect(b.get('tasks', 'x')).toBeUndefined();
    expect(b.all('tasks')).toHaveLength(0);
  });
});

describe('redraws', () => {
  it('an edit that syncs draws once, and what it left alone stays the same object', async () => {
    const server = new FakeServer();
    const a = await client('r1', server);
    a.write('tasks', 'one', { title: 'One', status: 'open', createdAt: 'x', order: 0, doc: { type: 'doc', content: [] } });
    a.write('tasks', 'two', { title: 'Two', status: 'open', createdAt: 'x', order: 1 });
    a.write('blocks', 'b', { taskId: 'one', start: '2027-01-15T09:00', end: '2027-01-15T10:00' });
    await settle(a);
    let drawn = 0;
    a.subscribe(() => drawn++);
    const two = a.get('tasks', 'two'), blocks = a.all('blocks');
    a.write('tasks', 'one', { title: 'Renamed' });
    await settle(a);
    expect(drawn).toBe(1);
    expect(a.pendingCount).toBe(0);
    expect(a.get('tasks', 'two')).toBe(two);
    expect(a.all('blocks')).toBe(blocks);
    expect(a.all('tasks').find((t) => t.id === 'one')?.title).toBe('Renamed');
  });

  it("another device's edit draws, and a sync with nothing new doesn't", async () => {
    const server = new FakeServer();
    const a = await client('r2', server);
    const b = await client('r3', server);
    a.write('tasks', 't', { title: 'T', status: 'open', createdAt: 'x', order: 0 });
    await settle(a, b);
    let drawn = 0;
    b.subscribe(() => drawn++);
    await settle(b);
    expect(drawn).toBe(0);
    a.write('tasks', 't', { doDate: '2027-01-17' });
    await settle(a, b);
    expect(drawn).toBe(1);
    expect(b.get('tasks', 't')?.doDate).toBe('2027-01-17');
  });

  it('the sync badge follows syncing on its own', async () => {
    const server = new FakeServer();
    const a = await client('r4', server);
    await settle(a);
    const seen: string[] = [];
    a.subscribeSync(() => { const s = a.getSyncState(); seen.push(`${s.status} ${s.pending}`); });
    server.online = false;
    a.write('tasks', 't', { title: 'T', status: 'open', createdAt: 'x', order: 0 });
    await settle(a);
    expect(a.getSyncState()).toMatchObject({ status: 'error', pending: 1, error: 'offline' });
    server.online = true;
    await settle(a);
    expect(a.getSyncState()).toEqual({ status: 'synced', pending: 0, error: undefined });
    expect(seen).toContain('syncing 1');
  });
});

describe('two tabs on one device', () => {
  it('share edits so neither overwrites the other', async () => {
    const a = new Store('tabs1');
    const b = new Store('tabs1');
    await a.init();
    await b.init();
    a.write('tasks', 't', { title: 'From tab A', status: 'open', createdAt: 'x', order: 0 });
    await new Promise((r) => setTimeout(r, 50));
    expect(b.get('tasks', 't')?.title).toBe('From tab A');
    b.write('tasks', 't', { doDate: '2027-01-17' });
    await new Promise((r) => setTimeout(r, 50));
    a.write('tasks', 't', { title: 'Renamed in A' });
    await Promise.all([a.flush(), b.flush()]);
    await new Promise((r) => setTimeout(r, 50));
    const fresh = new Store('tabs1');
    await fresh.init();
    expect(fresh.get('tasks', 't')).toMatchObject({ title: 'Renamed in A', doDate: '2027-01-17' });
  });
});

describe('server clock correction', () => {
  it('stamps edits with server time when the device clock is off', async () => {
    const { setServerSkew, stamp } = await import('../data/merge');
    setServerSkew(60_000); // this device's clock is a minute slow
    expect(Math.abs(Date.parse(stamp()) - (Date.now() + 60_000))).toBeLessThan(1000);
    // Stamps never go backwards in a session, even after the correction shrinks.
    const before = stamp();
    setServerSkew(300); // under 2 s: noise, ignored
    expect(stamp() > before).toBe(true);
    setServerSkew(0);
  });
});

describe('local cleanup', () => {
  it('drops items deleted over 90 days ago, keeps recent deletes and unsynced ones', async () => {
    const s = new Store('purge1');
    await s.init();
    const old = new Date(Date.now() - 100 * 86400000).toISOString();
    s.write('tasks', 'old', { title: 'Old', status: 'open', createdAt: 'x', order: 0, deletedAt: old } as never);
    s.write('tasks', 'recent', { title: 'Recent', status: 'open', createdAt: 'x', order: 0 });
    s.remove('tasks', 'recent');
    await s.flush();
    // Pretend both were synced: clear the outbox.
    const { openDB } = await import('idb');
    const db = await openDB('purge1', 1);
    await db.clear('outbox');
    db.close();
    const again = new Store('purge1');
    await again.init();
    expect(again.exportAll().tasks).toHaveLength(0);
    // The old one is gone from storage; the recent delete is still known (so it keeps syncing).
    expect((again as unknown as { recs: Map<string, unknown> }).recs.has('tasks:old')).toBe(false);
    expect((again as unknown as { recs: Map<string, unknown> }).recs.has('tasks:recent')).toBe(true);
  });
});
