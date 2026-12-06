// The quick-add box: what you type is coloured as it's understood (dates, classes, spaces), and a
// small list under the word you're typing offers what it could be. Tab takes the highlighted one.
// Used by the Tasks panel's "Add a task" box and by search's "+" mode.
import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type Ref } from 'react';
import { now, useActiveCourses, useSettings, useSpaces } from '../data/app';
import { type Mark } from '../lib/parse';
import { batchMarks } from '../lib/batch';
import { applySuggestion, suggest, type Suggestion } from '../lib/suggest';
import { ymd } from '../lib/dates';
import { sc } from './common';

interface Props {
  value: string;
  onChange: (text: string) => void;
  /** Enter (the suggestion list never takes Enter: it adds the task). */
  onEnter?: (e: KeyboardEvent<HTMLTextAreaElement>) => void;
  /** Keys the list didn't use (Escape when no list is open, Backspace, Tab…). */
  onKeyDown?: (e: KeyboardEvent<HTMLTextAreaElement>) => void;
  onFocus?: () => void;
  onBlur?: () => void;
  id?: string;
  placeholder?: string;
  ariaLabel: string;
  autoFocus?: boolean;
  className?: string;
  inputRef?: Ref<HTMLTextAreaElement>;
  children?: ReactNode;
}

/** The parse context for quick add: today, the current classes and the spaces. */
export function useParseCtx() {
  const courses = useActiveCourses();
  const spaces = useSpaces();
  const { defaultBlockMinutes } = useSettings();
  return useMemo(() => ({ today: ymd(now()), courses, spaces, defaultBlockMinutes }), [courses, spaces, defaultBlockMinutes]);
}

/**
 * The text cut into plain and marked pieces. The first letter of the word being completed is
 * wrapped in an anchor (a letter, not an empty span, so it wraps to the next line with its word),
 * and the suggestion list hangs under it.
 */
function pieces(text: string, marks: Mark[], anchor?: number): ReactNode[] {
  const out: ReactNode[] = [];
  let at = 0;
  const plain = (to: number) => {
    if (anchor !== undefined && anchor >= at && anchor < to) {
      out.push(text.slice(at, anchor), <span key="anchor" data-anchor>{text[anchor]}</span>, text.slice(anchor + 1, to));
    } else out.push(text.slice(at, to));
    at = to;
  };
  for (const m of [...marks].sort((a, b) => a.from - b.from)) {
    if (m.from < at) continue;
    plain(m.from);
    out.push(<span key={m.from} className={`mk mk-${m.kind}`} data-anchor={anchor === m.from || undefined}>{text.slice(m.from, m.to)}</span>);
    at = m.to;
  }
  plain(text.length);
  if (anchor === text.length) out.push(<span key="anchor" data-anchor>{'\u200b'}</span>);
  return out;
}

export function SmartInput({ value, onChange, onEnter, onKeyDown, onFocus, onBlur, id, placeholder, ariaLabel, autoFocus, className, inputRef, children }: Props) {
  const ctx = useParseCtx();
  const ta = useRef<HTMLTextAreaElement | null>(null);
  const mirror = useRef<HTMLDivElement>(null);
  const [caret, setCaret] = useState(0);
  const [focused, setFocused] = useState(!!autoFocus);
  const [sel, setSel] = useState(0);
  const [closedAt, setClosedAt] = useState<string | null>(null); // Esc hides the list until the text changes
  const pendingCaret = useRef<number | null>(null);
  const [pos, setPos] = useState({ left: 0, top: 0 });

  // Each task in a batch line (" + ", " → ") is read on its own.
  const marks = useMemo(() => batchMarks(value, ctx), [value, ctx]);
  const list = useMemo(() => (focused && closedAt !== value ? suggest(value, caret, ctx) : null), [focused, closedAt, value, caret, ctx]);
  const listKey = list ? `${list.from}:${list.items.map((i) => i.insert).join()}` : '';
  useLayoutEffect(() => setSel(0), [listKey]);

  // The coloured copy sits under the (see-through) box, so it must lay text out the same way.
  useLayoutEffect(() => {
    const el = ta.current, m = mirror.current;
    if (!el || !m) return;
    const cs = getComputedStyle(el);
    for (const k of ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth',
      'fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing', 'wordSpacing', 'textIndent', 'borderRadius'] as const) m.style[k] = cs[k];
  }, []);

  // Grow with the text; put the caret where a suggestion left it; hang the list under its word.
  useLayoutEffect(() => {
    const el = ta.current;
    if (el) { el.style.height = 'auto'; el.style.height = `${el.scrollHeight + 2}px`; }
    if (el && pendingCaret.current !== null) { el.setSelectionRange(pendingCaret.current, pendingCaret.current); setCaret(pendingCaret.current); pendingCaret.current = null; }
    const a = mirror.current?.querySelector<HTMLElement>('[data-anchor]');
    if (a && mirror.current) {
      const lh = parseFloat(getComputedStyle(mirror.current).lineHeight) || 20;
      setPos({ left: a.offsetLeft, top: a.offsetTop + Math.max(a.offsetHeight, lh) });
    }
  }, [value, listKey]);

  const take = (item: Suggestion) => {
    if (!list) return;
    const next = applySuggestion(value, list, item);
    pendingCaret.current = next.caret;
    onChange(next.text);
  };
  const track = () => { const el = ta.current; if (el) setCaret(el.selectionStart ?? el.value.length); };

  return (
    <div className={`smart${className ? ` ${className}` : ''}`}>
      <div className="smart-mirror" ref={mirror} aria-hidden dir="auto">{pieces(value, marks, list?.from)}{'​'}</div>
      <textarea
        id={id}
        ref={(el) => { ta.current = el; if (typeof inputRef === 'function') inputRef(el); else if (inputRef) (inputRef as { current: HTMLTextAreaElement | null }).current = el; }}
        rows={1} value={value} dir="auto" placeholder={placeholder} aria-label={ariaLabel} autoFocus={autoFocus} spellCheck={false} autoComplete="off" autoCorrect="off" autoCapitalize="off"
        role="combobox" aria-autocomplete="list" aria-expanded={!!list} aria-controls={list ? `${id ?? 'smart'}-list` : undefined}
        aria-activedescendant={list ? `${id ?? 'smart'}-opt-${sel}` : undefined}
        onChange={(e) => { onChange(e.target.value.replace(/\n/g, ' ')); setCaret(e.target.selectionStart ?? 0); }}
        onSelect={track} onClick={track}
        onFocus={() => { setFocused(true); track(); onFocus?.(); }}
        onBlur={() => { setFocused(false); onBlur?.(); }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (list) {
            if (e.key === 'ArrowDown') { e.preventDefault(); setSel((sel + 1) % list.items.length); return; }
            if (e.key === 'ArrowUp') { e.preventDefault(); setSel((sel - 1 + list.items.length) % list.items.length); return; }
            if (e.key === 'Tab' && !e.shiftKey) { e.preventDefault(); take(list.items[sel]); return; }
            if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setClosedAt(value); return; }
          }
          if (e.key === 'Enter') { e.preventDefault(); onEnter?.(e); return; }
          onKeyDown?.(e);
        }}
      />
      {list && (
        <ul className="smart-list" id={`${id ?? 'smart'}-list`} role="listbox" style={{ left: Math.min(pos.left, Math.max(0, (ta.current?.clientWidth ?? 300) - 240)), top: pos.top + 6 }}>
          {list.items.map((it, i) => (
            <li key={it.insert} id={`${id ?? 'smart'}-opt-${i}`} role="option" aria-selected={i === sel}
              onMouseDown={(e) => { e.preventDefault(); take(it); }} onMouseMove={() => setSel(i)}>
              {it.color ? <i className="dot" style={sc(it.color)} /> : null}
              <b>{it.insert}</b><span>{it.detail}</span>
            </li>
          ))}
          <li className="smart-foot" aria-hidden><kbd>Tab</kbd> complete <kbd>↑↓</kbd> choose</li>
        </ul>
      )}
      {children}
    </div>
  );
}
