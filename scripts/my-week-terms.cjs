// Browser check for My week's line: a block per mix of terms, each with its own focus hours, a break
// inside a term, custom days added on the line, and hours that move with a term's dates.
// Start `VITE_SUPABASE_URL= VITE_SUPABASE_ANON_KEY= npx vite`, then `BASE=http://localhost:5173/ node scripts/my-week-terms.cjs`
// (restart Vite first if you've edited files since it started).
// OUT=<folder> also saves pictures; THEME=light for light mode.
const { chromium } = require('playwright');
const OUT = process.env.OUT, BASE = process.env.BASE ?? 'http://localhost:5173/', THEME = process.env.THEME ?? 'dark';
let failed = 0; const check = (c, m) => { console.log(`${c ? 'ok  ' : 'FAIL'} - ${m}`); if (!c) failed++; };
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: OUT ? 2 : 1, colorScheme: THEME })).newPage();
  p.setDefaultTimeout(6000);
  const errors = []; p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  const shot = async (n) => { if (OUT) { await p.waitForTimeout(250); await p.locator('.routine-modal').screenshot({ path: `${OUT}/${n}-${THEME}.png` }); } };
  const open = async (now) => { await p.goto(`${BASE}?now=${now}`); await p.locator('.topbar .routine-btn').waitFor(); await p.waitForTimeout(400); await p.locator('.topbar .routine-btn').click(); await p.locator('.fp-body').waitFor(); await p.waitForTimeout(250); };
  const on = (t) => p.locator('.fp-body .ov', { hasText: t });
  const line = () => p.locator('.tl-b').evaluateAll((els) => els.map((e) => `${e.querySelector('b').textContent}${e.querySelector('small') ? ` ${e.querySelector('small').textContent}` : ''}`));
  const blockAt = (i) => p.locator('.tl-b').nth(i);
  const what = () => p.locator('.tl-what').innerText();
  const cells = () => p.locator('.fp-col .c.on').count();
  const rows = () => p.evaluate(async () => (await import('/src/data/app.ts')).store.all('overrides').filter((o) => !o.deletedAt).map((o) => ({ label: o.label, from: o.from, to: o.to, block: o.block, n: Object.values(o.ranges).flat().length })));
  const paint = async (d, s1, s2) => {
    const a = await p.locator(`.fp-col .c[data-d="${d}"][data-s="${s1}"]`).boundingBox(), z = await p.locator(`.fp-col .c[data-d="${d}"][data-s="${s2}"]`).boundingBox();
    await p.mouse.move(a.x + 8, a.y + 5); await p.mouse.down(); await p.mouse.move(z.x + 8, z.y + 5, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(250);
  };

  await p.goto(`${BASE}?now=2027-01-27T10:00`); await p.waitForTimeout(600);
  await p.getByText('Skip setup').click(); await p.waitForTimeout(300);
  // No terms: one block, the weekly hours.
  await p.locator('.topbar .routine-btn').click(); await p.locator('.fp-body').waitFor();
  check((await line()).join() === 'Your week' && await p.getByText('Every week').count() === 0, 'with no terms, one block: Your week');
  await p.keyboard.press('Escape');
  await p.evaluate(async () => {
    const { store } = await import('/src/data/app.ts');
    const { syncCourseMeetings } = await import('/src/data/terms.ts');
    for (const s of store.all('spaces')) store.remove('spaces', s.id);
    [['uni', 'University', '#2f6fd6', 'quarter'], ['sem', 'Seminary', '#13897c', 'semester'], ['me', 'Personal', '#9a6c00']].forEach(([id, name, color, termSystem], order) => store.write('spaces', id, { name, color, order, termSystem }));
    const term = (id, spaceId, name, start, end, x) => store.write('terms', id, { spaceId, name, start, end, ...x });
    term('f26', 'uni', 'Fall 2026', '2026-09-24', '2026-12-11');
    term('w27', 'uni', 'Winter 2027', '2027-01-04', '2027-03-19');
    term('sp27', 'uni', 'Spring 2027', '2027-03-29', '2027-06-11');
    term('s1', 'sem', 'Semester 1', '2026-09-01', '2026-12-18');
    term('s2', 'sem', 'Semester 2', '2027-01-04', '2027-05-14');
    const cls = (id, spaceId, name, days, from, to, termIds) => {
      store.write('courses', id, { spaceId, name, alias: id, termIds });
      store.write('events', `e-${id}`, { spaceId, courseId: id, kind: 'class', title: name, start: `2026-09-01T${from}`, end: `2026-09-01T${to}`, rrule: `FREQ=WEEKLY;BYDAY=${days}` });
      syncCourseMeetings(id);
    };
    cls('ics32', 'uni', 'ICS 32', 'MO,WE,FR', '10:00', '10:50', ['w27']);
    cls('ics33', 'uni', 'ICS 33', 'MO,WE,FR', '10:00', '10:50', ['sp27']);
    cls('writ', 'uni', 'Writing 50', 'TU,TH', '14:00', '15:20', ['w27']);
    cls('gram', 'sem', 'Grammar 2', 'TU,TH', '18:00', '19:30', ['s2']);
    const ev = (id, title, days, from, to) => store.write('events', id, { spaceId: 'me', kind: 'recurring', title, start: `2026-11-02T${from}`, end: `2026-11-02T${to}`, rrule: `FREQ=WEEKLY;BYDAY=${days}` });
    ev('jum', 'Jumuah', 'FR', '13:00', '14:00'); ev('club', 'Climbing club', 'WE', '15:30', '17:00');
    store.write('tasks', 'run', { createdAt: '2026-12-01T00:00', order: 0, title: 'Run', spaceId: 'me', status: 'open', doDate: '2026-12-01', recurrence: 'FREQ=WEEKLY;BYDAY=TU,SA', usualAt: '08:00', estimate: 60 });
    const nine = [{ start: '09:00', end: '12:00' }];
    store.write('focus', 'singleton', { ranges: { 0: [], 1: nine, 2: nine, 3: nine, 4: nine, 5: nine, 6: [] } });
  });
  await p.waitForTimeout(400);

  // The line.
  await open('2027-01-27T10:00');
  check((await line()).join(' | ') === 'Seminary 3 weeks | University + Seminary 11 weeks | Seminary 1 week | Break 2 weeks | University + Seminary 11 weeks | Seminary 1 week | University + Seminary 7 weeks | University 4 weeks | Break', `a block per mix of terms (${(await line()).join(' | ')})`);
  check(/University \+ Seminary Jan 4 – Mar 19 · week 4 of 11/.test(await what()) && await blockAt(4).getAttribute('aria-pressed') === 'true', `it opens on today's block (${await what()})`);
  check(await on('ICS 32').count() === 3 && await on('Grammar 2').count() === 2 && await on('Jumuah').count() === 1 && await on('Run').count() === 2 && await cells() === 30, 'with its classes, routines, repeating tasks and focus hours');
  await shot('1-today');

  // A break inside a term, in the term's editor.
  await p.getByRole('tab', { name: 'Classes & terms' }).click(); await p.waitForTimeout(200);
  await p.getByRole('tab', { name: /Seminary/ }).first().click().catch(() => {}); await p.waitForTimeout(200);
  await p.getByRole('button', { name: 'Edit Semester 2' }).click(); await p.locator('.cz-breaks').getByRole('button', { name: 'Break', exact: true }).click(); await p.waitForTimeout(200);
  check(await p.locator('.cz-breaks .row').count() === 1, 'a break can be added to a term');
  if (OUT) await shot('2-term-break');
  await p.evaluate(async () => (await import('/src/data/terms.ts')).editTerm('s2', { breaks: [{ from: '2027-02-27', to: '2027-03-14' }] }));
  await p.getByRole('tab', { name: 'Week grid' }).click(); await p.waitForTimeout(250);
  check((await line()).slice(4, 8).join(' | ') === 'University + Seminary 8 weeks | University 2 weeks | University + Seminary 5 days | Seminary 1 week', `the line splits around it (${(await line()).slice(4, 8).join(' | ')})`);
  await blockAt(5).click(); await p.waitForTimeout(200);
  check(await on('Grammar 2').count() === 0 && await on('Writing 50').count() === 2 && /University Feb 27 – Mar 14 · starts Sat, Feb 27/.test(await what()), 'during it, its classes are off the week');

  // Painting one block leaves the others alone.
  await blockAt(4).click(); await p.waitForTimeout(150);
  await p.getByRole('button', { name: 'Paint focus' }).click(); await p.waitForTimeout(150);
  await paint(1, 32, 35);
  check(await cells() === 34, 'painting a block');
  let r = await rows();
  check(r.length === 1 && r[0].from === '2027-01-04' && r[0].to === '2027-02-26' && r[0].label === 'University + Seminary' && !!r[0].block, 'keeps hours for its dates only');
  await shot('3-painting');
  await p.getByRole('button', { name: 'Done painting' }).click();
  for (const i of [6, 8]) { await blockAt(i).click(); await p.waitForTimeout(150); check(await cells() === 30, `a later block with the same terms doesn't change (${await what()})`); }
  const focus = (d) => p.evaluate(async (d) => (await import('/src/data/app.ts')).focusOnDate(d).map((x) => `${x.start}-${x.end}`).join(), d);
  check(await focus('2027-02-01') === '09:00-12:00,16:00-18:00' && await focus('2027-04-05') === '09:00-12:00', 'and the calendar uses each block\'s own');
  await p.getByRole('button', { name: 'Copy from another block' }).click(); await p.waitForTimeout(100);
  if (OUT) await shot('4-copy');
  await p.getByRole('menuitem', { name: /University \+ Seminary/ }).first().click(); await p.waitForTimeout(200);
  check(await cells() === 34 && (await rows()).length === 2, 'unless you copy them over');
  await p.getByRole('button', { name: 'Undo' }).click(); await p.waitForTimeout(200);
  check(await cells() === 30, 'and Undo puts them back');

  // Custom days: drag across several, then one.
  await blockAt(4).click(); await p.waitForTimeout(150);
  await p.getByRole('button', { name: 'Custom days' }).click(); await p.waitForTimeout(200);
  const day = (d) => p.locator(`.dr [data-day="${d}"]`);
  const drag = async (x, y) => { await day(y).scrollIntoViewIfNeeded(); await day(x).scrollIntoViewIfNeeded(); const a = await day(x).boundingBox(), z = await day(y).boundingBox(); await p.mouse.move(a.x + 6, a.y + 10); await p.mouse.down(); await p.mouse.move(z.x + 6, z.y + 10, { steps: 8 }); await p.mouse.up(); await p.waitForTimeout(150); };
  await drag('2027-02-08', '2027-02-19');
  check(await p.locator('.dr .sel').count() === 12 && /12 days/.test(await p.locator('.dr-card').innerText()), 'dragging across the days picks them');
  await p.keyboard.type('Midterms'); await shot('5-adding');
  await p.keyboard.press('Enter'); await p.waitForTimeout(250);
  check(/Midterms Feb 8 – Feb 19 · 12 days in University \+ Seminary/.test(await what()) && await cells() === 34, `they start as a copy of the block (${await what()})`);
  await paint(2, 32, 33);
  check(await cells() === 36 && await focus('2027-02-09') === '09:00-12:00,16:00-17:00' && await focus('2027-02-02') === '09:00-12:00', 'and are painted on their own');
  await shot('6-custom');
  await blockAt(4).click(); await p.waitForTimeout(150);
  check(await cells() === 34 && await p.locator('.tl-row .chip', { hasText: 'Midterms' }).count() === 1, 'the block keeps its own hours, and lists them');
  await p.getByRole('button', { name: 'Custom days' }).click(); await p.waitForTimeout(150);
  await day('2027-02-02').click(); await p.waitForTimeout(150);
  await p.getByRole('textbox', { name: 'Name' }).fill('Career fair'); await p.getByRole('button', { name: 'Empty' }).click(); await p.getByRole('button', { name: 'Add', exact: true }).click(); await p.waitForTimeout(250);
  check(/Career fair Tue, Feb 2 · one day/.test(await what()) && await cells() === 0 && await on('Writing 50').count() === 1, 'one click is one day, here starting empty');
  await shot('7-one-day');
  await p.getByRole('button', { name: 'Change name or dates' }).click();
  await p.getByLabel('Name', { exact: true }).fill('Job fair'); await p.waitForTimeout(150);
  check((await rows()).some((x) => x.label === 'Job fair'), 'its name can be changed');
  await p.getByRole('button', { name: 'Remove' }).click(); await p.waitForTimeout(200);
  check(!(await rows()).some((x) => x.label === 'Job fair'), 'Remove takes it away');
  await p.getByRole('button', { name: 'Undo' }).click(); await p.waitForTimeout(200);
  check((await rows()).some((x) => x.label === 'Job fair'), 'and Undo brings it back');
  // Esc closes one thing at a time; the keyboard can pick days.
  await p.locator('.tl-b[aria-pressed]').nth(4).click(); await p.getByRole('button', { name: 'Custom days' }).click(); await p.waitForTimeout(100);
  await day('2027-01-27').focus(); await p.keyboard.press('ArrowRight'); await p.keyboard.press('Enter'); await p.waitForTimeout(150);
  check(/one day/.test(await p.locator('.dr-card').innerText()) && await p.locator('.dr .sel').getAttribute('data-day') === '2027-01-28', 'arrows and Enter pick a day too');
  await p.keyboard.press('Escape'); await p.waitForTimeout(100);
  check(await p.locator('.dr-card').count() === 0 && await p.locator('.routine-modal').count() === 1, 'Esc closes the card, not the window');

  // Dates of a term change: the block's hours go with it. A new term like an old one starts as a copy.
  await p.evaluate(async () => (await import('/src/data/terms.ts')).editTerm('s2', { breaks: [{ from: '2027-03-01', to: '2027-03-14' }] }));
  r = (await rows()).find((x) => x.from === '2027-01-04');
  check(r?.to === '2027-02-28', `the break moves, and the block's hours with it (${r?.to})`);
  await p.evaluate(async () => { const t = await import('/src/data/terms.ts'); t.createTerm('uni', 'Fall 2027', '2027-09-23', '2027-12-10', []); t.createTerm('sem', 'Semester 3', '2027-09-23', '2027-12-17', []); });
  r = (await rows()).filter((x) => x.from >= '2027-09-01');
  check(r.some((x) => x.label === 'University + Seminary' && x.from === '2027-09-23'), `a new block starts as a copy of the last one with the same terms (${r.map((x) => `${x.label} ${x.from}`).join()})`);

  // In a break, and after the last term.
  await open('2027-03-24T10:00');
  check(/^Seminary/.test(await what()), 'between quarters, only the seminary runs');
  await open('2028-02-01T10:00');
  check(/^Break/.test(await what()) && /No term planned after Semester 3/.test(await p.locator('.tl-note').innerText()), 'after the last term, a break, and it says none is planned');
  await shot('8-after');
  // Exceptions lists custom days only.
  await p.getByRole('tab', { name: 'Exceptions' }).click(); await p.waitForTimeout(150);
  check(await p.locator('.date-row').count() === 2, 'Exceptions lists the custom days, not the blocks');
  // A phone-sized window: nothing sticks out sideways.
  await p.setViewportSize({ width: 390, height: 844 }); await p.goto(`${BASE}?now=2027-01-27T10:00`); await p.waitForTimeout(500);
  await p.evaluate(async () => (await import('/src/ui/state.ts')).setUI({ routine: true, routineTab: 'grid', routineSel: 'weekly' })); await p.locator('.fp-body').waitFor(); await p.waitForTimeout(600);
  check(await p.locator('.routine').evaluate((e) => e.scrollWidth <= e.clientWidth + 1), 'on a phone, it fits');
  if (OUT) await p.screenshot({ path: `${OUT}/9-phone-${THEME}.png` });
  check(errors.length === 0, 'no errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await b.close(); console.log(failed ? `${failed} failed` : 'all passed'); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
