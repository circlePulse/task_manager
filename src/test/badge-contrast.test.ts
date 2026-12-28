// Text on a green fill (today's date, counts, picked days) stays readable in light and dark, and
// the iPhone's Theme.swift has the same two greens.
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const css = readFileSync('src/styles/tokens.css', 'utf8');
const app = readFileSync('src/styles/app.css', 'utf8');
const swift = readFileSync('ios/Planner/Theme.swift', 'utf8');
const values = (name: string) => [...css.matchAll(new RegExp(`--${name}: (#[0-9a-f]{6})`, 'g'))].map((m) => m[1]);
const lum = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a: string, b: string) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };

test('text on a green fill is at least 4.5:1 in light, dark and dark by the system', () => {
  const fills = values('badge'), texts = values('on-accent');
  expect(fills).toHaveLength(3); expect(texts).toHaveLength(3);
  fills.forEach((f, i) => expect(contrast(f, texts[i])).toBeGreaterThanOrEqual(4.5));
});

test('today in Week, Month and Year all use it, with no colour of their own', () => {
  for (const sel of ['.week-head.today .dn.focus', '.mv-day.today .mv-n', '.yv-day.today .yv-n', '.yr-day.today span', '.sch-d.pick'])
    expect(app.split('\n').find((l) => l.startsWith(`${sel} {`))).toMatch(/background: var\(--badge\); color: var\(--on-accent\)/);
});

test('the iPhone has the same greens', () => {
  const [light, dark] = values('badge').map((v) => v.slice(1).toUpperCase());
  expect(swift).toContain(`static let badge = Color(light: 0x${light}, dark: 0x${dark})`);
});
