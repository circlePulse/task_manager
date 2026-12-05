import { expect, it } from 'vitest';
import { splitBatch } from '../lib/batch';

it('+ adds tasks, -> adds parts to the last task', () => {
  expect(splitBatch('task1 + task2 + task 3')).toEqual([{ text: 'task1', child: false }, { text: 'task2', child: false }, { text: 'task 3', child: false }]);
  expect(splitBatch('task1 -> task2 →  task 3 + task4 -> task5').map((x) => `${x.child ? '  ' : ''}${x.text}`)).toEqual(['task1', '  task2', '  task 3', 'task4', '  task5']);
});
it('leaves titles alone without spaces around the separators', () => {
  expect(splitBatch('learn C++ basics')).toEqual([{ text: 'learn C++ basics', child: false }]);
  expect(splitBatch('a->b')).toEqual([{ text: 'a->b', child: false }]);
  expect(splitBatch('-> lone part')).toEqual([{ text: 'lone part', child: false }]);
});
