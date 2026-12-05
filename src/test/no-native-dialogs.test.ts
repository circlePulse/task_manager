import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

// The app uses its own dialogs (src/ui/dialog.tsx), never the browser's.
it('no browser confirm, prompt or alert in the app', () => {
  const files: string[] = [];
  const walk = (d: string) => readdirSync(d).forEach((f) => { const p = join(d, f); if (statSync(p).isDirectory()) { if (f !== 'test') walk(p); } else if (/\.tsx?$/.test(f)) files.push(p); });
  walk('src');
  const hits = files.flatMap((f) => readFileSync(f, 'utf8').split('\n').map((l, i) => [f, i + 1, l] as const))
    .filter(([, , l]) => /(^|[^\w.])(window\.)?(confirm|prompt|alert)\(/.test(l) && !l.trim().startsWith('//'));
  expect(hits.map(([f, n]) => `${f}:${n}`)).toEqual([]);
});

// Dates and times use DateField / TimeField (src/ui/Pickers.tsx), never the browser's pickers.
it('no browser date or time inputs in the app', () => {
  const files: string[] = [];
  const walk = (d: string) => readdirSync(d).forEach((f) => { const p = join(d, f); if (statSync(p).isDirectory()) { if (f !== 'test') walk(p); } else if (/\.tsx?$/.test(f)) files.push(p); });
  walk('src');
  const hits = files.flatMap((f) => readFileSync(f, 'utf8').split('\n').map((l, i) => [f, i + 1, l] as const))
    .filter(([, , l]) => /type=["'{]*(date|time|datetime-local|month|week)["'}]/.test(l));
  expect(hits.map(([f, n]) => `${f}:${n}`)).toEqual([]);
});
