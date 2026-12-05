# state

One Zustand store, `useApp`, built from slices. Each slice file owns its own
fields and actions. `useApp.ts` joins them into `State`.

Import from `../state` (the `index.ts`), never from a slice file, so the
store is always built before anything uses it.

## Dependencies

Arrows show what a slice relies on. Order is by convention: it is not enforced
by types, and a few slices call "upwards" through `get()` (for example
`workspace` uses `confirmLeave` from `session` and `settlePendingSaves` from `save`).

```
                         ┌──────────────┐
                         │  workspace   │  mode, account, folder, store, source
                         │ boot/signIn/ │  (the root: everything needs `store`)
                         │ local folder │
                         └──────┬───────┘
                                │ store, folder
                                ▼
                         ┌──────────────┐
          ┌─────────────▶│     tree     │  children, parentOf, expanded
          │              │ loadFolder   │  loadFolder, reveal, pathOf, allNotes
          │              └──┬────────┬──┘
          │                 │        │
          │      tree needed│        │ tree needed
          │                 ▼        ▼
          │          ┌──────────┐  ┌──────────┐
          │          │  items   │  │  search  │  notesContaining
          │          │ create / │  │ (reads   │  searchNoteText
          │          │ move /   │  │  notes)  │
          │          │ trash    │  └────┬─────┘
          │          └────┬─────┘       │
          │               │ open/close  │ readNoteCached
          │               ▼             ▼
          │          ┌──────────────────────┐
          └──────────│       session        │  selectedId, note, editing,
        reveal/open  │ openNote / closeNote │  rawMode, loadKey, noteLoading,
                     │ edit, prompts        │  unsavedPrompt, discardPrompt
                     └──────────┬───────────┘
                                │ markdown, dirty
                                ▼
                     ┌──────────────────────┐        ┌────────────┐
                     │        save          │───────▶│  offline   │ outbox
                     │ save, conflict,      │        │ (outside   │
                     │ saveChain, flush     │        │  state)    │
                     └──────────┬───────────┘        └────────────┘
                                │ saveStatus, pendingWrites,
                                │ offlineWrites, conflict
                                ▼
                     ┌──────────────────────┐
                     │          ui          │  error, notice, sidebarOpen
                     └──────────────────────┘

   Outside state, calling in via hooks:
   tagIndex ──registers──▶ tagHooks (saving / trashed / blockDelete)   used by items + save
   tagIndex ──registers──▶ onPathsChanged                              used by tree
   noteLinking ─────reads─▶ tree, calls updateNoteLinks               (save)
```

## Files

| File | Owns |
| --- | --- |
| `useApp.ts` | the `State` type and the `useApp` store |
| `index.ts` | re-exports for the rest of the app |
| `shared.ts` | module state shared by slices: note cache, versions, editor handle, pending creates |
| `workspace.ts` | sign in/out, accounts, workspace and local folder |
| `tree.ts` | folder tree, loading, paths, `showCreated` |
| `items.ts` | create, rename, move, delete, restore |
| `session.ts` | the open note: open, close, edit, prompts |
| `save.ts` | saving, conflicts, offline outbox, `patchFront`, `updateNoteLinks` |
| `search.ts` | text search over notes |
| `ui.ts` | error, notice, sidebar |

Tag helpers (`tagNotes`, `tagOfItem`, `tagHooks`) live in `../notes/tagTree.ts`.
