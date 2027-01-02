// The iPhone, its widgets and the Mac's native parts use the web's space colours.
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { PALETTE, darkOf } from '../ui/colors';

const swift = readFileSync('ios/Shared/SpaceColors.swift', 'utf8');
const hex = (c: string) => `0x${c.slice(1).toUpperCase()}`;

test('the same light and dark pairs, in the same order', () => {
  const pairs = [...swift.matchAll(/^ {8}\((0x[0-9A-F]{6}), (0x[0-9A-F]{6})\)/gm)].map((m) => [m[1], m[2]]);
  expect(pairs).toEqual(PALETTE.map((p) => [hex(p.light), hex(p.dark)]));
});

test('other colours are lightened by the same amount', () => {
  expect(swift).toContain('$0 * 0.55 + 255 * 0.45');
  expect(darkOf('#ff0000')).toBe('#ff7373'); // GapChecks.swift checks the same one
});
