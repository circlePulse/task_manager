// Space colours. Each has a hand-picked dark-mode version (like the design tokens) so text
// stays readable; light-mode text uses a 15% darker shade of the colour (checked to WCAG AA).
// No reds (due dates), oranges (the accent) or purples (excluded by the spec).
export const PALETTE: { light: string; dark: string; name: string }[] = [
  { name: 'Blue', light: '#2f6fd6', dark: '#7fb0ff' },
  { name: 'Teal', light: '#13897c', dark: '#5ed6c4' },
  { name: 'Gray', light: '#6b7470', dark: '#a3aca8' },
  { name: 'Green', light: '#3b8a3e', dark: '#86d28a' },
  { name: 'Cyan', light: '#0e7490', dark: '#5fc8e0' },
  { name: 'Gold', light: '#9a6c00', dark: '#e6bf5c' },
  { name: 'Brown', light: '#8a5a3c', dark: '#d9a582' },
  { name: 'Olive', light: '#66761a', dark: '#bccb6a' },
];

/** Dark-mode version of a colour; a colour from outside the palette is lightened towards white. */
export function darkOf(color: string): string {
  const hit = PALETTE.find((p) => p.light.toLowerCase() === color.toLowerCase());
  if (hit) return hit.dark;
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color);
  if (!m) return color;
  const ch = (h: string) => Math.round(parseInt(h, 16) * 0.55 + 255 * 0.45).toString(16).padStart(2, '0');
  return `#${ch(m[1])}${ch(m[2])}${ch(m[3])}`;
}
