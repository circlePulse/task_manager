const { chromium } = require('playwright');
const out = process.env.OUT ?? '.';
const assert = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('ok  -', m); };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 950 } });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto((process.env.BASE ?? 'http://localhost:5173/'));
  await p.waitForTimeout(800);
  // First run: empty, setup offers spaces.
  assert(await p.getByRole('heading', { name: 'Spaces' }).isVisible(), 'fresh account opens setup with Spaces step');
  for (const n of ['UCI', 'Institute of Knowledge, Year 2', 'Personal']) await p.getByRole('button', { name: n }).click();
  await p.getByRole('button', { name: 'Next' }).click();
  await p.getByPlaceholder('Class name, e.g. Writing 39B').fill('Writing 39B');
  await p.getByLabel('Quick-add alias').last().fill('wr39b');
  await p.getByRole('button', { name: 'Add class' }).click();
  assert(await p.locator('.cz-class', { hasText: 'Writing 39B' }).count() === 1, 'setup adds a class (UCI has quarters, so it waits under Not in a term)');
  await p.getByRole('button', { name: 'Next' }).click();
  // Paint focus hours: drag across Mon 3pm..5:30pm
  const cell = (d, s) => p.locator(`.fp-col .c[data-d="${d}"][data-s="${s}"]`);
  const a = await cell(1, 30).boundingBox(), z = await cell(1, 34).boundingBox();
  await p.mouse.move(a.x + 5, a.y + 5); await p.mouse.down();
  await p.mouse.move(z.x + 5, z.y + 5, { steps: 8 }); await p.mouse.up();
  // Each group of days on one line, its hours on the next.
  const exact = (await p.locator('.fe-out ul').first().innerText()).trim().replace(/\s*\n\s*/g, ' | ');
  assert(exact === 'Mon | 3:00 PM–5:30 PM', `focus editor text matches painted grid (${exact})`);
  await p.getByRole('button', { name: 'Start planning' }).click();
  await p.waitForTimeout(300);
  assert(await p.locator('.card').count() === 0, 'fresh account has no tasks');
  assert(await p.locator('.item').count() === 0, 'fresh account has no events');

  // Quick add acceptance.
  await p.locator('#quick-add').fill('draft intro wr39b due mon');
  await p.keyboard.press('Enter');
  await p.waitForTimeout(300);
  // A task with only a due date has no day yet: it waits in the Inbox (spec/RULES.md §5), due dates first.
  const needs = p.locator('section[aria-label="Inbox"]');
  assert(await needs.getByText('Draft intro').isVisible(), 'task with only a due date appears in the Inbox');
  assert(await needs.getByText('Writing 39B').isVisible(), 'class set from alias');
  assert(await needs.locator('.due').isVisible(), `due chip shows (${await needs.locator('.due').innerText()})`);

  // Give it a do day: moves under Today, keeps due chip.
  await needs.getByText('Draft intro').click();
  await p.locator('.propval', { hasText: 'Not planned' }).click();
  await p.locator('.prop-edit').getByRole('button', { name: 'Today', exact: true }).click();
  await p.waitForTimeout(300);
  const today = p.locator('section[aria-label="Today"]');
  assert(await today.getByText('Draft intro').isVisible(), 'do day moves it under Today');
  assert(await today.locator('.due').isVisible(), 'due chip still shows');
  assert(await p.locator('.crumb').textContent() === 'UCI › Writing 39B', 'breadcrumb Space › Class');

  // Arabic note.
  await p.locator('.ProseMirror').click();
  await p.keyboard.type('English first line.');
  await p.keyboard.press('Enter');
  await p.keyboard.type('هذا نص عربي للتجربة');
  await p.keyboard.press('Enter');
  await p.keyboard.type('Back to English with a word عربي inside.');
  await p.waitForTimeout(600);
  const dirs = await p.$$eval('.ProseMirror p', (ps) => ps.map((x) => [x.getAttribute('dir'), getComputedStyle(x).direction]));
  console.log('    paragraph dir/computed:', JSON.stringify(dirs));
  assert(dirs.every(([d]) => d === 'auto'), 'every paragraph has dir="auto"');
  const arabicP = p.locator('.ProseMirror p', { hasText: 'هذا' });
  const box = await arabicP.boundingBox();
  const range = await arabicP.evaluate((el) => { const r = document.createRange(); r.selectNodeContents(el); const b = r.getBoundingClientRect(); return { right: b.right, left: b.left }; });
  assert(Math.abs(range.right - (box.x + box.width)) < 4, 'Arabic paragraph is right-aligned (laid out right to left)');
  await p.screenshot({ path: `${out}/e2e-task.png` });

  // Slash command → checklist.
  await p.keyboard.press('Enter');
  await p.keyboard.type('/check');
  await p.waitForTimeout(200);
  assert(await p.locator('.slash-menu').isVisible(), 'slash menu opens');
  await p.keyboard.press('Enter');
  await p.keyboard.type('Outline');
  await p.waitForTimeout(200);
  assert(await p.locator('.checkcount').textContent() === '0 of 1 done', 'checklist shows x of y');

  // Pomodoro creates a time entry and tracked total updates.
  await p.locator('.drawer').getByRole('button', { name: 'Start a pomodoro' }).click();
  await p.waitForTimeout(2200);
  assert(await p.locator('.timelog li').count() === 1, 'starting a pomodoro creates a time entry');
  await p.locator('.drawer').getByRole('button', { name: 'Pause timer', exact: true }).click();
  await p.waitForTimeout(300);
  assert((await p.locator('.timelog li').first().innerText()).includes('m'), 'entry closed on pause');

  // Space filter hides other spaces' tasks.
  await p.getByRole('button', { name: 'Close' }).first().click();
  await p.locator('#quick-add').fill('call home #personal');
  await p.keyboard.press('Enter');
  await p.getByRole('button', { name: 'Institute' }).click();
  await p.waitForTimeout(200);
  assert(await p.locator('.rail .card').count() === 0, 'Institute filter hides UCI and Personal tasks');
  await p.getByRole('button', { name: 'All', exact: true }).click();

  // Drag a task onto the calendar creates a block.
  const card = p.locator('.rail .card', { hasText: 'Call home' });
  const col = p.locator('.cal .col');
  const cb = await col.boundingBox();
  await card.dragTo(col, { targetPosition: { x: 200, y: 40 * 3 } });
  await p.waitForTimeout(300);
  assert(await p.locator('.item.block', { hasText: 'Call home' }).count() === 1, 'dragging a task onto the day creates a block');

  assert(await p.locator('section[aria-label="On the calendar"]').getByText('Call home').count() === 1, 'a task with a block today moves from Today to On the calendar');

  // Reorder Today: drag the second task above the first.
  for (const t of ['first to reorder do today', 'second to reorder do today']) { await p.locator('#quick-add').fill(t); await p.keyboard.press('Enter'); }
  await p.waitForTimeout(200);
  const first = p.locator('section[aria-label="Today"] .card').first();
  const second = p.locator('section[aria-label="Today"] .card').nth(1);
  const secondTitle = await second.locator('.title').innerText();
  await second.dragTo(first, { targetPosition: { x: 100, y: 5 } });
  await p.waitForTimeout(300);
  assert(await p.locator('section[aria-label="Today"] .card .title').first().innerText() === secondTitle, 'drag to reorder Today');

  // A title edit is saved however its page is closed, with no Enter.
  const top = p.locator('section[aria-label="Today"] .card .title').first();
  for (const [how, close] of [
    ['Esc', () => p.keyboard.press('Escape')],
    ['a click outside', () => p.locator('.task-scrim').click({ position: { x: 10, y: 400 } })],
    ['Close', () => p.locator('.task-window').getByRole('button', { name: 'Close', exact: true }).click()],
  ]) {
    await top.click();
    await p.getByRole('textbox', { name: 'Title', exact: true }).fill(`Closed with ${how}`);
    await close();
    await p.waitForTimeout(150);
    assert(await p.locator('.task-window').count() === 0 && await top.innerText() === `Closed with ${how}`, `a title edit is saved when closed with ${how}`);
  }
  // Emptied slowly (it saves in the pauses), it goes back to the title it had.
  await top.click();
  const field = p.getByRole('textbox', { name: 'Title', exact: true });
  await field.fill('C'); await p.waitForTimeout(600); await field.fill('');
  await p.keyboard.press('Escape'); await p.waitForTimeout(150);
  assert(await top.innerText() === 'Closed with Close', 'a title left empty goes back to what it was');

  // Moving the only block to another day moves the do day with it (week view).
  await p.locator('.seg').getByRole('button', { name: 'Week', exact: true }).click();
  await p.waitForTimeout(300);
  const blk = p.locator('.item.block', { hasText: 'Call home' });
  const cols = p.locator('.week-col .col');
  const todayIdx = await p.$$eval('.week-head', (hs) => hs.findIndex((h) => h.classList.contains('today'))) - 1;
  const target = todayIdx < 6 ? todayIdx + 1 : todayIdx - 1;
  await blk.dragTo(cols.nth(target), { targetPosition: { x: 40, y: 36 * 4 } });
  await p.waitForTimeout(300);
  await p.locator('.seg').getByRole('button', { name: 'Day', exact: true }).click();
  await p.waitForTimeout(200);
  // Forward (tomorrow): it leaves Today for Coming up. On the last day of the week the only day to
  // drag to is yesterday: then its do day is yesterday, so it rolls back into Today ("from …").
  if (target > todayIdx) {
    assert(!(await p.locator('section[aria-label="Today"]').getByText('Call home').count()) && await p.locator('section[aria-label="Coming up"]').getByText('Call home').count() === 1,
      'moving the only block to another day moves the do day (tomorrow: Coming up)');
  } else {
    const card = p.locator('section[aria-label="Today"] .card', { hasText: 'Call home' });
    assert(await card.count() === 1 && /from /.test(await card.innerText()), `moving the only block to another day moves the do day (yesterday: rolled into Today, ${JSON.stringify((await card.innerText().catch(() => '')).replace(/\n/g, ' '))})`);
  }

  // Focus hours for specific dates replace the weekly hours on those dates.
  await p.locator('.topbar .routine-btn').click();
  assert(await p.locator('.routine-modal').waitFor({ timeout: 3000 }).then(() => true, () => false), 'My week opens as a window over the calendar');
  await p.getByRole('button', { name: 'Specific dates' }).click();
  await p.locator('.preset-menu').getByRole('menuitem', { name: /^Today/ }).click(); // ready-made range: today only
  const now = await p.evaluate(() => { const d = new Date(); return { ymd: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, wd: d.getDay() }; });
  if ((await p.getByRole('button', { name: 'From', exact: true }).getAttribute('data-value')) !== now.ymd || (await p.getByRole('button', { name: 'To', exact: true }).getAttribute('data-value')) !== now.ymd) throw new Error('FAIL: the Today preset should cover today only');
  await p.waitForTimeout(200);
  const c1 = await cell(now.wd, 22).boundingBox(), c2 = await cell(now.wd, 25).boundingBox();
  await p.mouse.move(c1.x + 5, c1.y + 3); await p.mouse.down();
  await p.mouse.move(c2.x + 5, c2.y + 3, { steps: 6 }); await p.mouse.up();
  await p.waitForTimeout(200);
  await p.keyboard.press('Escape');
  await p.waitForTimeout(100);
  assert(await p.locator('.routine-modal').count() === 0, 'Esc closes the My week window');
  await p.locator('.seg').getByRole('button', { name: 'Day', exact: true }).click();
  await p.getByRole('button', { name: 'Today', exact: true }).first().click();
  await p.waitForTimeout(300);
  const focusStat = await p.locator('.dpanel-today .stats li', { hasText: 'Focus hours' }).innerText().catch(() => 'none');
  // The dates start from that weekday's weekly hours: on a Monday, the 3:00–5:30 painted at the start is there too.
  const [bands, total] = now.wd === 1 ? [2, '4h 30m'] : [1, '2h 00m'];
  assert(await p.locator('.cal .focus-band').count() === bands && focusStat.includes(total), `a date override paints today's focus band, 11:00–1:00 (${focusStat.replace(/\s+/g, ' ')})`);

  // A multi-day task (spec/RULES.md §3): "Done for today" on its page marks today only, and it stays
  // open for its other days; its checkbox finishes it outright.
  const later = await p.evaluate(() => ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][new Date(Date.now() + 3 * 864e5).getDay()]);
  await p.locator('#quick-add').fill(`Long essay do today to ${later}`);
  await p.keyboard.press('Enter');
  await p.waitForTimeout(300);
  // Open it by its title (the middle of the card can be its checkbox on a narrow rail).
  await p.locator('.rail .card .title', { hasText: 'Long essay' }).click();
  const sched = p.locator('.propval', { hasText: 'day 1 of' });
  await sched.click();
  await p.getByRole('button', { name: 'Done for today' }).click();
  await p.waitForTimeout(300);
  assert(await p.locator('.rail .card', { hasText: 'Long essay' }).getByText(/Done for today/).count() === 1, '"Done for today" marks a multi-day task done for today only');
  assert((await sched.innerText()).includes('1 done') && await p.locator('.sch-day.ok').count() === 1 && await p.getByRole('button', { name: 'Not done today' }).count() === 1,
    `its Schedule shows today ticked, and the task is still open (${(await sched.innerText().catch(() => '-')).split('\n')[0]})`);
  // Its checkbox finishes it: then it's simply done, not "back tomorrow".
  await p.keyboard.press('Escape'); await p.keyboard.press('Escape');
  await p.waitForTimeout(150);
  // Its card for the coming days (the one for today is in Done).
  await p.locator('.rail .card', { hasText: 'Long essay' }).getByRole('checkbox', { name: 'Complete Long essay' }).click();
  await p.waitForTimeout(300);
  const fin = p.locator('.rail .card', { hasText: 'Long essay' });
  assert(await fin.getByText(/back tomorrow/).count() === 0, `a finished multi-day task isn't "back tomorrow" (${JSON.stringify((await fin.allInnerTexts()).join(' / ').replace(/\n/g, ' '))})`);
  await p.keyboard.press('Escape'); await p.keyboard.press('Escape');

  // Hovering a block shows its toolbar; D ticks it off, and its last block finishes the task.
  await p.locator('.seg').getByRole('button', { name: 'Day', exact: true }).click();
  await p.getByRole('button', { name: 'Today', exact: true }).first().click();
  await p.locator('#quick-add').fill('Hover test today 9pm for 30m');
  await p.keyboard.press('Enter');
  await p.keyboard.press('Escape'); // leave the box: hover keys don't fire while typing
  await p.waitForTimeout(300);
  const hb = p.locator('.cal .item.block', { hasText: 'Hover test' });
  await hb.hover();
  await p.waitForTimeout(450);
  assert(await p.locator('.btools-bar').getByRole('button', { name: 'Done' }).count() === 1, 'hovering a block shows Start, Done, Remove');
  await p.keyboard.press('d');
  await p.waitForTimeout(300);
  // Its last block ticked finishes it at once, with Undo (spec/RULES.md §6.3: nothing asks first).
  const toast = p.locator('.toast', { hasText: 'Hover test' });
  assert(await toast.count() === 1 && await p.locator('.rail .card', { hasText: 'Hover test' }).getByRole('checkbox', { checked: true }).count() === 1,
    `ticking a task's last block finishes it, with Undo (${(await toast.innerText().catch(() => 'no message')).replace(/\n/g, ' ')})`);
  await toast.getByRole('button', { name: 'Undo' }).click();
  await p.waitForTimeout(200);
  assert(await p.locator('.rail .card', { hasText: 'Hover test' }).getByRole('checkbox', { checked: false }).count() === 1, 'Undo keeps the task open');
  await p.mouse.move(5, 5);

  // Search window: "+" adds a task with suggestions as you type, search finds classes, ">" runs commands.
  await p.keyboard.press('Control+k');
  await p.keyboard.type('+Outline essay wr3');
  await p.waitForTimeout(150);
  assert((await p.locator('.smart-list li[role=option]').first().innerText()).includes('wr39b'), 'typing part of a class alias suggests it');
  await p.keyboard.press('Tab');
  assert(await p.locator('#palette-add').inputValue() === 'Outline essay wr39b ', 'Tab takes the suggestion');
  assert(await p.locator('.palette .mk-class').innerText() === 'wr39b', 'the alias is coloured as a class');
  await p.keyboard.press('Enter');
  await p.waitForTimeout(300);
  assert(await p.locator('.rail .card', { hasText: 'Outline essay' }).getByText('Writing 39B').count() === 1, 'the task is added from search, with its class');
  await p.keyboard.press('Control+k');
  await p.keyboard.type('writing');
  await p.waitForTimeout(150);
  assert((await p.locator('.pal-gh').allInnerTexts()).some((g) => /classes/i.test(g)), 'search finds classes');
  await p.keyboard.press('Control+a'); await p.keyboard.press('Backspace');
  await p.keyboard.type('>go to');
  await p.keyboard.press('Enter');
  await p.keyboard.type('dec 25');
  await p.keyboard.press('Enter');
  await p.waitForTimeout(200);
  assert((await p.locator('.breadcrumb h1').innerText()).includes('Dec 25'), 'the Go to date command moves the calendar');
  await p.getByRole('button', { name: 'Today', exact: true }).first().click();

  // Reload: data persists from IndexedDB.
  const before = await p.locator('.rail .card').count();
  await p.reload();
  await p.waitForTimeout(800);
  const after = await p.locator('.rail .card').count();
  assert(before >= 2 && after === before, `tasks survive a reload (${before} before, ${after} after)`);
  await p.screenshot({ path: `${out}/e2e-after.png` });
  assert(errors.length === 0, 'no page errors ' + errors.join('; '));
  await b.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
