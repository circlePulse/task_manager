// Browser check for terms on My week's grid: a break, a term about to start, a term's week, its own
// focus hours, and dates that move with the term.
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
  const open = async (now) => { await p.goto(`${BASE}?now=${now}`); await p.locator('.topbar .routine-btn').waitFor(); await p.waitForTimeout(400); await p.locator('.topbar .routine-btn').click(); await p.locator('.fp-body').waitFor(); await p.waitForTimeout(200); };
  const note = () => p.locator('.week-note').innerText();
  const on = (t) => p.locator('.fp-body .ov', { hasText: t });
  const chip = (t) => p.locator('.term-chips .chip', { hasText: t });
  const overrides = () => p.evaluate(async () => (await import('/src/data/app.ts')).store.all('overrides').filter((o) => !o.deletedAt).map((o) => [o.label, o.from, o.to]));

  await p.goto(`${BASE}?now=2026-12-22T10:00`); await p.waitForTimeout(800);
  await p.getByText('Skip setup').click(); await p.waitForTimeout(300);
  await p.evaluate(async () => {
    const { store } = await import('/src/data/app.ts');
    const { syncCourseMeetings } = await import('/src/data/terms.ts');
    for (const s of store.all('spaces')) store.remove('spaces', s.id);
    [['uni', 'University', '#2f6fd6', 'quarter'], ['inst', 'Institute', '#13897c', 'semester'], ['me', 'Personal', '#9a6c00']].forEach(([id, name, color, termSystem], order) => store.write('spaces', id, { name, color, order, termSystem }));
    const term = (id, spaceId, name, start, end, x) => store.write('terms', id, { spaceId, name, start, end, ...x });
    term('f26', 'uni', 'Fall 2026', '2026-09-24', '2026-12-11');
    term('w27', 'uni', 'Winter 2027', '2027-01-04', '2027-03-19', { finals: '2027-03-13' });
    term('s1', 'inst', 'Semester 1', '2026-08-31', '2027-01-22');
    term('s2', 'inst', 'Semester 2', '2027-02-01', '2027-06-18');
    const cls = (id, spaceId, name, days, from, to, termIds) => {
      store.write('courses', id, { spaceId, name, alias: id, termIds });
      store.write('events', `e-${id}`, { spaceId, courseId: id, kind: 'class', title: name, start: `2026-09-01T${from}`, end: `2026-09-01T${to}`, rrule: `FREQ=WEEKLY;BYDAY=${days}` });
      syncCourseMeetings(id);
    };
    cls('ics31', 'uni', 'ICS 31', 'MO,WE,FR', '10:00', '10:50', ['f26']);
    cls('ics32', 'uni', 'ICS 32', 'MO,WE,FR', '10:00', '10:50', ['w27']);
    cls('writ', 'uni', 'Writing 50', 'TU,TH', '14:00', '15:20', ['w27']);
    cls('sem', 'uni', 'Honors seminar', 'WE', '15:00', '16:20', ['f26', 'w27']);
    cls('hist', 'inst', 'History 1', 'TU,TH', '18:00', '19:30', ['s1']);
    cls('gram', 'inst', 'Grammar 2', 'TU,TH', '18:00', '19:30', ['s2']);
    const ev = (id, title, days, from, to) => store.write('events', id, { spaceId: 'me', kind: 'recurring', title, start: `2026-11-02T${from}`, end: `2026-11-02T${to}`, rrule: `FREQ=WEEKLY;BYDAY=${days}` });
    ev('jum', 'Jumuah', 'FR', '13:00', '14:00'); ev('club', 'Climbing club', 'WE', '15:30', '17:00');
    store.write('tasks', 'run', { createdAt: '2026-12-01T00:00', order: 0, title: 'Run', spaceId: 'me', status: 'open', doDate: '2026-12-01', recurrence: 'FREQ=WEEKLY;BYDAY=TU,SA', usualAt: '08:00', estimate: 60 });
    const nine = [{ start: '09:00', end: '12:00' }];
    store.write('focus', 'singleton', { ranges: { 0: [], 1: nine, 2: nine, 3: nine, 4: nine, 5: nine, 6: [] } });
    store.write('overrides', 'ram', { label: 'Ramadan', from: '2027-02-08', to: '2027-03-09', ranges: { 0: [], 1: [{ start: '11:00', end: '15:00' }], 2: [], 3: [], 4: [], 5: [], 6: [] } });
  });
  await p.waitForTimeout(400);

  // In the break.
  await open('2026-12-22T10:00');
  check(await on('ICS').count() === 0 && await on('Honors seminar').count() === 0, 'in the break, no University class is on Every week, a year-long one included');
  check(await on('History 1').count() === 2 && await on('Jumuah').count() === 1, 'the Institute (mid-term) and routines are');
  check(/University is on a break\. Classes in Winter 2027 join this week when it starts, Mon, Jan 4/.test(await note()), `it says why (${(await note()).split('\n')[0]})`);
  check(/includes terms and breaks/.test(await note()) && /Ramadan \(Feb 8 – Mar 9\)/.test(await note()), 'and what every week includes, and where focus hours differ');
  check((await p.locator('.term-chips .chip').allInnerTexts()).join('|').replace(/\n/g, ' ').includes('Winter 2027'), `terms: ${(await p.locator('.term-chips .chip').allInnerTexts()).join(' | ').replace(/\s*\n\s*/g, ' ')}`);
  await shot('1-every-week-break');

  // Looking at a term copies nothing.
  await chip('Winter 2027').click(); await p.waitForTimeout(200);
  check(await on('ICS 32').count() === 3 && await on('ICS 31').count() === 0 && await on('Honors seminar').count() === 1, "Winter's week has Winter's classes");
  check(/until Jan\s22/.test(await on('History 1').first().innerText()) && /from Feb\s1/.test(await on('Grammar 2').first().innerText()), 'classes covering part of it say from or until when');
  const [s1, s2] = [await on('Honors seminar').boundingBox(), await on('Climbing club').boundingBox()];
  check(s1.x + s1.width <= s2.x + 1 || s2.x + s2.width <= s1.x + 1, 'things at the same time sit side by side');
  check(await on('Run').count() === 2, 'repeating tasks are on it');
  check((await overrides()).length === 1, 'looking at a term makes no focus hours of its own');
  check(await p.locator('.fp-col .c.on').count() === 30, "it shows every week's focus hours");
  await shot('2-term-same');
  await p.mouse.move(s1.x + 40, s1.y - 60); await p.mouse.down(); await p.mouse.move(s1.x + 40, s1.y - 20, { steps: 4 }); await p.mouse.up();
  check(await on('New routine').count() === 0 && await p.locator('.fp-col .c.on').count() === 30, 'dragging on it changes nothing while it follows every week');
  await on('Jumuah').click(); await p.waitForTimeout(200);
  check(/Runs in terms and breaks alike/.test(await p.locator('.grid-card').innerText()), "a routine's card says it runs in terms and breaks");
  await shot('3-routine-card'); await p.keyboard.press('Escape');
  await on('Honors seminar').click(); await p.waitForTimeout(200);
  check(/Meets in Fall 2026 and Winter 2027, not in the breaks between them/.test(await p.locator('.grid-card').innerText()), "a class's card names its terms");
  await p.keyboard.press('Escape'); await p.waitForTimeout(100);

  // Its own hours.
  await p.getByRole('button', { name: 'Its own', exact: true }).click(); await p.waitForTimeout(250);
  check(JSON.stringify((await overrides()).find((o) => o[0] === 'Winter 2027')) === '["Winter 2027","2027-01-04","2027-03-19"]', 'Its own gives the term focus hours on its dates');
  check(/match every week's for now/.test(await note()) && /except in Ramadan/.test(await note()), 'it says they match for now, and that Ramadan still wins');
  const c1 = await p.locator('.fp-col .c[data-d="1"][data-s="32"]').boundingBox(), c2 = await p.locator('.fp-col .c[data-d="1"][data-s="35"]').boundingBox();
  await p.mouse.move(c1.x + 8, c1.y + 5); await p.mouse.down(); await p.mouse.move(c2.x + 8, c2.y + 5, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(250);
  check(await p.locator('.fp-col .c.on').count() === 34, 'dragging paints them');
  check(!/match every week's/.test(await note()), 'and the note stops saying they match');
  check(/own focus hours/.test(await chip('Winter 2027').innerText()), "the term's chip says it has its own");
  // Painted and let go in one go: the last half hour counts too.
  const c3 = await p.locator('.fp-col .c[data-d="1"][data-s="36"]').boundingBox(), c4 = await p.locator('.fp-col .c[data-d="1"][data-s="37"]').boundingBox();
  await p.mouse.move(c3.x + 8, c3.y + 5); await p.mouse.down(); await p.waitForTimeout(100);
  await p.evaluate(([x, y]) => { const el = document.elementFromPoint(x, y); for (const t of ['pointermove', 'pointerup']) el.dispatchEvent(new PointerEvent(t, { bubbles: true, clientX: x, clientY: y })); }, [c4.x + 8, c4.y + 5]);
  await p.mouse.up(); await p.waitForTimeout(250);
  check(await p.locator('.fp-col .c.on').count() === 36, 'a quick release keeps the last half hour');
  await shot('4-term-own');
  await p.getByRole('tab', { name: /Every week/ }).first().click(); await p.waitForTimeout(200);
  check(await p.locator('.fp-col .c.on').count() === 30 && /differ only in Winter 2027 \(Jan 4 – Mar 19\) and Ramadan/.test(await note()), "every week's stay as they were, and name the term as different");

  // The term's dates move: its hours go with it.
  await p.evaluate(async () => (await import('/src/data/terms.ts')).editTerm('w27', { end: '2027-03-26' }));
  check((await overrides()).find((o) => o[0] === 'Winter 2027')[2] === '2027-03-26', 'a new end date takes its focus hours along');
  await p.evaluate(async () => (await import('/src/data/terms.ts')).editTerm('w27', { end: '2027-03-19' })); await p.waitForTimeout(400);

  // Days before it starts; then in it.
  await open('2026-12-30T10:00');
  check(await on('ICS 32').count() === 3 && /Winter 2027 \(University\) starts Mon, Jan 4, so its classes are already on this week/.test(await note()), 'five days before, its classes are on the week, and it says so');
  await shot('5-about-to-start');
  await open('2027-01-12T10:00');
  check(/aren't in use now/.test(await note()) && /week 2 of 11/.test(await chip('Winter 2027').innerText()), "in the term, Every week says its focus hours aren't the ones in use");
  check(/ends Fri, Jan 22/.test(await chip('Semester 1').innerText()), 'a term near its end says when');
  await shot('6-in-term-own-hours');
  // Back to every week's: asks, since painted hours go.
  await chip('Winter 2027').click(); await p.waitForTimeout(150);
  await p.getByRole('button', { name: 'Same as every week' }).click(); await p.waitForTimeout(200);
  await p.getByRole('button', { name: "Use every week's" }).click(); await p.waitForTimeout(250);
  check((await overrides()).length === 1 && await p.locator('.fp-col .c.on').count() === 30 && await p.getByRole('button', { name: 'Same as every week' }).getAttribute('aria-pressed') === 'true', "Same as every week asks, then drops the term's own");
  // From the menu; and the Exceptions tab.
  await p.getByRole('tab', { name: /Every week/ }).first().click();
  await p.getByRole('button', { name: 'Specific dates' }).click(); await p.getByRole('menuitem', { name: /Semester 2/ }).click(); await p.waitForTimeout(200);
  check(await chip('Semester 2').getAttribute('aria-pressed') === 'true' && (await overrides()).length === 1, 'a term picked under Specific dates opens the same way');
  await p.getByRole('tab', { name: /Ramadan/ }).click(); await p.waitForTimeout(200);
  check(await p.locator('.fp-col .c.on').count() === 8 && await p.getByLabel('Name', { exact: true }).inputValue() === 'Ramadan', 'specific dates still open and paint as before');
  await shot('7-ramadan');
  // Summer: nothing running or planned.
  await open('2027-03-25T10:00');
  check(/University has no term planned after Winter 2027, which ended Mar 19/.test(await note()), 'after the last term, it says none is planned');
  await p.getByRole('button', { name: 'Plan the next one' }).click(); await p.waitForTimeout(200);
  check(await p.getByRole('tab', { name: 'Classes & terms' }).getAttribute('aria-selected') === 'true', 'and leads to Classes & terms');
  // A phone-sized window: nothing sticks out sideways.
  await p.setViewportSize({ width: 390, height: 844 }); await p.goto(`${BASE}?now=2026-12-22T10:00`); await p.waitForTimeout(500);
  await p.evaluate(async () => (await import('/src/ui/state.ts')).setUI({ routine: true, routineTab: 'grid', routineSel: 'term:w27' })); await p.locator('.fp-body').waitFor(); await p.waitForTimeout(700);
  check(await p.locator('.routine').evaluate((e) => e.scrollWidth <= e.clientWidth + 1), 'on a phone, the terms and notes wrap to fit');
  if (OUT) await p.screenshot({ path: `${OUT}/8-phone-${THEME}.png` });
  check(errors.length === 0, 'no errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await b.close(); console.log(failed ? `${failed} failed` : 'all passed'); process.exit(failed ? 1 : 0);
})();
