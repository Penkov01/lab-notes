# Лабораторни бележки (Lab Notes)

A personal, offline-first note-taking web app for clinical laboratory analyzers. The UI is in Bulgarian.
All data stays on the device (IndexedDB in the browser). There is no server and no tracking.

> **Status:** milestones (a)–(e) are done: local app, attachments + PDF viewer, installable offline
> app on GitHub Pages, backup, Google Drive sync. Next: (f) polish.

**App:** https://penkov01.github.io/lab-notes/

## Install

**Android (Chrome):** open the link above, then tap **Инсталирай приложението** (on the start screen
or in Настройки). If there is no button: Chrome menu (⋮) → *Install app* / *Add to Home screen*.

**Windows (Edge or Chrome):** open the link, then click **Инсталирай приложението** in the sidebar,
or the install icon at the right end of the address bar.

After the first visit the app works without internet. Each device keeps its own notes (until the
Google Drive sync milestone), so use the same device or wait for sync to share notes.

## Sync with Google Drive

Настройки → **Синхронизация с Google Drive** → **Свържи с Google**, and choose the Google account.
Use the same account on the phone and the laptop.

- Notes, photos and PDFs go to a folder **Лабораторни бележки** in that account's Google Drive
  (one file per analyzer, files in the subfolder **Файлове**). The app can only see files it created
  (scope `drive.file`).
- The app always works offline and never needs to be signed in to read or edit. Changes are sent
  a few seconds after editing, when the app opens, when the connection returns, and with
  **Синхронизирай сега** (or a tap on the sync indicator).
- Status: синхронизирано / синхронизиране… / офлайн / изисква вход / грешка, with the time of the
  last sync.
- Google's access lasts about an hour. After that the app shows **Свържи отново с Google**: one tap,
  nothing is lost meanwhile.
- If the same tab was changed on both devices before they synced, the newest note wins and the
  other one is kept under **Предишни версии** (last 5), where it can be restored.
- Deletions sync too (the trash works across devices). **Прекъсни връзката** stops syncing; notes
  stay on the device and in Drive.

Google Cloud setup (already done for this app): project "Lab Notes", Google Drive API enabled,
Google Auth Platform with audience *External*, scope `drive.file`, published *In production*, OAuth
client of type *Web application* with JavaScript origins `https://penkov01.github.io` and
`http://localhost:5173`. The client ID is in `src/config.ts` (public by design); there is no secret.

## Back up and restore

Настройки → **Резервно копие**:

- **Изтегли резервно копие** saves one `.zip` file with everything: analyzers, tabs, notes, photos,
  PDFs, the trash and settings. Keep it somewhere safe (Google Drive, a computer, a USB stick).
- **Възстанови от резервно копие** (also on the empty start screen) reads such a file. Restoring
  *adds* to what is on the device: when the same item exists on both sides, the newer version is kept,
  so restoring an old backup never overwrites newer notes. Restoring the same file twice changes nothing.
- If there has been no backup for 14 days, the app reminds you (at most once a day).

Inside the ZIP: `backup.json` (all records) and `files/<id>/<name>` (the attachment files, readable
with any ZIP tool).

## Updates

When a new version is published, the app shows **Има нова версия – Обнови**. Tap **Обнови**: unsaved
typing is saved first, then the app restarts on the new version. Notes are never touched by updates.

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
- Files per tab: photos and PDFs (several at once). On phones there is also a "Снимай" (camera)
  button. Photos are shrunk to at most 1600 px (JPEG quality 0.8, location data removed); if that
  fails the original is kept. Limit: 25 MB per file.
- Full-screen photo viewer with pinch-zoom, double-tap, swipe, download, rename and delete.
- PDF viewer built on the bundled pdf.js (page navigation, zoom, pinch), so PDFs open inside the app
  even on Android and offline.
- Google Drive sync between devices (local-first), with a status indicator and conflict history.
- Backup to one ZIP file and restore (merging by newest version), with a reminder after 14 days.
- Installable app (PWA) for Android and Windows, works offline after the first visit, and asks before
  switching to a new version.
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
| `npm run e2e`       | Playwright tests on a phone-sized and a desktop browser (incl. offline and update tests) |

First time only, for the browser tests: `npx playwright install chromium`.

## Deployment

`.github/workflows/deploy.yml` builds and publishes to GitHub Pages on every push to `main`
(repository Settings → Pages → Source: *GitHub Actions*). The app is served from `/lab-notes/`; the
Vite `base` option and the manifest `scope`/`start_url` use that path (`vite.config.ts`).

## Project layout

```
src/
  i18n/bg.ts        every user-visible string (Bulgarian); the lint rule forbids UI text elsewhere
  db/               IndexedDB schema + migrations (db.ts), data access (repo.ts), types
  lib/              colors and contrast, search (MiniSearch), rich-text helpers, ordering
  editor/           TipTap editor (loaded on demand), toolbar, autosave
  attachments/      file grid, photo viewer, PDF viewer (pdf.js loaded on demand)
  backup/           ZIP export/import (fflate, streamed), record validation, 14-day reminder
  sync/             SyncProvider interface, Google Drive provider, sync engine (record-level
                    three-way merge, tombstones, "Предишни версии"), Google sign-in, scheduler
  components/       dialogs, toasts, lists, forms
  screens/          home, analyzer, search, settings, trash, desktop sidebar
scripts/            copy-pdfjs-assets.mjs: copies pdf.js fonts/cmaps/wasm into public/pdfjs (offline)
eslint-rules/       custom rule: no hardcoded UI strings outside src/i18n/bg.ts
tests/unit/         Vitest: data layer, migrations, search, colors, autosave, dictionary
e2e/                Playwright: end-to-end flows on mobile and desktop viewports
```

## Data safety notes for developers

- Database migrations in `src/db/db.ts` are append-only. Never edit or remove an existing step;
  an app update must never lose data. `tests/unit/migrations.test.ts` checks upgrades from every
  older version.
- Attachment files are immutable (stored in the `blobs` store); renaming only changes metadata.
- Records are never hard-deleted: deletion sets `deletedAt`, and after 30 days the content is purged
  but the record (tombstone) is kept for sync.
- This repository contains code only. Personal notes live in the browser, never in the repo.
