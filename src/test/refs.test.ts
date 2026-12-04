import { describe, expect, it } from 'vitest';
import { backlinkIndex, refsIn } from '../lib/refs';
import { docText } from '../lib/search';

const doc = (...ids: string[]) => ({ type: 'doc', content: [{ type: 'paragraph', content: ids.flatMap((id) => [{ type: 'text', text: 'see ' }, { type: 'taskRef', attrs: { id, title: `T ${id}` } }]) }] });

describe('task references', () => {
  it('finds referenced tasks once each, in order', () => {
    expect(refsIn(doc('b', 'c', 'b'))).toEqual(['b', 'c']);
    expect(refsIn(undefined)).toEqual([]);
  });
  it('builds backlinks, ignoring a task that mentions itself', () => {
    const map = backlinkIndex([{ id: 'a', doc: doc('b', 'a') }, { id: 'c', doc: doc('b') }, { id: 'd' }]);
    expect(map.get('b')).toEqual(['a', 'c']);
    expect(map.has('a')).toBe(false);
  });
  it('search sees the referenced title', () => {
    expect(docText(doc('b'))).toContain('T b');
  });
});
