# noteit

Markdown notes stored as plain `.md` files in Google Drive, Dropbox, or a folder on your computer.
Notes open in a rendered, read-only view; **Edit** makes the same rendered page
editable in place, and **Done** saves it back to where it came from.

## Live Demo

Goto [Noteit](https://noteit.konoz.cc) for live demo!

## Stack

- React + TypeScript + Vite
- [Tiptap](https://tiptap.dev) with `@tiptap/markdown` for rendered view and edit
- Tailwind CSS + `@tailwindcss/typography`
- Google Identity Services (browser OAuth), Google Picker, Drive API v3
- Dropbox API v2 (browser OAuth with PKCE)
- Zustand for app state

No backend: the app runs entirely in the browser.

## Run it

```bash
npm install
npm run dev
```

Without Google or Dropbox settings the app runs in **demo mode** with sample notes kept in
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

The first sign-in opens a folder called **noteit** at the top of My Drive (made if missing).
Rename it, pick another folder or start a new one from the account menu.

### Staying signed in (hosted)

In the browser alone, Google's sign-in expires after about an hour and can't renew itself
in an installed app. On Cloudflare Pages, the functions in `functions/api/auth/google` keep
a refresh token in an HttpOnly cookie instead, so a user signs in once and stays signed in
across relaunches and updates. Without them (the dev server) the popup sign-in is used.

1. In the OAuth client, add `https://<your-domain>/api/auth/google/callback` to
   *Authorized redirect URIs* (and `http://localhost:8788/...` to try it with
   `npx wrangler pages dev dist`).
2. Set the server's settings on the Pages project (the secret is never in the app):

```bash
npx wrangler pages secret put GOOGLE_CLIENT_ID --project-name noteit
npx wrangler pages secret put GOOGLE_CLIENT_SECRET --project-name noteit
```

   If you set `VITE_GOOGLE_SCOPE`, also set `GOOGLE_SCOPE` to the same value.
3. Deploy. While the consent screen is in *Testing*, Google ends refresh tokens after
   7 days; publishing it needs Google's verification of the `drive` scope (see below).

### About the Drive scope

The app requests the full `drive` scope by default, so it can open any folder in Drive and
everything inside it. That's fine for personal use with the consent screen in *Testing*; a
public app needs Google's verification and security assessment for it. For a public launch
without that review, set `VITE_GOOGLE_SCOPE` and `GOOGLE_SCOPE` to
`https://www.googleapis.com/auth/drive.file`: it only grants files the user picks or the
app creates.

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

## Connect Dropbox

1. In the [Dropbox App Console](https://www.dropbox.com/developers/apps), create an app with
   **Scoped access** and **App folder** access.
2. Under *Permissions*, turn on `files.metadata.read`, `files.metadata.write`,
   `files.content.read`, `files.content.write` and `account_info.read`, and submit.
3. Under *Settings*, add `http://localhost:5173/` to *Redirect URIs* (and your site's address
   when you deploy it). It has to match the page's address, with the path.
4. Put the app key in `.env.local` as `VITE_DROPBOX_APP_KEY`. There is no secret: sign-in
   uses PKCE. Restart `npm run dev`.

With both Google and Dropbox set up, the sign-in screen offers both, and the account menu
switches between them. Sign-in leaves for Dropbox and comes back; a refresh token is kept in
this browser, so it stays signed in.

- **Workspaces** are folders in `Dropbox/Apps/noteit`. The first sign-in makes and opens
  **Main Workspace**. *Rename workspace*, *Change workspace* and *New workspace* are in the
  account menu.
- **Trash:** deleted notes go to the workspace's `.trash` folder. Where each came from and
  when is kept on the file itself, as Dropbox file properties (a `noteit-trash` template
  the app adds to your account). Past the *Keep deleted notes* setting, they go on to
  Dropbox's deleted files, which it keeps for 30 days or more.
- **History** comes from Dropbox's own versions (`files/list_revisions`), kept for 30 days
  or more depending on the plan.
- **Conflicts:** a save names the revision it started from, and Dropbox refuses it if the file
  changed since.
- **Search** uses Dropbox's search, which matches file contents only on some plans; the app
  reads the notes itself to check.

## Local folders

In Chrome, Edge and other Chromium browsers, **Open a folder on this computer** (on the sign-in screen, or in the account menu) uses a folder on disk as the workspace instead of the cloud. Notes are read and saved in place; deleted ones go to the folder's `.trash`, then are deleted for good.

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
| `src/storage/dropboxStore.ts` | Dropbox implementation, in the app folder |
| `src/storage/demoStore.ts` | In-memory implementation for demo mode, seeded from the `.md` files in `demo-notes/` |
| `src/google/` | Google sign-in (token renewal), folder picker, config |
| `src/dropbox/` | Dropbox sign-in (PKCE, refresh token), config |
| `src/cloud.ts` | The cloud services behind one shape, and which one was used last |
| `src/state.ts` | App state and actions (Zustand) |
| `src/components/NoteEditor.tsx` | One Tiptap editor for both modes; autosaves 1.5 s after typing stops |

**Images and files:** paste, drop, the toolbar's paperclip or the `/` menu uploads them to
an `attachments/` folder at the top of the notes folder (in `YYYY/MM/` subfolders unless
*Tidy uploads by month* is off in Settings). Notes link to them with paths like
`/attachments/2026/12/photo-3f9a1c.png`, so moving a note doesn't break its links. *Insert from attachments* (toolbar, or
`/` in block style) puts an earlier upload into the note.

**Conflicts:** each save first checks the file's Drive revision (or Dropbox's `rev`). If the file changed
elsewhere, a dialog offers *Keep mine*, *Load theirs*, or *Save mine as a copy*.

**Markdown fidelity:** the editor re-serializes markdown on save, so formatting may be
normalized (for example `*` bullets become `-`). Only notes you actually edit are rewritten.

## Later: Firebase

Metadata such as tags, favorites or a search index can go in Firestore without changing the
note files. Add it alongside `NoteStore` rather than inside the components.

## Deploy to Cloudflare Pages

The site is static, so it goes to Cloudflare Pages as plain files. `wrangler.toml` names
the project (`noteit`) and the folder to upload (`dist`).

1. Log in once: `npx wrangler login`.
2. Create the project once: `npx wrangler pages project create noteit --production-branch main`.
3. Deploy: `npm run deploy` (builds, then uploads `dist`). Run it again for every update.
   It reads `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` from `.env.local`; nothing to export.

The build reads `VITE_*` settings from `.env.local`, and they end up in the page, so keep
only public client IDs there. The custom domain is attached once in the dashboard
(the project → **Custom domains**). Add the site's address to Google's *Authorized JavaScript
origins* and Dropbox's *Redirect URIs* (with the trailing `/`).
