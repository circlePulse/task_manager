// Exploration only (Omar, Dec 28 2026): a Week view that starts from scratch. The list and the day it belongs to are one shape.
// Puts the font (Winky Sans, SIL OFL) into page.html: FONTS=<folder of @fontsource-variable/winky-sans files> node build.cjs
const fs = require('fs'), path = require('path');
const f = (n) => fs.readFileSync(path.join(process.env.FONTS, `winky-sans-${n}-wght-normal.woff2`)).toString('base64');
const face = (n, r) => `@font-face{font-family:Winky;font-weight:300 900;src:url(data:font/woff2;base64,${f(n)}) format('woff2');unicode-range:${r}}`;
fs.writeFileSync(path.join(process.env.OUT || __dirname, 'new-look-week.html'), fs.readFileSync(path.join(__dirname, 'page.html'), 'utf8')
  .replace('/*FONTS*/', () => `${face('latin', 'U+0000-00FF,U+2000-206F,U+2190-21FF,U+2713')}\n${face('latin-ext', 'U+0100-02BA,U+1E00-1E9F')}`));
