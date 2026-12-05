import type { State } from './useApp'
import { ATTACHMENTS_DIR } from '../notes/attachmentPaths'
import { type DriveItem } from '../backends/types'
import * as offline from '../offline'
import { isOffline } from '../offline'
import { type GetState, type SetState, TEMP_PREFIX, folderLoads, message } from './shared'
import { useApp } from './useApp'

/**
 * Load a folder's contents unless they're loaded or being loaded already.
 * (loadFolder itself always lists again, for after a change.)
 */
/**
 * A folder's items as the tree shows them: folders starting with "." (like
 * .noteit) hold the app's own files, and the root's attachments folder holds
 * uploads, not notes.
 */
export function treeItems(id: string, items: DriveItem[], rootId: string | undefined): DriveItem[] {
  return items.filter(
    (i) => !(i.isFolder && (i.name.startsWith('.') || (id === rootId && i.name === ATTACHMENTS_DIR))),
  )
}


export function loadFolderOnce(id: string): Promise<void> {
  const inFlight = folderLoads.get(id)
  if (inFlight) return inFlight
  return useApp.getState().children[id] ? Promise.resolve() : useApp.getState().loadFolder(id)
}

/** The folder tree as it stood at some moment. */
export type TreeSnapshot = Pick<State, 'folder' | 'children' | 'parentOf'>

export const snapshot = ({ folder, children, parentOf }: TreeSnapshot): TreeSnapshot => ({ folder, children, parentOf })


// Told when a note or folder has a new name or place in storage, with the tree
// as it was before, so links to and from the notes involved can follow.
export type PathsHandler = (before: TreeSnapshot, id: string) => void

export const pathHandlers = new Set<PathsHandler>()

export function onPathsChanged(handler: PathsHandler) {
  pathHandlers.add(handler)
}

export const pathsChanged = (before: TreeSnapshot, id: string) => pathHandlers.forEach((h) => h(before, id))


// A walk over all folders already running, shared by concurrent callers.
export let loadingAll: Promise<void> | null = null

export const LOAD_BATCH = 6


export type Tree = Pick<State, 'children' | 'parentOf'>


/** Swap an item (looked up by id, wherever it is now) for another in its folder's list. */
export function replaceInTree(s: Tree, id: string, next: DriveItem): Tree {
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
export function touchInTree(id: string, modifiedTime: string | undefined) {
  if (!modifiedTime) return
  useApp.setState((s) => {
    const parent = s.parentOf[id]
    const list = parent && s.children[parent]
    if (!list) return {}
    return { children: { ...s.children, [parent]: list.map((i) => (i.id === id ? { ...i, modifiedTime } : i)) } }
  })
}


export function removeFromTree(s: Tree, id: string): Tree {
  const parent = s.parentOf[id]
  if (!parent) return s
  const parentOf = { ...s.parentOf }
  delete parentOf[id]
  return { children: { ...s.children, [parent]: (s.children[parent] ?? []).filter((i) => i.id !== id) }, parentOf }
}


/** Put an item into a folder's list (if that folder is loaded) and record its parent. */
export function addToTree(s: Tree, folderId: string, item: DriveItem): Tree {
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


export const byFolderThenName = (a: DriveItem, b: DriveItem) =>
  Number(b.isFolder) - Number(a.isFolder) ||
  a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })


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


/** Whether a note is in the loaded folders (not deleted). */
export const inTree = (id: string, s: Pick<State, 'parentOf'>) => !!s.parentOf[id]


export type TreeSlice = {
  /** Loaded folder contents, keyed by folder id. Folders load when expanded. */
  children: Record<string, DriveItem[]>
  parentOf: Record<string, string>
  expanded: Record<string, boolean>
  loadFolder: (id: string) => Promise<void>
  toggleFolder: (id: string) => void
  /** Load every folder under the picked one that isn't loaded yet, so search sees all notes. */
  loadAllFolders: () => Promise<void>
  /** Expand the folders around an item so the sidebar shows it. */
  revealItem: (id: string) => void
}

export function createTreeSlice(set: SetState, get: GetState): TreeSlice {
  return {
    children: {},
    parentOf: {},
    expanded: {},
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
  }
}
