# Planner: notes for working on this repo

- The user manual is `docs/MANUAL.md`. The app shows the same file under Settings → Help, the `?` key, and Stats → Help on a phone.
- **Every change that adds a feature or changes how something behaves must update `docs/MANUAL.md` in the same commit**: the right section, the Settings table, and Keyboard shortcuts if keys change. Keep its headings stable, since the contents links depend on them.
- Product spec, mockups and design tokens: `docs/handoff/`.
- Never use the browser's `confirm()`, `prompt()` or `alert()`: use `askConfirm` / `askText` from `src/ui/dialog.tsx` (a test enforces this). Likewise no `<input type="date">` or `"time"`: use `DateField` / `TimeField` from `src/ui/Pickers.tsx` (tested too).
- Checks (also run by `.github/workflows/ci.yml` on every push): `npx tsc -b`, `npm test`, `npm run build` (fails without the Supabase build variables unless `ALLOW_LOCAL_ONLY=1`).
- Browser acceptance run: start `VITE_SUPABASE_URL= VITE_SUPABASE_ANON_KEY= npx vite`, then `node scripts/acceptance.cjs`. The same way for one part each: `scripts/add-flow.cjs` (adding on the calendar), `scripts/calendar-drags.cjs` (moving, resizing and clicking on the calendar), `scripts/calendar-menus.cjs` (right-click menus, the strip's toolbar and card, dragging multi-day bars), `scripts/my-week.cjs`, `scripts/month-year.cjs` (restart Vite first if you've edited files since it started).
- iPhone drag check (hold a task, drag it onto the calendar, at both card heights): in `ios/`, `xcodebuild test -project Planner.xcodeproj -scheme Planner -destination 'id=<simulator>' -derivedDataPath build-sim -only-testing:PlannerUITests CODE_SIGNING_ALLOWED=NO`.
- Live sync check against Supabase: `LIVE_EMAIL=... LIVE_PASSWORD=... npx vitest run src/test/live.sync.test.ts` with a throwaway user.
- The iPhone app's notes editor is the web editor (`src/embed/notes.tsx`, `notes-embed.html`), built into `ios/Planner/NotesEditor/notes-embed.html` (committed) by `npm run build:ios-notes`. Rebuild it after changing `src/ui/Editor.tsx`, `BlockHandle.tsx` or the editor's styles.
- **The rules** for scheduling, subtasks, the Tasks list, ticking, moving and timers: `spec/RULES.md`. Answer new situations from its principles and add a shared case; never add a one-off rule. Its build plan marks what isn't built yet.
- Sync protocol for all clients (web now, Apple apps later): `spec/SYNC_PROTOCOL.md`. Keep it in step with `src/data/`. Shared test cases live in `spec/fixtures/`; add cases there when a parsing or scheduling rule changes.
