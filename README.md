# Planner

A personal planner: a one-line to-do list, a private calendar for time blocking, focus hours, and a pomodoro timer that logs time to tasks. It is a responsive web app (installable as a PWA) for laptop and phone, works offline, and syncs between devices.

**How to use it:** see the [manual](docs/MANUAL.md), also in the app under Settings → Help.

The look is a Supabase-dashboard-style theme (neutral grays, one green accent, Inter and JetBrains Mono); its draft is in [`docs/theme-draft`](docs/theme-draft/supabase-style.html) and its tokens in `src/styles/tokens.css`. The original product spec and mockups are in [`docs/handoff`](docs/handoff/README.md); their orange Soft style has been replaced.

## Run it

```bash
npm install
npm run dev
```

Open http://localhost:5173. A fresh app starts empty and walks you through spaces, classes and focus hours (every step can be skipped).

To see the sample week from the mockups (development only, never shipped):

```
http://localhost:5173/?seed=sample&now=2027-01-15T15:10
```

`now` freezes the app's clock at that moment in dev builds so the screens match the mockups. Use a private window, or clear site data, to go back to an empty app.

## Sync (Supabase)

Without configuration the app runs in **local-only mode**: everything is stored in this browser's IndexedDB. To sync between phone and laptop:

1. Create a Supabase project.
2. Run [`supabase/migrations/0001_records.sql`](supabase/migrations/0001_records.sql), then [`0002_grants.sql`](supabase/migrations/0002_grants.sql), in the SQL editor (or `supabase db push`). It creates the `records` table, row-level security, the `push_records` merge function, realtime, and the private `attachments` storage bucket.
3. Create your account: Authentication → Users → Add user → Create new user, with your email and a password, and **Auto Confirm User** ticked. The app signs in with that email and password, so no sign-in emails are needed.
4. Optional, for signing in with an emailed code instead: in Authentication → URL Configuration set the Site URL to your app's address, set up custom SMTP (Supabase requires it before templates can be edited), and add `{{ .Token }}` to the Magic Link template.
5. Copy `.env.example` to `.env.local` (or set them on your host) and fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. Google sign-in is hidden unless `VITE_GOOGLE_SIGNIN=1` and the Google provider is set up.

Anything added before signing in is pushed once you sign in.

### How sync works

- Every record (task, event, block, time entry, settings, focus hours, the running timer…) is one row in `records`, with its fields in `data` and a timestamp **per field** in `clock`.
- Writes land in memory, then IndexedDB, then an outbox. The outbox is pushed through `push_records`, which merges field by field (newer timestamp wins) inside one transaction, so two devices editing different fields of the same task both keep their change.
- Devices pull rows newer than their cursor and listen on Supabase Realtime, so a change shows up on the other device within a second or two. Offline edits stay in the outbox (it survives reloads) and push when the connection returns.
- Deletes are soft (`deletedAt`), so they sync too. Cleared fields are stored as `null`.
- The timer is a synced record. Phase changes are computed from timestamps, so whichever device notices a pomodoro ended writes the same values.
- Attachments go to Supabase Storage under `<user id>/…`. In local-only mode they are kept in IndexedDB on that device.

## Hosting (Cloudflare Workers)

The app is static files, served by Cloudflare Workers with `wrangler.jsonc` (assets from `dist/`, single-page-app fallback). `.nvmrc` pins Node 22.

1. Cloudflare dashboard → **Workers & Pages** → **Create application** → connect GitHub → pick this repository. Name the Worker `planner` (it must match `name` in `wrangler.jsonc`). Build command `npm run build`; deploy command `npx wrangler deploy`; choose the branch to deploy.
2. Worker → **Settings → Build → Build variables and secrets**: add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. They are inlined at build time, so redeploy after changing them.
3. The site is at `planner.<your-subdomain>.workers.dev`; set that (or your own domain) as the Site URL in Supabase.

## Quick add

| Text | Meaning |
| --- | --- |
| `due wed`, `due jan 19`, `due 1/19`, `due fri 11:59pm` | Due date |
| `do sun`, `do tomorrow` | Do day |
| `fri 7:30pm`, `do fri 7:30pm for 30m` | Do day plus a time block (default length from settings) |
| `for 30m`, `for 1h30m`, `for 1h 30m`, `for 90 min` | How long it takes (the estimate) |
| a class alias, e.g. `wr39b` | Class and its space |
| `#personal`, `#iok` | Space (matches the start of a space's name or its initials) |
| anything else | Title |

Desktop shortcuts: `n` new task, `t` today, `w` day/week, `r` routine view, `space` start or pause the timer.

## Views

- **Day**: task rail, the day's calendar, and the timer and stats panel. Opening a task replaces the panel with its page.
- **Week**: seven days with due chips, focus and tracked totals, and a Needs a day tray to drag from.
- **Routine**: only the repeating week (classes, routines and focus hours), without tasks. Paint focus hours straight onto it. **Hours for specific dates** adds an override (finals, Ramadan, travel) with its own painted week; on those dates it replaces the weekly hours everywhere, including the Screen Time text.

## Scripts

- `npm test`: unit tests (quick-add parser, task grouping, focus-hours text, and two-device sync against an in-memory server that uses the same merge rule as the SQL function).
- `npm run build`: type-check and production build (with service worker).
- `node scripts/acceptance.cjs`: browser run of the spec's acceptance checks against a running dev server on an empty profile (needs Playwright).

## Layout

```
src/
  data/      types, per-field merge, local store + outbox, Supabase remote, auth, timer, attachments
  lib/       dates (local-time only), quick-add parser, rail grouping, recurrence, focus-hours text
  ui/        desktop (rail, day calendar, week board, side panel, task page), phone, settings, setup
  dev/       sample data and seed (dev builds only)
supabase/    database migration
docs/handoff the spec, mockups, tokens and screenshots
```

## Decisions on the spec's open questions

- **Past do days**: open tasks from a past do day roll into Today automatically, with a small "from Tue" note. Easy to switch to a prompt later.
- **Per-date focus overrides**: built as date-range overrides in the routine view.

## Screen sizes

- **1180px and wider**: task list, calendar and side panel; an open task replaces the side panel.
- **900–1179px**: the same three columns, narrower; the top bar shortens the date.
- **Below 1100px**: an open task takes the task list's place, so the calendar stays in view beside it.
- **761–899px**: the side panel (timer, today so far, focus hours) slides over from a **Today** button.
- **760px and narrower**: the phone layout.

In week view the space filter, Add task and focus toggle sit on a second row below 1440px.

## Transliteration

Nunito covers the transliteration letters (ḥ ṣ ḍ ṭ ẓ ā ī ū and capitals) in every weight, but draws ʿ and ʾ with a wide gap after them. A 3 KB subset of Noto Sans (`public/fonts/translit-marks.woff2`, SIL Open Font License) is used for just those marks via `unicode-range`, so "ʿAqīdah" stays tight. Quick add capitalizes past a leading ʿ or ʾ ("ʿaqīdah review" becomes "ʿAqīdah review"). The rare ẖ falls back to the system font.

## Accessibility notes

Colour pairs were checked against WCAG AA: 4.5:1 for text, 3:1 for marks such as checkboxes and the tracked stripe. Dark mode uses the bright green `#3ecf8e`; light mode uses a deeper `#1c9a62` for marks and `#0b7a4b` for green text and buttons, because the bright green on white is under 2:1. Light-mode space-coloured text is a 15% darker shade of the space colour.
