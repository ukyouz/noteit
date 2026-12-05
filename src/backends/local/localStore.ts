import { ConflictError, isMarkdownName, LocalFileError, TRASH_FOLDER, type AttachmentFile, type DriveItem, type NoteStore, type TrashedItem } from '../types'

// A folder on this computer, through the browser's File System Access API
// (Chromium browsers). Files carry no ids of their own, so the store gives each
// note and folder one and keeps them in .noteit/ids.json: renames and moves
// made in noteit keep an item's id, and with it its pins and tags. Something
// renamed outside noteit is a new item to it.

const INDEX_PATH = ['.noteit', 'ids.json']
const TRASH_META = '.noteit-trash.json'

type Index = { root: string; ids: Record<string, string> }
/** Where an item in .trash came from (a folder id), when, and its name there. */
type TrashMeta = Record<string, { from: string; at: string; name: string }>

type Dir = FileSystemDirectoryHandle
type Handle = FileSystemFileHandle | FileSystemDirectoryHandle
type Movable = { move?: (dir: Dir, name: string) => Promise<void> }

const key = (path: string[]) => path.join('/')
const version = (f: File) => `${f.lastModified}:${f.size}`
const iso = (ms: number) => new Date(ms).toISOString()

async function* children(dir: Dir): AsyncGenerator<Handle> {
  yield* (dir as unknown as { values(): AsyncIterable<Handle> }).values()
}

async function childHandle(dir: Dir, name: string): Promise<Handle | null> {
  try {
    return await dir.getFileHandle(name)
  } catch (e) {
    if ((e as DOMException).name === 'TypeMismatchError') return dir.getDirectoryHandle(name)
    if ((e as DOMException).name === 'NotFoundError') return null
    throw e
  }
}

async function writeFile(dir: Dir, name: string, data: Blob | string) {
  const w = await (await dir.getFileHandle(name, { create: true })).createWritable()
  await w.write(data)
  await w.close()
}

/** Copy `from` into `to` as `name`, folders with everything in them. */
async function copy(from: Handle, to: Dir, name: string) {
  if (from.kind === 'file') return writeFile(to, name, await from.getFile())
  const dest = await to.getDirectoryHandle(name, { create: true })
  for await (const child of children(from)) await copy(child, dest, child.name)
}

/** Open the folder's index (making one if it has none); resolves to its root id. */
export async function openLocalStore(root: Dir): Promise<{ store: NoteStore; rootId: string }> {
  const dirAt = async (path: string[], create = false): Promise<Dir> => {
    let dir = root
    for (const name of path) dir = await dir.getDirectoryHandle(name, { create })
    return dir
  }
  const exists = async (path: string[]) => {
    try {
      const dir = await dirAt(path.slice(0, -1))
      return !!(await childHandle(dir, path[path.length - 1]))
    } catch {
      return false
    }
  }

  let index: Index
  try {
    const f = await (await (await dirAt(INDEX_PATH.slice(0, -1))).getFileHandle(INDEX_PATH[1])).getFile()
    index = JSON.parse(await f.text()) as Index
    if (typeof index.root !== 'string' || typeof index.ids !== 'object') throw new Error('Bad index')
  } catch {
    index = { root: `local:${crypto.randomUUID()}`, ids: {} }
  }
  const rootId = index.root
  const byPath = new Map(Object.entries(index.ids).map(([id, p]) => [p, id]))

  // Index writes run one at a time; changes made meanwhile go in the next one.
  let dirty = false
  let writing: Promise<void> | null = null
  const saveIndex = () => {
    dirty = true
    writing ??= (async () => {
      while (dirty) {
        dirty = false
        await writeFile(await dirAt(INDEX_PATH.slice(0, -1), true), INDEX_PATH[1], JSON.stringify(index))
      }
    })()
      .catch((e: unknown) => console.warn('Saving the note index failed:', e))
      .finally(() => {
        writing = null
      })
  }
  if (!Object.keys(index.ids).length) saveIndex()

  const pathOf = (id: string): string[] => {
    if (id === rootId) return []
    const p = index.ids[id]
    if (p === undefined) throw new LocalFileError('That note or folder isn’t in this folder any more.')
    return p.split('/')
  }
  const idFor = (path: string[]): string => {
    const k = key(path)
    let id = byPath.get(k)
    if (!id) {
      id = `local:${crypto.randomUUID()}`
      index.ids[id] = k
      byPath.set(k, id)
      saveIndex()
    }
    return id
  }
  /** Give everything at `from` (and under it) the same ids at `to`. */
  const repath = (from: string[], to: string[]) => {
    const f = key(from)
    for (const [p, id] of [...byPath]) {
      if (p !== f && !p.startsWith(`${f}/`)) continue
      const next = key(to) + p.slice(f.length)
      byPath.delete(p)
      byPath.set(next, id)
      index.ids[id] = next
    }
    saveIndex()
  }
  const forget = (path: string[]) => {
    const f = key(path)
    for (const [p, id] of [...byPath]) {
      if (p !== f && !p.startsWith(`${f}/`)) continue
      byPath.delete(p)
      delete index.ids[id]
    }
    saveIndex()
  }

  /** `name`, or "name 2", "name 3"… (before the extension) when `dir` has it already. */
  const freeName = async (dir: string[], name: string) => {
    const [, base, ext = ''] = name.match(/^(.*?)(\.(?:md|markdown))?$/i) ?? [name, name]
    let candidate = name
    for (let n = 2; await exists([...dir, candidate]); n++) candidate = `${base} ${n}${ext}`
    return candidate
  }

  /** Move or rename `from` to `to`; refuses to replace something already there. */
  const move = async (from: string[], to: string[]) => {
    const fromDir = await dirAt(from.slice(0, -1))
    const handle = await childHandle(fromDir, from[from.length - 1])
    if (!handle) throw new LocalFileError(`“${from[from.length - 1]}” isn’t there any more.`)
    const toDir = await dirAt(to.slice(0, -1))
    const name = to[to.length - 1]
    // A change of case only is the same name on most disks: go through another name.
    const sameEntry = key(from).toLowerCase() === key(to).toLowerCase()
    if (sameEntry && key(from) !== key(to)) {
      const temp = [...to.slice(0, -1), `.noteit-rename-${crypto.randomUUID()}`]
      await move(from, temp)
      return move(temp, to)
    }
    if (!sameEntry && (await childHandle(toDir, name))) throw new LocalFileError(`Something called “${name}” is already there.`)
    const movable = handle as Movable
    if (typeof movable.move === 'function') {
      try {
        await movable.move(toDir, name)
        return
      } catch (e) {
        // Not supported for this kind of folder: copy instead.
        if (!['NotSupportedError', 'InvalidModificationError'].includes((e as DOMException).name) && !(e instanceof TypeError)) throw e
      }
    }
    await copy(handle, toDir, name)
    await fromDir.removeEntry(from[from.length - 1], { recursive: true })
  }

  const readMeta = async (): Promise<TrashMeta> => {
    try {
      const f = await (await (await dirAt([TRASH_FOLDER])).getFileHandle(TRASH_META)).getFile()
      return JSON.parse(await f.text()) as TrashMeta
    } catch {
      return {}
    }
  }
  const writeMeta = async (meta: TrashMeta) => writeFile(await dirAt([TRASH_FOLDER], true), TRASH_META, JSON.stringify(meta))

  const fileAt = async (path: string[], create = false) =>
    (await dirAt(path.slice(0, -1), create)).getFileHandle(path[path.length - 1], { create })

  const store: NoteStore = {
    async listChildren(folderId) {
      const path = pathOf(folderId)
      const dir = await dirAt(path)
      const items: DriveItem[] = []
      const seen = new Set<string>()
      for await (const h of children(dir)) {
        if (h.kind === 'file' && !isMarkdownName(h.name)) continue
        seen.add(h.name)
        const item: DriveItem = { id: idFor([...path, h.name]), name: h.name, isFolder: h.kind === 'directory' }
        if (h.kind === 'file') {
          const f = await h.getFile()
          item.modifiedTime = iso(f.lastModified)
        }
        items.push(item)
      }
      // Gone from the folder (deleted or renamed outside noteit): drop their ids.
      const prefix = path.length ? `${key(path)}/` : ''
      for (const p of [...byPath.keys()]) {
        if (!p.startsWith(prefix)) continue
        const name = p.slice(prefix.length)
        if (!name.includes('/') && !seen.has(name)) forget([...path, name])
      }
      return items.sort((a, b) => Number(b.isFolder) - Number(a.isFolder) || a.name.localeCompare(b.name))
    },

    async readNote(file) {
      const f = await (await fileAt(pathOf(file.id))).getFile()
      return { id: file.id, name: f.name, markdown: await f.text(), version: version(f), modifiedTime: iso(f.lastModified) }
    },

    async saveNote(id, markdown, baseVersion, force = false) {
      const h = await fileAt(pathOf(id))
      const before = await h.getFile()
      if (!force && version(before) !== baseVersion) throw new ConflictError(iso(before.lastModified))
      const w = await h.createWritable()
      await w.write(markdown)
      await w.close()
      const after = await h.getFile()
      return { version: version(after), modifiedTime: iso(after.lastModified) }
    },

    async createNote(folderId, name, markdown) {
      const path = [...pathOf(folderId), name]
      if (await exists(path)) throw new LocalFileError(`Something called “${name}” is already there.`)
      const h = await fileAt(path, true)
      const w = await h.createWritable()
      await w.write(markdown)
      await w.close()
      const f = await h.getFile()
      const time = iso(f.lastModified)
      return { item: { id: idFor(path), name, isFolder: false, createdTime: time, modifiedTime: time }, version: version(f) }
    },

    async createFolder(parentId, name) {
      const path = [...pathOf(parentId), name]
      if (await exists(path)) throw new LocalFileError(`Something called “${name}” is already there.`)
      await dirAt(path, true)
      return { id: idFor(path), name, isFolder: true }
    },

    async trashItem(_rootId, id, parentId) {
      const path = pathOf(id)
      const name = path[path.length - 1]
      await dirAt([TRASH_FOLDER], true)
      const inTrash = await freeName([TRASH_FOLDER], name)
      await move(path, [TRASH_FOLDER, inTrash])
      repath(path, [TRASH_FOLDER, inTrash])
      const meta = await readMeta()
      meta[inTrash] = { from: parentId, at: new Date().toISOString(), name }
      await writeMeta(meta)
    },

    async listTrash() {
      let dir: Dir
      try {
        dir = await dirAt([TRASH_FOLDER])
      } catch {
        return []
      }
      const meta = await readMeta()
      const items: TrashedItem[] = []
      for await (const h of children(dir)) {
        if (h.name === TRASH_META || (h.kind === 'file' && !isMarkdownName(h.name))) continue
        const m = meta[h.name]
        const modifiedTime = h.kind === 'file' ? iso((await h.getFile()).lastModified) : undefined
        items.push({
          id: idFor([TRASH_FOLDER, h.name]),
          name: m?.name ?? h.name,
          isFolder: h.kind === 'directory',
          modifiedTime,
          // Put there by hand: it goes back to the top level.
          parentId: m?.from ?? rootId,
          trashedTime: m?.at,
        })
      }
      return items.sort((a, b) => (b.trashedTime ?? '').localeCompare(a.trashedTime ?? ''))
    },

    async restoreItem(_rootId, item) {
      const path = pathOf(item.id)
      // Its folder may be gone, or in .trash itself: back to the top level.
      let to = item.parentId
      let toPath: string[] = []
      if (to !== rootId) {
        const p = index.ids[to]?.split('/')
        if (p && p[0] !== TRASH_FOLDER && (await exists(p))) toPath = p
        else to = rootId
      }
      const name = await freeName(toPath, item.name)
      await move(path, [...toPath, name])
      repath(path, [...toPath, name])
      const meta = await readMeta()
      delete meta[path[path.length - 1]]
      await writeMeta(meta)
      return to
    },

    async purgeTrash(_rootId, before) {
      let dir: Dir
      try {
        dir = await dirAt([TRASH_FOLDER])
      } catch {
        return 0
      }
      const meta = await readMeta()
      let purged = 0
      const names: string[] = []
      for await (const h of children(dir)) if (h.name !== TRASH_META) names.push(h.name)
      for (const name of names) {
        const at = meta[name]?.at
        // Put there by hand, so with no time: its days start now.
        if (!at) meta[name] = { from: rootId, at: new Date().toISOString(), name }
        else if (at < before) {
          await dir.removeEntry(name, { recursive: true })
          forget([TRASH_FOLDER, name])
          delete meta[name]
          purged++
        }
      }
      await writeMeta(meta)
      return purged
    },

    async renameItem(id, name) {
      const path = pathOf(id)
      const to = [...path.slice(0, -1), name]
      await move(path, to)
      repath(path, to)
    },

    async moveItem(id, _from, toFolderId) {
      const path = pathOf(id)
      const to = [...pathOf(toFolderId), path[path.length - 1]]
      await move(path, to)
      repath(path, to)
    },

    async writeAttachment(_rootId, path, file) {
      await writeFile(await dirAt(path.slice(0, -1), true), path[path.length - 1], file)
    },

    async putFile(_rootId, path, file) {
      await writeFile(await dirAt(path.slice(0, -1), true), path[path.length - 1], file)
    },

    async readAttachment(_rootId, path) {
      try {
        return await (await fileAt(path)).getFile()
      } catch {
        throw new LocalFileError(`Attachment not found: ${path.join('/')}`)
      }
    },

    async renameAttachment(_rootId, path, name) {
      await move(path, [...path.slice(0, -1), name])
    },

    async deleteAttachment(_rootId, path) {
      await (await dirAt(path.slice(0, -1))).removeEntry(path[path.length - 1])
    },

    async listAttachments(_rootId, dirName) {
      const files: AttachmentFile[] = []
      const walk = async (dir: Dir, path: string[]) => {
        for await (const h of children(dir)) {
          if (h.kind === 'directory') await walk(h, [...path, h.name])
          else {
            const f = await h.getFile()
            files.push({ path: [...path, h.name], modifiedTime: iso(f.lastModified), size: f.size })
          }
        }
      }
      try {
        await walk(await dirAt([dirName]), [dirName])
      } catch (e) {
        if ((e as DOMException).name !== 'NotFoundError') throw e
      }
      return files
    },
  }

  // Errors from the disk are never "offline": mark them so the app says what went wrong.
  for (const [name, fn] of Object.entries(store) as [keyof NoteStore, (...a: unknown[]) => Promise<unknown>][]) {
    ;(store as unknown as Record<string, unknown>)[name] = async (...args: unknown[]) => {
      try {
        return await fn.apply(store, args)
      } catch (e) {
        if (e instanceof ConflictError || e instanceof LocalFileError) throw e
        throw new LocalFileError(e instanceof Error ? e.message : String(e))
      }
    }
  }
  return { store, rootId }
}
