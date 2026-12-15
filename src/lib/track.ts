// Tracked time on the calendar: one thin bar per session down the right edge of a day, in the
// colour of its space. Sessions less than TRACK_JOIN minutes apart join up: the same space runs
// on as one bar; different spaces meet halfway across the gap, with flat ends at the seam.
// Ends that touch nothing stay rounded. The iPhone draws the same (ios/Planner/Track.swift).

export const TRACK_JOIN = 5;

export interface TrackIn { id: string; s: number; e: number; key: string; color?: string }
export interface TrackSeg extends TrackIn { flatTop: boolean; flatBottom: boolean }

export function trackSegments(items: TrackIn[], join = TRACK_JOIN): TrackSeg[] {
  const out: TrackSeg[] = [];
  for (const it of [...items].filter((i) => i.e - i.s >= 1).sort((a, b) => a.s - b.s || a.e - b.e)) {
    const prev = out[out.length - 1];
    if (prev && it.s - prev.e <= join) {
      if (prev.key === it.key) { prev.e = Math.max(prev.e, it.e); continue; }
      // Different spaces: meet halfway across a gap; an overlap goes to the later one.
      const seam = it.s >= prev.e ? (prev.e + it.s) / 2 : it.s;
      prev.e = seam; prev.flatBottom = true;
      out.push({ ...it, s: seam, flatTop: true, flatBottom: false });
      continue;
    }
    out.push({ ...it, flatTop: false, flatBottom: false });
  }
  return out.filter((x) => x.e > x.s);
}
