// Browser check of the iPhone's notes editor (src/embed/notes.tsx, as built into the app): what the
// app's bar puts in the notes, and where. Run `npm run build:ios-notes`, then
// `node scripts/notes-embed.cjs`. No server needed. OUT=<folder> saves pictures.
const { chromium } = require('playwright');
const path = require('path');
const PAGE = `file://${path.resolve(__dirname, '../ios/Planner/NotesEditor/notes-embed.html')}`;
let failed = 0;
const check = (c, m) => { console.log(`${c ? 'ok  ' : 'FAIL'} - ${m}`); if (!c) failed++; };
const P = (t) => ({ type: 'paragraph', content: t ? [{ type: 'text', text: t }] : [] });
const shot = (p, name) => process.env.OUT && p.waitForTimeout(150).then(() => p.screenshot({ path: `${process.env.OUT}/${name}.png` }));
const FILES = [{ name: 'a.pdf', size: '1 KB', attachmentId: '1' }, { name: 'b.jpg', size: '2.0 MB', attachmentId: '2' }];

(async () => {
  const b = await chromium.launch();
  /** The editor with these notes in it, as the app opens it. */
  const open = async (content) => {
    const p = await b.newPage({ viewport: { width: 393, height: 500 } });
    p.setDefaultTimeout(5000);
    p.on('pageerror', (e) => check(false, `no errors: ${e.message}`));
    await p.addInitScript((d) => { window.plannerLog = []; window.plannerInitial = { doc: d, tasks: [], theme: 'dark' }; }, { type: 'doc', content });
    await p.goto(PAGE);
    await p.addStyleTag({ content: 'html { background: #121212 !important }' }); // the app's page behind it
    await p.waitForFunction(() => window.planner);
    return p;
  };
  /** The blocks, as "paragraph:one fileCard:a.pdf". */
  const blocks = (p) => p.evaluate(() => window.planner.getJSON().content.map((n) => n.type + (n.attrs?.name ? `:${n.attrs.name}` : n.content?.[0]?.text ? `:${n.content[0].text}` : '')).join(' '));
  const is = async (p, want, m) => { const got = await blocks(p); check(got === want, `${m} (${got})`); };
  const attach = (p, files) => p.evaluate((f) => window.planner.insertFiles(f), files);

  let p = await open([P('one'), P('two')]);
  await p.click('text=one'); await attach(p, FILES);
  await is(p, 'paragraph:one fileCard:a.pdf fileCard:b.jpg paragraph:two', 'files go after the line, in order');
  check(await p.evaluate(() => window.plannerLog.filter((m) => m.type === 'change').length) === 1, 'and are saved at once');

  p = await open([P('one'), P(''), P('two')]);
  await p.click('.ProseMirror p:nth-child(2)'); await attach(p, FILES.slice(0, 1));
  await is(p, 'paragraph:one fileCard:a.pdf paragraph:two', 'in place of an empty line');

  p = await open([P('')]);
  await p.click('.ProseMirror'); await attach(p, FILES); await p.keyboard.type('after');
  await is(p, 'fileCard:a.pdf fileCard:b.jpg paragraph:after', 'empty notes: typing carries on below');

  const item = (t) => ({ type: 'taskItem', attrs: { checked: false }, content: [P(t)] });
  p = await open([{ type: 'taskList', content: [item('x'), item('y')] }, P('end')]);
  await p.click('li p >> text=x'); await attach(p, FILES.slice(0, 1));
  await is(p, 'taskList fileCard:a.pdf paragraph:end', 'after a list, which stays whole');

  p = await open([P('keep me')]);
  await p.click('text=keep'); await p.keyboard.press('ControlOrMeta+a'); await attach(p, FILES.slice(0, 1));
  check((await blocks(p)).startsWith('paragraph:keep me fileCard:a.pdf'), 'chosen words are kept');

  p = await open([{ type: 'fileCard', attrs: FILES[0] }, P('end')]);
  await p.click('.filecard');
  check(await p.evaluate(() => window.plannerLog.some((m) => m.type === 'openFile' && m.id === '1')), 'a tap on a card asks the app to open it');
  await attach(p, FILES.slice(1));
  await is(p, 'fileCard:a.pdf fileCard:b.jpg paragraph:end', 'after a chosen card, not in its place');

  p = await open([P('one'), { type: 'fileCard', attrs: FILES[0] }]);
  await p.click('text=one'); await attach(p, FILES.slice(1)); await p.keyboard.type('x');
  await is(p, 'paragraph:one fileCard:b.jpg paragraph:x fileCard:a.pdf paragraph', 'above another card, with a line between to go on typing');

  // Dividers and tables.
  const run = (p, ...cmds) => p.evaluate((c) => c.forEach((x) => window.planner.run(x)), cmds);
  const table = (p) => p.evaluate(() => { const t = window.planner.getJSON().content.find((n) => n.type === 'table'); return t ? t.content.map((r) => r.content.map((c) => (c.type === 'tableHeader' ? '#' : '') + (c.content[0].content?.[0].text ?? '_')).join(' ')).join(' / ') : null; });
  const grid = async (p, want, m) => { const got = await table(p); check(got === want, `${m} (${got})`); };

  p = await open([P('one'), P('two')]);
  await p.click('text=one'); await run(p, 'divider');
  await is(p, 'paragraph:one horizontalRule paragraph:two', 'a divider goes under the line');
  p = await open([P('')]);
  await p.click('.ProseMirror'); await run(p, 'divider');
  await is(p, 'horizontalRule paragraph', 'a divider in empty notes, with a line after it');
  // Where the cursor is, not by typing: Chromium types above a divider that was only just added
  // (the app's own WebKit is tried in ios/UITests/NotesTests.swift).
  check(await p.evaluate(() => document.querySelector('.ProseMirror').editor.state.selection.$from.index(0)) === 1, 'and the cursor on that line');

  // A table's own buttons, pressed as a finger would.
  const press = async (p, name) => { const r = await p.getByRole('button', { name, exact: true }).or(p.getByRole('menuitem', { name, exact: true })).boundingBox(); await p.mouse.click(r.x + r.width / 2, r.y + r.height / 2); };
  const has = (p, name) => p.getByRole('menuitem', { name, exact: true }).count();
  p = await open([P('one'), P('')]);
  await p.click('.ProseMirror p:nth-child(2)'); await p.evaluate(() => window.planner.run('table', '3x4')); await p.keyboard.type('H');
  await is(p, 'paragraph:one table paragraph', 'a table takes the empty line, with a line after it');
  await grid(p, '#H #_ #_ / _ _ _ / _ _ _ / _ _ _', '3 columns and 4 rows, headings on top, typing starts in its first box');
  await shot(p, 'table-new');
  await press(p, 'Add a row'); await p.keyboard.type('r'); await grid(p, '#H #_ #_ / _ _ _ / _ _ _ / _ _ _ / r _ _', 'the strip below adds a row, and typing goes in it');
  await press(p, 'Add a column'); await p.keyboard.type('c'); await grid(p, '#H #_ #_ #_ / _ _ _ _ / _ _ _ _ / _ _ _ _ / r _ _ c', 'the strip at the side adds a column, and typing goes in it');
  await p.click('td >> nth=1'); await p.keyboard.type('x');
  await press(p, 'Row options'); await shot(p, 'table-row-menu');
  check(await has(p, 'Insert row above') === 1, "a lower row's menu has Insert row above");
  await press(p, 'Insert row above'); await p.keyboard.type('n'); await grid(p, '#H #_ #_ #_ / _ n _ _ / _ x _ _ / _ _ _ _ / _ _ _ _ / r _ _ c', 'a row above');
  await press(p, 'Row options'); await press(p, 'Insert row below'); await grid(p, '#H #_ #_ #_ / _ n _ _ / _ _ _ _ / _ x _ _ / _ _ _ _ / _ _ _ _ / r _ _ c', 'a row below');
  await press(p, 'Row options'); await press(p, 'Delete row'); await grid(p, '#H #_ #_ #_ / _ n _ _ / _ x _ _ / _ _ _ _ / _ _ _ _ / r _ _ c', "delete the cursor's row");
  await press(p, 'Column options'); await shot(p, 'table-column-menu'); await press(p, 'Insert column left'); await p.keyboard.type('L'); await grid(p, '#H #_ #_ #_ #_ / _ _ n _ _ / _ L x _ _ / _ _ _ _ _ / _ _ _ _ _ / r _ _ _ c', 'a column to the left');
  await press(p, 'Column options'); await press(p, 'Delete column'); await grid(p, '#H #_ #_ #_ / _ n _ _ / _ x _ _ / _ _ _ _ / _ _ _ _ / r _ _ c', 'delete a column');
  await p.click('th >> nth=0'); await press(p, 'Row options'); check(await has(p, 'Insert row above') === 0, 'nothing goes above the headings');
  await press(p, 'Row options'); check(await has(p, 'Insert row below') === 0, 'its handle closes the menu again');
  await p.evaluate(() => window.planner.run('table')); check(await p.evaluate(() => window.planner.getJSON().content.filter((n) => n.type === 'table').length) === 2, 'a table added from inside one goes after it');
  // The block handle's own menu moves or deletes the whole table.
  await p.click('td >> nth=0'); await p.locator('.block-handle.touch').click(); await shot(p, 'table-block-menu');
  await p.getByRole('menuitem', { name: 'Delete' }).click(); check(await p.evaluate(() => window.planner.getJSON().content.filter((n) => n.type === 'table').length) === 1, "its block handle's menu deletes the whole table");
  await p.click('.ProseMirror > p >> nth=0'); check(await p.getByRole('button', { name: 'Add a row' }).count() === 0, 'its buttons go when the cursor leaves');

  p = await open([P(''), P('end')]);
  await p.click('.ProseMirror p'); await p.evaluate(() => window.planner.run('table', '2x2'));
  for (const what of ['Row options', 'Delete row', 'Row options', 'Delete row']) await press(p, what);
  await grid(p, null, 'deleting the last row takes the table away');

  // Arabic in a table: each box lays out right to left, and the columns keep their order.
  p = await open([P('')]);
  await p.click('.ProseMirror p'); await p.evaluate(() => window.planner.run('table', '2x2')); await p.keyboard.insertText('باب');
  await press(p, 'Column options'); await press(p, 'Insert column left'); await grid(p, '#_ #باب #_ / _ _ _', 'a column to the left of an Arabic one');
  await shot(p, 'table-arabic');

  // Every touch in the notes is reported (the app puts its + panel away), also where the cursor already is.
  p = await open([P('one')]);
  const taps = () => p.evaluate(() => window.plannerLog.filter((m) => m.type === 'tap').length);
  await p.click('text=one'); await p.click('text=one'); check(await taps() === 2, 'a tap where the cursor already is counts too');

  await b.close();
  console.log(failed ? `${failed} failed` : 'all passed');
  process.exit(failed ? 1 : 0);
})();
