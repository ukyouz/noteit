import { create } from 'zustand'
import { formatTime as format } from './formatTime'
import { useApp } from './state'
import type { Revision } from './storage/types'

/* Stepping through the open note's past versions (Drive keeps them; a folder on
   this computer has none, so its store offers no listRevisions). */

type History = {
  /** The note whose history is open; null when closed. */
  noteId: string | null
  revisions: Revision[]
  /** The version shown, an index into `revisions` (oldest first). */
  index: number
  /** Markdown of the versions read so far, by revision id. */
  texts: Record<string, string>
  loading: boolean
  restoring: boolean
  error: string | null
  open: (noteId: string) => Promise<void>
  step: (by: number) => void
  /** Show the version at `index` (oldest first). */
  goTo: (index: number) => void
  close: () => void
  restore: () => Promise<void>
}

export const useHistory = create<History>((set, get) => {
  /** Read the shown version and the one before it (for the diff), if not read yet. */
  const loadShown = async () => {
    const { noteId, revisions, index } = get()
    const store = useApp.getState().store
    if (!noteId || !store.readRevision) return
    const wanted = [revisions[index], revisions[index - 1]].filter((r) => r && get().texts[r.id] === undefined)
    if (!wanted.length) return
    set({ loading: true, error: null })
    try {
      const read = await Promise.all(wanted.map(async (r) => [r.id, await store.readRevision!(noteId, r.id)] as const))
      if (get().noteId !== noteId) return
      set((s) => ({ texts: { ...s.texts, ...Object.fromEntries(read) } }))
    } catch (e) {
      if (get().noteId === noteId) set({ error: `Couldn't read this version: ${e instanceof Error ? e.message : e}` })
    } finally {
      if (get().noteId === noteId) set({ loading: false })
    }
  }

  return {
    noteId: null,
    revisions: [],
    index: 0,
    texts: {},
    loading: false,
    restoring: false,
    error: null,

    async open(noteId) {
      const store = useApp.getState().store
      if (!store.listRevisions) return
      set({ noteId, revisions: [], index: 0, texts: {}, loading: true, error: null })
      try {
        const revisions = await store.listRevisions(noteId)
        if (get().noteId !== noteId) return
        set({ revisions, index: Math.max(0, revisions.length - 1) })
      } catch (e) {
        if (get().noteId === noteId) set({ error: `Couldn't list versions: ${e instanceof Error ? e.message : e}` })
      } finally {
        if (get().noteId === noteId) set({ loading: false })
      }
      await loadShown()
    },

    step(by) {
      get().goTo(get().index + by)
    },

    goTo(to) {
      const { revisions, index, noteId } = get()
      const next = Math.min(revisions.length - 1, Math.max(0, to))
      if (!noteId || next === index) return
      set({ index: next, error: null })
      void loadShown()
    },

    close: () => set({ noteId: null, revisions: [], texts: {}, loading: false, restoring: false, error: null }),

    async restore() {
      const { noteId, revisions, index, texts } = get()
      const rev = revisions[index]
      const text = rev && texts[rev.id]
      const app = useApp.getState()
      if (!noteId || text === undefined || app.note?.id !== noteId || index === revisions.length - 1) return
      set({ restoring: true })
      await app.save(noteId, text)
      const after = useApp.getState()
      set({ restoring: false })
      // A failed save (conflict, error) leaves its own message; stay in history.
      if (after.note?.id !== noteId || after.note.markdown !== text) return
      useApp.setState((s) => ({ loadKey: s.loadKey + 1, notice: `Restored the version from ${format(rev.modifiedTime)}.` }))
      get().close()
    },
  }
})

// Leaving the note (or the workspace) closes its history.
useApp.subscribe((s) => {
  const { noteId, close } = useHistory.getState()
  if (noteId && s.note?.id !== noteId) close()
})
