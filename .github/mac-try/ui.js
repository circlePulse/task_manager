// osascript -l JavaScript ui.js <role> <text>: the middle of the first matching element of Planner Native, as x,y. "tree" lists all.
function run(a) {
  const p = Application("System Events").processes.byName("Planner Native"), out = []; let hit = "";
  function walk(e, d) {
    if (d > 30 || out.length > 1500 || hit) return;
    let r = "", n = "", v = "", q, s;
    try { r = e.role() } catch (_) {} try { n = (e.name() || "") + " " + (e.description() || "") } catch (_) {} try { v = String(e.value() || "") } catch (_) {}
    try { q = e.position(); s = e.size() } catch (_) {}
    const t = [r, n, v].join(" | ");
    out.push("  ".repeat(d) + t + (q ? ` @${q} ${s}` : ""));
    if (a[0] !== "tree" && q && r === a[0] && (n + v).includes(a[1] || "")) { hit = `${Math.round(q[0] + s[0] / 2)},${Math.round(q[1] + s[1] / 2)}`; return; }
    let k = []; try { k = e.uiElements() } catch (_) {}
    for (const c of k) walk(c, d + 1);
  }
  if (a[0] === "bar") { const m = p.menuBars(); return m.map((b) => b.menuBarItems().map((i) => { let d = ""; try { d = i.description() + "/" + i.name() } catch (_) {} return d; }).join(";")).join(" || "); }
  for (const w of p.windows()) walk(w, 0);
  return a[0] === "tree" ? out.join("\n") : hit;
}
