// Task search: every word of the query must appear in the task's title, class, space or notes.
// Matching ignores case, accents and transliteration marks, so "hadith" finds "Ḥadīth" and
// "aqidah" finds "ʿAqīdah".
import type { Task } from '../data/types';

/** Lowercase, drop accents (ḥ → h, ā → a) and ʿ ʾ ʻ ‘ ’ ' marks. */
export function fold(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[ʻ-ʿ‘’']/g, '').toLowerCase();
}

/** Plain text of a task page's notes (editor JSON), with link and file titles. */
export function docText(doc: unknown): string {
  const out: string[] = [];
  const walk = (n: unknown) => {
    if (!n || typeof n !== 'object') return;
    const node = n as { text?: string; attrs?: Record<string, unknown>; content?: unknown[] };
    if (typeof node.text === 'string') out.push(node.text);
    if (node.attrs) for (const k of ['title', 'name', 'source']) if (typeof node.attrs[k] === 'string') out.push(node.attrs[k] as string);
    node.content?.forEach(walk);
    if (node.content) out.push(' ');
  };
  walk(doc);
  return out.join(' ').replace(/\s+/g, ' ').trim();
}

export interface SearchItem {
  task: Task;
  className?: string;
  spaceName?: string;
}

export interface SearchResult {
  task: Task;
  score: number;
  /** A short piece of the notes around the first match, when the match is in the notes. */
  snippet?: string;
}

/** Where each query word matched, scored: title start > title word > title > class/space > notes. */
export function searchTasks(items: SearchItem[], query: string, today: string, limit = 30): SearchResult[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const out: SearchResult[] = [];
  for (const { task, className, spaceName } of items) {
    if (task.deletedAt) continue;
    const title = fold(task.title);
    const meta = fold(`${className ?? ''} ${spaceName ?? ''}`);
    let notesRaw: string | undefined;
    let notes: string | undefined;
    let score = 0;
    let snippetAt = -1;
    let ok = true;
    for (const w of words) {
      if (title.startsWith(w)) score += 40;
      else if (new RegExp(`(^|[^a-z0-9])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(title)) score += 25;
      else if (title.includes(w)) score += 15;
      else if (meta.includes(w)) score += 8;
      else {
        notesRaw ??= docText(task.doc);
        notes ??= fold(notesRaw);
        const i = notes.indexOf(w);
        if (i < 0) { ok = false; break; }
        score += 4;
        if (snippetAt < 0) snippetAt = i;
      }
    }
    if (!ok) continue;
    if (task.doDate === today) score += 3;
    let snippet: string | undefined;
    if (snippetAt >= 0 && notesRaw) {
      // fold() keeps length for most text; map back approximately to the original.
      const start = Math.max(0, snippetAt - 30);
      snippet = `${start > 0 ? '…' : ''}${notesRaw.slice(start, snippetAt + 70).trim()}${snippetAt + 70 < notesRaw.length ? '…' : ''}`;
    }
    out.push({ task, score, snippet });
  }
  // Open tasks first, then finished ones; best match first within each.
  out.sort((a, b) => Number(a.task.status === 'done') - Number(b.task.status === 'done') || b.score - a.score || (a.task.doDate ?? '9').localeCompare(b.task.doDate ?? '9') || a.task.title.localeCompare(b.task.title));
  return out.slice(0, limit);
}
