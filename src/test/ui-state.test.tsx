// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { setUI, useUI, useUIPick } from '../ui/state';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('useUI', () => {
  it('redraws a component only for what it reads', () => {
    const drawn = { date: 0, open: 0, pick: 0 };
    const DateOnly = () => { drawn.date++; const { date } = useUI(); return <i>{date}</i>; };
    // Reads the filter only while a task is open: what it reads can change from one drawing to the next.
    const Open = () => { drawn.open++; const ui = useUI(); return <b>{ui.openTask ? `${ui.openTask} ${ui.filter ?? '-'}` : 'none'}</b>; };
    const Pick = () => { drawn.pick++; return <u>{String(useUIPick((ui) => ui.openTask === 'a'))}</u>; };
    const el = document.createElement('div'), root = createRoot(el);
    const step = (f: () => void) => { drawn.date = drawn.open = drawn.pick = 0; act(f); return { ...drawn, text: el.textContent }; };
    act(() => setUI({ date: '2027-01-05', openTask: undefined, filter: undefined }));
    step(() => root.render(<><DateOnly /><Open /><Pick /></>));
    expect(el.textContent).toBe('2027-01-05nonefalse');
    expect(step(() => setUI({ filter: 'x' }))).toMatchObject({ date: 0, open: 0, pick: 0 });
    expect(step(() => setUI({ openTask: 'a' }))).toEqual({ date: 0, open: 1, pick: 1, text: '2027-01-05a xtrue' });
    expect(step(() => setUI({ filter: 'y' }))).toEqual({ date: 0, open: 1, pick: 0, text: '2027-01-05a ytrue' });
    expect(step(() => setUI({ openTask: 'b' }))).toEqual({ date: 0, open: 1, pick: 1, text: '2027-01-05b yfalse' });
    expect(step(() => setUI({ date: '2027-01-06' }))).toEqual({ date: 1, open: 0, pick: 0, text: '2027-01-06b yfalse' });
    // A new day redraws them all.
    expect(step(() => setUI({ newDayN: 1 }))).toMatchObject({ date: 1, open: 1 });
    act(() => root.unmount());
  });
});
