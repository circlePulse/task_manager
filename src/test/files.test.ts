import { describe, expect, it } from 'vitest';
import { cloudName, fmtSize } from '../data/files';

describe('attached files', () => {
  // The cloud takes plain letters, digits and a few signs in a file's path, nothing else.
  it('names a file so the cloud takes it', () => {
    expect(cloudName('Study guide (v2).pdf')).toBe('Study guide (v2).pdf');
    expect(cloudName('Résumé.pdf')).toBe('Resume.pdf');
    expect(cloudName('كتاب الطهارة.pdf')).toMatch(/^[A-Za-z0-9._ ()-]+\.pdf$/);
    expect(cloudName('Screenshot 2026-12-28 at 3.05.12\u202fPM.png')).toBe('Screenshot 2026-12-28 at 3.05.12 PM.png');
    expect(cloudName('a/b?.txt')).toBe('a_b_.txt');
    expect(cloudName('كتاب')).toBe('file');
    expect(cloudName('x'.repeat(300) + '.pdf')).toMatch(/^x{146}\.pdf$/);
  });
  it('words a size', () => {
    expect([fmtSize(900), fmtSize(2048), fmtSize(2.4 * 1024 * 1024)]).toEqual(['900 B', '2 KB', '2.4 MB']);
  });
});
