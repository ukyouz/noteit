import { type DriveItem, type LoadedNote } from '../backends/types'
import * as offline from '../offline'
import { isOffline } from '../offline'
import { t } from '../i18n'
import { useSettings } from '../settings'
import { type GetState, type SetState, TEMP_PREFIX, editorRef, message, noteCache, resolveId, savingIds, versions } from './shared'
import { useApp } from './useApp'

export type LeaveChoice = 'save' | 'discard' | 'cancel'


export let answerPrompt: ((choice: LeaveChoice) => void) | null = null

export let answerDiscard: ((discard: boolean) => void) | null = null


/**
 * Before leaving the open note: with unsaved edits, save them (auto save on)
 * or ask whether to save (auto save off). Resolves false if the user cancels.
 */
export async function confirmLeave(): Promise<boolean> {
  const editor = editorRef.current
  if (!editor?.isDirty()) return true
  if (useSettings.getState().autoSave) {
    editor.flush()
    return true
  }
  const name = useApp.getState().note?.name ?? 'this note'
  const choice = await new Promise<LeaveChoice>((resolve) => {
    answerPrompt?.('cancel')
    answerPrompt = resolve
    useApp.setState({ unsavedPrompt: { name } })
  })
  answerPrompt = null
  useApp.setState({ unsavedPrompt: null })
  if (choice === 'cancel') return false
  if (choice === 'save') editor.flush()
  else {
    editor.discard()
    useApp.setState({ saveStatus: 'idle' })
  }
  return true
}


/** The note as this device last saved or read it, if that's still the version it knows of. */
export function heldNote(id: string): LoadedNote | undefined {
  const held = noteCache.get(id)
  return held && held.version === versions.get(id) ? held : undefined
}


/** A note read without its version (`textOnly`), which must be fetched before it can be saved. */
export const needsVersion = (note: LoadedNote) => !note.version && !note.id.startsWith(TEMP_PREFIX)


/** Fetch the open note's version (and its text, as of that version), then start editing it. */
export async function fetchVersionThenEdit(id: string) {
  const isCurrent = () => useApp.getState().note?.id === id
  useApp.setState({ noteLoading: true })
  try {
    const note = await useApp.getState().store.readNote({ id, name: '', isFolder: false })
    if (!isCurrent()) return
    noteCache.set(id, note)
    versions.set(id, note.version)
    void offline.keepNote(note)
    const changed = useApp.getState().note?.markdown !== note.markdown
    useApp.setState((s) => ({
      note,
      editing: true,
      ...(changed ? { loadKey: s.loadKey + 1, notice: t('This note changed since you opened it. Showing its newest text.') } : {}),
    }))
  } catch (e) {
    if (isCurrent()) useApp.setState({ error: t("Couldn't get this note ready to edit. Try again. ({message})", { message: message(e) }) })
  } finally {
    if (isCurrent()) useApp.setState({ noteLoading: false })
  }
}


/**
 * Read a note from storage, or (offline) as last seen on this device.
 * `textOnly` skips its version where the store allows (one request instead of two).
 */
export async function readStored(item: DriveItem, textOnly = false): Promise<LoadedNote> {
  try {
    const { store } = useApp.getState()
    let note: LoadedNote
    if (textOnly && store.readNoteText) {
      const [markdown, kept] = await Promise.all([
        store.readNoteText(item.id),
        offline.keptNote(item.id).catch(() => undefined),
      ])
      // Unchanged since this device kept it: that copy's version still holds,
      // so it stays editable (offline too) without asking for the version.
      const version = kept?.markdown === markdown ? kept.version : ''
      note = { id: item.id, name: item.name, markdown, version, modifiedTime: item.modifiedTime }
    } else {
      note = await store.readNote(item)
    }
    void offline.keepNote(note)
    return note
  } catch (e) {
    if (!isOffline(e)) throw e
    const kept = await offline.keptNote(item.id)
    if (!kept) throw new Error(t('This note isn’t available offline. Notes opened before are.'))
    return kept
  }
}


/** A note's text as last seen this session, or read from storage. */
export async function readNoteCached(item: DriveItem): Promise<LoadedNote> {
  const cached = noteCache.get(item.id)
  if (cached) return cached
  const note = await readStored(item)
  noteCache.set(note.id, note)
  if (!versions.has(note.id)) versions.set(note.id, note.version)
  return note
}


export type SessionSlice = {
  selectedId: string | null
  note: LoadedNote | null
  /** Bumped whenever a note is (re)loaded from storage, so the editor remounts. */
  loadKey: number
  noteLoading: boolean
  /** The open note's text loaded but its version didn't, so it can't be edited (saves need the version). */
  noteReadOnly: boolean
  editing: boolean
  /** While editing: show the note's markdown as plain text instead of the rich editor. */
  rawMode: boolean
  /** Asking whether to save edits before leaving the note (auto save off). */
  unsavedPrompt: { name: string } | null
  /** Asking whether to throw away unsaved edits when cancelling edit mode. */
  discardPrompt: { name: string } | null

  /** Close the open note (after the unsaved-edits check), back to the welcome page. */
  closeNote: () => Promise<void>
  openNote: (item: DriveItem) => Promise<void>
  setEditing: (editing: boolean) => void
  setRawMode: (raw: boolean) => void
  /**
   * Leave edit mode without saving: unsaved edits are dropped (after asking)
   * and the note goes back to how it was last saved.
   */
  cancelEditing: () => Promise<void>
  answerDiscardPrompt: (discard: boolean) => void
  answerUnsavedPrompt: (choice: LeaveChoice) => void
}

export function createSessionSlice(set: SetState, get: GetState): SessionSlice {
  return {
    selectedId: null,
    note: null,
    loadKey: 0,
    noteLoading: false,
    noteReadOnly: false,
    editing: false,
    rawMode: useSettings.getState().plainText,
    unsavedPrompt: null,
    discardPrompt: null,
    async closeNote() {
      if (!get().note && !get().selectedId) return
      if (!(await confirmLeave())) return
      set({ selectedId: null, note: null, editing: false, saveStatus: 'idle', conflict: null, sidebarOpen: false })
    },
    async openNote(item) {
      if (get().selectedId === item.id) {
        set({ sidebarOpen: false })
        return
      }
      if (!(await confirmLeave())) return
      // Show a note opened before right away; otherwise a blank page under its
      // name, with a spinner, until it loads (not the last note's text).
      const cached = noteCache.get(item.id)
      set((s) => ({
        selectedId: item.id,
        editing: false,
        sidebarOpen: false,
        conflict: null,
        saveStatus: 'idle',
        noteReadOnly: false,
        ...(cached ? { note: cached, loadKey: s.loadKey + 1, noteLoading: false } : { note: null, noteLoading: true }),
      }))
      // A note still being created is selected under its temporary id, which is
      // swapped for the real one when creation finishes.
      const isCurrent = (realId: string) => get().selectedId === item.id || get().selectedId === realId
      let realId = item.id
      try {
        realId = await resolveId(item.id)
        // A save in flight means the cached copy is the newest there is.
        if (cached && savingIds.has(realId)) return
        // Opened before: download it again only if it changed since, and then
        // only its text (the check just read its details).
        const { store } = get()
        let changed: LoadedNote | undefined
        if (cached && store.readNoteMeta) {
          try {
            const meta = await store.readNoteMeta(realId)
            if (meta.version === cached.version) return
            if (store.readNoteText) {
              changed = { ...meta, markdown: await store.readNoteText(realId) }
              void offline.keepNote(changed)
            }
          } catch (e) {
            if (isOffline(e)) return // The copy held is all there is.
            throw e
          }
        }
        // Not opened before: only its text, for reading. Its version (needed to
        // save) is fetched when editing starts.
        const note = changed ?? (await readStored({ ...item, id: realId }, true))
        if (!isCurrent(realId)) return
        const shown = get().note
        // Cache was current.
        if (shown?.id === note.id && shown.version === note.version && shown.markdown === note.markdown) return
        // Started editing the cached copy meanwhile: keep it. Its save will
        // report a conflict if the file really changed elsewhere.
        if (shown?.id === note.id && (get().editing || get().saveStatus !== 'idle')) return
        noteCache.set(note.id, note)
        if (note.version) versions.set(note.id, note.version)
        set((s) => ({ note, loadKey: s.loadKey + 1, saveStatus: 'idle' }))
      } catch (e) {
        set({ error: message(e) })
      } finally {
        if (isCurrent(realId)) set({ noteLoading: false })
      }
    },
    // Edit mode always starts in the rich editor.
    setEditing: (editing) => {
      const s = get()
      if (editing && !s.editing) {
        // Saves need the note's version, which may still be loading.
        if (s.noteLoading || s.noteReadOnly) return
        // Opened for reading only: fetch its version first.
        if (s.note && needsVersion(s.note)) {
          void fetchVersionThenEdit(s.note.id)
          return
        }
      }
      set({ editing })
    },
    setRawMode: (rawMode) => {
      // Remembered on this device, so the next note opens in the same mode.
      useSettings.getState().setPlainText(rawMode)
      set({ rawMode })
    },
    async cancelEditing() {
      const { note, editing } = get()
      if (!editing || !note) return
      const editor = editorRef.current
      if (!editor?.isDirty()) {
        set({ editing: false })
        return
      }
      const discard = await new Promise<boolean>((resolve) => {
        answerDiscard?.(false)
        answerDiscard = resolve
        set({ discardPrompt: { name: note.name } })
      })
      answerDiscard = null
      set({ discardPrompt: null })
      if (!discard) return
      editor.discard()
      // Reload the editor from the last saved text (or a save still on its way).
      const s = get()
      if (s.note?.id !== note.id) return
      const saved = noteCache.get(note.id) ?? s.note
      set({
        note: { ...s.note, markdown: saved.markdown },
        loadKey: s.loadKey + 1,
        editing: false,
        saveStatus: s.saveStatus === 'unsaved' ? 'idle' : s.saveStatus,
      })
    },
    answerDiscardPrompt: (discard) => answerDiscard?.(discard),
    answerUnsavedPrompt: (choice) => answerPrompt?.(choice),
  }
}
