// Browser check for the Month and Year views (ui/MonthView.tsx, ui/YearView.tsx), with a made-up year.
// Start `VITE_SUPABASE_URL= VITE_SUPABASE_ANON_KEY= npx vite`, then `BASE=http://localhost:5173/ node scripts/month-year.cjs`.
// OUT=<folder> also saves pictures.
const { chromium } = require('playwright');
const OUT = process.env.OUT, BASE = process.env.BASE ?? 'http://localhost:5173/';
let failed = 0; const check = (c, m) => { console.log(`${c ? 'ok  ' : 'FAIL'} - ${m}`); if (!c) failed++; };
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'dark' })).newPage();
  const errors = []; p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await p.goto(`${BASE}?now=2026-12-22T10:00`); await p.waitForTimeout(800);
  await p.getByText('Skip setup').click(); await p.waitForTimeout(300);
  await p.evaluate(async () => {
    const { store } = await import('/src/data/app.ts');
    const w = (k, id, d) => store.write(k, id, { createdAt: '2026-12-01T00:00', order: 0, ...d });
    for (const s of store.all('spaces')) store.remove('spaces', s.id);
    [['uni', 'University', '#2f6fd6', 'quarter'], ['inst', 'Institute', '#13897c', 'semester'], ['me', 'Personal', '#9a6c00']].forEach(([id, name, color, termSystem], order) => store.write('spaces', id, { name, color, order, termSystem }));
    store.write('terms', 'w27', { spaceId: 'uni', name: 'Winter 2027', start: '2027-01-04', end: '2027-03-19', finals: '2027-03-13' });
    store.write('terms', 's2', { spaceId: 'inst', name: 'Semester 2', start: '2027-01-11', end: '2027-05-21' });
    const ev = (id, spaceId, title, day, from, to, rrule, within) => store.write('events', id, { spaceId, kind: rrule ? 'class' : 'other', title, start: `${day}T${from}`, end: `${day}T${to}`, ...(rrule ? { rrule } : {}), ...(within ? { within } : {}) });
    const win = [{ from: '2027-01-04', to: '2027-03-19' }], sem = [{ from: '2027-01-11', to: '2027-05-21' }];
    ev('ics', 'uni', 'ICS 32', '2027-01-04', '09:00', '09:50', 'FREQ=WEEKLY;BYDAY=MO,WE,FR', win);
    ev('math', 'uni', 'MATH 2B', '2027-01-04', '11:00', '11:50', 'FREQ=WEEKLY;BYDAY=MO,WE,FR', win);
    ev('writ', 'uni', 'WRIT 50', '2027-01-05', '14:00', '15:20', 'FREQ=WEEKLY;BYDAY=TU,TH', win);
    ev('fiqh', 'inst', 'Fiqh', '2027-01-11', '18:00', '19:30', 'FREQ=WEEKLY;BYDAY=MO,WE', sem);
    ev('jum', 'me', 'Jumuah', '2026-12-04', '13:00', '14:00', 'FREQ=WEEKLY;BYDAY=FR');
    ev('lunch', 'me', 'Lunch with family', '2026-12-23', '12:00', '13:00');
    ev('flight', 'me', 'Flight', '2026-12-26', '09:00', '12:00');
    ev('career', 'uni', 'Career fair', '2027-01-20', '13:00', '15:00');
    for (const [i, t] of ['Study group', 'Office hours', 'Advisor meeting', 'Club meeting', 'Dinner out'].entries()) ev(`x${i}`, i % 2 ? 'uni' : 'me', t, '2027-01-20', `${10 + i * 2}:00`, `${11 + i * 2}:00`);
    w('tasks', 'trip', { title: 'Trip home', spaceId: 'me', status: 'open', doDate: '2026-12-26', doEnd: '2027-01-01' });
    w('tasks', 'intern', { title: 'Internship applications', spaceId: 'uni', status: 'open', doDate: '2027-01-18', doEnd: '2027-01-29' });
    w('tasks', 'gifts', { title: 'Order gifts', spaceId: 'me', status: 'open', doDate: '2026-12-22' });
    w('tasks', 'pack', { title: 'Pack for trip', spaceId: 'me', status: 'open', doDate: '2026-12-25' });
    w('tasks', 'books', { title: 'Buy winter textbooks', spaceId: 'uni', status: 'done', completedAt: '2026-12-21T12:00', doDate: '2026-12-21' });
    w('tasks', 'pass', { title: 'Renew passport', spaceId: 'me', status: 'open', dueAt: '2027-01-12' });
    w('tasks', 'run', { title: 'Run', spaceId: 'me', status: 'open', doDate: '2026-12-22', recurrence: 'FREQ=WEEKLY;BYDAY=TU,TH,SA', usualAt: '07:00', estimate: 45 });
    w('tasks', 'resume', { title: 'Update resume', spaceId: 'uni', status: 'open', doDate: '2026-12-23', estimate: 60 });
    store.write('blocks', 'rb', { taskId: 'resume', start: '2026-12-23T16:00', end: '2026-12-23T17:00' });
    // Focus hours made for a term, and for something else.
    store.write('overrides', 'ow', { label: 'Winter 2027', from: '2027-01-04', to: '2027-03-19', ranges: {} });
    store.write('overrides', 'or', { label: 'Ramadan', from: '2027-02-08', to: '2027-03-09', ranges: {} });
  });
  await p.waitForTimeout(400);
  const get = (kind, id) => p.evaluate(async ([k, i]) => (await import('/src/data/app.ts')).store.get(k, i), [kind, id]);
  const shot = async (n) => { if (OUT) await p.screenshot({ path: `${OUT}/${n}.png` }); };
  const day = (d) => p.locator(`.mv-day[data-day="${d}"]`);
  const line = (d, t) => day(d).locator('.mv-line', { hasText: t });
  const title = () => p.locator('.date-btn').innerText();
  const undo = async () => { await p.locator('.toast').getByRole('button', { name: 'Undo' }).last().click(); await p.waitForTimeout(250); };
  const drag = async (from, to) => {
    const a = await from.boundingBox(), z = await to.boundingBox();
    await p.mouse.move(a.x + 40, a.y + a.height / 2); await p.mouse.down();
    await p.mouse.move(a.x + 60, a.y + a.height / 2 + 5, { steps: 3 }); await p.mouse.move(z.x + z.width / 2, z.y + z.height / 2, { steps: 6 });
    const lit = await p.locator('.mv-day.drop').count();
    await p.mouse.up(); await p.waitForTimeout(350);
    return lit;
  };

  // Only the Tasks panel open, as usual.
  await p.evaluate(async () => { const { getUI, setUI } = await import('/src/ui/state.ts'); setUI({ dock: { ...getUI().dock, right: [] } }); });

  // ---------- Month ----------
  await p.keyboard.press('3'); await p.waitForTimeout(500);
  check(await p.locator('.month-view').count() === 1 && /December 2026/.test(await title()), `3 opens Month (${(await title()).replace(/\n/g, ' ')})`);
  await shot('month');
  check(await day('2026-12-22').evaluate((e) => e.classList.contains('today')), 'today is marked');
  check(await day('2026-12-21').isVisible(), 'the week of today is on top');
  check((await line('2026-12-23', 'Lunch').innerText()).includes('12p'), `an event shows its time (${(await line('2026-12-23', 'Lunch').innerText()).replace(/\n/g, ' ')})`);
  check(await p.locator('.mv-bar', { hasText: 'Trip home' }).count() === 2, 'a trip over two weeks is a bar in each');
  check(await day('2027-01-12').locator('.mv-line.is-due').count() === 1, 'a due date has its flag');
  check((await day('2027-01-10').locator('.mv-hijri').innerText()).startsWith('Sha'), 'the Islamic month starts on its day');
  const more = day('2027-01-20').locator('.mv-more');
  check(await more.count() === 1, `a full day folds (${await more.innerText().catch(() => '-')})`);
  check(await line('2027-01-20', 'Career fair').count() === 1 && await line('2027-01-20', 'ICS 32').count() === 0, 'repeating things fold before one-time ones');
  await more.click(); await p.waitForTimeout(200);
  check(await p.locator('.day-card .mv-line', { hasText: 'ICS 32' }).count() === 1, '"+N more" lists the whole day');
  await shot('more');
  await p.keyboard.press('Escape'); await p.waitForTimeout(150);
  check(await p.locator('.day-card').count() === 0, 'Esc closes it');

  // Ticking.
  await line('2026-12-22', 'Order gifts').locator('.mv-ck').click(); await p.waitForTimeout(400);
  check((await get('tasks', 'gifts')).status === 'done', 'the checkbox finishes a task');
  await undo(); check((await get('tasks', 'gifts')).status !== 'done', 'and Undo brings it back');
  // Opening.
  await line('2026-12-22', 'Order gifts').locator('span').click(); await p.waitForTimeout(300);
  check((await p.evaluate(async () => (await import('/src/ui/state.ts')).getUI().openTask)) === 'gifts', 'clicking a task opens it');
  await p.keyboard.press('Escape'); await p.waitForTimeout(250);
  await line('2026-12-23', 'Lunch').locator('span').click(); await p.waitForTimeout(300);
  check((await p.evaluate(async () => (await import('/src/ui/state.ts')).getUI().eventPop))?.id === 'lunch', 'clicking an event opens it');
  await shot('event');
  await p.keyboard.press('Escape'); await p.waitForTimeout(250);

  // Dragging.
  const lit = await drag(line('2026-12-23', 'Lunch'), day('2026-12-24'));
  check(lit === 1, 'the day under the pointer lights up');
  check((await get('events', 'lunch')).start === '2026-12-24T12:00', `an event dragged to another day keeps its time (${(await get('events', 'lunch')).start})`);
  await undo(); check((await get('events', 'lunch')).start === '2026-12-23T12:00', 'and Undo puts it back');
  await drag(line('2026-12-25', 'Pack'), day('2026-12-24'));
  check((await get('tasks', 'pack')).doDate === '2026-12-24', 'a task dragged moves to that day'); await undo();
  await drag(line('2026-12-23', 'Update resume'), day('2026-12-30'));
  check((await get('tasks', 'resume')).doDate === '2026-12-30' && (await get('blocks', 'rb')).start === '2026-12-30T16:00', 'and its block goes with it at the same time');
  await undo(); check((await get('blocks', 'rb')).start === '2026-12-23T16:00', 'Undo puts both back');

  await drag(line('2026-12-24', 'Run'), day('2026-12-25'));
  check(await line('2026-12-25', 'Run').count() === 1 && await line('2026-12-24', 'Run').count() === 0 && await line('2026-12-26', 'Run').count() === 1, 'a repeating task moves that day only'); await undo();
  check(await line('2026-12-24', 'Run').count() === 1, 'and comes back with Undo');
  await drag(p.locator('.rail [data-task-id="pass"]'), day('2027-01-06'));
  check((await get('tasks', 'pass')).doDate === '2027-01-06', `a task from the Tasks list lands on the day it's dropped on (${(await get('tasks', 'pass')).doDate})`); await undo();

  // Adding.
  await day('2026-12-29').hover(); await day('2026-12-29').locator('.mv-add').click(); await p.waitForTimeout(300);
  check(await p.locator('.day-add').count() === 1 && await p.locator('#day-add').evaluate((e) => e === document.activeElement), '+ opens the add card, ready to type');
  const cb = await p.locator('.day-add').boundingBox();
  check(cb.x >= 0 && cb.y >= 0 && cb.x + cb.width <= 1440 && cb.y + cb.height <= 900, 'on screen');
  await p.keyboard.type('Call the bank 2-3pm'); await p.waitForTimeout(250);
  await shot('add');
  await p.keyboard.press('Enter'); await p.waitForTimeout(350);
  check(await line('2026-12-29', 'Call the bank').count() === 1 && /2p/.test(await line('2026-12-29', 'Call the bank').innerText()), 'a typed time is used');
  await undo(); check(await line('2026-12-29', 'Call the bank').count() === 0, 'Undo removes it');
  await day('2026-12-30').dblclick({ position: { x: 60, y: 120 } }); await p.waitForTimeout(250);
  await p.locator('.day-add').getByRole('button', { name: 'Event' }).click(); await p.locator('#day-add').fill('Museum'); await p.keyboard.press('Enter'); await p.waitForTimeout(350);
  check(await line('2026-12-30', 'Museum').count() === 1, 'double-clicking a day adds too, here an event'); await undo();
  await day('2026-12-30').hover(); await day('2026-12-30').locator('.mv-add').click(); await p.waitForTimeout(200);
  await p.mouse.click(700, 865); await p.waitForTimeout(200);
  check(await p.locator('.day-add').count() === 0, 'a press elsewhere drops an empty card');

  // Moving through the months.
  await p.getByRole('button', { name: 'Next month' }).click(); await p.waitForTimeout(1100);
  check(/January 2027/.test(await title()) && await day('2027-01-01').isVisible(), `the arrow goes to January (${(await title()).trim()})`);
  await p.getByRole('button', { name: 'Next month' }).click(); await p.getByRole('button', { name: 'Next month' }).click(); await p.waitForTimeout(1200);
  check(/March 2027/.test(await title()), `twice quickly goes two months (${(await title()).trim()})`);
  await p.mouse.move(760, 500); for (let i = 0; i < 12; i++) await p.mouse.wheel(0, 200); await p.waitForTimeout(500);
  check(/(May|June) 2027/.test(await title()), `scrolling changes the title (${(await title()).trim()})`);
  await p.keyboard.press('t'); await p.waitForTimeout(1200);
  check(/December 2026/.test(await title()) && await day('2026-12-22').isVisible(), 't comes back to today');
  // Show buttons.
  await p.getByRole('button', { name: 'Classes & routines' }).click(); await p.waitForTimeout(200);
  check(await p.locator('.mv-line.rep').count() === 0, 'Classes & routines off hides what repeats');
  await p.getByRole('button', { name: 'Classes & routines' }).click();
  await p.getByRole('button', { name: 'Islamic dates' }).click(); await p.waitForTimeout(150);
  check(await p.locator('.mv-hijri').count() === 0, 'Islamic dates can be turned off'); await p.getByRole('button', { name: 'Islamic dates' }).click();
  const runs = (await p.evaluate(async () => (await import('/src/data/app.ts')).store.all('blocks').length));
  check(runs < 40, `scrolling months made no pile of blocks (${runs})`);
  // A date shows that day's tasks; double-clicked, it opens the day.
  const top = () => p.locator('.mv-scroll').evaluate((e) => e.scrollTop), was = await top();
  const ui = () => p.evaluate(async () => { const u = (await import('/src/ui/state.ts')).getUI(); return { date: u.date, view: u.view, tasks: u.dock.left.includes('tasks') }; });
  await day('2027-01-02').locator('.mv-n').click(); await p.waitForTimeout(500);
  check((await ui()).date === '2027-01-02' && (await ui()).view === 'month' && await top() === was, 'a date puts that day in focus and the calendar stays put');
  await day('2026-12-25').locator('.mv-n').click(); await p.waitForTimeout(300);
  check(await p.locator('.rail [data-task-id="pack"]').first().isVisible(), "the Tasks panel shows that day's tasks"); await shot('focus');
  await day('2027-01-02').locator('.mv-n').click(); await p.keyboard.press('1'); await p.waitForTimeout(400);
  check(/Jan 2/.test(await title()), `Day then opens on it, though it's in the next month (${(await title()).trim()})`);
  await p.keyboard.press('t'); await p.keyboard.press('3'); await p.waitForTimeout(500);
  await p.evaluate(async () => { const { getUI, setUI } = await import('/src/ui/state.ts'); setUI({ dock: { ...getUI().dock, left: [] } }); }); await p.waitForTimeout(300);
  await day('2026-12-26').locator('.mv-n').dblclick(); await p.waitForTimeout(600);
  check((await ui()).view === 'day' && (await ui()).date === '2026-12-26' && !(await ui()).tasks, 'a double-click opens the day, and leaves a closed panel closed');
  await p.keyboard.press('3'); await p.waitForTimeout(500);
  await day('2026-12-24').locator('.mv-n').click(); await p.waitForTimeout(600);
  check((await ui()).view === 'month' && (await ui()).tasks && (await ui()).date === '2026-12-24', 'a click opens the Tasks panel if it was closed');
  await day('2026-12-24').locator('.mv-n').dblclick(); await p.waitForTimeout(400);
  check(await p.locator('.month-view').count() === 0 && /24/.test(await title()), `double-clicking a date opens that day (${(await title()).trim()})`);

  // ---------- Year ----------
  await p.keyboard.press('4'); await p.waitForTimeout(600);
  check(await p.locator('.yv-month').count() === 12 && /Aug 2026/.test(await title()), `4 opens Year (${(await title()).trim()})`);
  check(await p.locator('.dpanel:not(.floating)').count() === 0 || !(await p.locator('.dock').first().isVisible().catch(() => false)), 'the side panels are away');
  await p.mouse.move(720, 5); await p.waitForTimeout(150);
  await shot('year');
  const yd = (d) => p.locator(`.yv-day[data-day="${d}"]`);
  check(await yd('2027-01-12').locator('.yv-flag').count() === 1, 'a due date has a flag');
  check(await yd('2027-03-15').locator('.yv-term.finals').count() === 1 && await yd('2027-03-10').locator('.yv-term.finals').count() === 0, 'finals brighten the term line');
  check(await yd('2027-01-20').locator('.yv-term').count() === 2, 'two terms at once are two lines');
  check(await yd('2026-12-28').locator('.yv-bar').count() === 1, 'a trip is shaded');
  check(await yd('2027-01-13').locator('.yv-bar').count() === 0 && await yd('2027-02-10').locator('.yv-bar').count() === 1, "a term's own focus hours aren't shaded; Ramadan's are");
  await yd('2027-01-20').hover(); await p.waitForTimeout(200);
  const about = await p.locator('.day-card.about').innerText();
  check(/Internship applications/.test(about) && /week 3/.test(about), 'pointing at a day says what is on it'); await shot('about');
  await p.locator('.yv-month h3 button', { hasText: 'February' }).click(); await p.waitForTimeout(500);
  check(/February 2027/.test(await title()) && await day('2027-02-01').isVisible(), 'a month name opens that month');
  await p.keyboard.press('4'); await p.waitForTimeout(400);
  await p.getByRole('button', { name: 'Next year' }).click(); await p.waitForTimeout(250);
  check(/Aug 2027/.test(await title()), `the arrow goes to the next year (${(await title()).trim()})`);
  await p.keyboard.press('t'); await p.waitForTimeout(250); check(/Aug 2026/.test(await title()), 't comes back');
  await yd('2027-02-11').click(); await p.waitForTimeout(400);
  check(await p.locator('.year-view').count() === 0 && /Feb.* 11/.test(await title()), `a date opens that day (${(await title()).trim()})`);
  await p.keyboard.press('2'); await p.waitForTimeout(300); check(await p.locator('.week-board').count() === 1, '2 opens Week');
  await p.keyboard.press('1'); await p.waitForTimeout(300); check(await p.locator('.cal').count() >= 1 && await p.locator('.week-board').count() === 0, '1 opens Day');

  // A term's finals date.
  await p.evaluate(async () => { (await import('/src/ui/state.ts')).setUI({ routine: true, routineTab: 'classes' }); }); await p.waitForTimeout(400);
  await p.locator('.routine-modal').getByRole('button', { name: 'Edit Winter 2027' }).first().click({ timeout: 3000 }).catch(() => {}); await p.waitForTimeout(200);
  check(await p.getByRole('button', { name: 'Finals start' }).count() === 1, 'a term has an optional finals date'); await shot('finals');
  await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await p.evaluate(async () => { (await import('/src/ui/state.ts')).setUI({ routine: false }); }); await p.waitForTimeout(200);

  // Light, and narrow.
  if (OUT) {
    await p.emulateMedia({ colorScheme: 'light' }); await p.keyboard.press('t');
    await p.keyboard.press('3'); await p.waitForTimeout(700); await shot('month-light');
    await p.keyboard.press('4'); await p.waitForTimeout(500); await shot('year-light');
  }
  for (const [w, h] of [[1024, 700], [820, 700]]) for (const k of ['3', '4']) {
    await p.setViewportSize({ width: w, height: h }); await p.keyboard.press(k); await p.waitForTimeout(500);
    const wide = await p.evaluate(() => (document.documentElement.scrollWidth <= innerWidth ? '' : [...document.querySelectorAll('.app *, body > *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).slice(0, 5).map((e) => e.className || e.tagName).join(' < ')));
    check(!wide, `${k === '3' ? 'Month' : 'Year'} fits ${w} wide ${wide}`); await shot(`w${w}-${k}`);
  }
  check(errors.length === 0, 'no errors' + (errors.length ? ': ' + [...new Set(errors)].slice(0, 4).join(' | ') : ''));
  await b.close(); console.log(failed ? `${failed} failed` : 'all passed'); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e.message.split('\n').slice(0, 6).join('\n')); process.exit(1); });
