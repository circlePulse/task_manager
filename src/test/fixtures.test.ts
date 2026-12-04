// Runs the language-neutral cases in spec/fixtures against this implementation.
// Native clients run the same files against theirs.
import { describe, expect, it } from 'vitest';
import quickAdd from '../../spec/fixtures/quick-add.json';
import { parseQuickAdd } from '../lib/parse';

describe('spec/fixtures/quick-add.json', () => {
  for (const c of quickAdd.cases) {
    it(c.input, () => expect(parseQuickAdd(c.input, quickAdd.context)).toEqual(c.expect));
  }
});
