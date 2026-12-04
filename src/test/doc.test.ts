import { describe, expect, it } from 'vitest';
import { canonical } from '../lib/doc';

describe('comparing notes', () => {
  it('ignores key order, as jsonb returns it', () => {
    const mine = { type: 'doc', content: [{ type: 'paragraph', attrs: { textAlign: null }, content: [{ type: 'text', text: 'd' }] }] };
    const server = { content: [{ type: 'paragraph', attrs: { textAlign: null }, content: [{ text: 'd', type: 'text' }] }], type: 'doc' };
    expect(canonical(server)).toBe(canonical(mine));
    expect(canonical({ ...server, content: [] })).not.toBe(canonical(mine));
  });
});
