import { useCallback, useEffect, useRef, useState } from 'react';
import { Manual, manualSections, slug } from './Manual';
import { useDialogFocus, useEscape } from './common';
import { X, ic } from './icons';
import { setUI, useUI } from './state';

export function HelpModal() {
  const { help } = useUI();
  return help ? <HelpBody /> : null;
}

/** The manual, with its sections listed on the side like Settings. */
function HelpBody() {
  const dialog = useDialogFocus<HTMLDivElement>();
  const content = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState(manualSections[0]);
  const close = useCallback(() => setUI({ help: false }), []);
  useEscape(close);
  // Highlight the section being read.
  useEffect(() => {
    const el = content.current;
    if (!el) return;
    const onScroll = () => {
      let cur = manualSections[0];
      for (const s of manualSections) {
        const h = el.querySelector<HTMLElement>(`[id="${slug(s)}"]`);
        if (h && h.getBoundingClientRect().top - el.getBoundingClientRect().top <= 80) cur = s;
      }
      setCurrent(cur);
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => el.removeEventListener('scroll', onScroll);
  }, []);
  const go = (s: string) => {
    content.current?.querySelector(`[id="${slug(s)}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  return (
    <div className="scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }} >
      <div ref={dialog} className="modal help-modal" role="dialog" aria-modal="true" aria-label="Help">
        <nav aria-label="Manual sections">
          <span className="modal-title">Help</span>
          {manualSections.map((s) => <button key={s} aria-current={current === s} onClick={() => go(s)}>{s}</button>)}
          <button className="nav-close" onClick={close}><X {...ic} /> Close</button>
        </nav>
        <button className="modal-close" aria-label="Close help" title="Close (Esc)" onClick={close}><X {...ic} size={18} /></button>
        <div className="content" ref={content}><Manual /></div>
      </div>
    </div>
  );
}
