// Mock-up only: look A (colored hours, draw.cjs) with three ways to keep the note clear of events:
// D the corner or nothing, E in the day's header, F in the middle of a big gap. Run as draw.cjs.
const { chromium, openApp } = require('../calendar-menus/base.cjs');
const OUT = process.env.OUT ?? __dirname;
const NOTES = { 0: ['Review reading', '#7fb0ff', '8–12'], 2: ['Memorize', '#5ed6c4', '7–9'] };
const css = `
.focus-band.fx{background:color-mix(in srgb,var(--c) 10%,transparent);border-color:color-mix(in srgb,var(--c) 45%,transparent)}
.focus-band .fx-n{position:absolute;left:7px;right:auto;bottom:auto;white-space:nowrap;font:500 11.5px/14px var(--font);letter-spacing:0;text-transform:none;color:var(--c)}
.focus-band .fx-n.mid{left:0;right:0;text-align:center}
.fx-h{display:flex;gap:6px;align-items:baseline;font:500 11.5px/17px var(--font);color:var(--c);white-space:nowrap;letter-spacing:0;text-transform:none;text-align:left}
.fx-h b{font:500 10.5px/17px var(--mono);opacity:.8;min-width:30px}
.fx-hs{padding:3px 0 4px 1px}
.fx-tip{position:absolute;z-index:30;padding:6px 10px;border-radius:7px;background:#2b2b2b;border:1px solid #444;font:500 12px/1.3 var(--font);color:#ededed;box-shadow:0 6px 18px rgba(0,0,0,.5);white-space:nowrap}
.fx-tip small{color:#a1a1a1;font:400 11px var(--mono);margin-left:6px}
.fx-tip svg{position:absolute;left:-13px;top:14px;width:14px}
.toast,.toasts{display:none!important}`;

async function look(p, kind) {
  await p.evaluate(({ kind, NOTES }) => {
    for (const x of document.querySelectorAll('.fx-n,.fx-hs,.fx-tip')) x.remove();
    if (kind === 'e') document.querySelectorAll('.week-head .dn').forEach((dn, i) => {
      if (i > 4) return;
      const d = document.createElement('div'); d.className = 'fx-hs';
      d.innerHTML = [0, 2].filter((n) => n === 0 || i < 4).map((n) => `<div class="fx-h" style="--c:${NOTES[n][1]}"><b>${NOTES[n][2]}</b>${NOTES[n][0]}</div>`).join('');
      dn.after(d);
    });
    document.querySelectorAll('.col').forEach((col, ci) => {
      const items = [...col.querySelectorAll('.item,.nowline')].map((i) => i.getBoundingClientRect());
      [...col.querySelectorAll('.focus-band')].forEach((band, n) => {
        const [note, c] = NOTES[n] ?? []; if (!note) return;
        for (const s of band.querySelectorAll('span')) s.remove();
        band.classList.add('fx'); band.style.setProperty('--c', c);
        if (kind === 'e') return;
        const r = band.getBoundingClientRect(), el = document.createElement('span'); el.className = 'fx-n'; el.textContent = note; el.style.top = '5px'; band.append(el);
        if (kind === 'd') {
          const t = el.getBoundingClientRect();
          if (items.some((i) => i.top < t.bottom && i.bottom > t.top && i.left < t.right && i.right > t.left)) {
            el.remove();
            if (ci === 1 && n === 0) { const tip = document.createElement('div'); tip.className = 'fx-tip'; tip.innerHTML = `Review reading<small>UCI · 8–12</small><svg viewBox="0 0 15 21"><path d="M1 1v16l4-4 3 7 3-1.300-3-6.700h6z" fill="#fff" stroke="#000"/></svg>`; tip.style.left = '34px'; tip.style.top = `${band.offsetTop + band.offsetHeight * 0.75 - 12}px`; col.append(tip); }
          }
        }
        if (kind === 'f') { // the biggest gap, if it's an hour or more
          const hour = r.height / (n === 0 ? 4 : 2); let y = r.top, best = [0, 0];
          for (const i of [...items.filter((i) => i.bottom > r.top && i.top < r.bottom).sort((a, b) => a.top - b.top), { top: r.bottom, bottom: r.bottom }]) { if (i.top - y > best[1] - best[0]) best = [y, i.top]; y = Math.max(y, i.bottom); }
          if (best[1] - best[0] < hour * 0.98) el.remove(); else { el.classList.add('mid'); el.style.top = `${(best[0] + best[1]) / 2 - r.top - 7}px`; }
        }
      });
    });
  }, { kind, NOTES });
  await p.waitForTimeout(250);
  const clip = await p.evaluate(() => {
    const g = [...document.querySelectorAll('.col')].map((c) => c.getBoundingClientRect()), h = document.querySelector('.week-head').getBoundingClientRect();
    return { x: g[0].left - 62, y: h.top, width: g[2].right + 5 - g[0].left + 62, height: 745 };
  });
  return (await p.screenshot({ clip })).toString('base64');
}

(async () => {
  const b = await chromium.launch();
  const p = await openApp(b, 'Week', { width: 1720, height: 1040 });
  await p.addStyleTag({ content: css });
  await p.evaluate(async () => {
    const { store } = await import('/src/data/app.ts');
    for (const k of ['email', 'slides', 'books']) store.remove('tasks', k);
    const r = (start, end) => ({ start, end }), wd = [r('08:00', '12:00'), r('13:00', '16:00'), r('19:00', '21:00')];
    store.write('focus', 'singleton', { ranges: { 0: [], 1: wd, 2: wd, 3: wd, 4: wd, 5: [r('08:00', '12:00')], 6: [] } });
    // Tuesday morning is full from its first minute.
    const base = { createdAt: '2027-01-01T00:00:00Z' };
    store.write('tasks', 'notes', { ...base, title: 'Lecture notes', status: 'open', spaceId: 'uci', courseId: 'ics33', order: 99, doDate: '2027-01-12' });
    store.write('blocks', 'b-notes', { ...base, taskId: 'notes', start: '2027-01-12T08:00', end: '2027-01-12T09:15' });
  });
  await p.waitForTimeout(400);
  const D = await look(p, 'd'), F = await look(p, 'f'), E = await look(p, 'e');
  const opt = (k, t, s, d) => `<section><h2><b>${k}</b>${t}</h2><p>${s}</p><img src="data:image/png;base64,${d}"></section>`;
  await p.setViewportSize({ width: 1800, height: 900 });
  await p.setContent(`<style>body{margin:0;background:#080808;color:#ededed;font-family:Inter,system-ui,sans-serif;padding:36px;width:1728px}
    .row{display:flex;justify-content:space-between}section{width:556px}h1{font-size:24px;margin:0 0 20px}h2{font-size:20px;margin:0 0 6px;display:flex;gap:10px;align-items:center}h2 b{background:#3ecf8e;color:#0b2e1f;border-radius:6px;min-width:30px;height:28px;display:grid;place-items:center;font-size:17px}
    p{margin:0 0 14px;color:#a1a1a1;font-size:14.5px;line-height:1.45;height:63px}img{display:block;width:556px;border-radius:10px;border:1px solid #2e2e2e;box-sizing:border-box}</style>
    <h1>Colored hours: where the note goes when there are events</h1><div class="row">
    ${opt('D', 'Top corner or nothing', "The note is only ever in the hours' top corner. If an event is there, the note hides and the color stays. Hovering over the hours shows it, as on Tuesday.", D)}
    ${opt('E', "In the day's header", 'The hours only carry the color. The notes are listed under the date with their times, so events never touch them. It adds up to two lines to the header.', E)}
    ${opt('F', 'Middle of a big gap', 'The note sits in the middle of the longest free stretch, if that is an hour or more. Otherwise it hides, and hovering shows it.', F)}</div>`);
  await p.waitForTimeout(200);
  await p.screenshot({ path: `${OUT}/labels.png`, fullPage: true });
  await b.close();
})();
