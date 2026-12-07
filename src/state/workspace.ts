import { type Account } from '../backends/account'
import { type CloudSource, isCloud, isDemoMode, lastCloud, providers, rememberCloud } from '../backends/cloud'
import { DEMO_ROOT, createDemoStore } from '../backends/demo/demoStore'
import { type NoteStore } from '../backends/types'
import { type PickedFolder, pickFolder } from '../backends/google/picker'
import { SignInCancelled, initAuth } from '../backends/google/auth'
import { finishSignIn, isSignInReturn } from '../backends/dropbox/auth'
import { hasDropbox } from '../backends/dropbox/config'
import { googleConfig, hasGoogle } from '../backends/google/config'
import { hasPermission, pickLocalFolder } from '../backends/local/localFolder'
import * as offline from '../offline'
import { openLocalStore } from '../backends/local/localStore'
import { t } from '../i18n'
import { useSettings } from '../settings'
import { type GetState, type SetState, forgetNotes, message } from './shared'
import { type SaveStatus, settlePendingSaves } from './save'
import { confirmLeave } from './session'
import { useApp } from './useApp'

export const FOLDER_KEY = 'noteit.folder'

/** Each account keeps its workspace; Google's key has no prefix, as before Dropbox. */
export const folderKey = (source: CloudSource, email: string) =>
  source === 'googleDrive' ? `${FOLDER_KEY}:${email}` : `${FOLDER_KEY}:${source}:${email}`


/** 'reconnect': a folder on this computer was open last time, and the browser wants a click to allow it again. */
export type Mode = 'loading' | 'signedOut' | 'needsFolder' | 'reconnect' | 'ready'

/** Where the workspace lives: a cloud service, a folder on this computer, or the in-memory demo. */
export type Source = CloudSource | 'local' | 'demo'

export function savedFolder(source: CloudSource, email: string): PickedFolder | null {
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


export const emptyWorkspace = {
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


/** The page's one startup, shared by every call to boot(). */
export let booting: Promise<void> | null = null


/** Used when no cloud service is configured. */
export const demoStore = createDemoStore()

export const firstCloud = lastCloud()


/** Open `handle` as the workspace, after what's pending in the current one is saved. */
export async function enterLocalFolder(handle: FileSystemDirectoryHandle) {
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
export function selectCloud(source: CloudSource) {
  useApp.setState({ ...emptyWorkspace, store: providers[source].store, source, account: null, reconnectName: null, mode: 'loading' })
}


/** Start with the cloud service used last (or the demo), as when no local folder is open. */
export async function bootRemote(source = lastCloud()) {
  const { setState, getState } = useApp
  if (isDemoMode || !source) {
    setState({ ...emptyWorkspace, store: demoStore, source: 'demo', reconnectName: null, folder: DEMO_ROOT, mode: 'ready' })
    await getState().loadFolder(DEMO_ROOT.id)
    return
  }
  // Google's sign-in popup needs its script ready before the click.
  const googleReady = hasGoogle ? initAuth() : Promise.resolve()
  if (hasDropbox && isSignInReturn()) {
    selectCloud('dropbox')
    try {
      await finishSignIn()
      rememberCloud('dropbox')
      await enterAccount()
    } catch (e) {
      setState({ mode: 'signedOut', error: message(e) })
    }
    return
  }
  selectCloud(source)
  try {
    await googleReady
  } catch (e) {
    if (source === 'googleDrive') {
      setState({ mode: 'signedOut', error: message(e) })
      return
    }
  }
  const provider = providers[source]
  if (!provider.hasSession() && !(await provider.restoreSession?.())) setState({ mode: 'signedOut' })
  else await enterAccount()
}


/** Send what has sat in the workspace's .trash longer than the setting to Drive's own trash. */
export function purgeOldTrash(store: NoteStore, rootId: string) {
  const days = useSettings.getState().trashDays
  if (!days) return // Kept always.
  const before = new Date(Date.now() - days * 86400_000).toISOString()
  store.purgeTrash(rootId, before).catch((e: unknown) => console.warn('Emptying .trash failed:', e))
}


/**
 * After a token is obtained: load who it belongs to and that account's folder,
 * or the service's default workspace (made if missing) when none is saved.
 */
export async function enterAccount() {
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


export type WorkspaceSlice = {
  mode: Mode
  store: NoteStore
  source: Source
  /** The folder on this computer waiting to be allowed again (mode 'reconnect'). */
  reconnectName: string | null
  /** Signed-in cloud account; null in demo mode, a local folder, or when signed out. */
  account: Account | null
  folder: PickedFolder | null
  /** The workspace chooser is open. */
  choosingWorkspace: boolean
  boot: () => Promise<void>
  /** Pick a folder on this computer and open it as the workspace. */
  openLocalFolder: () => Promise<void>
  /** Allow the folder from last time again (mode 'reconnect') and open it. */
  reopenLocalFolder: () => Promise<void>
  /** Leave the folder on this computer for Google Drive (or the demo). */
  closeLocalFolder: () => Promise<void>
  /** Sign in to a cloud service and open that account's workspace. */
  signIn: (source: CloudSource) => Promise<void>
  signOut: () => Promise<void>
  /** Sign in with a different account of the same service; each account keeps its own folder. */
  switchAccount: () => Promise<void>
  /** Move to the other cloud service, signing in there if needed. */
  switchCloud: (source: CloudSource) => Promise<void>
  /** The workspace chooser; Google's folder picker under the drive.file scope. */
  chooseFolder: () => Promise<void>
  closeWorkspaceChooser: () => void
  /** Create a new folder at the top of My Drive (or Dropbox's app folder) and use it as the notes folder. */
  createNotesFolder: (name: string) => Promise<void>
  /** Show the "choose your notes folder" screen, to pick or start another workspace. */
  newWorkspace: () => Promise<void>
  /** Leave that screen for the workspace still open behind it. */
  backToWorkspace: () => void
  /** Give the open cloud workspace's folder a new name. */
  renameWorkspace: (name: string) => Promise<void>
  /** Switch the workspace to `folder` and remember it for this account. */
  openWorkspace: (folder: PickedFolder) => Promise<void>
}

export function createWorkspaceSlice(set: SetState, get: GetState): WorkspaceSlice {
  return {
    mode: 'loading',
    store: firstCloud ? providers[firstCloud].store : demoStore,
    source: firstCloud ?? 'demo',
    reconnectName: null,
    account: null,
    folder: null,
    choosingWorkspace: false,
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
        selectCloud(source)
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
      // With the full drive scope the chooser can list all of Drive; drive.file only shows
      // what the app made or was given, so other folders come through Google's picker.
      if (source === 'dropbox' || !googleConfig.scope.endsWith('/drive.file')) {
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
  }
}
