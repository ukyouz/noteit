# noteit

Markdown notes stored as plain `.md` files in a Google Drive folder you choose.
Notes open in a rendered, read-only view; **Edit** makes the same rendered page
editable in place, and **Done** saves it back to Drive.

## Stack

- React + TypeScript + Vite
- [Tiptap](https://tiptap.dev) with `@tiptap/markdown` for rendered view and edit
- Tailwind CSS + `@tailwindcss/typography`
- Google Identity Services (browser OAuth), Google Picker, Drive API v3
- Zustand for app state

No backend: the app runs entirely in the browser.

## Run it

```bash
npm install
npm run dev
```

Without Google settings the app runs in **demo mode** with sample notes kept in
memory (changes are lost on reload). The notes start from the `.md` files in
`demo-notes/`, read the same way as files from Drive, so copying a Drive note there
reproduces how it behaves.

## Connect Google Drive

1. In [Google Cloud Console](https://console.cloud.google.com), create a project and enable
   the **Google Drive API** and **Google Picker API**.
2. Configure the OAuth consent screen (External, testing mode is fine) and add yourself as a
   test user.
3. Create credentials:
   - **OAuth client ID** (Web application). Add `http://localhost:5173` to
     *Authorized JavaScript origins*.
   - **API key** (restrict it to the Picker API).
4. Copy `.env.example` to `.env.local` and fill in the client ID, API key and the project
   **number** (`VITE_GOOGLE_APP_ID`, shown on the project dashboard).
5. Restart `npm run dev`.

### About the Drive scope

The app requests `drive.file` by default. Google treats it as non-sensitive, so a public
launch doesn't need the security assessment that broader scopes require. It only grants
access to files the user picks or the app creates. If the files inside your picked folder
don't appear, set `VITE_GOOGLE_SCOPE=https://www.googleapis.com/auth/drive` (fine for
personal use in testing mode; a public app would need Google's verification).

### Trash

Deleted notes and folders move into a `.trash` folder inside the workspace, which the
sidebar hides. Each remembers the folder it came from and when it was deleted (as Drive
`appProperties`). When a workspace opens, anything older than the *Keep deleted notes*
setting (30 days by default) goes on to Google Drive's own trash.

### History

**History** (the clock beside a note's title) shows the note's past versions, which Google Drive
keeps itself. A bar at the top steps through them (*Prev* / *Next*, or ← / →). The page
shows what each version changed from the one before it. **Restore** saves that version as
the note's current text, a new version, so nothing is lost. Drive merges or drops old
versions after about 30 days. A folder on this computer keeps no history, so the button
is hidden there.

## Local folders

In Chrome, Edge and other Chromium browsers, **Open a folder on this computer** (on the sign-in screen, or in the account menu) uses a folder on disk as the workspace instead of Drive. Notes are read and saved in place; deleted ones go to the folder's `.trash`, then are deleted for good.

- Safari and Firefox can't write to a folder from a web page, so the option is hidden there.
- The folder opens again next time; the browser may ask for a click to allow it.
- Files have no ids of their own, so noteit keeps them in `.noteit/ids.json`. Renames and moves made in noteit keep pins and tags; a note renamed outside noteit counts as a new note.
- In development, `window.__openLocal(handle)` opens any directory handle, such as `await navigator.storage.getDirectory()`, without the picker.

## Install as an app

noteit is a PWA: in Chrome or Edge, use *Install noteit* in the address bar (Safari: *Add to Dock*). It opens in its own window and starts offline; a new version loads on the next reload. Installed in Chrome, it can also keep access to a local folder ("Allow on every visit"). `npm run build && npm run preview` serves it with the service worker, which `npm run dev` leaves out.

The app icons come from `public/pwa-icon.svg`: after changing it, run `npx pwa-assets-generator`.

## How it works

| Path | What it does |
|---|---|
| `src/storage/types.ts` | `NoteStore` interface the whole app uses |
| `src/storage/driveStore.ts` | Google Drive implementation (list, read, save with conflict check, create) |
| `src/storage/demoStore.ts` | In-memory implementation for demo mode, seeded from the `.md` files in `demo-notes/` |
| `src/google/` | Sign-in (token renewal), folder picker, config |
| `src/state.ts` | App state and actions (Zustand) |
| `src/components/NoteEditor.tsx` | One Tiptap editor for both modes; autosaves 1.5 s after typing stops |

**Images and files:** paste, drop, the toolbar's paperclip or the `/` menu uploads them to
an `attachments/` folder at the top of the notes folder (in `YYYY/MM/` subfolders unless
*Tidy uploads by month* is off in Settings). Notes link to them with paths like
`/attachments/2026/12/photo-3f9a1c.png`, so moving a note doesn't break its links. *Insert from attachments* (toolbar, or
`/` in block style) puts an earlier upload into the note.

**Conflicts:** each save first checks the file's Drive `version`. If the file changed
elsewhere, a dialog offers *Keep mine*, *Load theirs*, or *Save mine as a copy*.

**Markdown fidelity:** the editor re-serializes markdown on save, so formatting may be
normalized (for example `*` bullets become `-`). Only notes you actually edit are rewritten.

## Later: Firebase

Metadata such as tags, favorites or a search index can go in Firestore without changing the
note files. Add it alongside `NoteStore` rather than inside the components.
