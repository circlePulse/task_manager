// Settings → Classes: a timeline of every space's terms, then a tab per space with its terms as
// cards, then the chosen term's classes. Planning the next term suggests its name and dates and
// carries classes over (copied, or continued as year-long).
import { aliasFor, classNameFor } from '../lib/alias';
import { useEffect, useRef, useState } from 'react';
import { newId, now, store, useAllSpaces, useCourses, useStore } from '../data/app';
import { addMeeting, createTerm, deleteTerm, editTerm, syncCourseMeetings, type CarryMode } from '../data/terms';
import type { Course, Space, Term } from '../data/types';
import { WEEKDAY_SHORT, addDays, daysBetween, fmtMonthDay, fmtTime, ymd } from '../lib/dates';
import { groupByTitle, parseIcs, type IcsEvent } from '../lib/ics';
import { ruleWeekdays } from '../lib/recur';
import { SYSTEM_LABEL, SYSTEM_SINGULAR, defaultTerm, suggestNext, termState, weekOf } from '../lib/terms';
import { sc, shortSpace } from './common';
import { askConfirm } from './dialog';
import { Pencil, Plus, Trash2, X, ic } from './icons';
import { EventRow } from './Settings';
import { setUI, toast } from './state';
import { DateField } from './Pickers';

const fmtSpan = (a: string, b: string) => `${fmtMonthDay(a)} – ${fmtMonthDay(b)}${a.slice(0, 4) !== b.slice(0, 4) || a.slice(0, 4) !== ymd(now()).slice(0, 4) ? `, ${b.slice(0, 4)}` : ''}`;

function stateLabel(t: Term, today: string) {
  const s = termState(t, today);
  if (s === 'past') return 'ended';
  if (s === 'now') { const w = weekOf(t, today)!; return `now · week ${w.n} of ${w.of}`; }
  const d = daysBetween(today, t.start);
  return d <= 13 ? `starts in ${d} day${d === 1 ? '' : 's'}` : `in ${Math.round(d / 7)} weeks`;
}

// ---------- timeline ----------

function Timeline({ spaces, terms, courses, spaceId, termId, today, onPick, onPlan }: {
  spaces: Space[]; terms: Term[]; courses: Course[]; spaceId?: string; termId?: string; today: string;
  onPick: (spaceId: string, termId?: string) => void; onPlan: (spaceId: string) => void;
}) {
  // Twelve months: four back, eight ahead.
  const d = new Date(+today.slice(0, 4), +today.slice(5, 7) - 1 - 4, 1);
  const from = ymd(d);
  const to = ymd(new Date(d.getFullYear(), d.getMonth() + 12, 0));
  const total = daysBetween(from, to) + 1;
  const pct = (x: string) => Math.max(0, Math.min(100, (daysBetween(from, x) / total) * 100));
  const months = Array.from({ length: 12 }, (_, i) => new Date(d.getFullYear(), d.getMonth() + i, 1));
  return (
    <div className="cz-tl" aria-label="Terms over the year" style={{ '--rows': spaces.length } as React.CSSProperties}>
      <div className="cz-axis">
        {months.map((m, i) => <span key={i} style={{ left: `${(i * 100) / 12}%` }}>{m.toLocaleString('en', { month: 'short' })}</span>)}
        <i className="cz-today" style={{ left: `${pct(today)}%` }} title="Today" />
      </div>
      {spaces.map((s) => {
        const mine = terms.filter((t) => t.spaceId === s.id && t.end >= from && t.start <= to);
        const next = s.termSystem ? suggestNext(terms.filter((t) => t.spaceId === s.id), s.termSystem, today, s.termWeeks) : undefined;
        const labels = courses.filter((c) => c.spaceId === s.id && !c.archived);
        return (
          <div key={s.id} className={`cz-row${s.id === spaceId ? ' on' : ''}`}>
            <button className="cz-name" style={sc(s.color)} onClick={() => onPick(s.id)}><i className="dot" /><span dir="auto">{shortSpace(s)}</span></button>
            <div className="cz-track">
              {!s.termSystem && <span className="cz-none">No terms · {labels.length ? labels.map((c) => c.name).join(', ') : 'no classes'}</span>}
              {mine.map((t) => {
                const n = courses.filter((c) => c.termIds?.includes(t.id)).length;
                const st = termState(t, today);
                return (
                  <button key={t.id} className={`cz-bar ${st}${t.id === termId ? ' sel' : ''}`} style={{ ...sc(s.color), left: `${pct(t.start)}%`, width: `${Math.max(2, pct(addDays(t.end, 1)) - pct(t.start))}%` }}
                    title={`${t.name}: ${fmtSpan(t.start, t.end)} · ${n} class${n === 1 ? '' : 'es'}`} onClick={() => onPick(s.id, t.id)}>
                    {t.name}{n ? ` · ${n}` : ''}
                  </button>
                );
              })}
              {next && next.start <= to && (
                <button className="cz-bar ghost" style={{ left: `${pct(next.start)}%`, width: `${Math.max(6, pct(addDays(next.end, 1)) - pct(next.start))}%` }}
                  title={`Plan ${next.name}: suggested ${fmtSpan(next.start, next.end)}`} onClick={() => onPlan(s.id)}>+ {next.name}</button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ---------- class cards ----------

function meetingSummary(courseId: string, events: ReturnType<typeof store.all<'events'>>) {
  return events.filter((e) => e.courseId === courseId).map((m) => ({
    id: m.id,
    days: ruleWeekdays(m.rrule).sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => WEEKDAY_SHORT[d].slice(0, 2).toUpperCase()).join(' '),
    time: `${fmtTime(m.start.slice(11, 16), false)}–${fmtTime(m.end.slice(11, 16), false)}`,
    location: m.location,
  }));
}

function ClassCard({ c, space, spaceTerms, open, onToggle, focusEvent, skipDate }: {
  c: Course; space: Space; spaceTerms: Term[]; open: boolean; onToggle: () => void; focusEvent?: string; skipDate?: string;
}) {
  const events = useStore((s) => s.all('events'));
  const meetings = events.filter((e) => e.courseId === c.id);
  const mine = spaceTerms.filter((t) => c.termIds?.includes(t.id));
  const summary = meetingSummary(c.id, events);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (open && focusEvent) ref.current?.scrollIntoView({ block: 'nearest' }); }, [open, focusEvent]);
  const setTerms = (ids: string[]) => { store.write('courses', c.id, { termIds: ids.length ? ids : undefined }); syncCourseMeetings(c.id); };
  const rename = (name: string) => { store.write('courses', c.id, { name }); meetings.forEach((m) => store.write('events', m.id, { title: name })); };
  return (
    <div ref={ref} className={`cz-class${open ? ' open' : ''}`} style={sc(space.color)}>
      <div className="cz-class-h">
        <i className="dot" />
        <b dir="auto">{c.name}</b>
        <span className="cz-alias">{c.alias}</span>
        {mine.length > 1 && <span className="cz-yl" title={`Meets in ${mine.map((t) => t.name).join(' and ')}`}>Year-long</span>}
        <span className="grow" />
        <button className="iconbtn" aria-expanded={open} aria-label={open ? `Done editing ${c.name}` : `Edit ${c.name}`} title={open ? 'Done' : 'Edit'} onClick={onToggle}>
          {open ? <X {...ic} size={15} /> : <Pencil {...ic} size={14} />}
        </button>
      </div>
      {!open && (
        <div className="cz-meets">
          {summary.length ? summary.map((m) => <span key={m.id}>{m.days} <b>{m.time}</b>{m.location ? ` · ${m.location}` : ''}</span>)
            : <span className="none">No meeting times: a label for tasks</span>}
        </div>
      )}
      {open && (
        <div className="cz-edit">
          <div className="row">
            <label className="field grow"><span>Name</span><input className="input" value={c.name} dir="auto" onChange={(e) => rename(e.target.value)} /></label>
            <label className="field" style={{ width: 130 }}><span>Quick-add alias</span>
              <input className="input mono" value={c.alias} onChange={(e) => store.write('courses', c.id, { alias: e.target.value.replace(/\s+/g, '').toLowerCase() })} /></label>
          </div>
          {space.termSystem && spaceTerms.length > 0 && (
            <div className="field"><span>Terms (tick more than one for a year-long class)</span>
              <div className="row">
                {spaceTerms.map((t) => (
                  <button key={t.id} type="button" className="chip" aria-pressed={!!c.termIds?.includes(t.id)}
                    onClick={() => setTerms(c.termIds?.includes(t.id) ? c.termIds.filter((x) => x !== t.id) : [...(c.termIds ?? []), t.id])}>{t.name}</button>
                ))}
              </div>
            </div>
          )}
          <div className="field"><span>Meeting times{mine.length ? `: they run ${fmtSpan(mine[0].start, mine[mine.length - 1].end)}` : ''}</span>
            {meetings.map((m) => <EventRow key={m.id} ev={m} showTitle={false} termBound={mine.length > 0} highlight={m.id === focusEvent} skipDate={m.id === focusEvent ? skipDate : undefined} />)}
          </div>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <button className="btn small" onClick={() => addMeeting(c)}><Plus {...ic} size={14} /> Meeting time</button>
            <button className="btn small danger" onClick={async () => {
              const linked = store.all('tasks').filter((t) => t.courseId === c.id);
              if (!await askConfirm({ title: `Delete ${c.name}?`, body: `Its meeting times are deleted too.${linked.length ? ` Its ${linked.length} task${linked.length > 1 ? 's' : ''} will stay, without a class.` : ''}`, ok: 'Delete', danger: true })) return;
              store.remove('courses', c.id);
              meetings.forEach((m) => store.remove('events', m.id));
              linked.forEach((t) => store.write('tasks', t.id, { courseId: undefined }));
            }}><Trash2 {...ic} size={13} /> Delete class</button>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------- terms ----------

/** Weeks off inside a term (a fall break, Eid): its classes don't meet, and My week counts it as not running. */
function TermBreaks({ term }: { term: Term }) {
  const breaks = term.breaks ?? [];
  const save = (list: { from: string; to: string }[]) => editTerm(term.id, { breaks: list.length ? list : undefined });
  const set = (i: number, b: { from: string; to: string }) => {
    if (b.from < term.start || b.to > term.end) { toast(`A break is inside the term, ${fmtSpan(term.start, term.end)}.`); return; }
    save(breaks.map((x, j) => (j === i ? b : x)));
  };
  const add = () => {
    // After the last one, or halfway through; a week to begin with.
    const last = [...breaks].sort((a, b) => a.to.localeCompare(b.to)).pop();
    const from = addDays(last ? last.to : term.start, last ? 14 : Math.floor(daysBetween(term.start, term.end) / 2));
    const a = from > term.end ? term.end : from, z = addDays(a, 6);
    save([...breaks, { from: a, to: z > term.end ? term.end : z }]);
  };
  return (
    <div className="field cz-breaks"><span>Breaks inside it (optional)</span>
      {breaks.map((b, i) => (
        <span key={i} className="row">
          <DateField value={b.from} min={term.start} ariaLabel="Break starts" onChange={(d) => set(i, { from: d, to: d > b.to ? d : b.to })} />
          <span className="muted">to</span>
          <DateField value={b.to} min={b.from} ariaLabel="Break ends" onChange={(d) => set(i, { from: b.from, to: d < b.from ? b.from : d })} />
          <button type="button" className="iconbtn" aria-label="Remove this break" title="Remove" onClick={() => save(breaks.filter((_, j) => j !== i))}><X {...ic} size={13} /></button>
        </span>
      ))}
      <button type="button" className="btn small" onClick={add}><Plus {...ic} size={13} /> Break</button>
    </div>
  );
}

function TermHeader({ term, today }: { term: Term; today: string }) {
  const [editing, setEditing] = useState(false);
  const w = weekOf(term, today);
  if (editing) {
    return (
      <div className="cz-term-edit">
        <label className="field grow"><span>Name</span><input className="input" value={term.name} dir="auto" onChange={(e) => editTerm(term.id, { name: e.target.value })} /></label>
        <div className="field"><span>Starts</span><DateField value={term.start} ariaLabel="Term starts"
          onChange={(d) => { if (d <= term.end) editTerm(term.id, { start: d, ...(term.finals && term.finals < d ? { finals: undefined } : {}) }); }} /></div>
        <div className="field"><span>Ends</span><DateField value={term.end} min={term.start} ariaLabel="Term ends"
          onChange={(d) => { if (d >= term.start) editTerm(term.id, { end: d, ...(term.finals && term.finals > d ? { finals: undefined } : {}) }); }} /></div>
        <div className="field"><span>Finals start (optional)</span><span className="cz-finals"><DateField value={term.finals ?? ''} min={term.start} ariaLabel="Finals start"
          onChange={(d) => { if (d >= term.start && d <= term.end) store.write('terms', term.id, { finals: d }); else toast(`Finals start inside the term, by ${fmtMonthDay(term.end)}.`); }} />
          {term.finals && <button type="button" className="iconbtn" aria-label="Clear the finals date" title="Clear" onClick={() => store.write('terms', term.id, { finals: undefined })}><X {...ic} size={13} /></button>}</span></div>
        <TermBreaks term={term} />
        <button className="btn small primary" onClick={() => setEditing(false)}>Done</button>
        <button className="btn small danger" onClick={async () => {
          if (await askConfirm({ title: `Delete ${term.name}?`, body: 'Its classes stay; one that was only in this term is left without a term, with its meeting times as they are.', ok: 'Delete term', danger: true })) deleteTerm(term.id);
        }}><Trash2 {...ic} size={13} /> Delete term</button>
      </div>
    );
  }
  return (
    <div className="cz-term-h">
      <b dir="auto">{term.name}</b>
      <span className="mono muted">{fmtSpan(term.start, term.end)}{w ? ` · week ${w.n} of ${w.of}` : ''}{term.finals ? ` · finals from ${fmtMonthDay(term.finals)}` : ''}</span>
      <button className="iconbtn" aria-label={`Edit ${term.name}`} title="Rename, change dates or delete" onClick={() => setEditing(true)}><Pencil {...ic} size={13} /></button>
    </div>
  );
}

function PlanForm({ space, spaceTerms, courses, onDone }: { space: Space; spaceTerms: Term[]; courses: Course[]; onDone: (termId?: string) => void }) {
  const today = ymd(now());
  const sug = suggestNext(spaceTerms, space.termSystem!, today, space.termWeeks);
  const last = spaceTerms[spaceTerms.length - 1];
  const fromLast = last ? courses.filter((c) => c.termIds?.includes(last.id)) : [];
  const [name, setName] = useState(sug.name);
  const [start, setStart] = useState(sug.start);
  const [end, setEnd] = useState(sug.end);
  const [carry, setCarry] = useState<Record<string, CarryMode | null>>(() => Object.fromEntries(fromLast.map((c) => [c.id, 'copy' as CarryMode])));
  const ok = name.trim() && start && end && end > start;
  return (
    <form className="cz-plan" onSubmit={(e) => {
      e.preventDefault();
      if (!ok) return;
      const id = createTerm(space.id, name.trim(), start, end, Object.entries(carry).filter(([, m]) => m).map(([courseId, m]) => ({ courseId, mode: m! })));
      toast(`Planned ${name.trim()}`);
      onDone(id);
    }}>
      <b>Plan the next {SYSTEM_SINGULAR[space.termSystem!]}</b>
      <p className="muted">{last ? `Name and dates are a guess from ${last.name}: the same length, and the same break as before it.` : 'Name and dates are a guess.'} Correct them to match the real calendar.</p>
      <div className="row">
        <label className="field grow"><span>Name</span><input className="input" value={name} dir="auto" onChange={(e) => setName(e.target.value)} autoFocus /></label>
        <div className="field"><span>Starts</span><DateField value={start} ariaLabel="Starts" onChange={setStart} /></div>
        <div className="field"><span>Ends</span><DateField value={end} min={start} ariaLabel="Ends" onChange={setEnd} /></div>
      </div>
      {fromLast.length > 0 && (
        <div className="field"><span>Carry over from {last!.name}, with their meeting times</span>
          {fromLast.map((c) => (
            <div key={c.id} className="cz-carry">
              <label className="row"><input type="checkbox" checked={!!carry[c.id]} onChange={(e) => setCarry({ ...carry, [c.id]: e.target.checked ? 'copy' : null })} /> <span dir="auto">{c.name}</span></label>
              {carry[c.id] && (
                <select className="input" value={carry[c.id]!} aria-label={`How ${c.name} carries over`} onChange={(e) => setCarry({ ...carry, [c.id]: e.target.value as CarryMode })}>
                  <option value="copy">As a new class (a copy)</option>
                  <option value="continue">Same class, year-long</option>
                </select>
              )}
            </div>
          ))}
        </div>
      )}
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="btn" onClick={() => onDone()}>Cancel</button>
        <button className="btn primary" disabled={!ok}>Plan {name.trim() || 'term'}</button>
      </div>
    </form>
  );
}

// ---------- import and add ----------

/** Import class meetings from a calendar file into a space (and term). */
function IcsImport({ space, term, onClose }: { space: Space; term?: Term; onClose: () => void }) {
  const courses = useCourses();
  const fileRef = useRef<HTMLInputElement>(null);
  const [groups, setGroups] = useState<{ title: string; meetings: IcsEvent[]; pick: boolean }[] | null>(null);
  useEffect(() => { fileRef.current?.click(); }, []);
  const load = async (f?: File) => {
    if (!f) { onClose(); return; }
    try {
      // Lecture, lab and discussion of one course share an alias: they become one class.
      const byAlias = new Map<string, { title: string; meetings: IcsEvent[] }>();
      for (const g of groupByTitle(parseIcs(await f.text()))) {
        const a = aliasFor(g.title);
        const cur = byAlias.get(a);
        if (cur) cur.meetings.push(...g.meetings); else byAlias.set(a, { title: classNameFor(g.title), meetings: [...g.meetings] });
      }
      const g = [...byAlias.values()];
      if (!g.length) { toast('No timed events found in that file.'); onClose(); return; }
      setGroups(g.map((x) => ({ ...x, pick: x.meetings.some((m) => !!m.rrule) })));
    } catch (e) {
      toast(`Couldn't read that file: ${(e as Error).message}`);
      onClose();
    }
  };
  const describe = (m: IcsEvent) => {
    const days = ruleWeekdays(m.rrule);
    const when = m.rrule ? (days.length ? days.map((d) => WEEKDAY_SHORT[d]).join(' ') : 'repeats') : fmtMonthDay(m.start.slice(0, 10));
    return `${when} ${fmtTime(m.start.slice(11, 16))}–${fmtTime(m.end.slice(11, 16))}${m.location ? ` · ${m.location}` : ''}`;
  };
  const doImport = () => {
    if (!groups) return;
    let n = 0;
    for (const g of groups.filter((x) => x.pick)) {
      const alias = aliasFor(g.title);
      // An existing class in this space and term (same name or alias) gets the meetings added.
      const existing = courses.find((c) => c.spaceId === space.id && (!term || c.termIds?.includes(term.id)) && (c.alias === alias || c.name.toLowerCase() === g.title.toLowerCase()));
      const courseId = existing?.id ?? newId();
      if (!existing) store.write('courses', courseId, { name: g.title, alias, spaceId: space.id, termIds: term ? [term.id] : undefined });
      for (const m of g.meetings) {
        store.write('events', newId(), {
          spaceId: space.id, courseId, kind: 'class', title: existing?.name ?? g.title, location: m.location,
          start: m.start, end: m.end, rrule: m.rrule, exdates: m.exdates.length ? m.exdates : undefined,
        });
        n++;
      }
      syncCourseMeetings(courseId);
    }
    toast(`Imported ${n} meeting time${n === 1 ? '' : 's'}${term ? ` into ${term.name}` : ''}`);
    onClose();
  };
  return (
    <div className="subcard">
      <input ref={fileRef} type="file" accept=".ics,text/calendar" hidden onChange={(e) => { void load(e.target.files?.[0]); e.target.value = ''; }} />
      {!groups ? <span className="muted">Choose a calendar file (.ics)…</span> : (
        <div style={{ display: 'grid', gap: 8 }}>
          <b>Found {groups.length} {groups.length === 1 ? 'class' : 'classes'}{term ? ` for ${term.name}` : ''}</b>
          {groups.map((g, i) => (
            <label key={g.title} className="row" style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>
              <input type="checkbox" checked={g.pick} onChange={(e) => setGroups(groups.map((x, j) => (j === i ? { ...x, pick: e.target.checked } : x)))} style={{ marginTop: 4 }} />
              <span>
                <span dir="auto">{g.title}</span> <span className="mono muted" style={{ fontSize: 11 }}>alias {aliasFor(g.title)}</span><br />
                <span className="muted" style={{ fontSize: 12.5 }}>{g.meetings.map(describe).join(' · ')}</span>
              </span>
            </label>
          ))}
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button className="btn" onClick={onClose}>Cancel</button>
            <button className="btn primary" disabled={!groups.some((g) => g.pick)} onClick={doImport}>Import</button>
          </div>
          <p className="hint" style={{ margin: 0 }}>{term ? `Meetings run for ${term.name}'s dates. ` : ''}A class you already have here (same name or alias) gets the meeting times added.</p>
        </div>
      )}
    </div>
  );
}

function AddClass({ space, term }: { space: Space; term?: Term }) {
  const [name, setName] = useState('');
  const [alias, setAlias] = useState('');
  return (
    <form className="cz-add" onSubmit={(e) => {
      e.preventDefault();
      if (!name.trim()) return;
      store.write('courses', newId(), { name: name.trim(), alias: (alias || aliasFor(name)).replace(/\s+/g, '').toLowerCase(), spaceId: space.id, termIds: term ? [term.id] : undefined });
      setName(''); setAlias('');
    }}>
      <input className="input grow" placeholder="Class name, e.g. Writing 39B" value={name} dir="auto" onChange={(e) => setName(e.target.value)} aria-label="New class name" />
      <input className="input mono" style={{ width: 120 }} placeholder={name ? aliasFor(name) : 'alias'} value={alias} onChange={(e) => setAlias(e.target.value)} aria-label="Quick-add alias" />
      <button className="btn primary" disabled={!name.trim()}>{term ? `Add to ${term.name}` : 'Add class'}</button>
    </form>
  );
}

// ---------- the section ----------

export function ClassesSection({ focusEvent, focusCourse: focusCourseId, skipDate }: { focusEvent?: string; focusCourse?: string; skipDate?: string }) {
  const spaces = useAllSpaces().filter((s) => !s.archived);
  const terms = useStore((s) => s.all('terms'));
  const courses = useCourses();
  const today = ymd(now());
  // Arriving from a class meeting on the calendar: open that class.
  // Or from search: open that class.
  const focusCourse = focusCourseId ? store.get('courses', focusCourseId) : focusEvent ? store.get('courses', store.get('events', focusEvent)?.courseId ?? '') : undefined;
  const [spaceId, setSpaceId] = useState<string | undefined>(focusCourse?.spaceId);
  const [termId, setTermId] = useState<string | undefined>(() => {
    if (!focusCourse?.termIds?.length) return undefined;
    const mine = focusCourse.termIds.map((id) => store.get('terms', id)).filter((t): t is Term => !!t);
    return defaultTerm(mine, today)?.id;
  });
  const [openClass, setOpenClass] = useState<string | undefined>(focusCourse?.id);
  const [planning, setPlanning] = useState(false);
  const [importing, setImporting] = useState(false);
  const [allPast, setAllPast] = useState(false);

  const space = spaces.find((s) => s.id === spaceId) ?? spaces[0];
  if (!space) return <><h2>Classes</h2><p className="empty">Add a space first, in Spaces.</p></>;
  const spaceTerms = terms.filter((t) => t.spaceId === space.id).sort((a, b) => a.start.localeCompare(b.start));
  const term = space.termSystem ? spaceTerms.find((t) => t.id === termId) ?? defaultTerm(spaceTerms, today) : undefined;
  const live = courses.filter((c) => c.spaceId === space.id && !c.archived);
  const known = new Set(spaceTerms.map((t) => t.id));
  const inTerm = term ? live.filter((c) => c.termIds?.includes(term.id)) : [];
  const loose = space.termSystem ? live.filter((c) => !c.termIds?.some((id) => known.has(id))) : live;
  const past = courses.filter((c) => c.spaceId === space.id && c.archived);
  // Term cards: the latest finished one (more on request), then the running and coming ones.
  const lastPast = [...spaceTerms].reverse().find((t) => t.end < today);
  const cards = spaceTerms.filter((t) => t.end >= today || t === lastPast || allPast);
  const hiddenPast = spaceTerms.filter((t) => t.end < today).length - (allPast ? 0 : lastPast ? 1 : 0);
  const next = space.termSystem ? suggestNext(spaceTerms, space.termSystem, today, space.termWeeks) : undefined;
  const pick = (sid: string, tid?: string) => { setSpaceId(sid); setTermId(tid); setPlanning(false); setImporting(false); };
  const card = (c: Course) => (
    <ClassCard key={c.id} c={c} space={space} spaceTerms={spaceTerms} open={openClass === c.id} onToggle={() => setOpenClass(openClass === c.id ? undefined : c.id)}
      focusEvent={focusEvent} skipDate={skipDate} />
  );

  return (
    <>
      <h2>Classes</h2>
      <Timeline spaces={spaces} terms={terms} courses={courses} spaceId={space.id} termId={term?.id} today={today}
        onPick={pick} onPlan={(sid) => { pick(sid); setPlanning(true); }} />
      <div className="tabs cz-tabs" role="tablist" aria-label="Space">
        {spaces.map((s) => (
          <button key={s.id} role="tab" aria-selected={s.id === space.id} style={sc(s.color)} onClick={() => pick(s.id)}>
            <i className="dot" /><span dir="auto">{shortSpace(s)}</span> <small>{SYSTEM_LABEL[s.termSystem ?? 'none']}</small>
          </button>
        ))}
      </div>

      {space.termSystem ? (
        <div className="cz-cards" role="tablist" aria-label="Term">
          {hiddenPast > 0 && <button className="cz-card more" onClick={() => setAllPast(true)}>{hiddenPast} earlier</button>}
          {cards.map((t) => (
            <button key={t.id} role="tab" aria-selected={t.id === term?.id && !planning} className={`cz-card ${termState(t, today)}`} onClick={() => pick(space.id, t.id)}>
              <span dir="auto">{t.name}</span><small>{fmtSpan(t.start, t.end)} · {stateLabel(t, today)}</small>
            </button>
          ))}
          {next && (
            <button className="cz-card ghost" aria-pressed={planning} onClick={() => setPlanning(!planning)}>
              <span>+ {spaceTerms.length ? next.name : `Plan your first ${SYSTEM_SINGULAR[space.termSystem]}`}</span>
              <small>{spaceTerms.length ? `suggested · ${fmtSpan(next.start, next.end)}` : 'dates suggested, then yours to fix'}</small>
            </button>
          )}
        </div>
      ) : (
        <p className="muted cz-note">{space.name} has no terms, so its classes are labels for tasks (with meeting times if you like). Give it quarters or semesters in <button className="linkbtn" onClick={() => setUI({ settings: 'spaces' })}>Spaces</button>.</p>
      )}

      {planning && space.termSystem && <PlanForm key={space.id} space={space} spaceTerms={spaceTerms} courses={courses} onDone={(id) => { setPlanning(false); if (id) setTermId(id); }} />}

      {!planning && (
        <>
          {term && (
            <div className="cz-term-bar">
              <TermHeader key={term.id} term={term} today={today} />
              <span className="grow" />
              <button className="btn small" onClick={() => setImporting(true)}>Import .ics…</button>
            </div>
          )}
          {!term && !space.termSystem && (
            <div className="cz-term-bar"><span className="grow" /><button className="btn small" onClick={() => setImporting(true)}>Import .ics…</button></div>
          )}
          {importing && <IcsImport space={space} term={term} onClose={() => setImporting(false)} />}
          {(term || !space.termSystem) && (
            <>
              {(term ? inTerm : loose).map(card)}
              {(term ? inTerm : loose).length === 0 && <p className="empty">No classes {term ? `in ${term.name}` : 'yet'}. Add one below or import a calendar file.</p>}
              <AddClass space={space} term={term} />
            </>
          )}
          {space.termSystem && !term && (
            <p className="hint cz-note">No {SYSTEM_LABEL[space.termSystem]} yet: plan the first with the dashed card above, then put classes in it. Classes added now wait under Not in a term.</p>
          )}
          {space.termSystem && (loose.length > 0 || !term) && (
            <>
              <div className="label cz-h">Not in a term</div>
              {loose.length > 0 && spaceTerms.length > 0 && <p className="hint" style={{ marginTop: -4 }}>Open one and tick its term.</p>}
              {loose.map(card)}
              {!term && <AddClass space={space} />}
            </>
          )}
          {past.length > 0 && (
            <details className="subcard">
              <summary className="label" style={{ cursor: 'pointer' }}>Past classes ({past.length})</summary>
              {past.map((c) => (
                <div key={c.id} className="list-row">
                  <span className="grow" dir="auto">{c.name} <span className="muted mono" style={{ fontSize: 11 }}>{c.termEnd ? `ended ${fmtMonthDay(c.termEnd)}` : ''}</span></span>
                  <button className="btn small" onClick={() => store.write('courses', c.id, { archived: undefined })}>Bring back</button>
                </div>
              ))}
            </details>
          )}
        </>
      )}
    </>
  );
}
