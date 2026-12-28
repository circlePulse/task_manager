// The two pictures, 1440 × 900 at 2x.
const { chromium } = require('playwright'), path = require('path');
const DIR = process.env.OUT || __dirname;
(async () => {
  const b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })).newPage();
  p.on('pageerror', (e) => console.log('ERR', e.message));
  for (const t of ['light', 'dark']) {
    await p.goto(`file://${path.join(DIR, 'new-look-week.html')}?theme=${t}`); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(500);
    const cut = await p.evaluate(() => [...document.querySelectorAll('.it span,.any span,.rib span,.any .due,.row .t,.row .m,.end')].filter((e) => e.offsetWidth && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
    const l = await p.evaluate(() => { const l = document.querySelector('.list'); return [l.scrollHeight, l.clientHeight]; });
    console.log(t, 'cut off:', cut.join(' | ') || 'none', 'list', l.join('/'));
    await p.screenshot({ path: path.join(DIR, `new-look-${t}.png`) });
  }
  await b.close();
})();
