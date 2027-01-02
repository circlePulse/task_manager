// @vitest-environment jsdom
// A task opened before its record has arrived (just added in the Mac app's quick box, or on the phone).
import 'fake-indexeddb/auto';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { store } from '../data/app';
import type { WireRecord } from '../data/merge';
import type { Remote } from '../data/store';
import { TaskPage } from '../ui/TaskPage';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const row = (id: string, title: string): WireRecord => ({
  kind: 'tasks', id, data: { title, status: 'open', createdAt: 'x', order: 0 }, seq: 1,
  clock: { title: '2027-01-15T10:00:00.000Z', status: '2027-01-15T10:00:00.000Z', createdAt: '2027-01-15T10:00:00.000Z', order: '2027-01-15T10:00:00.000Z' },
});

describe('a task that isn’t here', () => {
  let root: Root, el: HTMLElement, cloud: WireRecord[], pulls: number;
  const remote: Remote = { push: async (r) => r, pull: async () => { pulls++; return cloud; }, subscribe: () => () => {} };
  const open = (id: string) => act(async () => root.render(<TaskPage id={id} windowed />));
  const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

  beforeAll(() => store.init());
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    cloud = []; pulls = 0;
    el = document.body.appendChild(document.createElement('div'));
    root = createRoot(el);
  });
  afterEach(() => { act(() => root.unmount()); store.detach(); el.remove(); vi.useRealTimers(); });

  it('says it’s opening, asks for it, and shows it as it comes', async () => {
    store.attach(remote);
    await open('new1');
    expect(el.textContent).toContain('Opening…');
    expect(el.textContent).not.toContain('deleted');
    cloud = [row('new1', 'Just added')];
    await pass(1100);
    await vi.waitFor(() => expect(el.querySelector('textarea')?.value).toBe('Just added'));
  });

  it('stops waiting after a while, without claiming to know', async () => {
    store.attach(remote);
    await open('new2');
    await pass(8100);
    expect(pulls).toBeGreaterThan(1);
    expect(el.textContent).toContain('It may have been deleted, or not have synced yet.');
  });

  it('says deleted only of one that was', async () => {
    store.write('tasks', 'old', { title: 'Old', status: 'open', createdAt: 'x', order: 0 });
    store.remove('tasks', 'old');
    await open('old');
    expect(el.textContent).toContain('This task was deleted.');
  });
});
