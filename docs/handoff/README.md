# Planner: handoff for the coding agent

A personal planner that combines a to-do list, a private calendar for time blocking, focus hours and time tracking (pomodoro). It is for one user: a first-year UCI student who also takes Year 2 seminary classes at the Institute of Knowledge.

## Start here

1. Read `SPEC.md`. It holds the requirements, the rules that resolve the design questions, the data model and a phased build plan.
2. Open `mockups/01-layout-and-flows.html` in a browser for **layout and behavior**. Its colors and font are outdated (purple, Figtree), so ignore them.
3. Open `mockups/02-visual-style-soft.html` for the **visual style**. The chosen style is the **Original** tab, in both Light and Dark. The other tabs (Sunny, Pebble, Rose, Bubble) were rejected.
4. Use `design/tokens.css` for colors, fonts and radii. It is taken from the Original Soft style.
5. Use `sample-data.json` to seed a development build so screens match the mockups. Never ship it as default content.

## What's in the folder

| Path | What it is |
| --- | --- |
| `SPEC.md` | Full product spec, data model, rules, build phases, open questions |
| `design/tokens.css` | Light and dark design tokens for the Soft (Original) style |
| `sample-data.json` | The sample week used in every mockup |
| `mockups/01-layout-and-flows.html` | Interactive layout mockups: day rail (A), week board (B), phone (C), the five-step flow, the focus-hours editor, task pages and spaces |
| `mockups/02-visual-style-soft.html` | The visual style. Use the Original tab; switch Light/Dark at the top |
| `screenshots/` | Static captures of both mockups, for quick reference |

## Priorities, in one line each

- Adding a task must take one line of text. Only the title is required.
- Tasks have a **do day** (when I'll work on it) and a **due date** (deadline). Lists are organized by do day.
- The calendar is private to this app and separate from any real calendar.
- Focus hours are a **background** on the calendar, edited separately, never an event.
- UCI, Institute of Knowledge and Personal are separate **spaces**.
- Clicking a task opens a Notion-like page for notes, links, checklists and files.
- Timers log time to tasks automatically.
- Syncs between phone and laptop from the first version, and works offline.
- Nothing about the owner's schedule is built in. Classes, events, focus hours and timer lengths are all set in the app; `sample-data.json` is for development only.
