import { ConflictError, type LoadedNote, type SaveResult } from '../backends/types'
import { type LinkMap, rewriteLinks } from '../notes/noteLinks'
import * as offline from '../offline'
import { isOffline } from '../offline'
import { readNoteIds, setEntries, splitFrontmatter, withFront } from '../notes/frontmatter'
import { t } from '../i18n'
import { type GetState, type SetState, TEMP_PREFIX, bump, editorRef, message, noteCache, resolveId, versions } from './shared'
import { showCreated, touchInTree } from './tree'
import { tagHooks, tagOfItem } from '../notes/tagTree'
import { useApp } from './useApp'

/** 'offline': the latest save is kept on this device until it can reach storage. */
export type SaveStatus = 'idle' | 'unsaved' | 'saving' | 'saved' | 'offline' | 'error'


// Saves run one at a time so versions stay in order. `versions` holds the
// last known remote version per note, which a queued save uses as its base.
export let saveChain: Promise<void> = Promise.resolve()

export const uploads = new Set<Promise<unknown>>()


/** Write any edits still in the editor, then wait for queued saves. */
export async function settlePendingSaves() {
  useApp.getState().setEditing(false)
  editorRef.current?.flush()
  await Promise.allSettled([saveChain, ...uploads])
}


/** Count an upload as a pending write, so leaving the workspace waits for it. */
export function trackUpload(upload: Promise<unknown>) {
  uploads.add(upload)
  useApp.setState((s) => ({ pendingWrites: s.pendingWrites + 1 }))
  void upload
    .catch(() => {})
    .finally(() => {
      uploads.delete(upload)
      useApp.setState((s) => ({ pendingWrites: s.pendingWrites - 1 }))
    })
}


/** Resolves once the saves queued so far have finished. */
export const afterSaves = () => saveChain.then(() => {})


/**
 * Pass the links in a note through `map` and save it if any changed. The open
 * note is changed in its editor too: as an edit while editing (saved like
 * one), and otherwise saved from its own text so its formatting is kept.
 */
export async function updateNoteLinks(id: string, map: LinkMap): Promise<boolean> {
  if (id.startsWith(TEMP_PREFIX)) return false
  const s = useApp.getState()
  // An open note read without its version can't be saved from here: use the stored copy below.
  if (s.note?.id === id && editorRef.current && (s.editing || versions.has(id))) {
    editorRef.current.relink(map)
    if (s.editing) return true
    const fixed = rewriteLinks(s.note.markdown, map)
    if (fixed === s.note.markdown) return false
    useApp.setState({ note: { ...s.note, markdown: fixed } })
    await s.save(id, fixed)
    return true
  }
  // Let saves already queued for it land first, then work from the stored text.
  await saveChain
  const note = await s.store.readNote({ id, name: '', isFolder: false })
  const fixed = rewriteLinks(note.markdown, map)
  if (fixed === note.markdown) return false
  versions.set(id, note.version)
  const cached = noteCache.get(id)
  if (cached) noteCache.set(id, { ...cached, version: note.version })
  await useApp.getState().save(id, fixed)
  return true
}


export async function countOffline() {
  const root = useApp.getState().folder?.id
  useApp.setState({ offlineWrites: root ? (await offline.outbox(root)).length : 0 })
}


/** Send saves kept on this device to storage, oldest first; stops while still offline. */
export async function flushOutbox(): Promise<void> {
  const root = useApp.getState().folder?.id
  if (!root || !navigator.onLine) return
  for (const e of (await offline.outbox(root)).sort((a, b) => a.at - b.at)) {
    const step = saveChain.then(() => uploadKept(root, e))
    saveChain = step.then(
      () => {},
      () => {},
    )
    if (!(await step)) break
  }
  await countOffline()
}


/** One outbox save to storage; false when it has to wait (offline, or an error to retry). */
export async function uploadKept(root: string, e: offline.OutboxEntry): Promise<boolean> {
  const { store } = useApp.getState()
  try {
    const res = await store.saveNote(e.id, e.markdown, versions.get(e.id) ?? e.baseVersion)
    versions.set(e.id, res.version)
    touchInTree(e.id, res.modifiedTime)
    const cached = noteCache.get(e.id)
    if (cached) noteCache.set(e.id, { ...cached, markdown: e.markdown, version: res.version, modifiedTime: res.modifiedTime })
    const s = useApp.getState()
    if (s.note?.id === e.id) {
      useApp.setState({
        note: { ...s.note, markdown: e.markdown, version: res.version, modifiedTime: res.modifiedTime },
        saveStatus: s.saveStatus === 'offline' ? 'saved' : s.saveStatus,
      })
    }
  } catch (err) {
    if (isOffline(err)) return false
    const s = useApp.getState()
    if (!(err instanceof ConflictError)) {
      useApp.setState({ error: t("Couldn't upload the offline edits to “{name}”: {message}", { name: e.name, message: message(err) }) })
      return false
    }
    if (s.note?.id === e.id) {
      // The open note: the usual choice between the two versions.
      useApp.setState({ conflict: { markdown: e.markdown }, saveStatus: 'error' })
    } else {
      const title = e.name.replace(/\.(md|markdown)$/i, '') || 'Note'
      const folderId = s.parentOf[e.id] ?? root
      const { item: copy } = await store.createNote(folderId, `${title} (conflict copy).md`, e.markdown)
      showCreated(folderId, copy)
      useApp.setState({
        error: t('“{name}” changed on another device while you were offline. Your offline edits are in “{name} (conflict copy)”.', { name: title }),
      })
    }
  }
  await offline.fromOutbox(root, e.id)
  return true
}


/**
 * Change a note's frontmatter in storage (read fresh, written with its
 * version, retried on a conflict), on the save queue. The open note follows:
 * its text in view mode, the editor's frontmatter while editing. Resolves
 * whether anything changed; throws when the write fails (offline included).
 */
export function patchFront(id: string, change: (front: string) => string, read?: LoadedNote): Promise<boolean> {
  const run = async () => {
    const { store } = useApp.getState()
    for (let attempt = 0; ; attempt++) {
      // A copy just read by the caller serves the first try; a conflict reads again.
      const note = attempt === 0 && read ? read : await store.readNote({ id, name: '', isFolder: false })
      const next = withFront(note.markdown, change)
      if (next === note.markdown) return false
      let res: SaveResult
      try {
        res = await store.saveNote(id, next, note.version)
      } catch (e) {
        if (e instanceof ConflictError && attempt < 3) continue
        throw e
      }
      versions.set(id, res.version)
      const kept = { ...(noteCache.get(id) ?? note), markdown: next, version: res.version, modifiedTime: res.modifiedTime }
      if (noteCache.has(id)) noteCache.set(id, kept)
      void offline.keepNote(kept)
      const s = useApp.getState()
      if (s.note?.id === id) {
        useApp.setState({ note: { ...s.note, markdown: next, version: res.version, modifiedTime: res.modifiedTime } })
        if (s.editing) editorRef.current?.patchFront(change)
      }
      return true
    }
  }
  useApp.setState((s) => ({ pendingWrites: s.pendingWrites + 1 }))
  const step = saveChain.then(run)
  saveChain = step.then(
    () => {},
    () => {},
  )
  return step.finally(() => useApp.setState((s) => ({ pendingWrites: s.pendingWrites - 1 })))
}


export type SaveSlice = {
  saveStatus: SaveStatus
  /** Saves and note creations still in flight, including for notes no longer open. */
  pendingWrites: number
  /** Saves kept on this device (in the outbox) until they can reach storage. */
  offlineWrites: number
  /** Set when a save hit a newer remote version; holds the local text. */
  conflict: { markdown: string } | null
  markUnsaved: () => void
  /** Queue a save of `markdown` to note `id` (which may no longer be open). */
  save: (id: string, markdown: string, force?: boolean) => Promise<void>
  resolveConflict: (choice: 'mine' | 'theirs' | 'copy') => Promise<void>
}

export function createSaveSlice(set: SetState, get: GetState): SaveSlice {
  return {
    saveStatus: 'idle',
    pendingWrites: 0,
    offlineWrites: 0,
    conflict: null,
    markUnsaved: () => set({ saveStatus: 'unsaved' }),
    save(saveId, markdown, force = false) {
      // What the note held before, for the tags that changed.
      const before = noteCache.get(saveId)?.markdown ?? (get().note?.id === saveId ? get().note?.markdown : undefined)
      const run = async () => {
        let id: string
        try {
          id = await resolveId(saveId)
        } catch {
          return // Creation failed; createNote already reported it.
        }
        const base = versions.get(id)
        if (base === undefined) return
        const isOpen = () => get().note?.id === id
        if (isOpen()) set({ saveStatus: 'saving' })
        tagHooks.saving?.(id, before, markdown)
        let text = markdown
        try {
          let res: SaveResult
          try {
            res = await get().store.saveNote(id, text, base, force)
          } catch (e) {
            // Only the app writes a tag note's list of notes, so a conflict on
            // one is merged here: these edits, with the list as stored.
            if (!(e instanceof ConflictError) || tagOfItem(id, get()) === null) throw e
            // The check that found the conflict read the stored version: only its text is needed.
            const { store } = get()
            const remote =
              e.remoteVersion !== undefined && store.readNoteText
                ? { markdown: await store.readNoteText(id), version: e.remoteVersion }
                : await store.readNote({ id, name: '', isFolder: false })
            const notes = readNoteIds(splitFrontmatter(remote.markdown).front)
            const merge = (front: string) => setEntries(front, { notes })
            text = withFront(text, merge)
            if (isOpen()) editorRef.current?.patchFront(merge)
            res = await get().store.saveNote(id, text, remote.version)
          }
          versions.set(id, res.version)
          touchInTree(id, res.modifiedTime)
          const root = get().folder?.id
          if (root) void offline.fromOutbox(root, id).then(countOffline)
          const cachedNote = noteCache.get(id)
          if (cachedNote) {
            const kept = { ...cachedNote, markdown: text, version: res.version, modifiedTime: res.modifiedTime }
            noteCache.set(id, kept)
            void offline.keepNote(kept)
          }
          const note = get().note
          if (!note || note.id !== id) return
          set({
            note: { ...note, markdown: text, version: res.version, modifiedTime: res.modifiedTime },
            // Typing during the save leaves the status at 'unsaved'.
            saveStatus: get().saveStatus === 'saving' ? 'saved' : get().saveStatus,
            conflict: null,
          })
        } catch (e) {
          if (!(e instanceof ConflictError)) {
            // Keep it on this device whatever went wrong (offline, signed out, a server error), so closing the app loses nothing; it goes to storage when it can.
            const root = get().folder?.id
            const cachedNote = noteCache.get(id)
            if (root) {
              await offline.toOutbox(root, {
                id,
                name: cachedNote?.name ?? (isOpen() ? get().note?.name : '') ?? '',
                markdown: text,
                baseVersion: base,
                at: Date.now(),
              })
              await countOffline()
            }
            if (cachedNote) void offline.keepNote({ ...cachedNote, markdown: text })
            if (!isOffline(e)) set({ error: message(e), ...(isOpen() ? { saveStatus: 'error' as const } : {}) })
            else if (isOpen()) set({ saveStatus: get().saveStatus === 'saving' ? 'offline' : get().saveStatus })
          } else if (!isOpen()) set({ error: message(e) })
          else if (e instanceof ConflictError) set({ conflict: { markdown: text }, saveStatus: 'error' })
          else set({ error: message(e), saveStatus: 'error' })
        }
      }
      // Reopening the note before the save finishes shows these edits.
      const cachedNote = noteCache.get(saveId)
      if (cachedNote) noteCache.set(saveId, { ...cachedNote, markdown })
      bump(saveId, 1)
      set((s) => ({ pendingWrites: s.pendingWrites + 1 }))
      saveChain = saveChain.then(run).finally(() => {
        bump(saveId, -1)
        set((s) => ({ pendingWrites: s.pendingWrites - 1 }))
      })
      return saveChain
    },
    async resolveConflict(choice) {
      const { conflict, note } = get()
      if (!conflict || !note) return
      if (choice === 'mine') {
        await get().save(note.id, conflict.markdown, true)
        return
      }
      if (choice === 'copy') {
        const folderId = get().parentOf[note.id]
        if (folderId) {
          const base = note.name.replace(/\.(md|markdown)$/i, '')
          const { item: copy } = await get().store.createNote(folderId, `${base} (conflict copy).md`, conflict.markdown)
          showCreated(folderId, copy)
        }
      }
      // 'theirs' and 'copy': reload the remote version.
      noteCache.delete(note.id)
      const item = { id: note.id, name: note.name, isFolder: false }
      set({ selectedId: null, conflict: null, editing: false })
      await get().openNote(item)
    },
  }
}
