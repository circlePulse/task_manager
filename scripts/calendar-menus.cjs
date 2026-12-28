// Browser check for the calendar's right-click menus, the strip's hover toolbar and dragging a
// multi-day bar onto the hours (ui/EventMenu.tsx, ui/StripTools.tsx, ui/spanBlocks.ts), in Day and
// Week view, over a crowded made-up week (Wednesday Jan 13, 11:20 AM).
// Start `VITE_SUPABASE_URL= VITE_SUPABASE_ANON_KEY= npx vite`, then `node scripts/calendar-menus.cjs`.
// OUT=<folder> saves pictures.
const { chromium, openApp } = require('../docs/handoff/mockups/calendar-menus/base.cjs');
const out = process.env.OUT;
let failed = 0;
const check = (c, m) => { console.log(`${c ? 'ok  ' : 'FAIL'} - ${m}`); if (!c) failed++; };

async function open(b, view, size) {
  const p = await openApp(b, view, { toasts: true, ...size });
  p.setDefaultTimeout(4000);
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  p.get = (kind, id) => p.evaluate(async ([k, i]) => { const { store } = await import('/src/data/app.ts'); return store.get(k, i) ?? null; }, [kind, id]);
  p.blocks = (task) => p.evaluate(async (t) => { const { store } = await import('/src/data/app.ts'); return store.all('blocks').filter((x) => x.taskId === t).map((x) => `${x.start.slice(8, 16)}-${x.end.slice(11, 16)}`).sort(); }, task);
  p.toast = () => p.locator('.toast-text').innerText().catch(() => '');
  p.press = async (name) => { await p.locator('.pmenu').getByRole('menuitem', { name }).click(); await p.waitForTimeout(120); };
  p.undo = async () => { await p.locator('.toast button', { hasText: /^Undo$/ }).click(); await p.waitForTimeout(80); };
  p.rows = () => p.locator('.pmenu button:not(.btn)').allInnerTexts().then((x) => x.map((t) => t.replace(/\s+/g, ' ').trim()));
  p.menu = async (loc) => { await p.keyboard.press('Escape'); await loc.click({ button: 'right' }); await p.waitForSelector('.pmenu'); };
  p.shot = async (n) => { if (out) await p.screenshot({ path: `${out}/${view}-${n}.png` }); };
  p.item = (day, t) => p.locator(`.col[data-date="2027-01-${day}"] .item`, { hasText: t }).first();
  return p;
}
const inView = async (p, sel) => { const r = await p.locator(sel).first().boundingBox(), v = p.viewportSize(); return !!r && r.x >= 0 && r.y >= 0 && r.x + r.width <= v.width && r.y + r.height <= v.height; };

async function events(b) {
  const p = await open(b, 'Week', { width: 1500, height: 960 });
  // ---- a class ----
  await p.menu(p.item(14, 'ICS 33 lab')); await p.shot('class');
  check((await p.rows()).join('|') === 'Start timer S|Start a pomodoro P|Skip Thu 14|Change this time…|Add a task…|Reminder|Edit class…', `a class's menu (${(await p.rows()).join('|')})`);
  await p.keyboard.press('s'); await p.waitForTimeout(100);
  const timer = await p.evaluate(async () => (await import('/src/data/app.ts')).getTimer());
  check(timer.mode === 'stopwatch' && timer.courseId === 'ics33' && !await p.locator('.pmenu').count(), 'S in the menu starts a timer on the class and closes it');
  await p.menu(p.item(14, 'ICS 33 lab'));
  check((await p.rows())[0] === 'Pause timer S', 'then it offers Pause');
  await p.press(/Skip/);
  check(!await p.item(14, 'ICS 33 lab').count() && await p.item(12, 'ICS 33 lab').count() === 1, `skipping takes just that day (${await p.toast()})`);
  await p.undo(); check(await p.item(14, 'ICS 33 lab').count() === 1, 'Undo brings it back');
  await p.menu(p.item(14, 'ICS 33 lab')); await p.press(/Change this time/); await p.shot('class-time');
  await p.getByLabel('Starts').fill('3pm'); await p.keyboard.press('Enter'); await p.waitForTimeout(60);
  check(await p.getByLabel('Ends').inputValue().then((v) => /4:50/.test(v)), 'a new start keeps its length');
  await p.locator('.pmenu').getByRole('button', { name: 'Save' }).click(); await p.waitForTimeout(100);
  check(/3:00.4:50/.test(await p.item(14, 'ICS 33 lab').innerText()) && /2:00/.test(await p.item(12, 'ICS 33 lab').innerText()), `just that one's time changes (${await p.toast()})`);
  await p.menu(p.item(14, 'ICS 33 lab')); await p.press(/Skip/);
  check(!await p.item(14, 'ICS 33 lab').count(), 'one with its own time can be skipped too'); await p.undo();
  await p.menu(p.item(14, 'ICS 33 lab')); await p.press(/Reminder/); await p.shot('reminder');
  await p.getByRole('menuitemradio', { name: '10 min before', exact: true }).click();
  check((await p.get('events', 'e3')).remind === '10', `a reminder is set (${await p.toast()})`);
  await p.menu(p.item(14, 'ICS 33 lab')); await p.press(/Add a task/);
  await p.locator('.ask input').fill('Read ch 3 due fri'); await p.keyboard.press('Enter'); await p.waitForTimeout(120);
  const added = await p.evaluate(async () => (await import('/src/data/app.ts')).store.all('tasks').find((t) => t.title === 'Read ch 3'));
  check(added?.courseId === 'ics33' && added.dueAt?.startsWith('2027-01-15'), `a task added for the class, its due date read (${await p.toast()})`);
  await p.menu(p.item(14, 'ICS 33 lab')); await p.press(/Edit class/); await p.waitForTimeout(400);
  check(await p.locator('.routine-modal').count() === 1, 'Edit class opens its classes page'); await p.shot('edit-class');
  await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  // ---- a one-off event ----
  await p.menu(p.item(13, 'Dentist')); await p.shot('one-off');
  check((await p.rows()).join('|') === 'Move to tomorrow|Duplicate|Reminder|Make it a task|Edit event…|Delete ⌫', `a one-off event's menu (${(await p.rows()).join('|')})`);
  await p.press(/Duplicate/); check(await p.locator('.col[data-date="2027-01-13"] .item', { hasText: 'Dentist' }).count() === 2, `duplicated (${await p.toast()})`); await p.undo();
  await p.menu(p.item(13, 'Dentist')); await p.press(/tomorrow/); check((await p.get('events', 'dentist')).start === '2027-01-14T15:00', `moved to tomorrow (${await p.toast()})`); await p.undo();
  await p.menu(p.item(13, 'Dentist')); await p.keyboard.press('Backspace'); await p.waitForTimeout(100);
  check(!await p.item(13, 'Dentist').count(), 'Backspace in the menu deletes it'); await p.undo();
  // ---- a repeating event ----
  await p.menu(p.item(13, 'Study')); await p.shot('repeating');
  check((await p.rows()).join('|') === 'Skip Wed 13|Change this time…|Reminder|Make it a task|Edit event…|Delete all…', `a repeating event's menu (${(await p.rows()).join('|')})`);
  await p.press(/Delete all/); check(await p.locator('.ask').count() === 1, 'Delete all asks first'); await p.keyboard.press('Escape');
  // ---- the menu itself ----
  await p.menu(p.item(13, 'Dentist')); await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowDown');
  check(await p.evaluate(() => document.activeElement?.textContent) === 'Duplicate', 'the arrow keys go down it');
  await p.keyboard.press('2'); check(await p.locator('.week-board').count() === 1 && await p.locator('.pmenu').count() === 1, "the app's own keys wait while it's open");
  await p.keyboard.press('Escape'); check(!await p.locator('.pmenu').count(), 'Esc closes it');
  await p.menu(p.item(17, 'Family')); check(await inView(p, '.pmenu'), 'at the edge of the window it stays whole');
  await p.locator('.col[data-date="2027-01-12"]').click({ position: { x: 60, y: 20 } }); await p.waitForTimeout(100);
  check(!await p.locator('.pmenu, .item.draft').count(), 'a click elsewhere only closes it');
  await p.item(13, 'Dentist').click(); check(await p.locator('.pop').count() === 1, 'a plain click still opens its details'); await p.keyboard.press('Escape');
  check(!p.errors.length, `no errors (${p.errors.join('; ')})`);
  await p.context().close();
}

async function strip(b, view) {
  const say = (c, m) => check(c, `${view}: ${m}`);
  const p = await open(b, view, view === 'Week' ? { width: 1500, height: 960 } : {});
  const bar = (n = '3/6') => (view === 'Day' ? p.locator('.dh-span', { hasText: 'Research' }) : p.locator('.span-chip', { hasText: n }));
  const chip = (t) => (view === 'Day' ? p.locator('.dh-chip', { hasText: t }) : p.locator('.day-chip', { hasText: t })).first();
  const tools = p.locator('.strip-tools');
  const labels = () => tools.locator('button').evaluateAll((x) => x.map((e) => e.title));
  const away = async () => { await p.mouse.move(700, 8); await p.waitForTimeout(330); };
  // ---- hover ----
  const words = () => p.evaluate(() => { // words the toolbar lies on
    const t = document.querySelector('.strip-tools .btools-bar').getBoundingClientRect(), hit = [];
    for (const el of document.querySelectorAll('.dh-span span, .dh-span small, .dh-chip span, .dh-chip small, .dh-due span, .dh-label, .dh-nums, .day-chip span, .due-chip, .span-chip:not(.gap), .day-cap, .dn, .col .item b')) {
      const r = document.createRange(); r.selectNodeContents(el); const a = r.getBoundingClientRect(), o = el.getBoundingClientRect();
      if (Math.min(a.right, o.right) > t.left + 1 && a.left < t.right - 1 && a.bottom > t.top + 1 && a.top < t.bottom - 1) hit.push(el.textContent);
    }
    return hit;
  });
  await bar().hover({ position: { x: 40, y: 8 } }); await p.waitForTimeout(30); await p.shot('hover-bar');
  say(await tools.count() === 1 && (await labels()).join('|') === 'Start timer|Start a pomodoro|Done for today|Push back a day|More', `a bar's toolbar shows at once (${(await labels()).join('|')})`);
  say(await inView(p, '.strip-tools .btools-bar'), 'it is whole'); console.log(`       covers: ${(await words()).join(', ') || 'no words'}`);
  say(!(await words()).some((w) => /^(13|WED|4\/5)$|Midterm|Memorize/i.test(w)), "it hides no other bar's name or the day's number");
  await away(); say(!await tools.count(), 'and goes when the pointer leaves');
  for (const t of ['Email', 'Renew', 'Vocabulary']) {
    await chip(t).hover(); await p.waitForTimeout(30); await p.shot(`hover-${t}`);
    say(await inView(p, '.strip-tools .btools-bar'), `${t}: whole`); console.log(`       covers: ${(await words()).join(', ') || 'no words'}`);
    // From the item to its toolbar without losing it.
    await p.waitForTimeout(160);
    const r = await tools.locator('button').first().boundingBox();
    await p.mouse.move(r.x + r.width / 2, r.y + r.height / 2, { steps: 8 }); await p.waitForTimeout(300);
    say((await tools.locator('button').first().getAttribute('aria-label').catch(() => '')).includes(t), `${t}: the pointer reaches its toolbar`);
    await away();
  }
  await chip('Email').hover(); await p.waitForTimeout(200); await tools.getByRole('button', { name: /^Done/ }).click(); await p.waitForTimeout(150);
  say((await p.get('tasks', 'email')).status === 'done' && !await tools.count(), `✓ finishes a one-day task (${await p.toast()})`); await p.undo(); await away();
  await bar().hover({ position: { x: 40, y: 8 } }); await p.waitForTimeout(30); await p.keyboard.press('d'); await p.waitForTimeout(150);
  say((await p.get('tasks', 'paper')).status === 'open' && (await p.get('tasks', 'paper')).doneDays.includes('2027-01-13'), `D on a bar is that day done, not the task (${await p.toast()})`); await p.undo(); await away();
  // ---- right-click ----
  await p.menu(bar()); await p.shot('menu-bar');
  say((await p.rows()).join('|') === 'Block time today 7:30–9:30 PM|Block each day 4 days, 2h each|Finish task|Push back a day|Change its days… Mon–Sat|Open task|Delete task ⌫', `a bar's menu (${(await p.rows()).join('|')})`);
  const acts = await p.locator('.pmenu .bcard-acts button').evaluateAll((x) => x.map((e) => (e.textContent.trim() || e.title)));
  say(acts.join('|') === 'Start|Start a pomodoro|Done for today', `with its buttons (${acts.join('|')})`);
  console.log(`       ${(await p.locator('.pmenu .bcard-m').allInnerTexts()).join(' / ')}`);
  say(await inView(p, '.pmenu'), 'the card is whole');
  await p.press(/Block each day/); await p.shot('blocked-each');
  say((await p.blocks('paper')).join() === '11T13:00-15:00,13T19:30-21:30,14T19:45-21:45,15T19:30-21:30,16T19:30-21:30', `each day left is blocked: ${(await p.blocks('paper')).join()} (${(await p.toast()).replace(/\n/g, ' / ')})`);
  await p.undo(); say((await p.blocks('paper')).length === 1, 'one Undo takes them all back');
  // ---- long titles ----
  const was = (await p.get('tasks', 'vocab')).title;
  for (const [what, title] of [['a title too long for the card', 'Vocabulary cards: a) write the new words b) sort them by root c) test on the old ones d) mark the hard ones e) put those in a pile of their own'], ['a long link', 'Vocabulary https://example.com/lessons/2027/01/the-hundred-words-everyone-learns-first.html']]) {
    await p.evaluate(async ([id, title]) => { const { store } = await import('/src/data/app.ts'); store.write('tasks', id, { title }); }, ['vocab', title]);
    await p.menu(chip('Vocabulary'));
    const at = await p.locator('.pmenu').evaluate((el) => {
      const b = el.querySelector('.bcard-h b'), w = el.querySelector('.bcard-where'), d = w.querySelector('.dot').getBoundingClientRect(), t = w.querySelector('span').getClientRects()[0];
      return { rows: Math.round(b.clientHeight / parseFloat(getComputedStyle(b).lineHeight)), inside: el.scrollWidth <= el.clientWidth && b.scrollWidth <= b.clientWidth, level: Math.abs(d.top + d.height / 2 - (t.top + t.height / 2)) <= 1 };
    });
    say(at.rows <= 3 && at.inside && at.level, `${what}: at most three rows, inside the card, the dot level with the class (${JSON.stringify(at)})`);
    await p.keyboard.press('Escape');
  }
  await p.evaluate(async (title) => { const { store } = await import('/src/data/app.ts'); store.write('tasks', 'vocab', { title }); }, was);
  await p.menu(chip('Vocabulary')); await p.shot('menu-chip'); console.log(`       ${(await p.rows()).join('|')}`);
  await p.press(/Block time today/); say((await p.blocks('vocab')).join() === '13T16:00-16:45', `Block time today takes the next free focus time (${await p.toast()})`); await p.undo();
  await p.menu(chip('Vocabulary')); await p.locator('.pmenu-pick button', { hasText: 'Pick a day' }).click(); await p.waitForTimeout(150); await p.shot('menu-pick');
  say(await p.locator('.pmenu-pick [role="dialog"], .pmenu-pick [role="grid"]').count() > 0, 'Pick a day opens the calendar');
  await p.keyboard.press('Escape'); await p.keyboard.press('Escape');
  const due = view === 'Day' ? p.locator('.dh-due button').first() : p.locator('.due-chip', { hasText: 'Peer' });
  await p.menu(due); await p.shot('menu-due'); console.log(`       ${(await p.rows()).join('|')}`); await p.keyboard.press('Escape');
  // ---- dragging a bar down ----
  const from = await bar().boundingBox(), day = view === 'Day' ? 13 : 14, hour = view === 'Day' ? 14.5 : 16;
  const col = await p.locator(`.col[data-date="2027-01-${day}"]`).boundingBox();
  const g = await p.locator(`.col[data-date="2027-01-${day}"] .gridline`).evaluateAll((e) => e.map((x) => x.getBoundingClientRect().top)), H = g[1] - g[0];
  const go = async (x, y) => { await p.mouse.move(from.x + 40, from.y + 8); await p.mouse.down(); await p.mouse.move(x, y, { steps: 8 }); await p.mouse.move(x + 1, y); await p.waitForTimeout(80); };
  await go(col.x + 50, g[0] + (hour - 8) * H); await p.shot('dragging');
  say(/2h of 8h left/.test(await p.locator('.item.ghost').innerText()), `while dragging, that day's share (${(await p.locator('.item.ghost').innerText()).replace(/\n/g, ' ')})`);
  await p.mouse.up(); await p.waitForTimeout(150); await p.shot('dropped');
  const want = view === 'Day' ? '13T14:30-16:30' : '14T16:00-18:00';
  say((await p.blocks('paper')).includes(want), `one 2h block where it's dropped (${(await p.blocks('paper')).join()})`);
  say(await p.locator('.toast button').allInnerTexts().then((x) => x.join('|').startsWith('Block those too|Undo')), `and the other days on offer (${(await p.toast()).replace(/\n/g, ' / ')})`);
  await p.locator('.toast button', { hasText: 'Block those too' }).click(); await p.waitForTimeout(150); await p.shot('others');
  const all = (await p.blocks('paper')).filter((x) => !x.startsWith('11'));
  say(all.length === 4 && all.every((x) => x !== undefined), `one press blocks the rest: ${all.join()} (${(await p.toast()).replace(/\n/g, ' / ')})`);
  const clash = await p.evaluate(async () => {
    const { store } = await import('/src/data/app.ts'); const { expandEvents } = await import('/src/lib/recur.ts');
    const mine = store.all('blocks').filter((b) => b.taskId === 'paper' && b.start > '2027-01-13'), rest = [...store.all('blocks').filter((b) => b.taskId !== 'paper'), ...expandEvents(store.all('events'), '2027-01-13', '2027-01-16')];
    return mine.filter((m) => rest.some((r) => r.start.slice(0, 16) < m.end && r.end.slice(0, 16) > m.start)).map((m) => m.start);
  });
  say(clash.filter((c) => c.slice(8, 10) !== String(day)).length === 0, `none of the others on top of something (${clash.join()})`);
  await p.undo(); say((await p.blocks('paper')).length === 2, 'Undo takes back only those');
  if (view === 'Week') {
    await go(from.x + 420, from.y + 60); await p.mouse.up(); await p.waitForTimeout(150);
    const t = await p.get('tasks', 'paper'); say(t.doDate === '2027-01-11' && t.doEnd === '2027-01-16', 'let go over the strip, nothing moves');
  }
  say(!p.errors.length, `no errors (${p.errors.join('; ')})`);
  await p.context().close();
}

(async () => {
  const b = await chromium.launch();
  await Promise.all([events(b), strip(b, 'Day'), strip(b, 'Week')]);
  await b.close();
  console.log(failed ? `${failed} failed` : 'all passed');
  process.exit(failed ? 1 : 0);
})();
