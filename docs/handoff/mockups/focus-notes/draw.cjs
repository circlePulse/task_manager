// Mock-up only: focus hours with a space and a note, on the desktop. Three looks on the calendar
// (A colored hours, B a tag on the edge, C a ribbon down the side) and two ways to set them in
// My week (1 a card, 2 a brush), drawn over the real app with a made-up week.
// Start `VITE_SUPABASE_URL= VITE_SUPABASE_ANON_KEY= npx vite` first, then
// `node docs/handoff/mockups/focus-notes/draw.cjs`; OUT=<folder>.
const { chromium, openApp } = require('../calendar-menus/base.cjs');
const OUT = process.env.OUT ?? __dirname;
const UCI = '#7fb0ff', IOK = '#5ed6c4', ME = '#a3aca8';
const NOTES = { '08:00': ['Review reading', UCI], '19:00': ['Memorize', IOK] }; // 1–4 PM has neither: open to anything

const css = `
.focus-band{overflow:visible!important}
.focus-band span{white-space:nowrap}
.fx-a .focus-band.fx{background:color-mix(in srgb,var(--c) 10%,transparent);border-color:color-mix(in srgb,var(--c) 45%,transparent)}
.fx-note{position:absolute;left:7px!important;right:4px!important;bottom:auto!important;font:500 11.5px/1.2 var(--font)!important;letter-spacing:0!important;text-transform:none!important;color:var(--c)!important;overflow:hidden;text-overflow:ellipsis}
.fx-tag{position:absolute;left:5px!important;right:auto!important;bottom:auto!important;top:-9px;z-index:6;display:flex;align-items:center;gap:5px;height:17px;padding:0 7px 0 6px;border-radius:9px;background:var(--bg);border:1px solid color-mix(in srgb,var(--c) 55%,transparent);font:500 11px/1 var(--font)!important;letter-spacing:0!important;text-transform:none!important;color:var(--ink)!important}
.fx-tag i{width:6px;height:6px;border-radius:50%;background:var(--c)}
.fx-rib{position:absolute;left:0!important;right:auto!important;top:0;bottom:0!important;width:17px;display:flex;align-items:center;justify-content:center;background:color-mix(in srgb,var(--c) 24%,var(--bg));border-radius:5px 0 0 5px;writing-mode:vertical-rl;transform:rotate(180deg);border-radius:0 5px 5px 0;font:600 10.5px/1 var(--font)!important;letter-spacing:0!important;text-transform:none!important;color:var(--c)!important;overflow:hidden}
.toast,.toasts{display:none!important}`;

async function look(p, kind) {
  await p.evaluate(({ kind, NOTES }) => {
    document.body.classList.remove('fx-a', 'fx-b', 'fx-c'); document.body.classList.add(`fx-${kind}`);
    for (const x of document.querySelectorAll('.fx-note,.fx-tag,.fx-rib')) x.remove();
    for (const col of document.querySelectorAll('.col')) {
      const els = [...col.querySelectorAll('.item')], box = col.getBoundingClientRect();
      // C: blocks move over to leave room for the ribbon, side-by-side ones by their share.
      for (const i of els) { i.dataset.w ??= i.style.width; i.style.width = i.dataset.w; i.style.transform = ''; }
      if (kind === 'c') for (const i of els.map((i) => [i, i.getBoundingClientRect()])) {
        const k = (box.width - 18) / box.width, x = i[1].left - box.left;
        i[0].style.width = `${i[1].width * k}px`; i[0].style.transform = `translateX(${18 + x * k - x}px)`;
      }
      const items = [...els, ...col.querySelectorAll('.nowline,.now-line,.now')].map((i) => i.getBoundingClientRect());
      [...col.querySelectorAll('.focus-band')].forEach((band, n) => {
        const r = band.getBoundingClientRect(), [note, c] = NOTES[['08:00', '13:00', '19:00'][n]] ?? [];
        for (const s of band.querySelectorAll('span')) s.remove();
        band.style.setProperty('--c', c ?? '');
        if (note) band.classList.add('fx');
        // The first gap tall enough for a line of text.
        let y = r.top + 5; const free = () => items.find((i) => i.top < y + 17 && i.bottom > y);
        for (let k = 0; k < 9 && free(); k++) y = free().bottom + 4;
        const fits = y + 16 < r.bottom, el = document.createElement('span');
        if (!note) { if (fits && r.bottom - Math.max(0, ...items.filter((i) => i.top < r.bottom).map((i) => i.bottom)) > 16) { el.textContent = 'Focus'; el.className = 'fx-plain'; band.append(el); } return; }
        if (kind === 'a') { if (!fits) return; el.className = 'fx-note'; el.textContent = note; el.style.top = `${y - r.top}px`; }
        if (kind === 'b') { el.className = 'fx-tag'; el.innerHTML = `<i></i>${note}`; }
        if (kind === 'c') { el.className = 'fx-rib'; el.textContent = note; }
        if (kind !== 'b') { band.append(el); return; }
        el.style.setProperty('--c', c); el.style.setProperty('top', `${band.offsetTop - 9}px`, 'important'); el.style.setProperty('left', `${band.offsetLeft + 5}px`, 'important'); col.append(el);
      });
    }
  }, { kind, NOTES });
  const box = await p.evaluate(() => {
    const g = [...document.querySelectorAll('.col')].map((c) => c.getBoundingClientRect()), h = document.querySelector('.week-head').getBoundingClientRect();
    return { x: g[0].left - 62, y: h.top, width: g[2].right + 5 - g[0].left + 62, height: g[0].top + 485 - h.top };
  });
  return (await p.screenshot({ clip: box })).toString('base64');
}

(async () => {
  const b = await chromium.launch();
  const p = await openApp(b, 'Week', { width: 1720, height: 1000 });
  await p.addStyleTag({ content: css });
  await p.evaluate(async () => {
    const { store } = await import('/src/data/app.ts');
    for (const k of ['email', 'slides', 'books']) store.remove('tasks', k);
    const r = (start, end) => ({ start, end }), wd = [r('08:00', '12:00'), r('13:00', '16:00'), r('19:00', '21:00')];
    store.write('focus', 'singleton', { ranges: { 0: [], 1: wd, 2: wd, 3: wd, 4: wd, 5: [r('08:00', '12:00')], 6: [] } });
  });
  await p.waitForTimeout(400);
  const A = await look(p, 'a'), B = await look(p, 'b'), C = await look(p, 'c');

  // My week
  await p.setViewportSize({ width: 1240, height: 900 });
  await p.locator('.topbar .routine-btn').click(); await p.locator('.fp-body').waitFor(); await p.waitForTimeout(300);
  const tint = (days) => p.evaluate(({ days, UCI, IOK }) => {
    for (const x of document.querySelectorAll('.my-note')) x.remove();
    const put = (d, from, to, note, c) => {
      const cells = [...document.querySelectorAll(`.fp-col .c[data-d="${d}"]`)].filter((e) => +e.dataset.s >= from && +e.dataset.s < to);
      if (!cells.length) return;
      for (const e of cells) e.style.background = `color-mix(in srgb, ${c} 22%, transparent)`;
      const s = document.createElement('div'); s.className = 'my-note'; s.textContent = note;
      s.style.cssText = `position:absolute;left:7px;top:${cells[0].offsetTop + 3}px;font:500 11px/1.2 var(--font);color:${c};z-index:2;pointer-events:none`;
      cells[0].parentElement.append(s);
    };
    const n = 60 / (window.__slot ?? 30);
    for (const d of days) put(d, 8 * n, 12 * n, 'Review reading', UCI);
    for (const d of [1, 2, 3, 4]) put(d, 19 * n, 21 * n, d % 2 ? 'Memorize' : '', IOK);
  }, { days, UCI, IOK });
  const chips = (on) => ['No space', 'UCI', 'Institute', 'Personal'].map((t, i) => `<span class="chp${t === on ? ' on' : ''}">${i ? `<i style="background:${[0, UCI, IOK, ME][i]}"></i>` : ''}${t}</span>`).join('');
  await p.addStyleTag({ content: `
  .chp{display:inline-flex;align-items:center;gap:6px;height:26px;padding:0 10px;border:1px solid var(--line-strong);border-radius:13px;font:500 12px var(--font);color:var(--muted);white-space:nowrap}
  .chp i{width:7px;height:7px;border-radius:50%} .chp.on{color:var(--ink);background:var(--raised);border-color:${UCI}}
  .fx-in{height:32px;border:1px solid var(--line-strong);border-radius:7px;background:var(--bg);display:flex;align-items:center;padding:0 10px;font:400 13px var(--font);color:var(--ink)} .fx-in u{width:1.5px;height:16px;background:var(--accent);margin-left:1px}
  .fx-card{position:fixed;z-index:200;width:312px;background:var(--card);border:1px solid var(--line-strong);border-radius:10px;box-shadow:0 14px 40px rgba(0,0,0,.55);padding:14px;display:flex;flex-direction:column;gap:10px}
  .fx-card h4{margin:0;font:600 14px var(--font);display:flex;justify-content:space-between} .fx-card h4 small{font:400 12px var(--mono);color:var(--muted)}
  .fx-card .k,.fx-brush .k{font:500 10px var(--mono);letter-spacing:.07em;text-transform:uppercase;color:var(--faint)} .fx-card .r{display:flex;flex-wrap:wrap;gap:6px}
  .fx-card .chk{display:flex;gap:8px;align-items:center;font:400 12.5px var(--font);color:var(--ink)} .fx-card .chk b{width:15px;height:15px;border-radius:4px;background:var(--accent);color:#0b2e1f;display:grid;place-items:center;font:700 11px var(--font)}
  .fx-card .ft{display:flex;justify-content:space-between;align-items:center;border-top:1px solid var(--line);padding-top:10px;font:400 12.5px var(--font);color:var(--muted)}
  .fx-brush{display:flex;align-items:center;gap:8px;border:1px solid var(--line);border-radius:9px;background:var(--card);padding:8px 12px;margin-bottom:10px}
  .fx-cur{position:fixed;z-index:220;width:15px;height:21px}` });
  const cursor = (x, y) => `<svg class="fx-cur" style="left:${x}px;top:${y}px" viewBox="0 0 15 21"><path d="M1 1v16l4-4 3 7 3-1.300-3-6.700h6z" fill="#fff" stroke="#000"/></svg>`;
  const add = (html) => p.evaluate((h) => { for (const x of document.querySelectorAll('.fx-lay')) x.remove(); const d = document.createElement('div'); d.className = 'fx-lay'; d.innerHTML = h; document.querySelector('.routine-modal').append(d); }, html);
  const cell = async (d, h) => p.evaluate(({ d, h }) => { const all = [...document.querySelectorAll(`.fp-col .c[data-d="${d}"]`)], s = h * 2; const r = (all.find((e) => +e.dataset.s >= s) ?? all[0]).getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width }; }, { d, h });
  const modal = () => p.evaluate(() => { const m = document.querySelector('.routine-modal').getBoundingClientRect(), f = document.querySelector('.fp').getBoundingClientRect(), t = document.querySelector('.routine-modal [role=tablist]')?.getBoundingClientRect(); return { x: m.left, y: m.top, width: m.width, height: Math.min(f.bottom + 20, m.bottom) - m.top }; });
  const slot = await p.evaluate(() => { const c = [...document.querySelectorAll('.fp-col .c[data-d="1"]')]; return c.map((e) => +e.dataset.s).slice(0, 3); });
  console.log('slots', slot);

  await tint([1, 2, 3, 4, 5]);
  let c1 = await cell(1, 9);
  await add(`<div class="fx-card" style="left:${c1.x + c1.w + 8}px;top:${c1.y - 8}px"><h4>Focus hours <small>Mon 8 AM–12 PM</small></h4>
    <div class="k">For</div><div class="r">${chips('UCI')}</div><div class="k">Note to yourself</div><div class="fx-in">Review reading<u></u></div>
    <div class="chk"><b>✓</b>Same for Tue, Wed, Thu, Fri at 8–12</div>
    <div class="ft"><span>Remove these hours</span><button class="btn small primary">Done</button></div></div>${cursor(c1.x + c1.w - 40, c1.y + 8)}`);
  const one = (await p.screenshot({ clip: await modal() })).toString('base64');

  await add('');
  await p.getByRole('button', { name: 'Paint focus' }).click(); await p.waitForTimeout(300);
  await p.evaluate((h) => { const d = document.createElement('div'); d.className = 'fx-brush'; d.innerHTML = h; const f = document.querySelector('.fe') ?? document.querySelector('.fp'); f.parentElement.insertBefore(d, f); },
    `<span class="k">Paint with</span>${chips('UCI')}<div class="fx-in" style="flex:1;height:28px">Review reading</div>`);
  await p.waitForTimeout(200);
  await p.evaluate(() => { for (const e of document.querySelectorAll('.fp-col .c')) if ([4, 5].includes(+e.dataset.d) && +e.dataset.s < 24) { e.style.background = 'none'; } });
  await tint([1, 2, 3]);
  await p.evaluate((c) => { for (const e of document.querySelectorAll('.fp-col .c[data-d="4"]')) if (+e.dataset.s >= 16 && +e.dataset.s < 21) e.style.background = `color-mix(in srgb, ${c} 34%, transparent)`; }, UCI);
  const c4 = await cell(4, 10); await add(cursor(c4.x + c4.w / 2, c4.y + 6));
  const two = (await p.screenshot({ clip: await modal() })).toString('base64');

  const img = (d, w) => `<img src="data:image/png;base64,${d}" style="width:${w}px">`;
  const opt = (k, t, s, d, w) => `<section style="width:${w}px"><h2><b>${k}</b>${t}</h2><p>${s}</p>${img(d, w)}</section>`;
  await p.setViewportSize({ width: 1800, height: 1000 });
  await p.setContent(`<style>body{margin:0;background:#080808;color:#ededed;font-family:Inter,system-ui,sans-serif;padding:36px;width:1728px}
    .row{display:flex;justify-content:space-between;margin-bottom:40px}h1{font-size:24px;margin:0 0 20px}h2{font-size:20px;margin:0 0 6px;display:flex;gap:10px;align-items:center}h2 b{background:#3ecf8e;color:#0b2e1f;border-radius:6px;min-width:30px;height:28px;display:grid;place-items:center;font-size:17px}
    p{margin:0 0 14px;color:#a1a1a1;font-size:14.5px;line-height:1.45;height:63px}img{display:block;border-radius:10px;border:1px solid #2e2e2e;box-sizing:border-box}</style>
    <h1>How it looks on the calendar</h1><div class="row">
    ${opt('A', 'Colored hours', "The hours take the space's color, and the note is written in the first free spot. If blocks fill the hours, only the color is left and hovering shows the note. 1–4 PM has no space, so it stays green.", A, 556)}
    ${opt('B', 'Tag on the edge', "The hours stay green. A small tag with the space's dot and your note sits on the top edge, so it's always in view. It covers a sliver of anything that crosses that edge, like Tuesday's class at 7 PM.", B, 556)}
    ${opt('C', 'Ribbon down the side', "The hours stay green. The note runs along a ribbon in the space's color, always in view. Every block in the week gives up a little width for it.", C, 556)}</div>
    <h1>How you set it, in My week</h1><div class="row" style="margin:0">
    ${opt('1', 'Click the hours', 'Click painted hours and a small card asks for a space and a note. Both are optional. One tick gives the other days with the same hours the same note.', one, 850)}
    ${opt('2', 'Pick first, then paint', 'Paint focus gets a bar on top. Choose a space and type a note there, and whatever you paint next carries them.', two, 850)}</div>`);
  await p.waitForTimeout(200);
  await p.screenshot({ path: `${OUT}/desktop.png`, fullPage: true });
  await b.close();
})();
