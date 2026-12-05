// Quick add suggestions: what the word at the cursor could become (a class alias, a #space, a
// date after "do" or "due", a schedule after "every", a length after "for"), like an editor's
// completion list. Accepting one replaces the word.
import { addDays, dayName, fmtMonthDay, weekday } from './dates';
import { fold } from './search';
import { spaceTag } from './parse';

export interface SuggestCtx {
  today: string;
  courses: { id: string; alias: string; name: string; spaceId: string }[];
  spaces: { id: string; name: string; color?: string }[];
}

export interface Suggestion {
  /** The text that replaces the word (a space is added after it). */
  insert: string;
  /** What it means: "WR 39C · UCI", "Tue, Dec 8". */
  detail: string;
  kind: 'class' | 'space' | 'date' | 'repeat' | 'length';
  /** Space colour, for a dot. */
  color?: string;
}

export interface Suggestions { from: number; to: number; items: Suggestion[] }

const WEEK = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const REPEATS: [string, string][] = [
  ['day', 'Every day'], ['weekday', 'Monday to Friday'], ['week', 'Weekly, on the do day'], ['month', 'Monthly, on the do day'],
  ['2 days', 'Every other day'], ['3 days', 'Every 3 days'], ['mon wed fri', 'Mon, Wed, Fri'], ['tue thu', 'Tue, Thu'], ['2 weeks', 'Every other week'],
];
const LENGTHS: [string, string][] = [['15m', '15 minutes'], ['30m', '30 minutes'], ['45m', '45 minutes'], ['1h', '1 hour'], ['1.5h', '1½ hours'], ['2h', '2 hours'], ['3h', '3 hours']];

const dateLabel = (d: string, today: string) => `${dayName(d)}, ${fmtMonthDay(d)}${d === today ? ' · today' : ''}`;

/** Suggestions for the word at `caret` in `text`, or null when there's nothing to offer. */
export function suggest(text: string, caret: number, ctx: SuggestCtx, limit = 6): Suggestions | null {
  const before = text.slice(0, caret);
  // Inside a "quoted title": nothing is read there, so nothing to suggest.
  if ((before.match(/["“”]/g)?.length ?? 0) % 2 === 1) return null;
  const from = before.search(/\S*$/);
  const rest = text.slice(caret);
  const to = caret + (rest.match(/^\S*/)?.[0].length ?? 0);
  const word = text.slice(from, to).toLowerCase();
  const prevWords = text.slice(0, from).trim().toLowerCase().split(/\s+/).filter(Boolean);
  const prev = prevWords[prevWords.length - 1];
  const pick = (items: Suggestion[]) => (items.length ? { from, to, items: items.slice(0, limit) } : null);

  if (word.startsWith('#')) {
    const q = word.slice(1);
    return pick(ctx.spaces
      .filter((s) => spaceTag(s.name).startsWith(q) || fold(s.name).startsWith(q))
      .filter((s) => `#${spaceTag(s.name)}` !== word || ctx.spaces.length > 1)
      .map((s) => ({ insert: `#${spaceTag(s.name)}`, detail: s.name, kind: 'space' as const, color: s.color })));
  }

  if (prev === 'do' || prev === 'due' || prev === 'by') {
    const opts: { w: string; date: string }[] = [{ w: 'today', date: ctx.today }, { w: 'tomorrow', date: addDays(ctx.today, 1) }];
    for (let k = 2; k <= 7; k++) { const d = addDays(ctx.today, k); opts.push({ w: WEEK[weekday(d)], date: d }); }
    const items = opts.filter((o) => o.w.startsWith(word) && o.w !== word).map((o) => ({ insert: o.w, detail: dateLabel(o.date, ctx.today), kind: 'date' as const }));
    return pick(items);
  }

  if (prev === 'every') {
    return pick(REPEATS.filter(([w]) => w.startsWith(word) && w !== word).map(([w, d]) => ({ insert: w, detail: d, kind: 'repeat' as const })));
  }

  if (prev === 'for') {
    return pick(LENGTHS.filter(([w]) => w.startsWith(word) && w !== word).map(([w, d]) => ({ insert: w, detail: d, kind: 'length' as const })));
  }

  if (!word || /^["“”]/.test(word)) return null;
  // A word starting with a digit is only a class when an alias starts that way ("33"): otherwise
  // it's a length or a time being typed.
  if (/^\d/.test(word) && !ctx.courses.some((c) => c.alias.toLowerCase().startsWith(word))) return null;
  const spaceOf = (id: string) => ctx.spaces.find((s) => s.id === id);
  const named = (c: SuggestCtx['courses'][number]): Suggestion => {
    const sp = spaceOf(c.spaceId);
    return { insert: c.name, detail: `${c.alias}${sp ? ` · ${sp.name}` : ''}`, kind: 'class', color: sp?.color };
  };

  // A class name typed over several words ("intermediate pro"): the longest run of words up to the
  // cursor that starts a class's name, or one of its words. Accepting puts the whole name in.
  const typed = [...text.slice(0, to).matchAll(/\S+/g)];
  for (let k = Math.min(4, typed.length); k >= 2; k--) {
    const run = typed.slice(-k);
    const phrase = fold(run.map((m) => m[0]).join(' '));
    const hits = ctx.courses.filter((c) => {
      const name = fold(c.name);
      return name !== phrase && (name.startsWith(phrase) || name.includes(` ${phrase}`));
    });
    if (hits.length) return { from: run[0].index, to, items: hits.slice(0, limit).map(named) };
  }

  const seen = new Set<string>();
  const items: Suggestion[] = [];
  for (const c of ctx.courses) {
    const alias = c.alias.toLowerCase();
    if (seen.has(alias)) continue;
    const byAlias = alias.startsWith(word);
    // By any word of its name ("prog" finds Intermediate Programming).
    const byName = fold(c.name).split(/[^a-z0-9]+/).some((w) => w.startsWith(fold(word)));
    if (!byAlias && !byName) continue;
    seen.add(alias);
    const sp = spaceOf(c.spaceId);
    items.push({ insert: alias, detail: `${c.name}${sp ? ` · ${sp.name}` : ''}`, kind: 'class', color: sp?.color });
    // Found by its name: offer the full name too, after the aliases.
    if (!byAlias && fold(c.name) !== fold(word)) items.push(named(c));
  }
  // Aliases that start with the word first, shortest first; full names last.
  const rank = (s: Suggestion) => (s.insert.startsWith(word) ? 0 : s.insert === s.insert.toLowerCase() ? 1 : 2);
  items.sort((a, b) => rank(a) - rank(b) || a.insert.length - b.insert.length);
  // The word already is the only match: it's been read, nothing to add.
  if (items.length === 1 && items[0].insert === word) return null;
  return pick(items);
}

/** Put a suggestion in place of the word; returns the new text and where the cursor goes. */
export function applySuggestion(text: string, s: Suggestions, item: Suggestion): { text: string; caret: number } {
  const after = text.slice(s.to).replace(/^\s*/, '');
  const head = text.slice(0, s.from) + item.insert + ' ';
  return { text: head + after, caret: head.length };
}
