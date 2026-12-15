import { describe, expect, it } from 'vitest';
import { trackSegments } from '../lib/track';

const seg = (id: string, s: number, e: number, key: string) => ({ id, s, e, key });

describe('tracked time bars', () => {
  it('keeps a lone session rounded at both ends', () => {
    expect(trackSegments([seg('a', 60, 90, 'x')])).toMatchObject([{ s: 60, e: 90, flatTop: false, flatBottom: false }]);
  });
  it('joins the same space across a short gap into one bar', () => {
    expect(trackSegments([seg('a', 60, 90, 'x'), seg('b', 94, 120, 'x')])).toMatchObject([{ s: 60, e: 120, flatTop: false, flatBottom: false }]);
  });
  it('meets halfway between different spaces, flat at the seam', () => {
    expect(trackSegments([seg('a', 60, 90, 'x'), seg('b', 94, 120, 'y')])).toMatchObject([
      { key: 'x', s: 60, e: 92, flatTop: false, flatBottom: true },
      { key: 'y', s: 92, e: 120, flatTop: true, flatBottom: false },
    ]);
  });
  it('leaves sessions further apart than the leeway separate', () => {
    expect(trackSegments([seg('a', 60, 90, 'x'), seg('b', 100, 120, 'x')])).toHaveLength(2);
  });
  it('gives an overlap to the later session', () => {
    expect(trackSegments([seg('a', 60, 100, 'x'), seg('b', 90, 120, 'y')])).toMatchObject([{ e: 90, flatBottom: true }, { s: 90, flatTop: true }]);
  });
});
