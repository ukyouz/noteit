import { create } from 'zustand'
import { getToken, hasValidToken, initAuth, requestToken, signOut as gisSignOut } from './google/auth'
import { isDemoMode } from './google/config'
import { pickFolder, type PickedFolder } from './google/picker'
import { createDemoStore, DEMO_ROOT } from './storage/demoStore'
import { createDriveStore } from './storage/driveStore'
import { ConflictError, type DriveItem, type LoadedNote, type NoteStore } from './storage/types'

const FOLDER_KEY = 'noteit.folder'

export type Mode = 'loading' | 'signedOut' | 'needsFolder' | 'ready'
export type SaveStatus = 'idle' | 'unsaved' | 'saving' | 'saved' | 'error'

type State = {
  mode: Mode
  error: string | null
  store: NoteStore
  folder: PickedFolder | null
  /** Loaded folder contents, keyed by folder id. Folders load when expanded. */
  children: Record<string, DriveItem[]>
  parentOf: Record<string, string>
  expanded: Record<string, boolean>
  query: string
  sidebarOpen: boolean

  selectedId: string | null
  note: LoadedNote | null
  /** Bumped whenever a note is (re)loaded from storage, so the editor remounts. */
  loadKey: number
  noteLoading: boolean
  editing: boolean
  saveStatus: SaveStatus
  /** Set when a save hit a newer remote version; holds the local text. */
  conflict: { markdown: string } | null

  boot: () => Promise<void>
  signIn: () => Promise<void>
  signOut: () => void
  chooseFolder: () => Promise<void>
  loadFolder: (id: string) => Promise<void>
  toggleFolder: (id: string) => void
  setQuery: (q: string) => void
  setSidebarOpen: (open: boolean) => void
  openNote: (item: DriveItem) => Promise<void>
  setEditing: (editing: boolean) => void
  markUnsaved: () => void
  /** Queue a save of `markdown` to note `id` (which may no longer be open). */
  save: (id: string, markdown: string, force?: boolean) => Promise<void>
  resolveConflict: (choice: 'mine' | 'theirs' | 'copy') => Promise<void>
  createNote: (folderId: string, name: string) => Promise<void>
  dismissError: () => void
}

function savedFolder(): PickedFolder | null {
  try {
    const raw = localStorage.getItem(FOLDER_KEY)
    return raw ? (JSON.parse(raw) as PickedFolder) : null
  } catch {
    return null
  }
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

// Saves run one at a time so versions stay in order. `versions` holds the
// last known remote version per note, which a queued save uses as its base.
let saveChain: Promise<void> = Promise.resolve()
const versions = new Map<string, string>()

export const useApp = create<State>((set, get) => ({
  mode: 'loading',
  error: null,
  store: isDemoMode ? createDemoStore() : createDriveStore(getToken),
  folder: null,
  children: {},
  parentOf: {},
  expanded: {},
  query: '',
  sidebarOpen: false,
  selectedId: null,
  note: null,
  loadKey: 0,
  noteLoading: false,
  editing: false,
  saveStatus: 'idle',
  conflict: null,

  async boot() {
    if (isDemoMode) {
      set({ folder: DEMO_ROOT, mode: 'ready' })
      await get().loadFolder(DEMO_ROOT.id)
      return
    }
    try {
      await initAuth()
    } catch (e) {
      set({ mode: 'signedOut', error: message(e) })
      return
    }
    const folder = savedFolder()
    if (!hasValidToken()) set({ mode: 'signedOut', folder })
    else if (!folder) set({ mode: 'needsFolder' })
    else {
      set({ mode: 'ready', folder })
      await get().loadFolder(folder.id)
    }
  },

  async signIn() {
    try {
      await requestToken()
      const folder = get().folder ?? savedFolder()
      if (!folder) {
        set({ mode: 'needsFolder', error: null })
        return
      }
      set({ mode: 'ready', folder, error: null })
      await get().loadFolder(folder.id)
    } catch (e) {
      set({ error: message(e) })
    }
  },

  signOut() {
    if (!isDemoMode) gisSignOut()
    set({ mode: isDemoMode ? 'ready' : 'signedOut', note: null, selectedId: null, editing: false })
  },

  async chooseFolder() {
    if (isDemoMode) return
    try {
      const folder = await pickFolder(await getToken())
      if (!folder) return
      localStorage.setItem(FOLDER_KEY, JSON.stringify(folder))
      set({
        folder,
        mode: 'ready',
        children: {},
        parentOf: {},
        expanded: {},
        note: null,
        selectedId: null,
        editing: false,
        error: null,
      })
      await get().loadFolder(folder.id)
    } catch (e) {
      set({ error: message(e) })
    }
  },

  async loadFolder(id) {
    try {
      const items = await get().store.listChildren(id)
      set((s) => ({
        children: { ...s.children, [id]: items },
        parentOf: { ...s.parentOf, ...Object.fromEntries(items.map((i) => [i.id, id])) },
      }))
    } catch (e) {
      set({ error: message(e) })
    }
  },

  toggleFolder(id) {
    const open = !get().expanded[id]
    set((s) => ({ expanded: { ...s.expanded, [id]: open } }))
    if (open && !get().children[id]) void get().loadFolder(id)
  },

  setQuery: (query) => set({ query }),
  setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),

  async openNote(item) {
    if (get().selectedId === item.id) {
      set({ sidebarOpen: false })
      return
    }
    await saveChain
    set({ selectedId: item.id, noteLoading: true, editing: false, sidebarOpen: false, conflict: null })
    try {
      const note = await get().store.readNote(item)
      if (get().selectedId !== item.id) return
      versions.set(note.id, note.version)
      set((s) => ({ note, loadKey: s.loadKey + 1, saveStatus: 'idle' }))
    } catch (e) {
      set({ error: message(e) })
    } finally {
      if (get().selectedId === item.id) set({ noteLoading: false })
    }
  },

  setEditing: (editing) => set({ editing }),
  markUnsaved: () => set({ saveStatus: 'unsaved' }),

  save(id, markdown, force = false) {
    const run = async () => {
      const base = versions.get(id)
      if (base === undefined) return
      const isOpen = () => get().note?.id === id
      if (isOpen()) set({ saveStatus: 'saving' })
      try {
        const res = await get().store.saveNote(id, markdown, base, force)
        versions.set(id, res.version)
        const note = get().note
        if (!note || note.id !== id) return
        set({
          note: { ...note, markdown, version: res.version, modifiedTime: res.modifiedTime },
          // Typing during the save leaves the status at 'unsaved'.
          saveStatus: get().saveStatus === 'saving' ? 'saved' : get().saveStatus,
          conflict: null,
        })
      } catch (e) {
        if (!isOpen()) set({ error: message(e) })
        else if (e instanceof ConflictError) set({ conflict: { markdown }, saveStatus: 'error' })
        else set({ error: message(e), saveStatus: 'error' })
      }
    }
    saveChain = saveChain.then(run)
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
        await get().store.createNote(folderId, `${base} (conflict copy).md`, conflict.markdown)
        await get().loadFolder(folderId)
      }
    }
    // 'theirs' and 'copy': reload the remote version.
    const item = { id: note.id, name: note.name, isFolder: false }
    set({ selectedId: null, conflict: null, editing: false })
    await get().openNote(item)
  },

  async createNote(folderId, name) {
    const fileName = /\.(md|markdown)$/i.test(name) ? name : `${name}.md`
    try {
      const title = fileName.replace(/\.(md|markdown)$/i, '')
      const item = await get().store.createNote(folderId, fileName, `# ${title}\n`)
      await get().loadFolder(folderId)
      set((s) => ({ expanded: { ...s.expanded, [folderId]: true } }))
      await get().openNote(item)
      set({ editing: true })
    } catch (e) {
      set({ error: message(e) })
    }
  },

  dismissError: () => set({ error: null }),
}))

/** Folder names from the picked root down to the item, for the breadcrumb. */
export function pathOf(id: string, s: Pick<State, 'parentOf' | 'children' | 'folder'>): string[] {
  const names: string[] = []
  let cur = s.parentOf[id]
  while (cur && cur !== s.folder?.id) {
    const parent = s.parentOf[cur]
    const item = parent ? s.children[parent]?.find((i) => i.id === cur) : undefined
    if (!item) break
    names.unshift(item.name)
    cur = parent
  }
  return names
}
