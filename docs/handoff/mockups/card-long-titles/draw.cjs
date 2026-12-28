// Draws the options for long titles on the task cards (the strip's, the Tasks list's and a time block's share
// one header, .bcard-h) with the real cards, to PNG. Start Vite as for ../calendar-menus/base.cjs, then
// `node docs/handoff/mockups/card-long-titles/draw.cjs`; OUT=<folder>.
const { chromium, openApp } = require('../calendar-menus/base.cjs');
const OUT = process.env.OUT ?? __dirname;
// In every option: three rows at most, and a long link breaks instead of sticking out.
const WRAP = `.bcard-h b { overflow-wrap: anywhere; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; overflow: hidden; }`;
// The dot is centred on the first row: one row is 1lh tall, the dot 7px.
const TOP = `.bcard-h { align-items: flex-start; } .bcard-h .dot { margin-top: calc((1lh - 7px) / 2); }`;
const OPTIONS = [
  ['Now', 'the dot sits between the rows', ''],
  ['A', 'the dot stays on the first row', WRAP + TOP],
  ['B', 'as A, and the details line up under the title', `${WRAP}${TOP} .bcard-m { padding-inline-start: 14px; }`],
  ['C', 'the dot moves down beside the space’s name', `${WRAP} .bcard-h .dot { display: none; } .bcard-h + .bcard-m::before { content: ''; display: inline-block; width: 7px; height: 7px; border-radius: 50%; background: var(--mk-dot); margin-inline-end: 7px; vertical-align: 1px; }`],
];
const TASKS = [
  ['m1', 'Print lecture slides', { spaceId: 'uci', courseId: 'ics33', estimate: 15 }],
  ['m2', 'Pack for the trip: a) check the weather b) start with the big bag', { estimate: 15 }],
  ['m3', 'Write the lab report: a) redo the second graph with the new numbers b) explain why the last run was off c) ask Sam about the units d) check the citations', { spaceId: 'uci', courseId: 'ics33', estimate: 90 }],
  ['m4', 'Read https://example.com/articles/2027/how-to-plan-a-week-without-losing-your-weekend', { spaceId: 'me', estimate: 30 }],
  ['m5', 'مراجعة الدرس السادس وكتابة ملخص قصير لكل قاعدة مع مثالين', { spaceId: 'iok', courseId: 'nahw', estimate: 45 }],
];
(async () => {
  const browser = await chromium.launch();
  const p = await openApp(browser, 'Week');
  await p.evaluate(async (tasks) => {
    const { store } = await import('/src/data/app.ts');
    window.mkUI = (await import('/src/ui/state.ts')).setUI;
    tasks.forEach(([id, title, more], i) => store.write('tasks', id, { createdAt: '2027-01-01T00:00:00Z', title, status: 'open', order: 90 + i, doDate: '2027-01-14', ...more }));
  }, TASKS);
  const style = await p.addStyleTag({ content: '/* */' });
  const open = async (id, x = 400, y = 200) => { await p.evaluate(([id, x, y]) => window.mkUI({ stripMenu: { id, day: '2027-01-14', kind: 'todo', x, y } }), [id, x, y]); await p.waitForSelector('.bcard'); };
  const cells = [];
  for (const [name, , css] of OPTIONS) {
    await style.evaluate((el, c) => { el.textContent = c; }, css);
    const col = [];
    for (const [id] of TASKS) {
      await open(id);
      await p.locator('.bcard').evaluate((el) => el.style.setProperty('--mk-dot', getComputedStyle(el.querySelector('.bcard-h .dot')).backgroundColor));
      await p.waitForTimeout(120);
      // The card's top, down to its buttons; a little room at the right shows what sticks out.
      const box = await p.locator('.bcard').boundingBox(), acts = await p.locator('.bcard-acts').boundingBox();
      col.push((await p.screenshot({ clip: { x: box.x - 4, y: box.y - 4, width: box.width + 8, height: acts.y + acts.height + 8 - box.y + 4 } })).toString('base64'));
      await p.evaluate(() => window.mkUI({ stripMenu: undefined }));
    }
    cells.push(col);
    if (name === 'A' || name === 'B') { // in place, over the week
      await open('m2', 560, 210);
      await p.waitForTimeout(150);
      await p.screenshot({ path: `${OUT}/${name}-in-place.png`, clip: { x: 330, y: 60, width: 760, height: 520 } });
      await p.evaluate(() => window.mkUI({ stripMenu: undefined }));
    }
  }
  const s = await (await browser.newContext({ viewport: { width: 1300, height: 900 }, deviceScaleFactor: 2 })).newPage();
  const rows = ['One row', 'Two rows', 'Very long', 'A long link', 'Arabic'];
  await s.setContent(`<style>body{margin:0;background:#0e0f0f;color:#e9ecea;font:14px/1.45 -apple-system,Inter,"Segoe UI",sans-serif;padding:26px;width:max-content}
    .g{display:grid;grid-template-columns:86px repeat(4,282px);gap:18px 16px;align-items:start} .h b{font-size:19px;display:block} .h{color:#a3aca8;font-size:13px} .h b{color:#fff} .r{color:#a3aca8;padding-top:14px} img{width:282px;display:block}</style>
    <div class="g"><span></span>${OPTIONS.map(([n, t]) => `<div class="h"><b>${n}</b>${t}</div>`).join('')}
    ${rows.map((r, i) => `<div class="r">${r}</div>${cells.map((c) => `<img src="data:image/png;base64,${c[i]}">`).join('')}`).join('')}</div>`);
  await s.waitForTimeout(200);
  await s.locator('body').screenshot({ path: `${OUT}/options.png` });
  await browser.close();
})();
