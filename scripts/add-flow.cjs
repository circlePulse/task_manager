// Browser check for adding to the calendar by clicking or dragging (ui/AddDraft.tsx).
// Start `VITE_SUPABASE_URL= VITE_SUPABASE_ANON_KEY= npx vite`, then `BASE=http://localhost:5173/ node scripts/add-flow.cjs`.
const { chromium } = require('playwright');
const out = process.env.OUT;
let failed = 0;
const check = (c, m) => { console.log(`${c ? 'ok  ' : 'FAIL'} - ${m}`); if (!c) failed++; };
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: process.env.DARK ? 'dark' : 'light' })).newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await p.goto(process.env.BASE ?? 'http://localhost:5173/');
  await p.waitForTimeout(800);
  // Setup: two spaces, focus hours 9:00–11:30 every day.
  for (const n of ['UCI', 'Personal']) await p.getByRole('button', { name: n }).click();
  await p.getByRole('button', { name: 'Next' }).click();
  await p.getByRole('button', { name: 'Next' }).click();
  const cell = (d, s) => p.locator(`.fp-col .c[data-d="${d}"][data-s="${s}"]`);
  for (let d = 0; d < 7; d++) {
    const a = await cell(d, 18).boundingBox(), z = await cell(d, 22).boundingBox();
    await p.mouse.move(a.x + 5, a.y + 5); await p.mouse.down(); await p.mouse.move(z.x + 5, z.y + 5, { steps: 4 }); await p.mouse.up();
  }
  await p.getByRole('button', { name: 'Start planning' }).click();
  await p.waitForTimeout(400);
  const shot = async (n) => { if (out) await p.screenshot({ path: `${out}/${n}.png` }); };

  const col = () => p.locator('.col').first();
  let box = await col().boundingBox();
  const gl = await p.locator('.gridline').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().top));
  const hourH = gl[1] - gl[0];
  const firstHour = 8; // the day starts at 8 AM with focus at 9
  const yAt = (h) => gl[0] + (h - firstHour) * hourH;
  const x = box.x + 120;
  const draft = p.locator('.item.draft');
  const card = p.locator('.add-card');
  const title = p.locator('#cal-draft');

  // 1. Pointing at empty time shows the quarter hour with its time.
  await p.mouse.move(x, yAt(13) + 3);
  await p.waitForTimeout(100);
  check((await p.locator('.slot-hint').innerText()).trim() === '1:00', `hover shows the slot's time (${await p.locator('.slot-hint').innerText().catch(() => '-')})`);
  await p.mouse.move(x, yAt(9.5) + 3);
  await p.waitForTimeout(80);
  check((await p.locator('.slot-hint').innerText().catch(() => '')).trim() === '9:30', 'hover works inside focus hours');

  // 2. A click makes a draft of the default length, focused; Esc drops it.
  await p.mouse.click(x, yAt(13) + 3);
  await p.waitForTimeout(150);
  check(await draft.count() === 1, 'click makes one draft');
  check(await card.isVisible(), 'its card shows');
  check(await p.evaluate(() => document.activeElement?.id === 'cal-draft'), 'the title has the cursor');
  check((await draft.locator('small').innerText()).includes('1:00–2:00'), `default length (${await draft.locator('small').innerText()})`);
  await shot('1-click');
  await p.keyboard.press('Escape');
  await p.waitForTimeout(100);
  check(await draft.count() === 0 && await card.count() === 0, 'Esc drops it');

  // 3. An empty draft gives way to the next click at once (one click, not two or three).
  await p.mouse.click(x, yAt(13) + 3); await p.waitForTimeout(100);
  await p.mouse.click(x, yAt(15) + 3); await p.waitForTimeout(150);
  check(await draft.count() === 1 && (await draft.locator('small').innerText()).startsWith('3:00'), `an empty draft moves with the next click (${await draft.locator('small').innerText().catch(() => '-')})`);

  // 4. With a title, a click elsewhere keeps it and shakes the card.
  await p.keyboard.type('Read');
  await p.mouse.click(x, yAt(17) + 3); await p.waitForTimeout(150);
  check(await draft.count() === 1 && (await draft.locator('small').innerText()).startsWith('3:00'), 'a draft with a title stays put');
  check(await card.evaluate((e) => e.classList.contains('nudge')), 'and its card shakes');
  // Clicking outside the calendar keeps it too.
  await p.mouse.click(1250, 500); await p.waitForTimeout(100);
  check(await draft.count() === 1, 'a click outside the calendar keeps a titled draft');

  // 5. Arrows: move by 15; shift-arrows change the length.
  await title.focus();
  await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowDown');
  await p.keyboard.press('Shift+ArrowDown');
  await p.waitForTimeout(80);
  check((await draft.locator('small').innerText()).startsWith('3:30–4:45'), `arrows move and stretch it (${await draft.locator('small').innerText()})`);

  // 6. Enter adds it as a task with that block.
  await p.keyboard.press('Enter'); await p.waitForTimeout(300);
  check(await draft.count() === 0, 'Enter closes the draft');
  const readBlock = p.locator('.item.block', { hasText: 'Read' });
  check(await readBlock.count() === 1 && (await readBlock.innerText()).includes('3:30'), `the task's block is on the calendar (${(await readBlock.innerText().catch(() => '-')).replace(/\n/g, ' ')})`);
  check(await p.locator('.card', { hasText: 'Read' }).count() >= 1, 'and the task is in the list');
  check((await p.locator('.toast').innerText().catch(() => '')).includes('Added task'), 'with a message');

  // 7. Drag a range; type an event; Tab to Event; Enter.
  await p.mouse.move(x, yAt(18) + 2); await p.mouse.down();
  await p.mouse.move(x, yAt(19.5) + 2, { steps: 8 });
  check((await p.locator('.span-ghost').innerText().catch(() => '')).includes('6:00–7:30'), `dragging shows the range (${(await p.locator('.span-ghost').innerText().catch(() => '-')).replace(/\n/g, ' ')})`);
  await shot('2-drag');
  await p.mouse.up(); await p.waitForTimeout(150);
  check((await draft.locator('small').innerText()).startsWith('6:00–7:30'), 'letting go keeps the range');
  await p.keyboard.type('Dinner');
  await p.keyboard.press('Tab'); await p.waitForTimeout(60);
  check(await card.locator('button[aria-pressed="true"]').innerText() === 'Event', 'Tab picks Event');
  await shot('3-event');
  await p.keyboard.press('Enter'); await p.waitForTimeout(300);
  check(await p.locator('.item.custom', { hasText: 'Dinner' }).count() === 1, 'the event is on the calendar');
  check((await p.locator('.toast').innerText()).includes('Added event'), 'with its message');

  // 7b. However low in the quarter hour the press is, a drag starts at the one highlighted.
  const q = hourH / 4;
  for (const [name, off] of [['top', 2], ['middle', q / 2 + 1], ['bottom', q - 1.5]]) {
    await p.mouse.move(x, yAt(13.25) + off); await p.waitForTimeout(60);
    const hint = (await p.locator('.slot-hint').innerText().catch(() => '-')).trim();
    await p.mouse.down(); await p.mouse.move(x, yAt(14.25) + 2, { steps: 6 });
    const range = await p.locator('.span-ghost').innerText().catch(() => '-');
    check(hint === '1:15' && range.startsWith('1:15–2:15'), `pressed at the ${name} of 1:15, the drag starts there (${hint}, ${range.split('\n')[0]})`);
    await p.mouse.up(); await p.waitForTimeout(100); await p.keyboard.press('Escape'); await p.waitForTimeout(100);
  }
  await p.mouse.move(x, yAt(14.25) - 2); await p.mouse.down(); await p.mouse.move(x, yAt(13.5) - 2, { steps: 6 });
  check((await p.locator('.span-ghost').innerText().catch(() => '-')).startsWith('1:15–2:15'), 'dragging up starts at the quarter under the pointer and keeps the one pressed');
  await p.mouse.up(); await p.waitForTimeout(100); await p.keyboard.press('Escape'); await p.waitForTimeout(100);

  // 8. A time in the title moves the draft; a routine repeats weekly.
  await p.mouse.click(x, yAt(10) + 3); await p.waitForTimeout(100);
  check(await card.locator('button[aria-pressed="true"]').innerText() === 'Event', 'the last kind (Event) is remembered');
  await p.keyboard.type('Gym 8-9pm');
  await p.waitForTimeout(120);
  check((await draft.locator('small').innerText()).startsWith('8:00–9:00'), `"8-9pm" moves the draft (${await draft.locator('small').innerText()})`);
  await p.keyboard.press('Tab'); await p.waitForTimeout(60);
  check(await card.locator('button[aria-pressed="true"]').innerText() === 'Routine', 'Tab again picks Routine');
  check((await card.innerText()).includes('every'), 'the card says it repeats');
  await p.keyboard.press('Enter'); await p.waitForTimeout(300);
  check((await p.locator('.toast').innerText()).includes('Added routine'), `a routine (${await p.locator('.toast').innerText()})`);
  check(await p.locator('.item', { hasText: 'Gym' }).count() === 1, 'the routine is on the calendar');

  // 9. Drag the draft's bottom edge, then the draft itself.
  await p.mouse.click(x, yAt(11.5) + 3); await p.waitForTimeout(120);
  await p.keyboard.type('Walk');
  await p.keyboard.press('Shift+Tab'); await p.keyboard.press('Shift+Tab'); // back to Task
  let d = await draft.boundingBox();
  await p.mouse.move(d.x + d.width / 2, d.y + d.height - 1); await p.mouse.down();
  await p.mouse.move(d.x + d.width / 2, d.y + d.height - 1 + hourH, { steps: 6 }); await p.mouse.up();
  await p.waitForTimeout(80);
  check(/^11:30( AM)?–1:30/.test(await draft.locator('small').innerText()), `the bottom edge stretches it (${await draft.locator('small').innerText()})`);
  d = await draft.boundingBox();
  await p.mouse.move(d.x + 30, d.y + d.height - 14); await p.mouse.down();
  await p.mouse.move(d.x + 30, d.y + d.height - 14 + hourH, { steps: 6 }); await p.mouse.up();
  await p.waitForTimeout(80);
  check((await draft.locator('small').innerText()).startsWith('12:30–2:30'), `dragging it moves it (${await draft.locator('small').innerText()})`);
  check(await p.evaluate(() => document.activeElement?.id === 'cal-draft'), 'the title keeps the cursor after a drag');
  // The card's time fields.
  const startField = card.getByRole('combobox', { name: 'Starts' });
  await startField.click(); await startField.fill('4pm'); await startField.press('Enter');
  await p.waitForTimeout(100);
  check((await draft.locator('small').innerText()).startsWith('4:00–6:00'), `typing a start keeps the length (${await draft.locator('small').innerText()})`);
  await p.keyboard.press('Escape'); await p.waitForTimeout(60);
  if (await draft.count()) { await title.focus(); await p.keyboard.press('Escape'); }
  await p.waitForTimeout(80);
  check(await draft.count() === 0, 'Esc drops it again');

  // 10. Near the bottom of the day the card stays on screen.
  await col().evaluate((el) => { let s = el.parentElement; while (s && !/(auto|scroll)/.test(getComputedStyle(s).overflowY)) s = s.parentElement; s?.scrollTo(0, 99999); });
  await p.waitForTimeout(150);
  box = await col().boundingBox();
  const by = Math.min(box.y + box.height - 8, 885);
  if (process.env.DEBUG) console.log('bottom', JSON.stringify(box), by, await p.evaluate(([a, b]) => { const e = document.elementFromPoint(a, b); return e ? e.className + '|' + e.tagName : 'none'; }, [box.x + 60, by]));
  await p.mouse.click(box.x + 60, by); await p.waitForTimeout(200);
  const cb = await card.boundingBox();
  check(!!cb && cb.y >= 0 && cb.y + cb.height <= 900, `the card stays on screen near the bottom (${cb ? Math.round(cb.y) + '–' + Math.round(cb.y + cb.height) : 'none'})`);
  await shot('4-bottom');
  await p.keyboard.press('Escape');

  // 11. Week view: the draft stays in its day, the card doesn't cover it; a drag moves it a day.
  await p.getByRole('button', { name: 'Week', exact: true }).click(); await p.waitForTimeout(400);
  const cols = p.locator('.col[data-date]');
  check(await cols.count() >= 5, `week view has its days (${await cols.count()})`);
  const c2 = await cols.nth(2).boundingBox();
  const wgl = await p.locator('.col[data-date]').nth(2).locator('.gridline').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().top));
  await p.mouse.click(c2.x + c2.width / 2, wgl[2] + 5); await p.waitForTimeout(200);
  d = await draft.boundingBox();
  const wcb = await card.boundingBox();
  check(d && d.x >= c2.x - 1 && d.x + d.width <= c2.x + c2.width + 1, 'the draft stays inside its day');
  check(wcb && (wcb.x >= d.x + d.width || wcb.x + wcb.width <= d.x), 'the card sits beside it, not over it');
  await p.keyboard.type('Lab');
  await p.keyboard.press('Shift+Tab'); // the last kind was Event: back to Task
  await shot('5-week');
  const date0 = await draft.evaluate((e) => e.closest('.col').dataset.date);
  await p.mouse.move(d.x + d.width / 2, d.y + d.height - 8); await p.mouse.down();
  await p.mouse.move(d.x + d.width / 2 + c2.width, d.y + d.height - 8, { steps: 8 }); await p.mouse.up();
  await p.waitForTimeout(120);
  const date1 = await draft.evaluate((e) => e.closest('.col').dataset.date);
  check(date1 !== date0, `dragging it sideways moves it to the next day (${date0} → ${date1})`);
  if (process.env.DEBUG) console.log('after sideways drag: focus', await p.evaluate(() => document.activeElement?.id + '|' + document.activeElement?.tagName), 'drafts', await draft.count(), 'text', await title.inputValue().catch(() => '-'));
  await shot('6-week-moved');
  await p.keyboard.press('Enter'); await p.waitForTimeout(300);
  if (process.env.DEBUG) console.log('after enter: drafts', await draft.count(), 'toast', await p.locator('.toast').innerText().catch(() => '-'));
  check(await cols.filter({ has: p.locator('.item.block', { hasText: 'Lab' }) }).evaluate((e) => e.dataset.date).catch(() => '') === date1, 'it is added on that day');

  // 12. A click that closes a block's card doesn't also start a draft.
  const lab = p.locator('.item.block', { hasText: 'Lab' });
  await lab.click({ button: 'right' }); await p.waitForTimeout(150);
  const menuOpen = await p.locator('.block-card, .bcard').count();
  const lb = await cols.nth(4).boundingBox();
  await p.mouse.click(lb.x + lb.width / 2, wgl[6]); await p.waitForTimeout(150);
  check(menuOpen === 0 || await draft.count() === 0, `closing a block's card doesn't start a draft (card was ${menuOpen ? 'open' : 'not found'})`);

  // 13. Quick add: a time with no day is today's (spec/RULES.md §13).
  const today = await p.evaluate(() => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); });
  await p.locator('#quick-add').fill('Call the dentist 3:30pm'); await p.waitForTimeout(150);
  const chips = (await p.locator('.quickadd .parse-chips').innerText()).replace(/\s+/g, ' ');
  check(/Do today · 3:30/.test(chips) && !/dentist 3:30/.test(chips), `"3:30pm" alone shows as today (${chips})`);
  await shot('7-time-alone');
  await p.locator('#quick-add').press('Enter'); await p.waitForTimeout(300);
  const dentist = p.locator(`.col[data-date="${today}"] .item.block`, { hasText: 'Call the dentist' });
  check(await dentist.count() === 1, 'and Enter blocks it on today');
  await p.locator('#quick-add').fill('tomorrow call home 3pm'); await p.waitForTimeout(150);
  check(!/Do /.test(await p.locator('.quickadd .parse-chips').innerText()), 'a day standing apart from the time is not taken as today');
  await p.locator('#quick-add').fill('');

  check(errors.length === 0, `no errors in the page${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await b.close();
  console.log(failed ? `${failed} failed` : 'all passed');
  process.exit(failed ? 1 : 0);
})();
