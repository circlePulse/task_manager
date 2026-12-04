import { describe, expect, it } from 'vitest';
import { docText, fold, searchTasks, type SearchItem } from '../lib/search';
import type { Task } from '../data/types';

const T = (p: Partial<Task>): Task => ({ id: p.title ?? 'x', title: 'x', status: 'open', createdAt: '', order: 0, updatedAt: '', ...p });
const doc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Ask about blank lines at the end of the file.' }] }, { type: 'linkCard', attrs: { title: 'Project 1 spec', source: 'Course site' } }] };
const items: SearchItem[] = [
  { task: T({ title: 'Project 1: parse input', doc }), className: 'ICS 33', spaceName: 'UCI' },
  { task: T({ title: 'Ḥadīth: memorise 40 Nawawī' }), className: 'Ḥadīth, Year 2', spaceName: 'Institute' },
  { task: T({ title: 'ʿAqīdah review', status: 'done' }), spaceName: 'Institute' },
  { task: T({ title: 'Read chapter 3' }), className: 'Writing 39B', spaceName: 'UCI' },
  { task: T({ title: 'Old', deletedAt: 'x' }) },
];
const ids = (q: string) => searchTasks(items, q, '2027-01-15').map((r) => r.task.title);

describe('task search', () => {
  it('folds accents and transliteration marks', () => {
    expect(fold('Ḥadīth ʿAqīdah Qurʾān')).toBe('hadith aqidah quran');
    expect(ids('hadith')).toEqual(['Ḥadīth: memorise 40 Nawawī']);
    expect(ids('aqidah')).toEqual(['ʿAqīdah review']);
  });
  it('needs every word, across title, class, space and notes', () => {
    expect(ids('project blank')).toEqual(['Project 1: parse input']);
    expect(ids('uci read')).toEqual(['Read chapter 3']);
    expect(ids('ics 33')).toEqual(['Project 1: parse input']);
    expect(ids('nothing here')).toEqual([]);
  });
  it('ranks title matches over notes, and open tasks over done ones', () => {
    const r = searchTasks(items, 're', '2027-01-15').map((x) => x.task.title);
    expect(r.indexOf('Read chapter 3')).toBeLessThan(r.indexOf('ʿAqīdah review'));
  });
  it('shows a snippet when the match is in the notes, and searches link titles', () => {
    const [r] = searchTasks(items, 'blank lines', '2027-01-15');
    expect(r.snippet).toContain('blank lines');
    expect(ids('course site')).toEqual(['Project 1: parse input']);
    expect(docText(doc)).toContain('Project 1 spec');
  });
  it('skips deleted tasks', () => expect(ids('old')).toEqual([]));
  it('lists finished tasks after open ones, even with a better title match', () => {
    const extra = [...items, { task: T({ title: 'Email ICS counselor', status: 'done' }), spaceName: 'UCI' }];
    expect(searchTasks(extra, 'ics', '2027-01-15').map((r) => r.task.title)).toEqual(['Project 1: parse input', 'Email ICS counselor']);
  });
});
