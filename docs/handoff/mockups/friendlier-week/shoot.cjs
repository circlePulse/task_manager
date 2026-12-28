// The four pictures, from friendlier-week.html: 1440 × 900 at 2x.
const { chromium } = require('playwright'), path = require('path');
const DIR = process.env.OUT || __dirname;
(async () => {
  const b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })).newPage();
  p.on('pageerror', (e) => console.log('ERR', e.message));
  for (const [n, look, theme] of [['1-friendlier-light', 'a', 'light'], ['2-friendlier-dark', 'a', 'dark'], ['3-streamlined-light', 'b', 'light'], ['4-streamlined-dark', 'b', 'dark']]) {
    await p.goto(`file://${path.join(DIR, 'friendlier-week.html')}?look=${look}&theme=${theme}`);
    await p.evaluate(() => document.fonts.ready); await p.mouse.move(720, 30);
    const m = await p.evaluate(() => { const a = document.querySelector(`.app.${document.documentElement.dataset.look}`), s = a.querySelector('.sheet').getBoundingClientRect(), q = (c) => a.querySelector(c)?.getBoundingClientRect(); return { sheetBottom: s.bottom, bodyBottom: q('.body').bottom, stripH: q('.strip').height, trayTop: q('.tray,.tray-b').top, list: [a.querySelector('.list').scrollHeight, a.querySelector('.list').clientHeight] }; });
    console.log(n, JSON.stringify(m));
    await p.screenshot({ path: path.join(DIR, `${n}.png`) });
  }
  // Where the hidden controls went: a crop of each one opened, on one sheet.
  await p.goto(`file://${path.join(DIR, 'friendlier-week.html')}?look=b&theme=light`); await p.evaluate(() => document.fonts.ready);
  const click = (s) => () => p.click(s), hover = (s) => () => p.hover(s);
  const W = 300, H = 256, R = [
    [click('#m-logo > button'), [0, 0], 'Click the logo', 'My week, Help, Settings'],
    [click('#m-panel > button'), [0, 56], 'Click “Tasks”', 'The left bar: Deadlines, Classes, Done'],
    [click('#m-space > button'), [30, 56], 'Click the filter', 'The space buttons'],
    [hover('.b .task:nth-of-type(1)'), [0, 160], 'Point at a task', 'Its class, due time, and quick buttons'],
    [hover('.b .hours'), [304, 440], 'Point at the hours', 'Zoom in, Fit, zoom out'],
    [click('#m-view > button'), [1070, 0], 'Click “Week”', 'Day, Month and Year'],
    [click('#m-now > button'), [1140, 0], 'Click “Timer”', 'The right bar: all five panels'],
    [hover('.b .head.today'), [650, 66], 'Point at a date', 'That day’s focus and tracked totals'],
    [click('.b .any >> nth=0'), [650, 176], 'Click “4 anytime”', 'The tasks themselves, to drag to a time'],
    [click('.b .tray-b summary'), [1140, 644], 'Click “2 need a day”', 'The bottom tray'],
  ], cells = [];
  for (const [act, [x, y], t, d] of R) {
    await p.reload(); await p.evaluate(() => document.fonts.ready); await act(); await p.waitForTimeout(200);
    cells.push(`<figure><img src="data:image/png;base64,${(await p.screenshot({ clip: { x, y, width: W, height: H } })).toString('base64')}"><b>${t}</b><p>${d}</p></figure>`);
  }
  const face = await p.evaluate(() => [...document.styleSheets[0].cssRules].filter((r) => r instanceof CSSFontFaceRule).map((r) => r.cssText).join(''));
  await p.setViewportSize({ width: 1660, height: 640 });
  await p.setContent(`<style>${face}*{margin:0;box-sizing:border-box}body{padding:32px;background:#fff;color:#25322c;font:500 15px/1.4 Nunito}main{display:grid;grid-template-columns:repeat(5,300px);gap:26px 24px}img{width:300px;height:256px;border-radius:18px;display:block;margin-bottom:10px;box-shadow:0 0 0 1.5px #dfe7e2}b{font-size:16.5px;font-weight:750}p{color:#5a6962}</style><main>${cells.join('')}</main>`);
  await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(200);
  await p.screenshot({ path: path.join(DIR, '5-where-hidden-things-went.png'), fullPage: true });
  await b.close();
})();
