import { create } from 'zustand'
import { fetchAccount, type Account } from './google/account'
import {
  getToken,
  hasValidToken,
  initAuth,
  requestToken,
  SignInCancelled,
  signOut as gisSignOut,
} from './google/auth'
import { isDemoMode } from './google/config'
import { pickFolder, type PickedFolder } from './google/picker'
import { createDemoStore, DEMO_ROOT } from './storage/demoStore'
import { createDriveStore } from './storage/driveStore'
import { ConflictError, type DriveItem, type LoadedNote, type NoteStore } from './storage/types'

const FOLDER_KEY = 'noteit.folder'
const folderKey = (email: string) => `${FOLDER_KEY}:${email}`

export type Mode = 'loading' | 'signedOut' | 'needsFolder' | 'ready'
export type SaveStatus = 'idle' | 'unsaved' | 'saving' | 'saved' | 'error'

type State = {
  mode: Mode
  error: string | null
  store: NoteStore
  /** Signed-in Google account; null in demo mode or when signed out. */
  account: Account | null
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
  signOut: () => Promise<void>
  /** Sign in with a different Google account; each account keeps its own folder. */
  switchAccount: () => Promise<void>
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

function savedFolder(email: string): PickedFolder | null {
  try {
    let raw = localStorage.getItem(folderKey(email))
    // Folders saved before accounts were tracked belong to the first account seen.
    const legacy = localStorage.getItem(FOLDER_KEY)
    if (!raw && legacy) {
      raw = legacy
      localStorage.setItem(folderKey(email), legacy)
    }
    localStorage.removeItem(FOLDER_KEY)
    return raw ? (JSON.parse(raw) as PickedFolder) : null
  } catch {
    return null
  }
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

const emptyWorkspace = {
  folder: null,
  children: {},
  parentOf: {},
  expanded: {},
  query: '',
  selectedId: null,
  note: null,
  noteLoading: false,
  editing: false,
  saveStatus: 'idle' as SaveStatus,
  conflict: null,
}

// The open editor registers how to save its pending edits, so they can be
// written before the account (and its token) changes.
let flushEditor: (() => void) | null = null
export function registerEditorFlush(fn: (() => void) | null) {
  flushEditor = fn
}

// Saves run one at a time so versions stay in order. `versions` holds the
// last known remote version per note, which a queued save uses as its base.
let saveChain: Promise<void> = Promise.resolve()
const versions = new Map<string, string>()

export const useApp = create<State>((set, get) => ({
  mode: 'loading',
  error: null,
  store: isDemoMode ? createDemoStore() : createDriveStore(getToken),
  account: null,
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
    if (!hasValidToken()) set({ mode: 'signedOut' })
    else await enterAccount()
  },

  async signIn() {
    try {
      await requestToken()
      await enterAccount()
    } catch (e) {
      if (!(e instanceof SignInCancelled)) set({ error: message(e) })
    }
  },

  async signOut() {
    if (isDemoMode) return
    await settlePendingSaves()
    gisSignOut()
    set({ ...emptyWorkspace, account: null, mode: 'signedOut' })
  },

  async switchAccount() {
    if (isDemoMode) return
    await settlePendingSaves()
    try {
      await requestToken('select_account')
    } catch (e) {
      if (!(e instanceof SignInCancelled)) set({ error: message(e) })
      return
    }
    set({ ...emptyWorkspace, mode: 'loading' })
    await enterAccount()
  },

  async chooseFolder() {
    if (isDemoMode) return
    try {
      const folder = await pickFolder(await getToken())
      if (!folder) return
      await settlePendingSaves()
      const email = get().account?.email
      if (email) localStorage.setItem(folderKey(email), JSON.stringify(folder))
      set({ ...emptyWorkspace, folder, mode: 'ready', error: null })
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

/** Write any edits still in the editor, then wait for queued saves. */
async function settlePendingSaves() {
  useApp.getState().setEditing(false)
  flushEditor?.()
  await saveChain
}

/** After a token is obtained: load who it belongs to and that account's folder. */
async function enterAccount() {
  const { setState, getState } = useApp
  try {
    const account = await fetchAccount(await getToken())
    const folder = savedFolder(account.email)
    setState({ ...emptyWorkspace, account, folder, mode: folder ? 'ready' : 'needsFolder', error: null })
    if (folder) await getState().loadFolder(folder.id)
  } catch (e) {
    setState({ mode: 'signedOut', error: message(e) })
  }
}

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
