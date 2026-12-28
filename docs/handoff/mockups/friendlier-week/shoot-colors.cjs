// The four screens in each color: one sheet per color, one sheet comparing all of them, and a contrast check.
const { chromium } = require('playwright'), path = require('path'), fs = require('fs');
const DIR = process.env.OUT || __dirname;
const C = [['green', 'A', 'Green, as first drawn'], ['warm', 'B', 'Green, warm background, marigold focus hours'], ['plum', 'C', 'Plum'], ['marigold', 'D', 'Marigold'], ['rose', 'E', 'Rose']];
const S = [['1', 'a', 'light'], ['2', 'a', 'dark'], ['3', 'b', 'light'], ['4', 'b', 'dark']];
(async () => {
  const b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })).newPage();
  const url = `file://${path.join(DIR, 'friendlier-week.html')}`, shot = {};
  for (const [c, k] of C) for (const [n, look, theme] of S) {
    await p.goto(`${url}?look=${look}&theme=${theme}&color=${c}`); await p.evaluate(() => document.fonts.ready); await p.mouse.move(720, 30);
    const low = await p.evaluate(() => {
      const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), s = getComputedStyle(document.documentElement);
      const lum = (v) => { cv.fillStyle = s.getPropertyValue(v); cv.fillRect(0, 0, 1, 1); return [...cv.getImageData(0, 0, 1, 1).data].slice(0, 3).map((x) => (x /= 255) <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4).reduce((a, x, i) => a + x * [.2126, .7152, .0722][i], 0); };
      return [['--ink', '--bg'], ['--muted', '--bg'], ['--muted', '--sheet'], ['--muted', '--soft'], ['--on', '--accent'], ['--accent-ink', '--accent-soft'], ['--accent-ink', '--sheet'], ['--due', '--bg'], ['--due', '--sheet']]
        .map(([f, g]) => { const [x, y] = [lum(f), lum(g)].sort((m, o) => o - m); return [f, g, +((x + .05) / (y + .05)).toFixed(2)]; }).filter((x) => x[2] < 4.5);
    });
    if (low.length) console.log('LOW', c, theme, JSON.stringify(low));
    shot[k + n] = path.join(DIR, `color-${k}${n}.png`); await p.screenshot({ path: shot[k + n] });
  }
  const face = await p.evaluate(() => [...document.styleSheets[0].cssRules].filter((r) => r instanceof CSSFontFaceRule).map((r) => r.cssText).join(''));
  const page = async (out, w, scale, css, body) => {
    const q = await (await b.newContext({ viewport: { width: w, height: 400 }, deviceScaleFactor: scale })).newPage(), f = path.join(DIR, '_sheet.html');
    fs.writeFileSync(f, `<style>${face}*{margin:0;box-sizing:border-box}body{background:#fff;color:#2b2b2b;font:700 30px/1.3 Nunito;padding:40px}img{display:block;width:100%;border-radius:14px;box-shadow:0 0 0 1.5px #ddd}main{display:grid;gap:32px}${css}</style>${body}`);
    await q.goto(`file://${f}`); await q.evaluate(() => document.fonts.ready); await q.screenshot({ path: path.join(DIR, out), fullPage: true }); fs.unlinkSync(f); await q.context().close();
  };
  const im = (k) => `<img src="${path.basename(shot[k])}">`;
  for (const [c, k, t] of C.slice(1)) await page(`${k}-${c}.png`, 2992, 1.5, 'main{grid-template-columns:1fr 1fr}h1{font-size:44px;margin-bottom:24px}', `<h1>${k}. ${t}</h1><main>${S.map(([n]) => im(k + n)).join('')}</main>`);
  await page('all-colors.png', 2600, 1.5, 'main{grid-template-columns:repeat(2,1fr);gap:18px 28px}p{grid-column:1/-1;margin-top:14px}', `<main>${C.map(([, k, t]) => `<p>${k}. ${t}</p>${im(k + 1)}${im(k + 2)}`).join('')}</main>`);
  await b.close();
})();
