// Runs the language-neutral cases in spec/fixtures against this implementation.
// Native clients run the same files against theirs.
import { describe, expect, it } from 'vitest';
import quickAdd from '../../spec/fixtures/quick-add.json';
import { parseQuickAdd } from '../lib/parse';
import parts from '../../spec/fixtures/parts.json';
import { partOnDay } from '../lib/group';
import settle from '../../spec/fixtures/settle.json';
import { enoughTracked, gaps, settlePlan, trackedIn } from '../lib/blocks';
import blockTime from '../../spec/fixtures/block-time.json';
import { localDTs } from '../lib/dates';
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

describe('spec/fixtures/block-time.json', () => {
  const ms = (s: string) => new Date(s).getTime();
  for (const c of blockTime.gaps) {
    it(c.name, () => expect(gaps(ms(c.from), ms(c.to), c.sessions, c.now).map((g) => g.map((t) => localDTs(new Date(t))))).toEqual(c.expect));
  }
  for (const c of blockTime.ask) {
    it(c.name, () => {
      const t = trackedIn(c, c.sessions, c.now);
      expect([t / 60000, enoughTracked(t, ms(c.end) - ms(c.start))]).toEqual([c.minutes, c.ask]);
    });
  }
});
