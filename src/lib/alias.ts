// Class names and quick-add aliases made from calendar titles.

const MEETING_WORDS = ['lecture', 'lec', 'lab', 'laboratory', 'discussion', 'dis', 'seminar', 'section', 'tutorial', 'class'];
/** The class's name without meeting-type words: "MATH 2B Discussion" → "MATH 2B". */
export function classNameFor(title: string) {
  const kept = title.split(/\s+/).filter((w) => !MEETING_WORDS.includes(w.toLowerCase().replace(/[^a-z]/g, '')));
  return kept.join(' ').trim() || title;
}
/** A short quick-add alias from a class title: "ICS 33 Lecture" → "ics33". */
export function aliasFor(title: string) {
  const words = classNameFor(title).toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
  return (words.slice(0, 2).join('') || title.toLowerCase().replace(/\s+/g, '')).slice(0, 12);
}
