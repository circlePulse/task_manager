// Live check against a real Supabase project. Skipped unless LIVE_EMAIL and LIVE_PASSWORD are set:
//   LIVE_EMAIL=... LIVE_PASSWORD=... npx vitest run src/test/live.sync.test.ts
// Uses VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY from .env.local. Sign in as a throwaway user.
import 'fake-indexeddb/auto';
import { createClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Store, type Remote } from '../data/store';
import { supabaseRemote } from '../data/supabase';

const url = import.meta.env.VITE_SUPABASE_URL as string;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string;
const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const email = env.LIVE_EMAIL;
const password = env.LIVE_PASSWORD;
const run = email && password && url && key ? describe : describe.skip;
const tag = Date.now().toString(36);

async function device(name: string) {
  const client = createClient(url, key, { auth: { storageKey: `live-${name}-${tag}`, persistSession: false, autoRefreshToken: false } });
  const { data, error } = await client.auth.signInWithPassword({ email: email!, password: password! });
  if (error) throw error;
  const store = new Store(`live-${name}-${tag}`);
  await store.init();
  let offline = false;
  const real = supabaseRemote(client, data.user!.id);
  const remote: Remote = {
    push: (i) => (offline ? Promise.reject(new Error('offline')) : real.push(i)),
    pull: (s) => (offline ? Promise.reject(new Error('offline')) : real.pull(s)),
    subscribe: real.subscribe,
  };
  store.attach(remote);
  return { client, store, userId: data.user!.id, setOffline: (v: boolean) => (offline = v) };
}

async function until(fn: () => boolean, ms = 10000): Promise<number> {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (fn()) return Date.now() - t0;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('timed out');
}

run('live sync against Supabase', () => {
  let phone: Awaited<ReturnType<typeof device>>;
  let laptop: Awaited<ReturnType<typeof device>>;
  const id = `live-task-${tag}`;

  beforeAll(async () => {
    phone = await device('phone');
    laptop = await device('laptop');
    await new Promise((r) => setTimeout(r, 2500)); // let realtime channels join
  }, 30000);
  afterAll(async () => {
    for (const d of [phone, laptop]) { d?.store.detach(); await d?.client.removeAllChannels(); }
  });

  it('a task added on the phone appears on the laptop without a reload', async () => {
    phone.store.write('tasks', id, { title: 'Live sync test', status: 'open', createdAt: '2027-01-15T09:00', order: 0 });
    const ms = await until(() => laptop.store.get('tasks', id)?.title === 'Live sync test');
    console.log(`  phone → laptop: ${ms} ms`);
    expect(phone.store.pendingCount).toBe(0);
  }, 20000);

  it('edits to different fields on both devices both survive', async () => {
    phone.store.write('tasks', id, { title: 'Renamed on phone' });
    laptop.store.write('tasks', id, { doDate: '2027-01-17' });
    await until(() => [phone, laptop].every((d) => d.store.get('tasks', id)?.title === 'Renamed on phone' && d.store.get('tasks', id)?.doDate === '2027-01-17'));
  }, 20000);

  it('changes made offline sync when the connection returns', async () => {
    laptop.setOffline(true);
    laptop.store.write('tasks', `${id}-offline`, { title: 'Added offline', status: 'open', createdAt: '2027-01-15T09:00', order: 1 });
    await laptop.store.sync();
    expect(laptop.store.pendingCount).toBe(1);
    laptop.setOffline(false);
    await laptop.store.sync();
    const ms = await until(() => phone.store.get('tasks', `${id}-offline`)?.title === 'Added offline');
    console.log(`  offline change arrived ${ms} ms after reconnecting`);
  }, 20000);

  it('a running timer shows on the other device, and deletes sync', async () => {
    laptop.store.write('timer', 'singleton', { mode: 'pomodoro', taskId: id, phase: 'work', round: 1, phaseStartedAt: new Date().toISOString(), elapsedBeforeMs: 0 });
    await until(() => phone.store.get('timer', 'singleton')?.mode === 'pomodoro');
    laptop.store.write('timer', 'singleton', { mode: 'idle', taskId: undefined, phase: undefined, phaseStartedAt: undefined });
    phone.store.remove('tasks', `${id}-offline`);
    await until(() => !laptop.store.get('tasks', `${id}-offline`) && phone.store.get('timer', 'singleton')?.mode === 'idle');
  }, 20000);

  it('a fresh device catches up by pulling', async () => {
    const tablet = await device('tablet');
    await until(() => tablet.store.get('tasks', id)?.title === 'Renamed on phone');
    tablet.store.detach();
    await tablet.client.removeAllChannels();
  }, 20000);

  it('signed out, nothing is readable', async () => {
    const anon = createClient(url, key, { auth: { persistSession: false } });
    const { data, error } = await anon.from('records').select('id').limit(1);
    expect(error || (data ?? []).length === 0).toBeTruthy();
  });

  it('attachments upload to storage and open from a signed link', async (ctx) => {
    const path = `${phone.userId}/live-${tag}/hello.txt`;
    const up = await phone.client.storage.from('attachments').upload(path, new Blob(['hello from the sync check'], { type: 'text/plain' }));
    expect(up.error).toBeNull();
    const signed = await laptop.client.storage.from('attachments').createSignedUrl(path, 60);
    expect(signed.error).toBeNull();
    const text = await (await fetch(signed.data!.signedUrl)).text();
    expect(text).toBe('hello from the sync check');
    await phone.client.storage.from('attachments').remove([path]);
    // Another user's folder is off limits.
    const other = await phone.client.storage.from('attachments').upload(`00000000-0000-0000-0000-000000000000/x.txt`, new Blob(['x']));
    expect(other.error).not.toBeNull();
    void ctx;
  }, 20000);
});
