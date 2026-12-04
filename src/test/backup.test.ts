import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { store } from '../data/app';
import { applyBackup, readBackup } from '../data/backup';

describe('backup restore', () => {
  it('rejects files that are not backups', () => {
    expect(() => readBackup('hello')).toThrow(/isn't JSON/);
    expect(() => readBackup('{"foo":1}')).toThrow(/no tasks/);
  });
  it('restores items as they were, brings back deleted ones, keeps newer ones', async () => {
    await store.init();
    store.write('tasks', 'a', { title: 'Original', status: 'open', createdAt: 'x', order: 0 });
    const backup = JSON.stringify({ exportedAt: '2027-01-15T00:00:00Z', ...store.exportAll() });
    store.write('tasks', 'a', { title: 'Changed later' });
    store.remove('tasks', 'a');
    store.write('tasks', 'b', { title: 'Made after the backup', status: 'open', createdAt: 'x', order: 1 });
    const { plan, data } = readBackup(backup);
    expect(plan.counts.tasks).toBe(1);
    applyBackup(data);
    expect(store.get('tasks', 'a')?.title).toBe('Original');
    expect(store.get('tasks', 'b')?.title).toBe('Made after the backup');
  });
});
