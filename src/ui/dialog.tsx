// In-app replacements for the browser's confirm() and prompt(): small dialogs in the app's own
// style. Call askConfirm / askText from anywhere; <Dialogs /> (mounted once in App) shows them.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useDialogFocus } from './common';

interface ConfirmReq { kind: 'confirm'; title: string; body?: string; ok: string; cancel?: string; danger?: boolean; resolve: (v: boolean) => void }
interface LinkReq { kind: 'link'; title: string; href: string; name: string; ok: string; resolve: (v: { href: string; name: string } | null) => void }
interface TextReq { kind: 'text'; title: string; label: string; initial?: string; placeholder?: string; ok: string; resolve: (v: string | null) => void }
interface ChoiceReq { kind: 'choice'; title: string; body?: string; choices: string[]; resolve: (v: number | null) => void }
type Req = ConfirmReq | TextReq | LinkReq | ChoiceReq;

let current: Req | null = null;
const subs = new Set<() => void>();
const set = (r: Req | null) => { current = r; subs.forEach((f) => f()); };

/** Is a question showing? (Don't ask another on top of it.) */
export const asking = () => current !== null;

/** Ask a yes/no question. Resolves true when confirmed. */
export function askConfirm(o: { title: string; body?: string; ok?: string; cancel?: string; danger?: boolean }): Promise<boolean> {
  current?.kind === 'confirm' ? current.resolve(false) : current?.resolve(null);
  return new Promise((resolve) => set({ kind: 'confirm', ok: 'OK', ...o, resolve }));
}

/** Ask for a line of text. Resolves the text, or null when cancelled. */
export function askText(o: { title: string; label: string; initial?: string; placeholder?: string; ok?: string }): Promise<string | null> {
  current?.kind === 'confirm' ? current.resolve(false) : current?.resolve(null);
  return new Promise((resolve) => set({ kind: 'text', ok: 'OK', ...o, resolve }));
}

/** Ask for a link and an optional title (left blank, the caller names it from the address). */
export function askLink(o: { title: string; href?: string; name?: string; ok?: string }): Promise<{ href: string; name: string } | null> {
  current?.kind === 'confirm' ? current.resolve(false) : current?.resolve(null);
  return new Promise((resolve) => set({ kind: 'link', ok: 'OK', href: '', name: '', ...o, resolve }));
}

/** Ask to pick one of a few answers (the first is the default). Resolves its index, or null when cancelled. */
export function askChoice(o: { title: string; body?: string; choices: string[] }): Promise<number | null> {
  current?.kind === 'confirm' ? current.resolve(false) : current?.resolve(null);
  return new Promise((resolve) => set({ kind: 'choice', ...o, resolve }));
}

export function Dialogs() {
  const req = useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => current);
  return req ? <AskDialog key={req.title + req.kind} req={req} /> : null;
}

function AskDialog({ req }: { req: Req }) {
  const ref = useDialogFocus<HTMLFormElement>();
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(req.kind === 'text' ? req.initial ?? '' : req.kind === 'link' ? req.href : '');
  const [name, setName] = useState(req.kind === 'link' ? req.name : '');
  useEffect(() => { input.current?.select(); }, []);
  const finish = (ok: boolean, pick = 0) => {
    set(null);
    if (req.kind === 'confirm') req.resolve(ok);
    else if (req.kind === 'choice') req.resolve(ok ? pick : null);
    else if (req.kind === 'link') req.resolve(ok && text.trim() ? { href: text.trim(), name: name.trim() } : null);
    else req.resolve(ok && text.trim() ? text.trim() : null);
  };
  return (
    <div className="scrim ask-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) finish(false); }}>
      <form ref={ref} className="ask" role={req.kind === 'confirm' || req.kind === 'choice' ? 'alertdialog' : 'dialog'} aria-modal="true" aria-labelledby="ask-title"
        onSubmit={(e) => { e.preventDefault(); finish(true); }}
        // Keys stay in here (Esc closes only this; app shortcuts don't fire behind it). Tab goes on to the focus trap.
        onKeyDown={(e) => { if (e.key !== 'Tab') e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); finish(false); } }}>
        <h2 id="ask-title" dir="auto">{req.title}</h2>
        {(req.kind === 'confirm' || req.kind === 'choice') && req.body && <p className="ask-body" dir="auto">{req.body}</p>}
        {req.kind === 'text' && (
          <label className="field"><span>{req.label}</span>
            <input ref={input} className="input" value={text} placeholder={req.placeholder} dir="auto" onChange={(e) => setText(e.target.value)} />
          </label>
        )}
        {req.kind === 'link' && <>
          <label className="field"><span>Link</span>
            <input ref={input} className="input" value={text} placeholder="https://…" onChange={(e) => setText(e.target.value)} />
          </label>
          <label className="field"><span>Title <small className="muted">(optional)</small></span>
            <input className="input" value={name} placeholder="Named from the link" dir="auto" onChange={(e) => setName(e.target.value)} />
          </label>
        </>}
        {req.kind === 'choice' ? (
          <div className="ask-actions">
            <button type="button" className="btn" onClick={() => finish(false)}>Cancel</button>
            {req.choices.slice(1).reverse().map((c, i) => <button key={c} type="button" className="btn" onClick={() => finish(true, req.choices.length - 1 - i)}>{c}</button>)}
            <button type="submit" className="btn primary" autoFocus>{req.choices[0]}</button>
          </div>
        ) : (
        <div className="ask-actions">
          <button type="button" className="btn" onClick={() => finish(false)}>{req.kind === 'confirm' && req.cancel ? req.cancel : 'Cancel'}</button>
          <button type="submit" className={`btn ${req.kind === 'confirm' && req.danger ? 'danger-solid' : 'primary'}`} autoFocus={req.kind === 'confirm' && !req.danger}
            disabled={req.kind !== 'confirm' && !text.trim()}>{req.ok}</button>
        </div>
        )}
      </form>
    </div>
  );
}
