// Something that changes as the pointer moves (a preview, an edge being pulled), drawn on its own: a
// step redraws only the parts that show it, not the whole day around them.
import { useState, useSyncExternalStore, type ReactNode } from 'react';

const same = (a: unknown, b: unknown): boolean =>
  Object.is(a, b) || (!!a && !!b && typeof a === 'object' && typeof b === 'object'
    && Object.keys({ ...a, ...b }).every((k) => Object.is((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k])));

export class Moving<T> {
  now: T | null = null;
  private subs = new Set<() => void>();
  /** Nothing is redrawn when it's where it was. */
  set = (to: T | null) => {
    if (same(this.now, to)) return;
    this.now = to;
    this.subs.forEach((f) => f());
  };
  subscribe = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f); }; };
}

export const useMoving = <T,>() => useState(() => new Moving<T>())[0];

/** Draws `children` for where it is now; with `when`, only while that holds (else for null). */
export function Live<T>({ of, when, always, children }: {
  of: Moving<T>; when?: (v: T) => boolean;
  /** Draw it for null too: something that's there anyway, and only at times on the move. */
  always?: boolean;
  children: (v: T | null) => ReactNode;
}) {
  const v = useSyncExternalStore(of.subscribe, () => (of.now !== null && (!when || when(of.now)) ? of.now : null));
  return v === null && !always ? null : children(v);
}
