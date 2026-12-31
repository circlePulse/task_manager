// Mock-up only: My week's top bar as a line of blocks, one per mix of terms (no "Every week").
// A timeline with custom days inside the blocks, B custom days cut the line, C cards.
// Drawn over the real app with a made-up year.
// Start `VITE_SUPABASE_URL= VITE_SUPABASE_ANON_KEY= npx vite` first, then
// `node docs/handoff/mockups/term-blocks/draw.cjs`; OUT=<folder>.
// RAW=<folder> keeps each screen there; add ONLY=A1,B2 to redraw just those and reuse the rest.
const { chromium } = require('playwright');
const OUT = process.env.OUT ?? __dirname, BASE = process.env.BASE ?? 'http://localhost:5173/';
const UCI = '#7fb0ff', SEM = '#5ed6c4', CUS = '#e8c26a';
const DAY = 864e5, t = (d) => Date.parse(`${d}T00:00Z`), days = (a, b) => Math.round((t(b) - t(a)) / DAY) + 1;
const TODAY = '2027-01-27';
const BLOCKS = [
  { id: 'b0', name: 'Break', c: [], from: '2026-12-14', to: '2027-01-03', len: '3 weeks', dates: 'Dec 14 – Jan 3' },
  { id: 'u', name: 'UCI', c: [UCI], from: '2027-01-04', to: '2027-01-17', len: '2 weeks', dates: 'Jan 4 – 17' },
  { id: 'us', name: 'UCI + Seminary', c: [UCI, SEM], from: '2027-01-18', to: '2027-03-14', len: '8 weeks', dates: 'Jan 18 – Mar 14' },
  { id: 's', name: 'Seminary', c: [SEM], from: '2027-03-15', to: '2027-03-21', len: '1 week', dates: 'Mar 15 – 21' },
  { id: 'b', name: 'Break', c: [], from: '2027-03-22', to: '2027-04-18', len: '4 weeks', dates: 'Mar 22 – Apr 18' },
  { id: 'us2', name: 'UCI + Seminary', c: [UCI, SEM], from: '2027-04-19', to: '2027-06-13', len: '8 weeks', dates: 'Apr 19 – Jun 13' },
];
const RAM = { id: 'ram', name: 'Ramadan', from: '2027-02-08', to: '2027-03-09', dates: 'Feb 8 – Mar 9' };
const FAIR = { id: 'fair', name: 'Career fair', from: '2027-02-02', to: '2027-02-02', dates: 'Tue, Feb 2' };
const TRIP = { id: 'trip', name: 'Trip', from: '2027-04-03', to: '2027-04-09', dates: 'Apr 3 – 9' };

const css = `
.toast,.toasts{display:none!important}
.grid-pane > :not(.fe):not(.tb){display:none!important} .fe>.fp-brush{display:none!important} .routine-modal .grid-pane > .fe{grid-template-rows:minmax(0,1fr)!important}
.tb{flex:none;margin-bottom:12px;position:relative;font-family:var(--font)}
.tb .bg{background:var(--raised)}
.tb .bk{--a:var(--faint);--b:var(--a);box-sizing:border-box;border:1px solid color-mix(in srgb,var(--a) 38%,var(--line));border-radius:8px;overflow:hidden;color:var(--ink);background:linear-gradient(100deg,color-mix(in srgb,var(--a) 17%,var(--bg)),color-mix(in srgb,var(--b) 17%,var(--bg)))}
.tb .bk.brk{background:repeating-linear-gradient(135deg,transparent 0 6px,rgba(255,255,255,.028) 6px 12px);border:1px dashed var(--line-strong);color:var(--muted)}
.tb .bk.past{opacity:.5} .tb .bk.on{border:1.5px solid #ededed;background:linear-gradient(100deg,color-mix(in srgb,var(--a) 32%,var(--bg)),color-mix(in srgb,var(--b) 32%,var(--bg)));color:#fff}
.tb .bk.brk.on{background:var(--raised);color:#fff}
.tb .bk b{font:600 12.5px/1.2 var(--font);white-space:nowrap;display:block} .tb .bk small{font:400 11px/1.3 var(--font);color:var(--muted);white-space:nowrap;display:block} .tb .bk.on small{color:#c9cfcd}
.tb .line{position:relative;height:56px;margin-top:17px} .tb .line .bk{position:absolute;top:0;bottom:0;padding:6px 0 0 8px}
.tb .tight{padding-left:3px!important} .tb .tight b{font-size:11px;letter-spacing:-.01em} .tb .tight small{font-size:10.5px}
.tb .mo{position:absolute;top:-16px;font:500 10px/1 var(--mono);letter-spacing:.06em;color:var(--faint);text-transform:uppercase}
.tb .line{clip-path:inset(-20px 0 -4px 0)} .tb input[type=checkbox]{accent-color:var(--accent)}
.tb .now{position:absolute;top:-4px;bottom:-3px;width:2px;background:linear-gradient(var(--accent) 0 9px,transparent 9px 37px,var(--accent) 37px);z-index:5} .tb .now span{position:absolute;top:-13px;left:50%;transform:translateX(-50%);font:600 10.5px/1 var(--font);color:var(--accent-ink,var(--accent));background:var(--bg);padding:0 4px;white-space:nowrap}
.tb .cu{position:absolute;bottom:5px;height:15px;border-radius:4px;background:color-mix(in srgb,${CUS} 26%,#151515);border:1px solid color-mix(in srgb,${CUS} 65%,transparent);box-sizing:border-box;color:${CUS};font:500 10.5px/13px var(--font);padding-left:6px;white-space:nowrap;overflow:hidden;z-index:4}
.tb .cu.one{padding:0;border-radius:3px;background:${CUS}} .tb .cu.on{border:1.5px solid #fff;background:${CUS};color:#221a05;box-shadow:0 0 0 2px rgba(255,255,255,.18)}
.tb .arr{position:absolute;right:0;top:0;bottom:0;width:44px;z-index:6;background:linear-gradient(90deg,transparent,var(--bg) 62%);display:flex;align-items:center;justify-content:flex-end;color:var(--muted);font-size:18px} 
.tb .in{display:flex;align-items:center;gap:9px;margin-top:10px;min-height:30px;font:400 13px var(--font);color:var(--muted);white-space:nowrap} .tb .in>b{font-weight:600;font-size:14px;color:var(--ink)} .tb .in .sp{flex:1}
.tb .in .layers{display:flex;gap:11px;align-items:center;font-size:12.5px;color:var(--muted)}
.tb .ch{display:inline-flex;align-items:center;gap:6px;height:25px;padding:0 10px;border:1px solid var(--line-strong);border-radius:13px;font:400 12.5px var(--font);color:var(--muted);white-space:nowrap} .tb .ch b{font-weight:500;color:var(--ink)} .tb .ch i{width:8px;height:8px;border-radius:2px;background:${CUS}} .tb .ch.add{border-style:dashed;color:var(--ink)} .tb .ch.add.on{border:1px solid var(--accent);color:var(--accent-ink,var(--accent))}
.tb .kk{font:500 10px var(--mono);letter-spacing:.07em;text-transform:uppercase;color:var(--faint)}
.ruler{margin-top:9px;border:1px solid var(--line-strong);border-radius:8px;padding:5px 7px 6px;background:var(--card);display:flex;gap:0} .ruler>div{flex:1;border-left:1px solid var(--line);padding:0 2px} .ruler>div:first-child{border-left:0} .ruler u{display:block;text-decoration:none;font:500 10px/1.5 var(--mono);color:var(--faint);padding-left:2px;white-space:nowrap} .ruler span{display:flex} .ruler em{flex:1;height:24px;display:grid;place-items:center;font:400 10.5px var(--mono);color:var(--muted)} .ruler em.p{color:#555} .ruler em.t{color:var(--accent);font-weight:700} .ruler em.s{background:color-mix(in srgb,${CUS} 34%,transparent);color:#fff} .ruler em.o{background:color-mix(in srgb,${CUS} 85%,#000);color:#221a05;border-radius:3px}
.pop{position:absolute;z-index:50;width:296px;background:var(--card);border:1px solid var(--line-strong);border-radius:10px;box-shadow:0 14px 40px rgba(0,0,0,.6);padding:13px;display:flex;flex-direction:column;gap:9px;font:400 12.5px var(--font);color:var(--ink)} .pop h4{margin:0;font:600 13.5px var(--font);display:flex;justify-content:space-between} .pop h4 small{font:400 12px var(--font);color:var(--muted)}
.pop .fi{height:30px;border:1px solid var(--line-strong);border-radius:7px;background:var(--bg);display:flex;align-items:center;padding:0 10px;color:var(--ink)} .pop .fi u{width:1.5px;height:15px;background:var(--accent);margin-left:1px} .pop .ro{display:flex;gap:7px;align-items:center;color:var(--muted)} .pop .ro .fi{flex:1;font-size:12px;padding:0 8px;white-space:nowrap}
.pop .sg{display:flex;border:1px solid var(--line);border-radius:7px;overflow:hidden;font-size:12px} .pop .sg span{flex:1;text-align:center;padding:6px 0;color:var(--muted)} .pop .sg .on{background:var(--raised);color:var(--ink)} .pop .ft{display:flex;justify-content:flex-end;gap:8px}
.cur{position:absolute;width:15px;height:21px;z-index:60}
.plus{position:absolute;top:-6px;bottom:-6px;width:2px;background:${CUS};z-index:7} .plus span{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);background:${CUS};color:#221a05;border-radius:11px;padding:0 9px;font:600 11.5px/22px var(--font);white-space:nowrap}
.tb .notch{position:absolute;top:0;bottom:0;border-radius:4px;background:${CUS};z-index:4} .tb .flag{position:absolute;top:-17px;font:500 10.5px/1.2 var(--font);color:${CUS};background:var(--bg);padding:0 4px;white-space:nowrap;z-index:6;transform:translateX(-50%)}
.tb .bk.cut{--a:${CUS};color:${CUS}}
.cards{display:flex;gap:8px;align-items:stretch} .cards .bk{padding:8px 11px;position:relative;flex:none;height:74px} .cards .bk .ch{height:22px;font-size:11.5px;padding:0 8px;background:rgba(0,0,0,.35)} .cards .bk .cs{display:flex;gap:6px;margin-top:8px} .cards .td{position:absolute;right:10px;top:9px;font:600 10.5px var(--font);color:#0b2e1f;background:var(--accent);border-radius:8px;padding:1px 7px}
.cal{display:grid;grid-template-columns:repeat(7,1fr);font:400 11.5px var(--mono);text-align:center;color:var(--muted);row-gap:2px} .cal span{padding:5px 0} .cal .h{color:var(--faint);font-size:10px} .cal .s{background:color-mix(in srgb,${CUS} 32%,transparent);color:#fff} .cal .o{background:${CUS};color:#221a05;border-radius:4px;font-weight:600}`;

const cursor = (x, y) => `<svg class="cur" style="left:${x}px;top:${y}px" viewBox="0 0 15 21"><path d="M1 1v16l4-4 3 7 3-1.300-3-6.700h6z" fill="#fff" stroke="#000"/></svg>`;
const bk = (b, on, style, more = '', tight) => `<div class="bk${b.c.length ? '' : ' brk'}${b.to < TODAY ? ' past' : ''}${on ? ' on' : ''}${tight ? ' tight' : ''}" style="${b.c[0] ? `--a:${b.c[0]};--b:${b.c[1] ?? b.c[0]};` : ''}${style}"><b>${b.name}</b><small>${b.len}</small>${more}</div>`;
const START = '2026-12-28', END = '2027-05-09', W = 1134;
const px = (d) => (t(d) - t(START)) / DAY * W / days(START, END);
const months = ['2027-01-01', '2027-02-01', '2027-03-01', '2027-04-01', '2027-05-01'].map((d) => `<span class="mo" style="left:${px(d) + 2}px">${new Date(t(d)).toLocaleString('en', { month: 'short', timeZone: 'UTC' })}</span>`).join('');
const next = (d) => new Date(t(d) + DAY).toISOString().slice(0, 10);
const now = `<div class="now" style="left:${px(TODAY) + 3}px"><span>Today</span></div>`;
const seg = (b, on, tight) => { const l = Math.max(0, px(b.from)), r = px(next(b.to)); return bk(b, on, `left:${l}px;width:${r - l - 3}px`, '', tight ?? r - l < 70); };
const cu = (c, on) => { const l = px(c.from), w = px(next(c.to)) - l; const one = c.from === c.to; return `<div class="cu${one ? ' one' : ''}${on ? ' on' : ''}" style="left:${l + (one ? -1 : 0)}px;width:${one ? 11 : w - 1}px">${one ? '' : c.name}</div>`; };
const chip = (c) => `<span class="ch"><i></i><b>${c.name}</b>${c.dates}</span>`;
const add = (on) => `<span class="ch add${on ? ' on' : ''}">+ Custom days</span>`;
const TOOLS = '<span class="tools" style="display:contents"></span>';
const info = (b, sub) => `<div class="in"><b>${b.name}</b>${b.dates} · ${sub}<span class="sp"></span>${TOOLS}</div>`;
const lineA = (sel, cus) => `<div class="line">${months}${BLOCKS.map((b) => seg(b, sel === b.id)).join('')}${cus.map((c) => cu(c, sel === c.id)).join('')}${now}<div class="arr">›</div></div>`;
const us = BLOCKS[2], brk = BLOCKS[4];
const note = (s) => `<span class="sp"></span><span>${s}</span>`;

const popup = (left, top, title, when, body = '') => `<div class="pop" style="left:${left}px;top:${top}px"><h4>${title}<small>${when}</small></h4>${body}<div class="fi">Ramadan<u></u></div><div class="kk">Focus hours start as</div><div class="sg"><span class="on">Copy of this block</span><span>Empty</span></div><div class="ft"><button class="btn small">Cancel</button><button class="btn small primary">Add</button></div></div>`;
const ruler = () => { let h = ''; for (let w = 0; w < 8; w++) { const d0 = t(us.from) + w * 7 * DAY; h += `<div><u>${new Date(d0).toLocaleString('en', { month: 'short', day: 'numeric', timeZone: 'UTC' })}</u><span>${Array.from({ length: 7 }, (_, i) => { const d = new Date(d0 + i * DAY).toISOString().slice(0, 10); return `<em class="${d === FAIR.from ? 'o' : d >= RAM.from && d <= RAM.to ? 's' : d === TODAY ? 't' : d < TODAY ? 'p' : ''}">${+d.slice(8)}</em>`; }).join('')}</span></div>`; } return `<div class="ruler">${h}</div>`; };

// B: custom stretches are blocks of their own, so the block around them is in pieces.
const lineB = (withRam) => {
  const p = (from, to, len, on) => ({ ...us, from, to, len, on });
  const parts = withRam ? [p('2027-01-18', '2027-02-07', '3 weeks', true), { ...RAM, cut: true, c: [CUS], len: '30 days' }, p('2027-03-10', '2027-03-14', '5 days')] : [{ ...us, on: true }];
  return `<div class="line">${months.replace('>Feb<', '><')}${[BLOCKS[0], BLOCKS[1], ...parts, BLOCKS[3], BLOCKS[4], BLOCKS[5]].map((b) => seg(b, b.on)).join('')}<div class="notch" style="left:${px(FAIR.from) - 1}px;width:10px"></div><span class="flag" style="left:${px(FAIR.from) + 26}px">Career fair</span>${now}${withRam ? '' : `<div class="plus" style="left:${px(RAM.from)}px"><span>+ Feb 8</span></div>`}<div class="arr">›</div></div>`;
};
// C: cards, all readable whatever their length.
const cards = (adding) => `<div class="cards">${BLOCKS.slice(0, 6).map((b) => {
  const w = { b0: 92, u: 96, us: 432, s: 116, b: 148, us2: 206 }[b.id], on = b.id === 'us';
  return `<div class="bk${b.c.length ? '' : ' brk'}${b.to < TODAY ? ' past' : ''}${on ? ' on' : ''}" style="${b.c[0] ? `--a:${b.c[0]};--b:${b.c[1] ?? b.c[0]};` : ''}width:${w}px"><b>${b.name}</b><small>${on ? `${b.dates} · week 2 of 8` : b.id === 'us2' ? `${b.dates}` : b.dates.replace('Dec 14 – ', 'to ')}</small>${on ? `<span class="td">Today</span><div class="cs">${chip(FAIR)}${adding ? '' : chip(RAM)}${add(adding).replace('+ Custom days', adding ? '+ Custom days' : '+')}</div>` : b.id === 'b' ? `<div class="cs"><span class="ch"><i></i>1 custom</span></div>` : `<small style="margin-top:8px">${b.len}</small>`}</div>`;
}).join('')}</div>`;
const calendar = `<div class="cal">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((x) => `<span class="h">${x}</span>`).join('')}${Array.from({ length: 28 }, (_, i) => `<span class="${i + 1 === 2 ? 'o' : i + 1 >= 8 ? 's' : ''}">${i + 1}</span>`).join('')}</div>`;

const own = 'Focus hours you paint here stay in this block.';
const SHOTS = {
  A1: { bar: lineA('us', [FAIR, RAM, TRIP]) + info(us, 'week 2 of 8') + `<div class="in" style="margin-top:4px"><span class="kk">Custom days</span>${chip(FAIR)}${chip(RAM)}${add()}${note(own)}</div>` },
  A2: { bar: lineA('us', [FAIR, TRIP]) + info(us, 'week 2 of 8') + `<div class="in" style="margin-top:4px"><span class="kk">Custom days</span>${chip(FAIR)}${add(true)}${note('Click one day, or drag across several.')}</div>${ruler()}` + popup(836, 206, 'Custom days', 'Feb 8 – Mar 9') + cursor(1027, 178) },
  A3: { hours: 'break', now: '2027-03-31', bar: lineA('b', [FAIR, RAM, TRIP]) + info(brk, '4 weeks, no classes') + `<div class="in" style="margin-top:4px"><span class="kk">Custom days</span>${chip(TRIP)}${add()}${note('Started as a copy of your last break. Changes here stay here.')}</div>` },
  A4: { sel: 'fair', bar: lineA('fair', [FAIR, RAM, TRIP]) + `<div class="in"><b>Career fair</b>Tue, Feb 2 · one day in UCI + Seminary<span class="sp"></span><button class="btn small">Change dates</button><button class="btn small">Remove</button></div><div class="in" style="margin-top:4px">Only this day has these focus hours. The block carries on after it.</div>` },
  B1: { bar: lineB(true) + info({ ...us, dates: 'Jan 18 – Feb 7' }, 'then Ramadan') + `<div class="in" style="margin-top:4px">${own}</div>` },
  B2: { bar: lineB(false) + info(us, 'week 2 of 8') + `<div class="in" style="margin-top:4px">Point at the line and click where the custom days start.</div>` + popup(px(RAM.from) - 20, 84, 'Custom days', '', '<div class="ro"><div class="fi">Mon, Feb 8</div>to<div class="fi">Tue, Mar 9</div></div>') + cursor(px(RAM.from) + 26, 44) },
  C1: { bar: cards(false) + `<div class="in"><span>${own}</span><span class="sp"></span>${TOOLS}</div>` },
  C2: { bar: cards(true) + `<div class="in"><span>${own}</span><span class="sp"></span>${TOOLS}</div>` + popup(318, 80, 'Custom days', 'Feb 8 – …', calendar) + cursor(577, 232) },
};

(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1240, height: 860 }, deviceScaleFactor: 2, colorScheme: 'dark' })).newPage();
  p.setDefaultTimeout(8000);
  await p.goto(`${BASE}?now=${TODAY}T10:00`); await p.getByText('Skip setup').click(); await p.waitForTimeout(300);
  const seed = () => p.evaluate(async () => {
    const { store } = await import('/src/data/app.ts'); const { syncCourseMeetings } = await import('/src/data/terms.ts');
    for (const s of store.all('spaces')) store.remove('spaces', s.id);
    [['uci', 'UCI', '#2f6fd6'], ['sem', 'Seminary', '#13897c'], ['me', 'Personal', '#9a6c00']].forEach(([id, name, color], order) => store.write('spaces', id, { name, color, order }));
    const term = (id, spaceId, name, start, end) => store.write('terms', id, { spaceId, name, start, end });
    term('w', 'uci', 'Winter', '2027-01-04', '2027-03-14'); term('s1', 'sem', 'Term 2', '2027-01-18', '2027-03-21');
    const cls = (id, spaceId, name, d, from, to, tm) => { store.write('courses', id, { spaceId, name, alias: id, termIds: [tm] }); store.write('events', `e-${id}`, { spaceId, courseId: id, kind: 'class', title: name, start: `2027-01-01T${from}`, end: `2027-01-01T${to}`, rrule: `FREQ=WEEKLY;BYDAY=${d}` }); syncCourseMeetings(id); };
    cls('ics', 'uci', 'ICS 32', 'MO,WE,FR', '10:00', '11:00', 'w'); cls('wr', 'uci', 'Writing 50', 'TU,TH', '11:00', '12:20', 'w'); cls('sm', 'uci', 'Honors seminar', 'WE', '15:00', '16:20', 'w');
    cls('gr', 'sem', 'Grammar 2', 'MO,WE', '13:00', '14:30', 's1'); cls('hi', 'sem', 'History', 'TU,TH', '13:30', '15:00', 's1');
    const ev = (id, title, d, from, to) => store.write('events', id, { spaceId: 'me', kind: 'recurring', title, start: `2026-11-02T${from}`, end: `2026-11-02T${to}`, rrule: `FREQ=WEEKLY;BYDAY=${d}` });
    ev('jum', 'Jumuah', 'FR', '13:00', '14:00'); ev('cl', 'Climbing club', 'SA', '10:00', '11:30');
    store.write('tasks', 'run', { createdAt: '2026-12-01T00:00', order: 0, title: 'Run', spaceId: 'me', status: 'open', doDate: '2026-12-01', recurrence: 'FREQ=WEEKLY;BYDAY=TU,TH,SU', usualAt: '08:00', estimate: 60 });
  });
  await seed();
  const img = {};
  for (const [k, s] of Object.entries(SHOTS)) {
    if (process.env.ONLY && !process.env.ONLY.split(',').includes(k)) { img[k] = require('fs').readFileSync(`${process.env.RAW}/${k}.png`).toString('base64'); continue; }
    await p.evaluate(async (s) => {
      const { store } = await import('/src/data/app.ts');
      const r = (start, end, spaceId, note) => ({ start, end, spaceId, note });
      const am = [r('08:00', '10:00', 'uci', 'Review reading'), r('16:30', '18:00', 'sem', 'Memorize')], tt = [r('09:00', '11:00', 'uci', 'Review reading'), r('16:00', '18:00', 'sem', 'Memorize')];
      const br = [r('09:00', '12:00', 'me', 'Projects')];
      store.write('focus', 'singleton', { ranges: s.hours ? { 0: [], 1: br, 2: br, 3: br, 4: br, 5: [], 6: [] } : { 0: [], 1: am, 2: tt, 3: am, 4: tt, 5: [r('08:00', '10:00', 'uci', 'Review reading')], 6: [] } });
      store.write('overrides', 'fair', { label: 'Career fair', from: '2027-02-02', to: '2027-02-02', ranges: { 0: [], 1: [], 2: [r('08:00', '11:00', 'uci', 'Finish resume')], 3: [], 4: [], 5: [], 6: [] } });
    }, s);
    await p.waitForTimeout(300);
    await p.goto(`${BASE}?now=${s.now ?? TODAY}T10:00`); await p.locator('.topbar .routine-btn').click(); await p.locator('.fp-body').waitFor(); await p.waitForTimeout(250);
    if (s.sel) { await p.locator('.week-tools .seg-b', { hasText: 'Career fair' }).click(); await p.waitForTimeout(250); }
    await p.addStyleTag({ content: css });
    await p.evaluate((h) => {
      const pane = document.querySelector('.grid-pane'), d = document.createElement('div'); d.className = 'tb'; d.innerHTML = h;
      const slot = d.querySelector('.tools'); if (slot) for (const x of pane.querySelectorAll('.week-tools .layers ~ *, .week-tools .layers')) slot.append(x.cloneNode(true));
      pane.prepend(d);
    }, s.bar);
    await p.waitForTimeout(150);
    await p.evaluate(() => { const c = document.querySelector('.fp-col .c[data-s="16"]') ?? document.querySelector('.fp-col .c'), f = document.querySelector('.fp'); f.scrollTop += c.getBoundingClientRect().top - f.getBoundingClientRect().top - 62; });
    await p.waitForTimeout(100);
    const m = await p.locator('.routine-modal').boundingBox();
    img[k] = (await p.screenshot({ clip: { x: m.x, y: m.y, width: m.width, height: 590 } })).toString('base64');
    if (process.env.RAW) require('fs').writeFileSync(`${process.env.RAW}/${k}.png`, Buffer.from(img[k], 'base64'));
  }
  {
    const fig = (k, cap) => `<figure><figcaption>${cap}</figcaption><img src="data:image/png;base64,${img[k]}"></figure>`;
    const row = (k, title, text, figs) => `<section><h2><b>${k}</b>${title}</h2><p>${text}</p><div class="row">${figs}</div></section>`;
    await p.setViewportSize({ width: 1880, height: 1000 });
    await p.setContent(`<style>body{margin:0;background:#070707;color:#ededed;font-family:Inter,system-ui,sans-serif;padding:36px;width:1808px}section{margin-bottom:46px}h2{font-size:23px;margin:0 0 8px;display:flex;gap:11px;align-items:center}h2 b{background:#3ecf8e;color:#0b2e1f;border-radius:6px;min-width:32px;height:30px;display:grid;place-items:center;font-size:18px}h2 i{font:600 13px Inter,sans-serif;color:#3ecf8e;border:1px solid #3ecf8e;border-radius:12px;padding:3px 10px}
      p{margin:0 0 16px;color:#b0b0b0;font-size:16px;line-height:1.5;max-width:1500px}.row{display:grid;grid-template-columns:1fr 1fr;gap:22px 28px}figure{margin:0}figcaption{font-size:15px;color:#ededed;margin-bottom:8px;font-weight:500}img{display:block;width:100%;border-radius:10px;border:1px solid #2e2e2e;box-sizing:border-box}</style>
      ${row('A', 'Timeline, with custom days inside the blocks <i>Recommended</i>', "Blocks are as wide as they are long, so you see how far off the next break is. Custom days are yellow bars inside a block, and the block stays in one piece around them.", fig('A1', "Today's block, UCI + Seminary") + fig('A2', 'Adding: the block opens into its days. Click one, or drag across several') + fig('A3', 'The break, clicked') + fig('A4', 'A one-off day, clicked'))}
      ${row('B', 'One line, cut by custom days', "Everything is one level: a custom stretch becomes a block of its own. Simple to read, but UCI + Seminary ends up in pieces, and short pieces have no room for their names.", fig('B1', "Today's block, with Ramadan as its own block") + fig('B2', 'Adding: point at the line, click where it starts, set the end'))}
      ${row('C', 'Cards', "Every block shows its name and dates in full, even a one-week one, and lists its custom days by name. You don't see how long blocks are next to each other, and it fits fewer of them.", fig('C1', "Today's card, with its custom days") + fig('C2', "Adding: the card's + opens a small month to click or drag in"))}`);
    await p.waitForTimeout(300);
    await p.screenshot({ path: `${OUT}/options.png`, fullPage: true });
  }
  await b.close();
})();
