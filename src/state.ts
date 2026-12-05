import { create } from 'zustand'
import type { Account } from './cloud/account'
import { isCloud, isDemoMode, lastCloud, providers, rememberCloud, type CloudSource } from './cloud/cloud'
import { finishSignIn, isSignInReturn } from './cloud/dropbox/auth'
import { hasDropbox } from './cloud/dropbox/config'
import { initAuth, SignInCancelled } from './cloud/google/auth'
import { hasGoogle } from './cloud/google/config'
import { pickFolder, type PickedFolder } from './cloud/google/picker'
import { useSettings } from './settings'
import { createDemoStore, DEMO_ROOT } from './storage/demoStore'
import { openLocalStore } from './storage/localStore'
import { hasPermission, pickLocalFolder } from './cloud/localFolder'
import { ATTACHMENTS_DIR } from './notes/attachmentPaths'
import { ConflictError, isMarkdownName, type DriveItem, type LoadedNote, type NoteStore, type SaveResult, type TrashedItem } from './storage/types'
import { rewriteLinks, type LinkMap } from './notes/noteLinks'
import { readNoteIds, sameTag, setEntries, splitFrontmatter, withFront } from './notes/frontmatter'
import * as offline from './offline'
import { isOffline } from './offline'
import { t } from './i18n'

const FOLDER_KEY = 'noteit.folder'
/** Each account keeps its workspace; Google's key has no prefix, as before Dropbox. */
const folderKey = (source: CloudSource, email: string) =>
  source === 'googleDrive' ? `${FOLDER_KEY}:${email}` : `${FOLDER_KEY}:${source}:${email}`

/** 'reconnect': a folder on this computer was open last time, and the browser wants a click to allow it again. */
export type Mode = 'loading' | 'signedOut' | 'needsFolder' | 'reconnect' | 'ready'
/** Where the workspace lives: a cloud service, a folder on this computer, or the in-memory demo. */
export type Source = CloudSource | 'local' | 'demo'
/** 'offline': the latest save is kept on this device until it can reach storage. */
export type SaveStatus = 'idle' | 'unsaved' | 'saving' | 'saved' | 'offline' | 'error'

type State = {
  mode: Mode
  error: string | null
  /** Something the user should know that isn't an error, such as a name changed to avoid a clash. */
  notice: string | null
  store: NoteStore
  source: Source
  /** The folder on this computer waiting to be allowed again (mode 'reconnect'). */
  reconnectName: string | null
  /** Signed-in cloud account; null in demo mode, a local folder, or when signed out. */
  account: Account | null
  folder: PickedFolder | null
  /** Loaded folder contents, keyed by folder id. Folders load when expanded. */
  children: Record<string, DriveItem[]>
  parentOf: Record<string, string>
  expanded: Record<string, boolean>
  /** Notes and folders on their way to .trash: still listed (struck through) until it's done. */
  deleting: Record<string, true>
  /** The note the address names, by its path, while it's found and opened (on first load, back or forward). */
  pendingNote: string[] | null
  sidebarOpen: boolean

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
  saveStatus: SaveStatus
  /** Saves and note creations still in flight, including for notes no longer open. */
  pendingWrites: number
  /** Saves kept on this device (in the outbox) until they can reach storage. */
  offlineWrites: number
  /** Set when a save hit a newer remote version; holds the local text. */
  conflict: { markdown: string } | null
  /** Asking whether to save edits before leaving the note (auto save off). */
  unsavedPrompt: { name: string } | null
  /** Asking whether to throw away unsaved edits when cancelling edit mode. */
  discardPrompt: { name: string } | null

  boot: () => Promise<void>
  /** Sign in to a cloud service and open that account's workspace. */
  signIn: (source: CloudSource) => Promise<void>
  signOut: () => Promise<void>
  /** Sign in with a different account of the same service; each account keeps its own folder. */
  switchAccount: () => Promise<void>
  /** Move to the other cloud service, signing in there if needed. */
  switchCloud: (source: CloudSource) => Promise<void>
  /** Google: its folder picker. Dropbox: the list of workspaces in the app folder. */
  chooseFolder: () => Promise<void>
  /** The Dropbox workspace list is open. */
  choosingWorkspace: boolean
  closeWorkspaceChooser: () => void
  /** Create a new folder at the top of My Drive (or Dropbox's app folder) and use it as the notes folder. */
  createNotesFolder: (name: string) => Promise<void>
  /** Show the "choose your notes folder" screen, to pick or start another workspace. */
  newWorkspace: () => Promise<void>
  /** Leave that screen for the workspace still open behind it. */
  backToWorkspace: () => void
  /** Give the open cloud workspace's folder a new name. */
  renameWorkspace: (name: string) => Promise<void>
  /** Pick a folder on this computer and open it as the workspace. */
  openLocalFolder: () => Promise<void>
  /** Allow the folder from last time again (mode 'reconnect') and open it. */
  reopenLocalFolder: () => Promise<void>
  /** Leave the folder on this computer for Google Drive (or the demo). */
  closeLocalFolder: () => Promise<void>
  /** Switch the workspace to `folder` and remember it for this account. */
  openWorkspace: (folder: PickedFolder) => Promise<void>
  loadFolder: (id: string) => Promise<void>
  toggleFolder: (id: string) => void
  /** Load every folder under the picked one that isn't loaded yet, so search sees all notes. */
  loadAllFolders: () => Promise<void>
  /** Expand the folders around an item so the sidebar shows it. */
  revealItem: (id: string) => void
  setSidebarOpen: (open: boolean) => void
  openNote: (item: DriveItem) => Promise<void>
  /** Close the open note (after the unsaved-edits check), back to the welcome page. */
  closeNote: () => Promise<void>
  setEditing: (editing: boolean) => void
  setRawMode: (raw: boolean) => void
  /**
   * Leave edit mode without saving: unsaved edits are dropped (after asking)
   * and the note goes back to how it was last saved.
   */
  cancelEditing: () => Promise<void>
  answerDiscardPrompt: (discard: boolean) => void
  /**
   * Delete a note or folder (with everything in it) at once, into the
   * workspace's .trash folder. Resolves true once it is deleted.
   */
  deleteItem: (id: string) => Promise<boolean>
  /** Bring a note or folder back from the trash into its folder. Resolves true once restored. */
  restoreItem: (item: TrashedItem) => Promise<boolean>
  /**
   * Rename the open note, keeping its extension (".md" is added when `name`
   * has none). Shown at once, done in the background; false (with an error
   * shown) when the name can't be used.
   */
  renameNote: (name: string) => boolean
  markUnsaved: () => void
  /** Queue a save of `markdown` to note `id` (which may no longer be open). */
  save: (id: string, markdown: string, force?: boolean) => Promise<void>
  resolveConflict: (choice: 'mine' | 'theirs' | 'copy') => Promise<void>
  /**
   * Show and open a new note at once, then create the file in the background.
   * The note has a temporary id until storage returns the real one.
   */
  createNote: (folderId: string, name: string) => void
  /** Show a new folder at once and create it in the background, like createNote. */
  createFolder: (parentId: string, name: string) => void
  /** Move a note or folder into another folder; shown at once, done in the background. */
  moveItem: (id: string, toFolderId: string) => void
  /** Whether `id` may be dropped into `folderId` (not itself, its own folder, or inside itself). */
  canMove: (id: string, folderId: string) => boolean
  dismissError: () => void
  dismissNotice: () => void
  answerUnsavedPrompt: (choice: LeaveChoice) => void
}

export type LeaveChoice = 'save' | 'discard' | 'cancel'

function savedFolder(source: CloudSource, email: string): PickedFolder | null {
  try {
    let raw = localStorage.getItem(folderKey(source, email))
    // Folders saved before accounts were tracked belong to the first Google account seen.
    const legacy = localStorage.getItem(FOLDER_KEY)
    if (!raw && legacy && source === 'googleDrive') {
      raw = legacy
      localStorage.setItem(folderKey(source, email), legacy)
      localStorage.removeItem(FOLDER_KEY)
    }
    return raw ? (JSON.parse(raw) as PickedFolder) : null
  } catch {
    return null
  }
}

const message = (e: unknown) => (isOffline(e) ? t('You’re offline. Try again once you’re back online.') : e instanceof Error ? e.message : String(e))

const emptyWorkspace = {
  folder: null,
  children: {},
  parentOf: {},
  expanded: {},
  deleting: {},
  selectedId: null,
  note: null,
  noteLoading: false,
  noteReadOnly: false,
  editing: false,
  saveStatus: 'idle' as SaveStatus,
  conflict: null,
}

// The open editor registers how to save or drop its pending edits, so the app
// can deal with them before leaving the note or changing account.
type EditorHandle = {
  isDirty: () => boolean
  flush: () => void
  discard: () => void
  /** Pass every link in the editor through `map` (an edit, when editing). */
  relink: (map: LinkMap) => void
  /** Change the frontmatter the editor holds, after it was changed in storage (not an edit). */
  patchFront: (change: (front: string) => string) => void
}
let activeEditor: EditorHandle | null = null
export function registerEditor(handle: EditorHandle | null) {
  activeEditor = handle
}

let answerPrompt: ((choice: LeaveChoice) => void) | null = null
let answerDiscard: ((discard: boolean) => void) | null = null

/**
 * Before leaving the open note: with unsaved edits, save them (auto save on)
 * or ask whether to save (auto save off). Resolves false if the user cancels.
 */
async function confirmLeave(): Promise<boolean> {
  const editor = activeEditor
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

// Saves run one at a time so versions stay in order. `versions` holds the
// last known remote version per note, which a queued save uses as its base.
let saveChain: Promise<void> = Promise.resolve()
const versions = new Map<string, string>()

// Notes opened this session, so switching back to one shows it instantly. Kept
// up to date by saves; refreshed from storage in the background on open.
const noteCache = new Map<string, LoadedNote>()

/** Folder listings in flight, so a second ask for the same folder waits on the first. */
const folderLoads = new Map<string, Promise<void>>()

/**
 * Load a folder's contents unless they're loaded or being loaded already.
 * (loadFolder itself always lists again, for after a change.)
 */
/**
 * A folder's items as the tree shows them: folders starting with "." (like
 * .noteit) hold the app's own files, and the root's attachments folder holds
 * uploads, not notes.
 */
function treeItems(id: string, items: DriveItem[], rootId: string | undefined): DriveItem[] {
  return items.filter(
    (i) => !(i.isFolder && (i.name.startsWith('.') || (id === rootId && i.name === ATTACHMENTS_DIR))),
  )
}

export function loadFolderOnce(id: string): Promise<void> {
  const inFlight = folderLoads.get(id)
  if (inFlight) return inFlight
  return useApp.getState().children[id] ? Promise.resolve() : useApp.getState().loadFolder(id)
}
// Saves queued or running, per note id.
const savingIds = new Map<string, number>()
const bump = (id: string, by: number) => {
  const n = (savingIds.get(id) ?? 0) + by
  if (n > 0) savingIds.set(id, n)
  else savingIds.delete(id)
}

function forgetNotes() {
  noteCache.clear()
}

// Notes still being created in the background: temporary id -> real id.
const pendingCreates = new Map<string, Promise<string>>()
export const TEMP_PREFIX = 'pending:'

/** The folder tree as it stood at some moment. */
export type TreeSnapshot = Pick<State, 'folder' | 'children' | 'parentOf'>
const snapshot = ({ folder, children, parentOf }: TreeSnapshot): TreeSnapshot => ({ folder, children, parentOf })

// Told when a note or folder has a new name or place in storage, with the tree
// as it was before, so links to and from the notes involved can follow.
type PathsHandler = (before: TreeSnapshot, id: string) => void
const pathHandlers = new Set<PathsHandler>()
export function onPathsChanged(handler: PathsHandler) {
  pathHandlers.add(handler)
}
const pathsChanged = (before: TreeSnapshot, id: string) => pathHandlers.forEach((h) => h(before, id))

/** How tags (src/tagIndex.ts) follow what happens to notes. */
export const tagHooks: {
  /** Note `id` is about to be saved with `after` (it held `before`). */
  saving?: (id: string, before: string | undefined, after: string) => void
  /** Why `id` (a note or folder) can't be deleted, or null when it can. */
  blockDelete?: (id: string) => Promise<string | null>
  /** Note `id` went to the trash; `markdown` is its text when known. */
  trashed?: (id: string, markdown: string | undefined) => void
} = {}

// A walk over all folders already running, shared by concurrent callers.
let loadingAll: Promise<void> | null = null
const LOAD_BATCH = 6

/** The real id for a note, waiting for its creation to finish if needed. */
async function resolveId(id: string): Promise<string> {
  return pendingCreates.get(id) ?? id
}

type Tree = Pick<State, 'children' | 'parentOf'>

/** Swap an item (looked up by id, wherever it is now) for another in its folder's list. */
function replaceInTree(s: Tree, id: string, next: DriveItem): Tree {
  const parent = s.parentOf[id]
  if (!parent) return s
  const parentOf = { ...s.parentOf, [next.id]: parent }
  if (next.id !== id) delete parentOf[id]
  return {
    children: { ...s.children, [parent]: (s.children[parent] ?? []).map((i) => (i.id === id ? next : i)) },
    parentOf,
  }
}

/** Give a saved note its new modified time in the tree, so sorting by it stays current. */
function touchInTree(id: string, modifiedTime: string | undefined) {
  if (!modifiedTime) return
  useApp.setState((s) => {
    const parent = s.parentOf[id]
    const list = parent && s.children[parent]
    if (!list) return {}
    return { children: { ...s.children, [parent]: list.map((i) => (i.id === id ? { ...i, modifiedTime } : i)) } }
  })
}

function removeFromTree(s: Tree, id: string): Tree {
  const parent = s.parentOf[id]
  if (!parent) return s
  const parentOf = { ...s.parentOf }
  delete parentOf[id]
  return { children: { ...s.children, [parent]: (s.children[parent] ?? []).filter((i) => i.id !== id) }, parentOf }
}

/** Put an item into a folder's list (if that folder is loaded) and record its parent. */
function addToTree(s: Tree, folderId: string, item: DriveItem): Tree {
  const list = s.children[folderId]
  return {
    children: list ? { ...s.children, [folderId]: [...list, item].sort(byFolderThenName) } : s.children,
    parentOf: { ...s.parentOf, [item.id]: folderId },
  }
}

/** Show an item just created in storage in its (loaded) folder, without listing the folder again. */
export function showCreated(folderId: string, item: DriveItem) {
  useApp.setState((s) => {
    const tree = addToTree(s, folderId, item)
    // A new folder is empty: nothing to list.
    return item.isFolder ? { ...tree, children: { ...tree.children, [item.id]: [] } } : tree
  })
}

/** The note as this device last saved or read it, if that's still the version it knows of. */
export function heldNote(id: string): LoadedNote | undefined {
  const held = noteCache.get(id)
  return held && held.version === versions.get(id) ? held : undefined
}

/** Whether an item other than `exceptId` in `siblings` is already called `name` (case ignored). */
const nameTaken = (siblings: DriveItem[] | undefined, name: string, exceptId?: string) =>
  !!siblings?.some((i) => i.id !== exceptId && i.name.toLowerCase() === name.toLowerCase())

/** `name`, or "name 2", "name 3"… (before the extension) when a sibling already has it. */
function freeName(siblings: DriveItem[] | undefined, name: string, exceptId?: string): string {
  const [, base, ext = ''] = name.match(/^(.*?)(\.(?:md|markdown))?$/i) ?? [name, name]
  let candidate = name
  for (let n = 2; nameTaken(siblings, candidate, exceptId); n++) candidate = `${base} ${n}${ext}`
  return candidate
}

const shownName = (name: string) => name.replace(/\.(md|markdown)$/i, '')

/** Tells the user `name` became `final` because the folder already had one called that. */
const renamedNotice = (name: string, final: string, done: 'restored' | 'renamed' | 'moved') =>
  t(
    done === 'restored'
      ? '“{name}” was restored as “{final}”: that folder already has something called “{name}”.'
      : done === 'renamed'
        ? '“{name}” was renamed as “{final}”: that folder already has something called “{name}”.'
        : '“{name}” was moved as “{final}”: that folder already has something called “{name}”.',
    { name: shownName(name), final: shownName(final) },
  )

const byFolderThenName = (a: DriveItem, b: DriveItem) =>
  Number(b.isFolder) - Number(a.isFolder) ||
  a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })

/** The page's one startup, shared by every call to boot(). */
let booting: Promise<void> | null = null

/** Used when no cloud service is configured. */
const demoStore = createDemoStore()
const firstCloud = lastCloud()

/** Open `handle` as the workspace, after what's pending in the current one is saved. */
async function enterLocalFolder(handle: FileSystemDirectoryHandle) {
  await settlePendingSaves()
  const { store, rootId } = await openLocalStore(handle)
  await offline.keepLocalFolder({ handle })
  useApp.setState({ store, source: 'local', account: null, reconnectName: null })
  await useApp.getState().openWorkspace({ id: rootId, name: handle.name })
}

// In development, open any directory handle (such as the browser's private
// storage) without the folder picker, which tests can't drive.
if (import.meta.env.DEV) (window as unknown as { __openLocal: typeof enterLocalFolder }).__openLocal = enterLocalFolder

/** Use a cloud service's store; its account isn't loaded yet. */
function useCloud(source: CloudSource) {
  useApp.setState({ ...emptyWorkspace, store: providers[source].store, source, account: null, reconnectName: null, mode: 'loading' })
}

/** Start with the cloud service used last (or the demo), as when no local folder is open. */
async function bootRemote(source = lastCloud()) {
  const { setState, getState } = useApp
  if (isDemoMode || !source) {
    setState({ ...emptyWorkspace, store: demoStore, source: 'demo', reconnectName: null, folder: DEMO_ROOT, mode: 'ready' })
    await getState().loadFolder(DEMO_ROOT.id)
    return
  }
  // Google's sign-in popup needs its script ready before the click.
  const googleReady = hasGoogle ? initAuth() : Promise.resolve()
  if (hasDropbox && isSignInReturn()) {
    useCloud('dropbox')
    try {
      await finishSignIn()
      rememberCloud('dropbox')
      await enterAccount()
    } catch (e) {
      setState({ mode: 'signedOut', error: message(e) })
    }
    return
  }
  useCloud(source)
  try {
    await googleReady
  } catch (e) {
    if (source === 'googleDrive') {
      setState({ mode: 'signedOut', error: message(e) })
      return
    }
  }
  if (!providers[source].hasSession()) setState({ mode: 'signedOut' })
  else await enterAccount()
}

export const useApp = create<State>((set, get) => ({
  mode: 'loading',
  error: null,
  notice: null,
  store: firstCloud ? providers[firstCloud].store : demoStore,
  source: firstCloud ?? 'demo',
  reconnectName: null,
  account: null,
  folder: null,
  children: {},
  parentOf: {},
  expanded: {},
  deleting: {},
  pendingNote: null,
  sidebarOpen: false,
  selectedId: null,
  note: null,
  loadKey: 0,
  noteLoading: false,
  noteReadOnly: false,
  editing: false,
  rawMode: false,
  saveStatus: 'idle',
  pendingWrites: 0,
  offlineWrites: 0,
  conflict: null,
  choosingWorkspace: false,
  unsavedPrompt: null,
  discardPrompt: null,

  boot() {
    // Once per page: React's StrictMode calls it twice in development, and a
    // second run would race the first (Dropbox's one-time ?code= is spent by then).
    booting ??= (async () => {
      const kept = await offline.keptLocalFolder()
      if (kept) {
        try {
          if (await hasPermission(kept.handle, false)) return await enterLocalFolder(kept.handle)
          set({ mode: 'reconnect', reconnectName: kept.handle.name })
          return
        } catch (e) {
          set({ error: message(e) })
          await offline.forgetLocalFolder()
        }
      }
      await bootRemote()
    })()
    return booting
  },

  async openLocalFolder() {
    if (!(await confirmLeave())) return
    try {
      const handle = await pickLocalFolder()
      if (handle) await enterLocalFolder(handle)
    } catch (e) {
      set({ error: message(e) })
    }
  },

  async reopenLocalFolder() {
    const kept = await offline.keptLocalFolder()
    if (!kept) return bootRemote()
    try {
      if (await hasPermission(kept.handle, true)) await enterLocalFolder(kept.handle)
    } catch (e) {
      set({ error: message(e) })
    }
  },

  async closeLocalFolder() {
    if (get().source === 'local' && !(await confirmLeave())) return
    await settlePendingSaves()
    await offline.forgetLocalFolder()
    forgetNotes()
    await bootRemote()
  },

  async signIn(source) {
    try {
      // Dropbox leaves the page here and comes back through bootRemote.
      rememberCloud(source)
      await providers[source].signIn()
      useCloud(source)
      await enterAccount()
    } catch (e) {
      if (!(e instanceof SignInCancelled)) set({ error: message(e) })
    }
  },

  async signOut() {
    const { source } = get()
    if (!isCloud(source) || !(await confirmLeave())) return
    await settlePendingSaves()
    await providers[source].signOut()
    set({ ...emptyWorkspace, account: null, mode: 'signedOut' })
  },

  async switchAccount() {
    const { source } = get()
    if (!isCloud(source) || !(await confirmLeave())) return
    await settlePendingSaves()
    try {
      await providers[source].chooseAccount()
    } catch (e) {
      if (!(e instanceof SignInCancelled)) set({ error: message(e) })
      return
    }
    set({ ...emptyWorkspace, mode: 'loading' })
    await enterAccount()
  },

  async switchCloud(source) {
    if (!(await confirmLeave())) return
    await settlePendingSaves()
    forgetNotes()
    if (get().source === 'local') await offline.forgetLocalFolder()
    rememberCloud(source)
    await bootRemote(source)
  },

  async chooseFolder() {
    const { source } = get()
    if (!isCloud(source)) return
    if (source === 'dropbox') {
      set({ choosingWorkspace: true })
      return
    }
    if (!(await confirmLeave())) return
    try {
      const folder = await pickFolder(await providers.googleDrive.getToken())
      if (folder) await get().openWorkspace(folder)
    } catch (e) {
      set({ error: message(e) })
    }
  },

  closeWorkspaceChooser() {
    set({ choosingWorkspace: false })
  },

  async createNotesFolder(name) {
    if (!isCloud(get().source) || !(await confirmLeave())) return
    try {
      const created = await get().store.createFolder('root', name)
      await get().openWorkspace({ id: created.id, name: created.name })
    } catch (e) {
      set({ error: message(e) })
    }
  },

  async newWorkspace() {
    if (!isCloud(get().source) || !(await confirmLeave())) return
    await settlePendingSaves()
    set({ mode: 'needsFolder', editing: false })
  },

  backToWorkspace() {
    if (get().folder) set({ mode: 'ready' })
  },

  async renameWorkspace(name) {
    const { source, folder, store, account } = get()
    const trimmed = name.trim()
    if (!isCloud(source) || !folder || !trimmed || trimmed === folder.name) return
    if (/[\\/]/.test(trimmed)) {
      set({ error: t('A workspace name can’t contain “/” or “\\”.') })
      return
    }
    const remember = (f: typeof folder) => account && localStorage.setItem(folderKey(source, account.email), JSON.stringify(f))
    // Show the new name right away; put the old one back if storage refuses.
    const renamed = { ...folder, name: trimmed }
    set({ folder: renamed })
    remember(renamed)
    try {
      await store.renameItem(folder.id, trimmed)
    } catch (e) {
      // Unless the user has since moved on to another workspace or name.
      if (get().folder === renamed) {
        set({ folder })
        remember(folder)
      }
      set({ error: t("Couldn't rename “{name}”: {message}", { name: folder.name, message: message(e) }) })
    }
  },

  async openWorkspace(folder) {
    await settlePendingSaves()
    forgetNotes()
    const { source, account } = get()
    if (account && isCloud(source)) localStorage.setItem(folderKey(source, account.email), JSON.stringify(folder))
    set({ ...emptyWorkspace, folder, mode: 'ready', error: null, choosingWorkspace: false })
    await get().loadFolder(folder.id)
    purgeOldTrash(get().store, folder.id)
  },

  loadFolder(id) {
    const load = (async () => {
      try {
        let items: DriveItem[]
        try {
          items = await get().store.listChildren(id)
          void offline.keepFolder(id, items)
        } catch (e) {
          // Offline: the list as last seen on this device.
          const kept = isOffline(e) ? await offline.keptFolder(id) : undefined
          if (!kept) throw e
          items = kept
        }
        items = treeItems(id, items, get().folder?.id)
        set((s) => ({
          children: { ...s.children, [id]: items },
          parentOf: { ...s.parentOf, ...Object.fromEntries(items.map((i) => [i.id, id])) },
        }))
      } catch (e) {
        set({ error: message(e) })
      }
    })().finally(() => {
      if (folderLoads.get(id) === load) folderLoads.delete(id)
    })
    folderLoads.set(id, load)
    return load
  },

  toggleFolder(id) {
    const open = !get().expanded[id]
    set((s) => ({ expanded: { ...s.expanded, [id]: open } }))
    if (open) void loadFolderOnce(id)
  },

  loadAllFolders() {
    loadingAll ??= (async () => {
      const tried = new Set<string>()
      let bulkTried = false
      for (;;) {
        const { folder, children } = get()
        if (!folder) return
        const missing: string[] = []
        const walk = (id: string) => {
          if (!children[id]) {
            if (!id.startsWith(TEMP_PREFIX) && !tried.has(id)) missing.push(id)
            return
          }
          for (const i of children[id]) if (i.isFolder) walk(i.id)
        }
        walk(folder.id)
        if (missing.length === 0) return
        // One listing of the whole tree where the store can, folder by folder otherwise
        // (or for what that listing left out).
        const { store } = get()
        if (store.listTree && !bulkTried) {
          bulkTried = true
          try {
            const tree = await store.listTree(folder.id)
            if (get().folder?.id !== folder.id) return
            const fresh = Object.entries(tree)
              .filter(([id]) => !get().children[id])
              .map(([id, items]) => [id, treeItems(id, items, folder.id)] as const)
            for (const [id, items] of fresh) void offline.keepFolder(id, items)
            set((s) => {
              const children = { ...s.children }
              const parentOf = { ...s.parentOf }
              for (const [id, items] of fresh) {
                if (children[id]) continue // loaded meanwhile: that list is newer
                children[id] = items
                for (const i of items) parentOf[i.id] = id
              }
              return { children, parentOf }
            })
            continue
          } catch {
            // Offline or refused: list the folders one at a time instead.
          }
        }
        for (const id of missing) tried.add(id)
        for (let i = 0; i < missing.length; i += LOAD_BATCH) {
          await Promise.all(missing.slice(i, i + LOAD_BATCH).map((id) => loadFolderOnce(id)))
        }
      }
    })().finally(() => {
      loadingAll = null
    })
    return loadingAll
  },

  revealItem(id) {
    set((s) => {
      const expanded = { ...s.expanded }
      for (let cur = s.parentOf[id]; cur && cur !== s.folder?.id; cur = s.parentOf[cur]) expanded[cur] = true
      return { expanded }
    })
  },

  setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),

  async closeNote() {
    if (!get().note && !get().selectedId) return
    if (!(await confirmLeave())) return
    set({ selectedId: null, note: null, editing: false, rawMode: false, saveStatus: 'idle', conflict: null, sidebarOpen: false })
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
    set({ editing, rawMode: false })
  },
  setRawMode: (rawMode) => set({ rawMode }),

  async cancelEditing() {
    const { note, editing } = get()
    if (!editing || !note) return
    const editor = activeEditor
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

  async deleteItem(itemId) {
    const { parentOf, children } = get()
    const parent = parentOf[itemId]
    const item = parent ? children[parent]?.find((i) => i.id === itemId) : undefined
    if (!item || get().deleting[itemId]) return false
    // Struck through at once, before anything is awaited, so the click shows.
    const marked = new Set([itemId])
    const mark = (on: boolean) =>
      set((s) => {
        const deleting = { ...s.deleting }
        for (const id of marked) if (on) deleting[id] = true
        else delete deleting[id]
        return { deleting }
      })
    mark(true)
    const blocked = await tagHooks.blockDelete?.(itemId).catch((e: unknown) => message(e))
    if (blocked || !get().parentOf[itemId]) {
      mark(false)
      if (blocked) set({ error: blocked })
      return false
    }
    /** Whether the open note is this item or inside it. */
    const holdsOpenNote = () => {
      for (let id = get().selectedId; id; id = get().parentOf[id]) if (id === itemId) return true
      return false
    }
    // Edits not saved yet are saved, so they go to .trash with it.
    if (holdsOpenNote()) activeEditor?.flush()
    try {
      const [id, from] = await Promise.all([resolveId(itemId), resolveId(parent)])
      // A new item got its real id meanwhile: the sidebar lists it by that now.
      marked.add(id)
      mark(true)
      await get().store.trashItem(get().folder!.id, id, from)
      if (!item.isFolder) tagHooks.trashed?.(id, noteCache.get(id)?.markdown)
      noteCache.delete(id)
      versions.delete(id)
      const closeNote = holdsOpenNote()
      mark(false)
      set((s) => ({
        ...removeFromTree(s, itemId),
        ...(closeNote
          ? { selectedId: null, note: null, editing: false, rawMode: false, saveStatus: 'idle' as SaveStatus, conflict: null }
          : {}),
      }))
      return true
    } catch (e) {
      mark(false)
      set({ error: message(e) })
      return false
    }
  },

  async restoreItem(trashed) {
    const { store } = get()
    const { parentId: _from, trashedTime: _, ...restored } = trashed
    let item: DriveItem = restored
    let parentId: string
    let siblings: DriveItem[] | undefined
    try {
      parentId = await store.restoreItem(get().folder!.id, trashed)
      siblings = get().children[parentId] ?? (await store.listChildren(parentId).catch(() => undefined))
    } catch (e) {
      set({ error: message(e) })
      return false
    }
    // Something took its name while it was in the trash: restore it as "name 2".
    const name = freeName(siblings, item.name, item.id)
    if (name !== item.name) {
      try {
        await store.renameItem(item.id, name)
        set({ notice: renamedNotice(item.name, name, 'restored') })
        item = { ...item, name }
      } catch (e) {
        set({ error: t("Restored “{name}”, but couldn't rename it to “{to}”: {message}", { name: item.name, to: name, message: message(e) }) })
      }
    }
    if (!get().parentOf[item.id]) set((s) => addToTree(s, parentId, item))
    // Its tags list it again (the hook only adds when the earlier text is unknown).
    if (!item.isFolder) {
      store
        .readNote(item)
        .then((n) => tagHooks.saving?.(n.id, undefined, n.markdown))
        .catch(() => {})
    }
    return true
  },

  renameNote(name) {
    const { note, selectedId, parentOf, children } = get()
    if (!note || !selectedId) return false
    const ext = note.name.match(/\.(md|markdown)$/i)?.[0] ?? '.md'
    const base = name.trim().replace(/\.(md|markdown)$/i, '').trim()
    const wanted = `${base}${ext}`
    if (wanted === note.name) return true
    if (!base || /[/\\]/.test(base)) {
      set({ error: t('A note name can’t be empty or contain “/” or “\\”.') })
      return false
    }
    const folderId = parentOf[selectedId]
    // Addresses find notes by name, so a clash gets "name 2" instead.
    const fileName = freeName(folderId ? children[folderId] : undefined, wanted, selectedId)
    if (fileName === note.name) return true
    if (fileName !== wanted) set({ notice: renamedNotice(wanted, fileName, 'renamed') })
    const oldName = note.name
    const show = (id: string, newName: string) =>
      set((s) => {
        const parent = s.parentOf[id]
        const item = parent ? s.children[parent]?.find((i) => i.id === id) : undefined
        const tree = item ? replaceInTree(s, id, { ...item, name: newName }) : s
        if (item && parent) tree.children[parent] = [...tree.children[parent]].sort(byFolderThenName)
        const cached = noteCache.get(id)
        if (cached) noteCache.set(id, { ...cached, name: newName })
        return { ...tree, note: s.note?.id === id ? { ...s.note, name: newName } : s.note }
      })

    const before = snapshot(get())
    // 1. Show the new name right away.
    show(selectedId, fileName)
    set((s) => ({ pendingWrites: s.pendingWrites + 1 }))

    // 2. Rename it in storage (it may still be being created).
    void resolveId(selectedId)
      .then(async (id) => {
        await get().store.renameItem(id, fileName)
        pathsChanged?.(before, id)
      })
      .catch(async (e: unknown) => {
        // Put the old name back, under whichever id the note has by now.
        const id = await resolveId(selectedId).catch(() => selectedId)
        show(get().parentOf[id] ? id : selectedId, oldName)
        set({ error: t("Couldn't rename “{name}”: {message}", { name: oldName, message: message(e) }) })
      })
      .finally(() => set((s) => ({ pendingWrites: s.pendingWrites - 1 })))
    return true
  },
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
          if (isOpen()) activeEditor?.patchFront(merge)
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
        if (isOffline(e)) {
          // Keep it on this device; it goes to storage when back online.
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
          if (isOpen()) set({ saveStatus: get().saveStatus === 'saving' ? 'offline' : get().saveStatus })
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

  createNote(folderId, name) {
    if (activeEditor?.isDirty() && !useSettings.getState().autoSave) {
      void confirmLeave().then((ok) => ok && get().createNote(folderId, name))
      return
    }
    activeEditor?.flush()
    const fileName = freeName(get().children[folderId], /\.(md|markdown)$/i.test(name) ? name : `${name}.md`)
    const title = fileName.replace(/\.(md|markdown)$/i, '')
    const markdown = `# ${title}\n`
    const tempId = `${TEMP_PREFIX}${crypto.randomUUID()}`
    const now = new Date().toISOString()
    const tempItem: DriveItem = { id: tempId, name: fileName, isFolder: false, createdTime: now, modifiedTime: now }

    // 1. Show it right away: in the sidebar, open, and in edit mode.
    set((s) => ({
      children: {
        ...s.children,
        [folderId]: [...(s.children[folderId] ?? []), tempItem].sort(byFolderThenName),
      },
      parentOf: { ...s.parentOf, [tempId]: folderId },
      expanded: { ...s.expanded, [folderId]: true },
      selectedId: tempId,
      note: { id: tempId, name: fileName, markdown, version: '' },
      loadKey: s.loadKey + 1,
      noteLoading: false,
      editing: true,
      saveStatus: 'idle',
      conflict: null,
      sidebarOpen: false,
      pendingWrites: s.pendingWrites + 1,
    }))

    // 2. Create the file in the background, then swap in the real id.
    // The folder may itself still be being created, or the note may have been
    // moved meanwhile, so the folder is looked up when the request goes out.
    const created = resolveId(folderId)
      .then((parentId) => get().store.createNote(get().parentOf[tempId] ?? parentId, fileName, markdown))
      .then(({ item, version }) => {
        versions.set(item.id, version)
        noteCache.set(item.id, { id: item.id, name: item.name, markdown, version, modifiedTime: item.modifiedTime })
        const swap = (id: string | null) => (id === tempId ? item.id : id)
        set((s) => ({
          ...replaceInTree(s, tempId, item),
          selectedId: swap(s.selectedId),
          note: s.note?.id === tempId ? { ...s.note, id: item.id, version, modifiedTime: item.modifiedTime } : s.note,
        }))
        return item.id
      })
      .catch((e: unknown) => {
        // Undo the optimistic note.
        set((s) => {
          const open = s.note?.id === tempId
          return {
            ...removeFromTree(s, tempId),
            ...(open ? { note: null, selectedId: null, editing: false, saveStatus: 'idle' as SaveStatus } : {}),
            error: t("Couldn't create “{name}”: {message}", { name: fileName, message: message(e) }),
          }
        })
        throw e
      })
      .finally(() => {
        pendingCreates.delete(tempId)
        set((s) => ({ pendingWrites: s.pendingWrites - 1 }))
      })
    pendingCreates.set(tempId, created)
    created.catch(() => {}) // Reported above; keeps the rejection from going unhandled.
  },

  createFolder(parentId, folderName) {
    const name = freeName(get().children[parentId], folderName)
    const tempId = `${TEMP_PREFIX}${crypto.randomUUID()}`
    const now = new Date().toISOString()
    const tempItem: DriveItem = { id: tempId, name, isFolder: true, createdTime: now, modifiedTime: now }
    set((s) => ({
      ...addToTree(s, parentId, tempItem),
      children: { ...addToTree(s, parentId, tempItem).children, [tempId]: [] },
      expanded: { ...s.expanded, [parentId]: true, [tempId]: true },
      pendingWrites: s.pendingWrites + 1,
    }))

    const created = resolveId(parentId)
      .then((realParent) => get().store.createFolder(get().parentOf[tempId] ?? realParent, name))
      .then((item) => {
        set((s) => {
          const tree = replaceInTree(s, tempId, item)
          // Move what was added inside the folder meanwhile under its real id.
          const children = { ...tree.children, [item.id]: tree.children[tempId] ?? [] }
          delete children[tempId]
          const parentOf = { ...tree.parentOf }
          for (const child of children[item.id]) parentOf[child.id] = item.id
          const expanded = { ...s.expanded, [item.id]: s.expanded[tempId] ?? true }
          delete expanded[tempId]
          return { children, parentOf, expanded }
        })
        return item.id
      })
      .catch((e: unknown) => {
        set((s) => ({ ...removeFromTree(s, tempId), error: t("Couldn't create folder “{name}”: {message}", { name, message: message(e) }) }))
        throw e
      })
      .finally(() => {
        pendingCreates.delete(tempId)
        set((s) => ({ pendingWrites: s.pendingWrites - 1 }))
      })
    pendingCreates.set(tempId, created)
    created.catch(() => {})
  },

  canMove(id, folderId) {
    const { parentOf } = get()
    if (id === folderId || parentOf[id] === folderId || !parentOf[id]) return false
    // A folder can't go inside itself: walk up from the target.
    for (let cur: string | undefined = folderId; cur; cur = parentOf[cur]) {
      if (cur === id) return false
    }
    return true
  },

  moveItem(id, toFolderId) {
    if (!get().canMove(id, toFolderId)) return
    const fromFolderId = get().parentOf[id]
    const item = get().children[fromFolderId]?.find((i) => i.id === id)
    if (!item) return
    // Addresses find notes by name, so a clash in the target folder gets "name 2" instead.
    const targetLoaded = !!get().children[toFolderId]
    let name = freeName(get().children[toFolderId], item.name, id)
    const before = snapshot(get())

    // 1. Show it in the new folder right away.
    set((s) => ({
      ...addToTree(removeFromTree(s, id), toFolderId, { ...item, name }),
      expanded: { ...s.expanded, [toFolderId]: true },
      pendingWrites: s.pendingWrites + 1,
    }))

    // 2. Move it in storage. Any of the three may still be being created.
    let moved = false
    void Promise.all([resolveId(id), resolveId(fromFolderId), resolveId(toFolderId)])
      .then(async ([realId, realFrom, realTo]) => {
        // The target wasn't loaded, so check its contents in storage.
        if (!targetLoaded) name = freeName(await get().store.listChildren(realTo), item.name, realId)
        await get().store.moveItem(realId, realFrom, realTo)
        moved = true
        if (name !== item.name) {
          await get().store.renameItem(realId, name)
          set({ notice: renamedNotice(item.name, name, 'moved') })
        }
        return realId
      })
      .then(async (realId) => {
        // The target's contents weren't loaded: load them now that they include the item.
        if (!targetLoaded) {
          const to = (await resolveId(toFolderId).catch(() => toFolderId))
          await get().loadFolder(to)
        }
        pathsChanged?.(before, realId)
      })
      .catch((e: unknown) => {
        set((s) => {
          const current = s.children[s.parentOf[item.id] ?? '']?.find((i) => i.id === item.id) ?? item
          // Moved, but the rename failed: it's there under its old name.
          if (moved) return { ...replaceInTree(s, current.id, { ...current, name: item.name }), error: t("Moved “{name}”, but couldn't rename it to “{to}”: {message}", { name: shownName(item.name), to: shownName(name), message: message(e) }) }
          // Put it back where it was.
          return {
            ...addToTree(removeFromTree(s, current.id), fromFolderId, { ...current, name: item.name }),
            error: t("Couldn't move “{name}”: {message}", { name: item.name, message: message(e) }),
          }
        })
      })
      .finally(() => set((s) => ({ pendingWrites: s.pendingWrites - 1 })))
  },

  dismissError: () => set({ error: null }),
  dismissNotice: () => set({ notice: null }),
  answerUnsavedPrompt: (choice) => answerPrompt?.(choice),
}))

/**
 * Pass the links in a note through `map` and save it if any changed. The open
 * note is changed in its editor too: as an edit while editing (saved like
 * one), and otherwise saved from its own text so its formatting is kept.
 */
export async function updateNoteLinks(id: string, map: LinkMap): Promise<boolean> {
  if (id.startsWith(TEMP_PREFIX)) return false
  const s = useApp.getState()
  // An open note read without its version can't be saved from here: use the stored copy below.
  if (s.note?.id === id && activeEditor && (s.editing || versions.has(id))) {
    activeEditor.relink(map)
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

/** Write any edits still in the editor, then wait for queued saves. */
async function settlePendingSaves() {
  useApp.getState().setEditing(false)
  activeEditor?.flush()
  await Promise.allSettled([saveChain, ...uploads])
}

const uploads = new Set<Promise<unknown>>()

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

/** Send what has sat in the workspace's .trash longer than the setting to Drive's own trash. */
function purgeOldTrash(store: NoteStore, rootId: string) {
  const days = useSettings.getState().trashDays
  if (!days) return // Kept always.
  const before = new Date(Date.now() - days * 86400_000).toISOString()
  store.purgeTrash(rootId, before).catch((e: unknown) => console.warn('Emptying .trash failed:', e))
}

/**
 * After a token is obtained: load who it belongs to and that account's folder,
 * or the service's default workspace (made if missing) when none is saved.
 */
async function enterAccount() {
  const { setState, getState } = useApp
  const { source } = getState()
  if (!isCloud(source)) return
  const provider = providers[source]
  let account: Account
  try {
    account = await provider.fetchAccount(await provider.getToken())
  } catch (e) {
    setState({ mode: 'signedOut', error: message(e) })
    return
  }
  forgetNotes()
  const folder = savedFolder(source, account.email)
  setState({ ...emptyWorkspace, account, folder, mode: folder ? 'ready' : 'loading', error: null })
  if (folder) return getState().loadFolder(folder.id)
  try {
    const name = provider.defaultWorkspace
    const found = (await provider.store.listChildren('root')).find((i) => i.isFolder && i.name === name)
    const made = found ?? (await provider.store.createFolder('root', name))
    await getState().openWorkspace({ id: made.id, name: made.name })
  } catch (e) {
    setState({ mode: 'needsFolder', error: message(e) })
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

export type NoteEntry = { item: DriveItem; /** Folder names from the picked root down. */ path: string[] }

/** Every note in the loaded folders, in sidebar order, with its folder path. */
export function allNotes(s: Pick<State, 'children' | 'folder'>): NoteEntry[] {
  const out: NoteEntry[] = []
  const walk = (id: string, path: string[]) => {
    for (const item of s.children[id] ?? []) {
      if (item.isFolder) walk(item.id, [...path, item.name])
      else out.push({ item, path })
    }
  }
  if (s.folder) walk(s.folder.id, [])
  return out
}

export type TextHit = NoteEntry & { before: string; match: string; after: string }

const SNIPPET_BEFORE = 40
const SNIPPET_AFTER = 90
export const MAX_TEXT_READS = 200
const READ_BATCH = 6

const squash = (t: string) => t.replace(/\s+/g, ' ')

/** The text around the first match, cut at word boundaries. */
function snippet(text: string, at: number, length: number): Pick<TextHit, 'before' | 'match' | 'after'> {
  const start = Math.max(0, at - SNIPPET_BEFORE)
  const end = Math.min(text.length, at + length + SNIPPET_AFTER)
  let before = squash(text.slice(start, at)).trimStart()
  if (start > 0) before = `…${before.replace(/^\S*\s/, '')}`
  let after = squash(text.slice(at + length, end)).trimEnd()
  if (end < text.length) after = `${after.replace(/\s\S*$/, '')}…`
  return { before, match: squash(text.slice(at, at + length)), after }
}

/**
 * The notes among `notes` whose text contains `query` (case-insensitive),
 * with their text. Notes opened this session are searched as last seen here;
 * others are read from storage, after the store narrows them down if it can.
 * At most MAX_TEXT_READS notes are checked; `cut` says some were left out.
 */
export async function notesContaining(
  query: string,
  notes: NoteEntry[],
): Promise<{ found: (NoteEntry & { markdown: string })[]; cut: boolean }> {
  const q = query.trim().toLowerCase()
  if (!q) return { found: [], cut: false }
  const { store } = useApp.getState()
  let candidates = notes.filter((n) => !n.item.id.startsWith(TEMP_PREFIX))
  if (store.findText) {
    const ids = new Set(await store.findText(query.trim()))
    candidates = candidates.filter((n) => ids.has(n.item.id) || noteCache.has(n.item.id))
  }
  const cut = candidates.length > MAX_TEXT_READS
  candidates = candidates.slice(0, MAX_TEXT_READS)
  const found: ((NoteEntry & { markdown: string }) | null)[] = new Array(candidates.length).fill(null)
  for (let i = 0; i < candidates.length; i += READ_BATCH) {
    await Promise.all(
      candidates.slice(i, i + READ_BATCH).map(async (n, j) => {
        const markdown =
          noteCache.get(n.item.id)?.markdown ??
          (store.readNoteText ? await store.readNoteText(n.item.id) : (await store.readNote(n.item)).markdown)
        if (markdown.toLowerCase().includes(q)) found[i + j] = { ...n, markdown }
      }),
    )
  }
  return { found: found.filter((f) => f !== null), cut }
}

/** Search the contents of `notes` for `query` (case-insensitive), with the text around the first match. */
export async function searchNoteText(query: string, notes: NoteEntry[]): Promise<TextHit[]> {
  const q = query.trim().toLowerCase()
  return (await notesContaining(query, notes)).found.map(({ markdown, ...n }) => {
    const at = markdown.toLowerCase().indexOf(q)
    return { ...n, ...snippet(markdown, at, q.length) }
  })
}

/** Resolves once the saves queued so far have finished. */
export const afterSaves = () => saveChain.then(() => {})

/** A note read without its version (`textOnly`), which must be fetched before it can be saved. */
const needsVersion = (note: LoadedNote) => !note.version && !note.id.startsWith(TEMP_PREFIX)

/** Fetch the open note's version (and its text, as of that version), then start editing it. */
async function fetchVersionThenEdit(id: string) {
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
      rawMode: false,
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
async function readStored(item: DriveItem, textOnly = false): Promise<LoadedNote> {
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

async function countOffline() {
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
async function uploadKept(root: string, e: offline.OutboxEntry): Promise<boolean> {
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
        if (s.editing) activeEditor?.patchFront(change)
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

/** The folder at the top of the notes folder that holds tag notes. */
export const TAGS_DIR = 'tags'

/** The tag a tag note stands for (its path under tags/, without .md), or null for any other item. */
export function tagOfItem(id: string, s: TreeSnapshot): string | null {
  const parent = s.parentOf[id]
  const item = parent ? s.children[parent]?.find((i) => i.id === id) : undefined
  if (!item || item.isFolder || !isMarkdownName(item.name)) return null
  const path = pathOf(id, s)
  if (path[0]?.toLowerCase() !== TAGS_DIR) return null
  return [...path.slice(1), item.name.replace(/\.(md|markdown)$/i, '')].join('/')
}

/** Every tag note in the loaded folders, with its tag. */
export function tagNotes(s: TreeSnapshot): { item: DriveItem; tag: string }[] {
  const tagsFolder = s.folder ? s.children[s.folder.id]?.find((i) => i.isFolder && i.name.toLowerCase() === TAGS_DIR) : undefined
  if (!tagsFolder) return []
  const out: { item: DriveItem; tag: string }[] = []
  const walk = (folderId: string, path: string[]) => {
    for (const i of s.children[folderId] ?? []) {
      if (i.isFolder) walk(i.id, [...path, i.name])
      else if (isMarkdownName(i.name)) out.push({ item: i, tag: [...path, i.name.replace(/\.(md|markdown)$/i, '')].join('/') })
    }
  }
  walk(tagsFolder.id, [])
  return out
}

export const findTagNote = (tag: string, s: TreeSnapshot) => tagNotes(s).find((t) => sameTag(t.tag, tag))?.item

/** Whether a note is in the loaded folders (not deleted). */
export const inTree = (id: string, s: Pick<State, 'parentOf'>) => !!s.parentOf[id]
