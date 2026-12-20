// Browser check for My week's grid: the Any time row (repeating tasks without a usual time) and the
// floating card for what's clicked.
// Start `VITE_SUPABASE_URL= VITE_SUPABASE_ANON_KEY= npx vite`, then `BASE=http://localhost:5173/ node scripts/my-week.cjs`.
const { chromium } = require('playwright');
const OUT = process.env.OUT;
let failed = 0; const check = (c, m) => { console.log(`${c ? 'ok  ' : 'FAIL'} - ${m}`); if (!c) failed++; };
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'dark' })).newPage();
  const errors = []; p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(process.env.BASE ?? 'http://localhost:5173/'); await p.waitForTimeout(800);
  for (const n of ['UCI', 'Personal']) await p.getByRole('button', { name: n }).click();
  await p.getByRole('button', { name: 'Next' }).click(); await p.getByRole('button', { name: 'Next' }).click();
  await p.getByRole('button', { name: 'Start planning' }).click(); await p.waitForTimeout(300);
  for (const t of ['quran every day', 'anki every day for 20m', 'workout every mon wed fri 7am for 45m']) { await p.locator('#quick-add').fill(t); await p.keyboard.press('Enter'); await p.waitForTimeout(150); }
  await p.locator('.topbar .routine-btn').click(); await p.waitForTimeout(400);
  const row = p.locator('.fp-any');
  check(await row.count() === 1, 'the Any time row shows');
  const quranChips = row.locator('.any-chip', { hasText: 'Quran' });
  check(await quranChips.count() === 7, `Quran is in it on all 7 days (${await quranChips.count()})`);
  check(await row.locator('.any-chip', { hasText: 'Workout' }).count() === 0, 'a task with a usual time is not in it');
  check(await p.locator('.fp-body .ov', { hasText: 'Workout' }).count() === 3, 'and is in the hours instead');
  if (OUT) await p.screenshot({ path: `${OUT}/any.png` });
  // Click opens it in the side panel.
  await quranChips.first().click(); await p.waitForTimeout(200);
  check(/quran/i.test(await p.locator('.grid-card').innerText()), 'clicking a chip opens the task in a card beside it');
  await p.keyboard.press('Escape'); await p.waitForTimeout(100);
  check(await p.locator('.grid-card').count() === 0 && await p.locator('.routine-modal').count() === 1, 'Esc closes the card, not the window');
  // Drag Anki (Wednesday's chip) to 9 AM.
  const chip = row.locator('.fp-any-col').nth(2).locator('.any-chip', { hasText: 'Anki' });
  const cb = await chip.boundingBox();
  const cell = await p.locator('.fp-col .c[data-d="3"][data-s="18"]').boundingBox();
  await p.mouse.move(cb.x + 10, cb.y + 5); await p.mouse.down();
  await p.mouse.move(cell.x + 10, cell.y + 4, { steps: 10 });
  check(await p.locator('.fp-body .ov.moving', { hasText: 'Anki' }).count() === 1, 'while dragging, it shows in the hours');
  await p.mouse.up(); await p.waitForTimeout(300);
  check(await row.locator('.any-chip', { hasText: 'Anki' }).count() === 0, 'dropped in the hours, it leaves the Any time row');
  const ov = p.locator('.fp-body .ov', { hasText: 'Anki' });
  check(await ov.count() === 7, `and shows at its new usual time on its days (${await ov.count()})`);
  check((await p.locator('.toast').innerText().catch(() => '')).includes('9:00'), `with a message (${await p.locator('.toast').innerText().catch(() => '-')})`);
  // Letting go of a chip outside the hours does nothing.
  const q = row.locator('.any-chip', { hasText: 'Quran' }).first(); const qb = await q.boundingBox();
  await p.mouse.move(qb.x + 10, qb.y + 5); await p.mouse.down(); await p.mouse.move(qb.x + 60, qb.y + 8, { steps: 4 }); await p.mouse.up(); await p.waitForTimeout(200);
  check(await row.locator('.any-chip', { hasText: 'Quran' }).count() === 7, 'a chip let go outside the hours stays put');
  // The Show checkbox hides the row.
  await p.locator('.layers').getByRole('checkbox', { name: 'Repeating tasks' }).click(); await p.waitForTimeout(150);
  check(await p.locator('.fp-any').count() === 0 && await p.locator('.fp-body .ov', { hasText: 'Anki' }).count() === 0, 'Show → Repeating tasks off hides them all');
  await p.locator('.layers').getByRole('checkbox', { name: 'Repeating tasks' }).click();
  if (OUT) await p.screenshot({ path: `${OUT}/any2.png` });
  check(errors.length === 0, 'no errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await b.close(); console.log(failed ? `${failed} failed` : 'all passed'); process.exit(failed ? 1 : 0);
})();
