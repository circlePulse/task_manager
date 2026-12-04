// The user manual, rendered from docs/MANUAL.md (bundled, so it works offline).
import { useMemo, useRef } from 'react';
import { marked } from 'marked';
import manual from '../../docs/MANUAL.md?raw';

/** GitHub-style heading anchors, so the contents links work in the app and on GitHub. */
export const slug = (text: string) => text.toLowerCase().trim().replace(/[^\p{L}\p{N}\s-]/gu, '').replace(/\s+/g, '-');

/** The manual's top-level sections, in order. */
export const manualSections = [...manual.matchAll(/^## (.+)$/gm)].map((m) => m[1].trim());

export function Manual() {
  const ref = useRef<HTMLDivElement>(null);
  const html = useMemo(() => {
    const out = marked.parse(manual, { async: false, gfm: true }) as string;
    // Add ids to headings; open outside links in a new tab.
    return out
      .replace(/<h([23])>(.*?)<\/h\1>/g, (_, n, inner) => `<h${n} id="${slug(inner.replace(/<[^>]+>/g, ''))}">${inner}</h${n}>`)
      .replace(/<a href="http/g, '<a target="_blank" rel="noreferrer" href="http');
  }, []);
  return (
    <div
      ref={ref}
      className="manual"
      dir="auto"
      onClick={(e) => {
        const a = (e.target as HTMLElement).closest('a');
        const href = a?.getAttribute('href');
        if (href?.startsWith('#')) {
          e.preventDefault();
          ref.current?.querySelector(`[id="${href.slice(1)}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
