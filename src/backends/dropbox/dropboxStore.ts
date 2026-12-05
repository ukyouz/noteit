import {
  ConflictError,
  isMarkdownName,
  type AttachmentFile,
  type DriveItem,
  type NoteStore,
  type Revision,
  type TrashedItem,
  TRASH_FOLDER,
} from '../types'

// Dropbox with App folder access: everything lives under Dropbox/Apps/noteit,
// whose root is the path ''. Workspaces are its subfolders. Items are known by
// their Dropbox ids ("id:…"), which every endpoint takes in place of a path and
// which stay the same through renames and moves.

const API = 'https://api.dropboxapi.com/2'
const CONTENT = 'https://content.dropboxapi.com/2'

/** The user's property template that marks items in .trash. */
const TEMPLATE_NAME = 'noteit-trash'
const FROM_KEY = 'trashedFrom'
const AT_KEY = 'trashedAt'
const NAME_KEY = 'originalName'

type PropertyGroup = { template_id: string; fields: { name: string; value: string }[] }

type Metadata = {
  '.tag': 'file' | 'folder' | 'deleted'
  id: string
  name: string
  path_lower?: string
  path_display?: string
  rev?: string
  server_modified?: string
  size?: number
  property_groups?: PropertyGroup[]
}

/** Thrown for a Dropbox API error, with Dropbox's own summary (like "path/not_found/"). */
class DropboxError extends Error {
  summary: string
  constructor(status: number, summary: string) {
    super(`Dropbox request failed (${status}): ${summary}`)
    this.name = 'DropboxError'
    this.summary = summary
  }
}

const notFound = (e: unknown) => e instanceof DropboxError && /not_found/.test(e.summary)

/** Dropbox-API-Arg must be ASCII: other characters go as \uXXXX. */
const apiArg = (arg: unknown) => JSON.stringify(arg).replace(/[\u007f-￿]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`)

const toItem = (m: Metadata): DriveItem => ({
  id: m.id,
  name: m.name,
  isFolder: m['.tag'] === 'folder',
  modifiedTime: m.server_modified,
})

/** The app folder's own root: what the app calls 'root' (where workspaces go) and ''. */
const isRoot = (id: string) => id === '' || id === 'root'

export function createDropboxStore(getToken: () => Promise<string>): NoteStore {
  async function call<T>(endpoint: string, arg?: unknown): Promise<T> {
    const res = await fetch(`${API}/${endpoint}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${await getToken()}`,
        ...(arg === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: arg === undefined ? undefined : JSON.stringify(arg),
    })
    if (!res.ok) throw new DropboxError(res.status, await errorSummary(res))
    return res.json() as Promise<T>
  }

  async function errorSummary(res: Response): Promise<string> {
    const text = await res.text()
    try {
      return (JSON.parse(text) as { error_summary?: string }).error_summary ?? text
    } catch {
      return text
    }
  }

  async function download(path: string): Promise<{ meta: Metadata; body: Response }> {
    const res = await fetch(`${CONTENT}/files/download`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${await getToken()}`, 'Dropbox-API-Arg': apiArg({ path }) },
    })
    if (!res.ok) throw new DropboxError(res.status, await errorSummary(res))
    return { meta: JSON.parse(res.headers.get('Dropbox-API-Result') ?? '{}') as Metadata, body: res }
  }

  async function upload(path: string, body: Blob | string, mode: unknown, autorename = false): Promise<Metadata> {
    const res = await fetch(`${CONTENT}/files/upload`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${await getToken()}`,
        'Content-Type': 'application/octet-stream',
        'Dropbox-API-Arg': apiArg({ path, mode, autorename, mute: true }),
      },
      body,
    })
    if (!res.ok) throw new DropboxError(res.status, await errorSummary(res))
    return res.json() as Promise<Metadata>
  }

  const getMeta = (path: string, props?: string) =>
    call<Metadata>('files/get_metadata', {
      path,
      ...(props ? { include_property_groups: { '.tag': 'filter_some', filter_some: [props] } } : {}),
    })

  /** The path of a folder (or the app folder's root, ''), from its id. */
  async function pathOf(id: string): Promise<string> {
    if (isRoot(id)) return ''
    return (await getMeta(id)).path_lower!
  }

  async function listFolder(path: string, recursive = false, props?: string): Promise<Metadata[]> {
    const entries: Metadata[] = []
    let page = await call<{ entries: Metadata[]; cursor: string; has_more: boolean }>('files/list_folder', {
      path,
      recursive,
      limit: 2000,
      ...(props ? { include_property_groups: { '.tag': 'filter_some', filter_some: [props] } } : {}),
    })
    entries.push(...page.entries)
    while (page.has_more) {
      page = await call('files/list_folder/continue', { cursor: page.cursor })
      entries.push(...page.entries)
    }
    return entries
  }

  async function move(from: string, to: string, autorename = true): Promise<Metadata> {
    const { metadata } = await call<{ metadata: Metadata }>('files/move_v2', { from_path: from, to_path: to, autorename })
    return metadata
  }

  async function createFolder(parentId: string, name: string): Promise<DriveItem> {
    const { metadata } = await call<{ metadata: Metadata }>('files/create_folder_v2', {
      path: `${await pathOf(parentId)}/${name}`,
      autorename: false,
    })
    return toItem({ ...metadata, '.tag': 'folder' })
  }

  // The trash template's id, looked up (or made) once.
  let templateId: Promise<string> | null = null
  function trashTemplate(): Promise<string> {
    templateId ??= (async () => {
      const { template_ids } = await call<{ template_ids: string[] }>('file_properties/templates/list_for_user')
      for (const id of template_ids) {
        const t = await call<{ name: string }>('file_properties/templates/get_for_user', { template_id: id })
        if (t.name === TEMPLATE_NAME) return id
      }
      const field = (name: string, description: string) => ({ name, description, type: 'string' })
      const made = await call<{ template_id: string }>('file_properties/templates/add_for_user', {
        name: TEMPLATE_NAME,
        description: 'Where a note in noteit’s .trash came from, and when.',
        fields: [
          field(FROM_KEY, 'Id of the folder it was deleted from'),
          field(AT_KEY, 'When it was deleted (ISO time)'),
          field(NAME_KEY, 'Its name before it was deleted'),
        ],
      })
      return made.template_id
    })().catch((e: unknown) => {
      templateId = null
      throw e
    })
    return templateId
  }

  const trashProps = (m: Metadata, template: string) => {
    const group = m.property_groups?.find((g) => g.template_id === template)
    return Object.fromEntries(group?.fields.map((f) => [f.name, f.value]) ?? []) as Record<string, string | undefined>
  }

  return {
    async listChildren(folderId) {
      const items: DriveItem[] = []
      for (const m of await listFolder(await pathOf(folderId))) {
        const isFolder = m['.tag'] === 'folder'
        if (m['.tag'] === 'deleted') continue
        if (isFolder ? m.name !== TRASH_FOLDER : isMarkdownName(m.name)) items.push(toItem(m))
      }
      return items
    },

    async readNote(file) {
      const { meta, body } = await download(file.id)
      return { id: meta.id, name: meta.name, markdown: await body.text(), version: meta.rev!, modifiedTime: meta.server_modified }
    },

    async saveNote(id, markdown, baseVersion, force = false) {
      // Dropbox checks the revision itself: an update from an old rev is refused.
      const { path_lower } = await getMeta(id)
      const mode = force ? { '.tag': 'overwrite' } : { '.tag': 'update', update: baseVersion }
      try {
        const m = await upload(path_lower!, markdown, mode)
        return { version: m.rev!, modifiedTime: m.server_modified }
      } catch (e) {
        if (e instanceof DropboxError && /conflict/.test(e.summary)) {
          throw new ConflictError((await getMeta(id).catch(() => null))?.server_modified)
        }
        throw e
      }
    },

    async createNote(folderId, name, markdown) {
      const m = await upload(`${await pathOf(folderId)}/${name}`, markdown, { '.tag': 'add' })
      return { item: toItem(m), version: m.rev! }
    },

    createFolder,

    async writeAttachment(rootId, path, file) {
      // Uploads create the folders on the way.
      await upload(`${await pathOf(rootId)}/${path.join('/')}`, file, { '.tag': 'add' }, true)
    },

    async putFile(rootId, path, file) {
      await upload(`${await pathOf(rootId)}/${path.join('/')}`, file, { '.tag': 'overwrite' })
    },

    async readAttachment(rootId, path) {
      try {
        return await (await download(`${await pathOf(rootId)}/${path.join('/')}`)).body.blob()
      } catch (e) {
        if (notFound(e)) throw new Error(`Attachment not found: ${path.join('/')}`)
        throw e
      }
    },

    async renameAttachment(rootId, path, name) {
      const dir = `${await pathOf(rootId)}/${path.slice(0, -1).join('/')}`
      await move(`${dir}/${path[path.length - 1]}`, `${dir}/${name}`, false)
    },

    async deleteAttachment(rootId, path) {
      // Dropbox keeps deleted files for a while, restorable from its website.
      await call('files/delete_v2', { path: `${await pathOf(rootId)}/${path.join('/')}` })
    },

    async listAttachments(rootId, dir) {
      const base = await pathOf(rootId)
      let entries: Metadata[]
      try {
        entries = await listFolder(`${base}/${dir}`, true)
      } catch (e) {
        if (notFound(e)) return []
        throw e
      }
      const files: AttachmentFile[] = []
      for (const m of entries) {
        if (m['.tag'] !== 'file') continue
        // Path from the root folder, in the names' own case.
        const rel = m.path_display!.split('/').slice(base.split('/').length)
        files.push({ path: rel, modifiedTime: m.server_modified, size: m.size })
      }
      return files
    },

    async trashItem(rootId, id, parentId) {
      const [template, root, item] = await Promise.all([trashTemplate(), pathOf(rootId), getMeta(id)])
      const moved = await move(id, `${root}/${TRASH_FOLDER}/${item.name}`)
      await call('file_properties/properties/add', {
        path: moved.id,
        property_groups: [
          {
            template_id: template,
            fields: [
              { name: FROM_KEY, value: parentId },
              { name: AT_KEY, value: new Date().toISOString() },
              { name: NAME_KEY, value: item.name },
            ],
          },
        ],
      })
    },

    async listTrash(rootId) {
      const template = await trashTemplate()
      let entries: Metadata[]
      try {
        entries = await listFolder(`${await pathOf(rootId)}/${TRASH_FOLDER}`, false, template)
      } catch (e) {
        if (notFound(e)) return []
        throw e
      }
      const items: TrashedItem[] = []
      for (const m of entries) {
        const isFolder = m['.tag'] === 'folder'
        if (m['.tag'] === 'deleted' || (!isFolder && !isMarkdownName(m.name))) continue
        const props = trashProps(m, template)
        // Put there by hand: it goes back to the top level.
        items.push({ ...toItem(m), parentId: props[FROM_KEY] ?? rootId, trashedTime: props[AT_KEY] })
      }
      return items.sort((a, b) => (b.trashedTime ?? '').localeCompare(a.trashedTime ?? ''))
    },

    async restoreItem(rootId, item) {
      const template = await trashTemplate()
      const root = await pathOf(rootId)
      const trash = `${root}/${TRASH_FOLDER}`.toLowerCase()
      // Its folder may have been deleted since, or be in .trash itself.
      let to = item.parentId
      let toPath = root
      if (to !== rootId) {
        const parent = await getMeta(to).catch(() => null)
        if (!parent || parent['.tag'] !== 'folder' || parent.path_lower!.startsWith(`${trash}/`)) to = rootId
        else toPath = parent.path_lower!
      }
      const meta = await getMeta(item.id, template)
      const name = trashProps(meta, template)[NAME_KEY] ?? meta.name
      await move(item.id, `${toPath}/${name}`)
      await call('file_properties/properties/remove', { path: item.id, property_template_ids: [template] }).catch(() => {})
      return to
    },

    async purgeTrash(rootId, before) {
      const template = await trashTemplate()
      let purged = 0
      for (const item of await this.listTrash(rootId)) {
        if (!item.trashedTime) {
          // Put there by hand, so with no time: its days start now.
          await call('file_properties/properties/add', {
            path: item.id,
            property_groups: [
              {
                template_id: template,
                fields: [
                  { name: FROM_KEY, value: rootId },
                  { name: AT_KEY, value: new Date().toISOString() },
                  { name: NAME_KEY, value: item.name },
                ],
              },
            ],
          })
        } else if (item.trashedTime < before) {
          // To Dropbox's deleted files, which it keeps for a while.
          await call('files/delete_v2', { path: item.id })
          purged++
        }
      }
      return purged
    },

    async renameItem(id, name) {
      const { path_lower } = await getMeta(id)
      await move(id, `${path_lower!.slice(0, path_lower!.lastIndexOf('/'))}/${name}`, false)
    },

    async moveItem(id, _fromFolderId, toFolderId) {
      const { name } = await getMeta(id)
      await move(id, `${await pathOf(toFolderId)}/${name}`, false)
    },

    async findText(query) {
      // Content search depends on the Dropbox plan; names match either way.
      // The app checks the actual text of what comes back.
      const ids: string[] = []
      type Page = { matches: { metadata: { metadata: Metadata } }[]; has_more: boolean; cursor?: string }
      let page = await call<Page>('files/search_v2', {
        query,
        options: { file_extensions: ['md', 'markdown'], file_status: 'active', max_results: 1000 },
      })
      for (;;) {
        ids.push(...page.matches.map((m) => m.metadata.metadata.id))
        if (!page.has_more || !page.cursor) break
        page = await call<Page>('files/search/continue_v2', { cursor: page.cursor })
      }
      return ids
    },

    async listRevisions(id) {
      // Dropbox keeps past versions for 30 days (longer on some plans), newest first.
      const { entries } = await call<{ entries: Metadata[] }>('files/list_revisions', { path: id, mode: 'id', limit: 100 })
      const revisions: Revision[] = entries.map((m) => ({ id: m.rev!, modifiedTime: m.server_modified, size: m.size }))
      return revisions.reverse()
    },

    async readRevision(_id, revisionId) {
      return (await download(`rev:${revisionId}`)).body.text()
    },
  }
}
