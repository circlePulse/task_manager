// Browser check of the iPhone's notes editor (src/embed/notes.tsx, as built into the app): what the
// app's bar puts in the notes, and where. Run `npm run build:ios-notes`, then
// `node scripts/notes-embed.cjs`. No server needed.
const { chromium } = require('playwright');
const path = require('path');
const PAGE = `file://${path.resolve(__dirname, '../ios/Planner/NotesEditor/notes-embed.html')}`;
let failed = 0;
const check = (c, m) => { console.log(`${c ? 'ok  ' : 'FAIL'} - ${m}`); if (!c) failed++; };
const P = (t) => ({ type: 'paragraph', content: t ? [{ type: 'text', text: t }] : [] });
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

  await b.close();
  console.log(failed ? `${failed} failed` : 'all passed');
  process.exit(failed ? 1 : 0);
})();
