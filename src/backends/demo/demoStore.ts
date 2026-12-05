import { ConflictError, type AttachmentFile, type DriveItem, type NoteStore, type TrashedItem } from '../types'

// In-memory store used when no Google client ID is configured, so the UI can be
// developed and tried without Google credentials. Notes start from the .md
// files in demo-notes/ (read as plain text, the same way Drive files are), so
// a note copied there behaves as it does from Drive. Changes are lost on reload.

type Entry = DriveItem & {
  parent: string
  markdown?: string
  version: number
  /** In the trash: deleted itself ('explicit') or inside a deleted folder ('implicit'). */
  trashed?: 'explicit' | 'implicit'
  trashedTime?: string
}

export const DEMO_ROOT = { id: 'demo-root', name: 'Demo notes' }

const files = import.meta.glob('../../demo-notes/**/*.md', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>

/** Folders and notes from demo-notes/, keyed by their path inside it. */
function seed(): Entry[] {
  const now = new Date().toISOString()
  const entries = new Map<string, Entry>()
  const folderId = (dirs: string[]): string => {
    if (!dirs.length) return DEMO_ROOT.id
    const id = `demo:${dirs.join('/')}`
    if (!entries.has(id)) {
      entries.set(id, {
        id,
        name: dirs[dirs.length - 1],
        isFolder: true,
        parent: folderId(dirs.slice(0, -1)),
        version: 1,
        createdTime: now,
        modifiedTime: now,
      })
    }
    return id
  }
  for (const [file, markdown] of Object.entries(files)) {
    const parts = file.slice(file.indexOf('demo-notes/') + 'demo-notes/'.length).split('/')
    const id = `demo:${parts.join('/')}`
    const parent = folderId(parts.slice(0, -1))
    entries.set(id, { id, name: parts[parts.length - 1], isFolder: false, parent, markdown, version: 1, createdTime: now, modifiedTime: now })
  }
  return [...entries.values()]
}

export function createDemoStore(): NoteStore {
  const entries = new Map<string, Entry>(seed().map((e) => [e.id, e]))
  // Each note's past contents, oldest first, like Drive's revisions.
  const history = new Map<string, { id: string; modifiedTime: string; markdown: string }[]>()
  const remember = (e: Entry) => {
    const list = history.get(e.id) ?? []
    list.push({ id: String(e.version), modifiedTime: e.modifiedTime ?? new Date().toISOString(), markdown: e.markdown ?? '' })
    history.set(e.id, list)
  }
  const revisionsOf = (e: Entry) => {
    if (!history.has(e.id)) remember(e)
    return history.get(e.id)!
  }
  const attachments = new Map<string, { file: Blob; modifiedTime: string }>()
  // Like Drive, nothing goes through while the browser is offline.
  const delay = async () => {
    await new Promise((r) => setTimeout(r, 120))
    if (!navigator.onLine) throw new TypeError('Failed to fetch')
  }
  const toItem = ({ id, name, isFolder, createdTime, modifiedTime }: Entry): DriveItem => ({
    id,
    name,
    isFolder,
    createdTime,
    modifiedTime,
  })

  /** Everything inside folder `id` (at any depth) that `keep` accepts, not looking past rejected items. */
  const descendants = (id: string, keep: (e: Entry) => boolean): Entry[] => {
    const found: Entry[] = []
    for (let level = [id]; level.length; ) {
      const next = [...entries.values()].filter((e) => level.includes(e.parent) && keep(e))
      found.push(...next)
      level = next.map((e) => e.id)
    }
    return found
  }

  return {
    async listChildren(folderId) {
      await delay()
      return [...entries.values()]
        .filter((e) => e.parent === folderId && !e.trashed)
        .sort((a, b) => Number(b.isFolder) - Number(a.isFolder) || a.name.localeCompare(b.name))
        .map(toItem)
    },
    async readNote(file) {
      await delay()
      const e = entries.get(file.id)
      if (!e) throw new Error('Note not found')
      return {
        id: e.id,
        name: e.name,
        markdown: e.markdown ?? '',
        version: String(e.version),
        modifiedTime: e.modifiedTime,
      }
    },
    async saveNote(id, markdown, baseVersion, force = false) {
      await delay()
      const e = entries.get(id)
      if (!e) throw new Error('Note not found')
      if (!force && String(e.version) !== baseVersion) throw new ConflictError(e.modifiedTime)
      revisionsOf(e)
      e.markdown = markdown
      e.version += 1
      e.modifiedTime = new Date().toISOString()
      remember(e)
      return { version: String(e.version), modifiedTime: e.modifiedTime }
    },
    async listRevisions(id) {
      await delay()
      const e = entries.get(id)
      if (!e) throw new Error('Note not found')
      return revisionsOf(e).map(({ id, modifiedTime, markdown }) => ({
        id,
        modifiedTime,
        size: new TextEncoder().encode(markdown).length,
      }))
    },
    async readRevision(id, revisionId) {
      await delay()
      const e = entries.get(id)
      const r = e && revisionsOf(e).find((x) => x.id === revisionId)
      if (!r) throw new Error('Version not found')
      return r.markdown
    },
    async createFolder(parentId, name) {
      await delay()
      const e: Entry = {
        id: crypto.randomUUID(),
        name,
        isFolder: true,
        parent: parentId,
        version: 1,
        createdTime: new Date().toISOString(),
        modifiedTime: new Date().toISOString(),
      }
      entries.set(e.id, e)
      return toItem(e)
    },
    async trashItem(_rootId, id) {
      await delay()
      const e = entries.get(id)
      if (!e || e.trashed) throw new Error('Item not found')
      // A folder takes everything in it along, like Drive.
      for (const d of descendants(id, (x) => !x.trashed)) d.trashed = 'implicit'
      e.trashed = 'explicit'
      e.trashedTime = new Date().toISOString()
    },
    async listTrash() {
      await delay()
      return [...entries.values()]
        .filter((e) => e.trashed === 'explicit')
        .sort((a, b) => (b.trashedTime ?? '').localeCompare(a.trashedTime ?? ''))
        .map((e): TrashedItem => ({ ...toItem(e), parentId: e.parent, trashedTime: e.trashedTime }))
    },
    async restoreItem(rootId, item) {
      await delay()
      const e = entries.get(item.id)
      if (e?.trashed !== 'explicit') throw new Error('Item not found')
      for (const d of descendants(item.id, (x) => x.trashed === 'implicit')) d.trashed = undefined
      e.trashed = undefined
      e.trashedTime = undefined
      // Its folder is gone or still deleted: back to the top level.
      if (!entries.get(e.parent) || entries.get(e.parent)?.trashed) e.parent = rootId
      return e.parent
    },
    async purgeTrash(_rootId, before) {
      await delay()
      const expired = [...entries.values()].filter((e) => e.trashed === 'explicit' && (e.trashedTime ?? '') < before)
      for (const e of expired) {
        for (const d of descendants(e.id, (x) => x.trashed === 'implicit')) entries.delete(d.id)
        entries.delete(e.id)
      }
      return expired.length
    },
    async renameItem(id, name) {
      await delay()
      const e = entries.get(id)
      if (!e) throw new Error('Item not found')
      e.name = name
    },
    async moveItem(id, _from, toFolderId) {
      await delay()
      const e = entries.get(id)
      if (!e) throw new Error('Item not found')
      e.parent = toFolderId
    },
    async writeAttachment(rootId, path, file) {
      await delay()
      attachments.set([rootId, ...path].join('/'), { file, modifiedTime: new Date().toISOString() })
    },
    async putFile(rootId, path, file) {
      await delay()
      attachments.set([rootId, ...path].join('/'), { file, modifiedTime: new Date().toISOString() })
    },
    async readAttachment(rootId, path) {
      await delay()
      const entry = attachments.get([rootId, ...path].join('/'))
      if (!entry) throw new Error(`Attachment not found: ${path.join('/')}`)
      return entry.file
    },
    async listAttachments(rootId, dir) {
      await delay()
      const prefix = `${rootId}/${dir}/`
      const files: AttachmentFile[] = []
      for (const [key, { file, modifiedTime }] of attachments) {
        if (key.startsWith(prefix)) files.push({ path: key.slice(rootId.length + 1).split('/'), modifiedTime, size: file.size })
      }
      return files
    },
    async renameAttachment(rootId, path, name) {
      await delay()
      const from = [rootId, ...path].join('/')
      const to = [rootId, ...path.slice(0, -1), name].join('/')
      const entry = attachments.get(from)
      if (!entry) throw new Error(`Attachment not found: ${path.join('/')}`)
      if (from !== to && attachments.has(to)) throw new Error(`Something called “${name}” is already there.`)
      attachments.delete(from)
      attachments.set(to, entry)
    },
    async deleteAttachment(rootId, path) {
      await delay()
      attachments.delete([rootId, ...path].join('/'))
    },
    async createNote(folderId, name, markdown) {
      await delay()
      const e: Entry = {
        id: crypto.randomUUID(),
        name,
        isFolder: false,
        parent: folderId,
        markdown,
        version: 1,
        createdTime: new Date().toISOString(),
        modifiedTime: new Date().toISOString(),
      }
      entries.set(e.id, e)
      return { item: toItem(e), version: String(e.version) }
    },
  }
}
