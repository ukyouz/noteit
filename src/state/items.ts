import { type DriveItem, type TrashedItem } from '../backends/types'
import { t } from '../i18n'
import { useSettings } from '../settings'
import { type GetState, type SetState, TEMP_PREFIX, editorRef, message, noteCache, pendingCreates, resolveId, versions } from './shared'
import { type SaveStatus } from './save'
import { addToTree, byFolderThenName, pathsChanged, removeFromTree, replaceInTree, snapshot } from './tree'
import { confirmLeave } from './session'
import { tagHooks } from '../notes/tagTree'

/** Whether an item other than `exceptId` in `siblings` is already called `name` (case ignored). */
export const nameTaken = (siblings: DriveItem[] | undefined, name: string, exceptId?: string) =>
  !!siblings?.some((i) => i.id !== exceptId && i.name.toLowerCase() === name.toLowerCase())


/** `name`, or "name 2", "name 3"… (before the extension) when a sibling already has it. */
export function freeName(siblings: DriveItem[] | undefined, name: string, exceptId?: string): string {
  const [, base, ext = ''] = name.match(/^(.*?)(\.(?:md|markdown))?$/i) ?? [name, name]
  let candidate = name
  for (let n = 2; nameTaken(siblings, candidate, exceptId); n++) candidate = `${base} ${n}${ext}`
  return candidate
}


export const shownName = (name: string) => name.replace(/\.(md|markdown)$/i, '')


/** Tells the user `name` became `final` because the folder already had one called that. */
export const renamedNotice = (name: string, final: string, done: 'restored' | 'renamed' | 'moved') =>
  t(
    done === 'restored'
      ? '“{name}” was restored as “{final}”: that folder already has something called “{name}”.'
      : done === 'renamed'
        ? '“{name}” was renamed as “{final}”: that folder already has something called “{name}”.'
        : '“{name}” was moved as “{final}”: that folder already has something called “{name}”.',
    { name: shownName(name), final: shownName(final) },
  )


export type ItemsSlice = {
  /** Notes and folders on their way to .trash: still listed (struck through) until it's done. */
  deleting: Record<string, true>
  /**
   * Delete a note or folder (with everything in it) at once, into the
   * workspace's .trash folder. Resolves true once it is deleted.
   */
  deleteItem: (id: string) => Promise<boolean>
  /** Bring a note or folder back from the trash into its folder. Resolves true once restored. */
  restoreItem: (item: TrashedItem) => Promise<boolean>
  /**
   * Rename the open note (or the note or folder `id`), keeping a note's extension
   * (".md" is added when `name` has none). Shown at once, done in the background; false (with an error
   * shown) when the name can't be used.
   */
  renameNote: (name: string, id?: string) => boolean
  /**
   * Show and open a new note at once, then create the file in the background.
   * The note has a temporary id until storage returns the real one.
   */
  createNote: (folderId: string, name: string) => void
  /** Show a new folder at once and create it in the background, like createNote. */
  createFolder: (parentId: string, name: string) => void
  /** Whether `id` may be dropped into `folderId` (not itself, its own folder, or inside itself). */
  canMove: (id: string, folderId: string) => boolean
  /** Move a note or folder into another folder; shown at once, done in the background. */
  moveItem: (id: string, toFolderId: string) => void
}

export function createItemsSlice(set: SetState, get: GetState): ItemsSlice {
  return {
    deleting: {},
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
      if (holdsOpenNote()) editorRef.current?.flush()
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
    renameNote(name, id) {
      const { note, selectedId, parentOf, children } = get()
      const targetId = id ?? selectedId
      if (!targetId) return false
      const inTree = parentOf[targetId] ? children[parentOf[targetId]]?.find((i) => i.id === targetId) : undefined
      const target = inTree ?? (note?.id === targetId ? note : undefined)
      if (!target) return false
      const isFolder = !!inTree?.isFolder
      const ext = isFolder ? '' : (target.name.match(/\.(md|markdown)$/i)?.[0] ?? '.md')
      const base = isFolder ? name.trim() : name.trim().replace(/\.(md|markdown)$/i, '').trim()
      const wanted = `${base}${ext}`
      if (wanted === target.name) return true
      if (!base || /[/\\]/.test(base)) {
        set({ error: t(isFolder ? 'A folder name can’t be empty or contain “/” or “\\”.' : 'A note name can’t be empty or contain “/” or “\\”.') })
        return false
      }
      const folderId = parentOf[targetId]
      // Addresses find notes by name, so a clash gets "name 2" instead.
      const fileName = freeName(folderId ? children[folderId] : undefined, wanted, targetId)
      if (fileName === target.name) return true
      if (fileName !== wanted) set({ notice: renamedNotice(wanted, fileName, 'renamed') })
      const oldName = target.name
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
      show(targetId, fileName)
      set((s) => ({ pendingWrites: s.pendingWrites + 1 }))

      // 2. Rename it in storage (it may still be being created).
      void resolveId(targetId)
        .then(async (id) => {
          await get().store.renameItem(id, fileName)
          pathsChanged?.(before, id)
        })
        .catch(async (e: unknown) => {
          // Put the old name back, under whichever id the note has by now.
          const id = await resolveId(targetId).catch(() => targetId)
          show(get().parentOf[id] ? id : targetId, oldName)
          set({ error: t("Couldn't rename “{name}”: {message}", { name: oldName, message: message(e) }) })
        })
        .finally(() => set((s) => ({ pendingWrites: s.pendingWrites - 1 })))
      return true
    },
    createNote(folderId, name) {
      if (editorRef.current?.isDirty() && !useSettings.getState().autoSave) {
        void confirmLeave().then((ok) => ok && get().createNote(folderId, name))
        return
      }
      editorRef.current?.flush()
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
  }
}
