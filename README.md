# Лабораторни бележки (Lab Notes)

A personal, offline-first note-taking web app for clinical laboratory analyzers. The UI is in Bulgarian.
All data stays on the device (IndexedDB in the browser). There is no server and no tracking.

> **Status:** milestone (a), the local app, is done. Attachments, installable PWA and GitHub Pages
> deployment, backup, and Google Drive sync come in the next milestones. Until the PWA milestone the
> app runs only on the development computer.

## What works now

- Analyzers: create, edit (name, manufacturer/model, description, color), delete to trash, reorder
  (drag the handle or use the up/down arrows).
- Every new analyzer gets the six default tabs; the template is editable in Settings.
- Tabs: add to one analyzer or to all (independent copies), rename, recolor, reorder, delete.
- Rich-text notes with autosave: headings, bold/italic/underline, highlight, lists, checklists,
  tables, links (only http, https, mailto and tel are allowed).
- Search across analyzer names, tab names and notes (case-insensitive, finds parts of words).
- Trash: items are kept 30 days, then their content is removed; a tiny marker stays so that a future
  sync knows the item was deleted.
- Light, dark and system themes. Sample analyzer for a quick look.

## Run it on your computer

Requirements: [Node.js LTS](https://nodejs.org/) (22 or newer) and git.

```sh
npm install
npm run dev
```

Open http://localhost:5173 in Chrome or Edge.

To look at it on a phone on the same Wi-Fi: `npm run dev:phone` and open the "Network" address it
prints. (Installing the app on the phone comes with the PWA milestone.)

## Scripts

| Command             | What it does                                                         |
| ------------------- | -------------------------------------------------------------------- |
| `npm run dev`       | Development server on http://localhost:5173                          |
| `npm run build`     | Type-check and build the production files into `dist/`               |
| `npm run preview`   | Serve the production build on http://localhost:4173                  |
| `npm run check`     | Type-check, lint (including the "no hardcoded UI text" rule) and unit tests |
| `npm run e2e`       | Playwright tests on a phone-sized and a desktop browser              |

First time only, for the browser tests: `npx playwright install chromium`.

## Project layout

```
src/
  i18n/bg.ts        every user-visible string (Bulgarian); the lint rule forbids UI text elsewhere
  db/               IndexedDB schema + migrations (db.ts), data access (repo.ts), types
  lib/              colors and contrast, search (MiniSearch), rich-text helpers, ordering
  editor/           TipTap editor (loaded on demand), toolbar, autosave
  components/       dialogs, toasts, lists, forms
  screens/          home, analyzer, search, settings, trash, desktop sidebar
eslint-rules/       custom rule: no hardcoded UI strings outside src/i18n/bg.ts
tests/unit/         Vitest: data layer, migrations, search, colors, autosave, dictionary
e2e/                Playwright: end-to-end flows on mobile and desktop viewports
```

## Data safety notes for developers

- Database migrations in `src/db/db.ts` are append-only. Never edit or remove an existing step;
  an app update must never lose data. `tests/unit/migrations.test.ts` checks upgrades from every
  older version.
- Records are never hard-deleted: deletion sets `deletedAt`, and after 30 days the content is purged
  but the record (tombstone) is kept for sync.
- This repository contains code only. Personal notes live in the browser, never in the repo.
