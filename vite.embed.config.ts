// The iPhone app's notes editor (notes-embed.html, src/embed/notes.tsx), built into one
// self-contained HTML file in the iOS project: `npm run build:ios-notes`. The app loads it from its
// bundle with no network, so the code and styles are put inline.
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

function inlineAll(): Plugin {
  return {
    name: 'inline-all',
    enforce: 'post',
    generateBundle(_opts, bundle) {
      const html = Object.values(bundle).find((f) => f.type === 'asset' && f.fileName.endsWith('.html'));
      if (!html || html.type !== 'asset') return;
      let src = String(html.source);
      for (const f of Object.values(bundle)) {
        if (f.type === 'chunk') {
          const code = f.code.replace(/<\/script/gi, '<\\/script');
          src = src.replace(new RegExp(`<script[^>]*src="[^"]*${f.fileName}"[^>]*></script>`), () => '')
            .replace('</body>', () => `<script>${code}</script>\n</body>`);
          delete bundle[f.fileName];
        } else if (f.fileName.endsWith('.css')) {
          src = src.replace(new RegExp(`<link[^>]*href="[^"]*${f.fileName}"[^>]*>`), () => `<style>${String(f.source)}</style>`);
          delete bundle[f.fileName];
        }
      }
      html.source = src;
    },
  };
}

export default defineConfig({
  base: './',
  publicDir: false,
  plugins: [react(), inlineAll()],
  build: {
    outDir: 'ios/Planner/NotesEditor',
    emptyOutDir: true,
    assetsInlineLimit: 100_000_000,
    cssCodeSplit: false,
    modulePreload: false,
    rollupOptions: {
      input: 'notes-embed.html',
      output: { format: 'iife', inlineDynamicImports: true },
    },
  },
});
