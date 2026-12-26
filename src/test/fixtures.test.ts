// Runs the language-neutral cases in spec/fixtures against this implementation.
// Native clients run the same files against theirs.
import { describe, expect, it } from 'vitest';
import quickAdd from '../../spec/fixtures/quick-add.json';
import { parseQuickAdd } from '../lib/parse';
import parts from '../../spec/fixtures/parts.json';
import { partOnDay } from '../lib/group';
import settle from '../../spec/fixtures/settle.json';
import { settlePlan } from '../lib/blocks';
import type { Task } from '../data/types';

describe('spec/fixtures/quick-add.json', () => {
  for (const c of quickAdd.cases) {
    it(c.input, () => expect(parseQuickAdd(c.input, quickAdd.context)).toEqual(c.expect));
  }
});

describe('spec/fixtures/parts.json', () => {
  const task = (x: object) => ({ id: 'x', title: 'x', status: 'open', createdAt: '', order: 0, updatedAt: '', ...x }) as Task;
  for (const c of parts.cases) {
    it(c.name, () => expect(partOnDay(task({ parentId: 'p', ...c.part }), task(c.parent), c.day)).toBe(c.expect));
  }
});

describe('spec/fixtures/settle.json', () => {
  for (const c of settle.cases) {
    it(c.name, () => {
      const blocks = c.blocks.map((b) => ({ taskId: 't', end: b.start, ...b }));
      expect(settlePlan(blocks, 't', c.scope === 'task' ? 'task' : { day: c.scope }, settle.now, c.worked)).toEqual({ tick: c.tick, remove: c.remove });
    });
  }
});
