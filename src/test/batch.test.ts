import { expect, it } from 'vitest';
import { batchMarks, splitBatch } from '../lib/batch';

it('+ adds tasks, -> adds parts to the last task', () => {
  expect(splitBatch('task1 + task2 + task 3')).toEqual([{ text: 'task1', child: false }, { text: 'task2', child: false }, { text: 'task 3', child: false }]);
  expect(splitBatch('task1 -> task2 →  task 3 + task4 -> task5').map((x) => `${x.child ? '  ' : ''}${x.text}`)).toEqual(['task1', '  task2', '  task 3', 'task4', '  task5']);
});
it('leaves titles alone without spaces around the separators', () => {
  expect(splitBatch('learn C++ basics')).toEqual([{ text: 'learn C++ basics', child: false }]);
  expect(splitBatch('a->b')).toEqual([{ text: 'a->b', child: false }]);
  expect(splitBatch('-> lone part')).toEqual([{ text: 'lone part', child: false }]);
});

it('colours each task of a batch line on its own', () => {
  const ctx = { today: '2026-12-05', defaultBlockMinutes: 60, spaces: [{ id: 'u', name: 'UCI' }, { id: 'i', name: 'IOK' }],
    courses: [{ id: 'a', alias: '33', name: 'Intermediate Programming', spaceId: 'u' }, { id: 'b', alias: 'ri', name: 'Riyad', spaceId: 'i' }] };
  const text = 'asdf 33 do tuesday + asdf ri do Tuesday';
  expect(batchMarks(text, ctx).map((m) => `${text.slice(m.from, m.to)}:${m.kind}`))
    .toEqual(['33:class', 'do:key', 'tuesday:when', '+:key', 'ri:class', 'do:key', 'Tuesday:when']);
});
