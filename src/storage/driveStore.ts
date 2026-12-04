import {
  ConflictError,
  isMarkdownName,
  type AttachmentFile,
  type DriveItem,
  type LoadedNote,
  type NoteStore,
  type Revision,
  type SaveResult,
  type TrashedItem,
  TRASH_FOLDER,
} from './types'

const API = 'https://www.googleapis.com/drive/v3'
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3'
const FOLDER_MIME = 'application/vnd.google-apps.folder'

type DriveFile = {
  id: string
  name: string
  mimeType: string
  createdTime?: string
  modifiedTime?: string
  size?: string
  headRevisionId?: string
  md5Checksum?: string
  parents?: string[]
  trashed?: boolean
  appProperties?: Record<string, string>
}

/** appProperties on an item in .trash: the folder it came from, and when. */
const FROM_KEY = 'noteitTrashedFrom'
const AT_KEY = 'noteitTrashedAt'

// Conflicts are detected with the head revision ID, which changes only when the
// file's content is replaced. Drive's `version` field is not usable for this: it
// also increases on server-side metadata changes (indexing, view times), which
// made every other save look like a conflict.
const contentVersion = (f: { headRevisionId?: string; md5Checksum?: string }) =>
  f.headRevisionId ?? f.md5Checksum ?? ''

export function createDriveStore(getToken: () => Promise<string>): NoteStore {
  async function request(url: string, init: RequestInit = {}): Promise<Response> {
    const token = await getToken()
    const res = await fetch(url, {
      ...init,
      headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${token}` },
    })
    if (!res.ok) {
      throw new Error(`Google Drive request failed (${res.status}): ${await res.text()}`)
    }
    return res
  }

  async function getMeta(id: string): Promise<DriveFile> {
    const res = await request(`${API}/files/${id}?fields=id,name,mimeType,headRevisionId,md5Checksum,modifiedTime`)
    return res.json()
  }

  async function createFolder(parentId: string, name: string): Promise<DriveItem> {
    const res = await request(`${API}/files?fields=id,name,mimeType,createdTime,modifiedTime`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=UTF-8' },
      body: JSON.stringify({ name, mimeType: FOLDER_MIME, parents: [parentId] }),
    })
    const f: DriveFile = await res.json()
    return { id: f.id, name: f.name, isFolder: true, createdTime: f.createdTime, modifiedTime: f.modifiedTime }
  }

  const quote = (text: string) => text.replace(/\\/g, '\\\\').replace(/'/g, "\\'")

  async function findChild(parentId: string, name: string, folder: boolean): Promise<string | undefined> {
    const params = new URLSearchParams({
      q: `name = '${quote(name)}' and '${parentId}' in parents and trashed = false and mimeType ${folder ? '=' : '!='} '${FOLDER_MIME}'`,
      fields: 'files(id)',
      pageSize: '1',
    })
    const res = await request(`${API}/files?${params}`)
    const data: { files: { id: string }[] } = await res.json()
    return data.files[0]?.id
  }

  // Attachment folder ids by "rootId/name/name…". Folder creation runs one at
  // a time so parallel uploads don't each create their own "2026" folder.
  const folderIds = new Map<string, string>()
  let folderChain: Promise<unknown> = Promise.resolve()

  async function resolveFolder(rootId: string, dirs: string[], create: boolean): Promise<string | undefined> {
    let id = rootId
    for (let i = 0; i < dirs.length; i++) {
      const key = [rootId, ...dirs.slice(0, i + 1)].join('/')
      let next = folderIds.get(key)
      if (!next) {
        const parent = id
        const find = async () => {
          const found = folderIds.get(key) ?? (await findChild(parent, dirs[i], true))
          return found ?? (create ? (await createFolder(parent, dirs[i])).id : undefined)
        }
        const step = create ? folderChain.then(find) : find()
        if (create) folderChain = step.catch(() => {})
        next = await step
        if (!next) return undefined
        folderIds.set(key, next)
      }
      id = next
    }
    return id
  }

  return {
    async listChildren(folderId) {
      const items: DriveItem[] = []
      let pageToken: string | undefined
      do {
        const params = new URLSearchParams({
          q: `'${folderId}' in parents and trashed = false`,
          fields: 'nextPageToken, files(id, name, mimeType, createdTime, modifiedTime)',
          orderBy: 'folder,name_natural',
          pageSize: '1000',
        })
        if (pageToken) params.set('pageToken', pageToken)
        const res = await request(`${API}/files?${params}`)
        const data: { files: DriveFile[]; nextPageToken?: string } = await res.json()
        for (const f of data.files) {
          const isFolder = f.mimeType === FOLDER_MIME
          // Drive's name search only matches prefixes, so filter extensions here.
          // The workspace's .trash folder stays out of the tree.
          if (isFolder ? f.name !== TRASH_FOLDER : isMarkdownName(f.name)) {
            items.push({ id: f.id, name: f.name, isFolder, createdTime: f.createdTime, modifiedTime: f.modifiedTime })
          }
        }
        pageToken = data.nextPageToken
      } while (pageToken)
      return items
    },

    async readNote(file) {
      const [meta, body] = await Promise.all([
        getMeta(file.id),
        request(`${API}/files/${file.id}?alt=media`).then((r) => r.text()),
      ])
      const note: LoadedNote = {
        id: meta.id,
        name: meta.name,
        markdown: body,
        version: contentVersion(meta),
        modifiedTime: meta.modifiedTime,
      }
      return note
    },

    async saveNote(id, markdown, baseVersion, force = false): Promise<SaveResult> {
      if (!force) {
        const meta = await getMeta(id)
        if (contentVersion(meta) !== baseVersion) throw new ConflictError(meta.modifiedTime)
      }
      const res = await request(
        `${UPLOAD}/files/${id}?uploadType=media&fields=headRevisionId,md5Checksum,modifiedTime`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'text/markdown; charset=UTF-8' },
          body: markdown,
        },
      )
      const data: DriveFile = await res.json()
      return { version: contentVersion(data), modifiedTime: data.modifiedTime }
    },

    createFolder,

    async writeAttachment(rootId, path, file) {
      const name = path[path.length - 1]
      const parent = await resolveFolder(rootId, path.slice(0, -1), true)
      const boundary = `noteit-${crypto.randomUUID()}`
      const metadata = { name, parents: [parent] }
      // A Blob body keeps the file's bytes as they are.
      const body = new Blob([
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n`,
        `--${boundary}\r\nContent-Type: ${file.type || 'application/octet-stream'}\r\n\r\n`,
        file,
        `\r\n--${boundary}--`,
      ])
      await request(`${UPLOAD}/files?uploadType=multipart&fields=id`, {
        method: 'POST',
        headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
        body,
      })
    },

    async putFile(rootId, path, file) {
      const parent = await resolveFolder(rootId, path.slice(0, -1), true)
      const id = parent && (await findChild(parent, path[path.length - 1], false))
      if (!id) return this.writeAttachment(rootId, path, file)
      await request(`${UPLOAD}/files/${id}?uploadType=media&fields=id`, {
        method: 'PATCH',
        headers: { 'Content-Type': file.type || 'application/octet-stream' },
        body: file,
      })
    },

    async readAttachment(rootId, path) {
      const missing = () => new Error(`Attachment not found: ${path.join('/')}`)
      const parent = await resolveFolder(rootId, path.slice(0, -1), false)
      if (!parent) throw missing()
      const id = await findChild(parent, path[path.length - 1], false)
      if (!id) throw missing()
      return (await request(`${API}/files/${id}?alt=media`)).blob()
    },

    async listAttachments(rootId, dir) {
      const top = await resolveFolder(rootId, [dir], false)
      if (!top) return []
      const files: AttachmentFile[] = []
      // Walk the folder and its subfolders (the YYYY/MM ones), level by level.
      let level: Array<{ id: string; path: string[] }> = [{ id: top, path: [dir] }]
      while (level.length) {
        const next: typeof level = []
        await Promise.all(
          level.map(async (folder) => {
            let pageToken: string | undefined
            do {
              const params = new URLSearchParams({
                q: `'${folder.id}' in parents and trashed = false`,
                fields: 'nextPageToken, files(id, name, mimeType, modifiedTime, size)',
                pageSize: '1000',
              })
              if (pageToken) params.set('pageToken', pageToken)
              const res = await request(`${API}/files?${params}`)
              const data: { files: DriveFile[]; nextPageToken?: string } = await res.json()
              for (const f of data.files) {
                const path = [...folder.path, f.name]
                if (f.mimeType === FOLDER_MIME) {
                  folderIds.set([rootId, ...path].join('/'), f.id)
                  next.push({ id: f.id, path })
                } else {
                  files.push({ path, modifiedTime: f.modifiedTime, size: f.size ? Number(f.size) : undefined })
                }
              }
              pageToken = data.nextPageToken
            } while (pageToken)
          }),
        )
        level = next
      }
      return files
    },

    async trashItem(rootId, id, parentId) {
      const trash = await resolveFolder(rootId, [TRASH_FOLDER], true)
      const params = new URLSearchParams({ addParents: trash!, removeParents: parentId, fields: 'id' })
      await request(`${API}/files/${id}?${params}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json; charset=UTF-8' },
        body: JSON.stringify({ appProperties: { [FROM_KEY]: parentId, [AT_KEY]: new Date().toISOString() } }),
      })
    },

    async listTrash(rootId) {
      const trash = await resolveFolder(rootId, [TRASH_FOLDER], false)
      if (!trash) return []
      const items: TrashedItem[] = []
      let pageToken: string | undefined
      do {
        const params = new URLSearchParams({
          q: `'${trash}' in parents and trashed = false`,
          fields: 'nextPageToken, files(id, name, mimeType, createdTime, modifiedTime, appProperties)',
          pageSize: '1000',
        })
        if (pageToken) params.set('pageToken', pageToken)
        const res = await request(`${API}/files?${params}`)
        const data: { files: DriveFile[]; nextPageToken?: string } = await res.json()
        for (const f of data.files) {
          const isFolder = f.mimeType === FOLDER_MIME
          if (!isFolder && !isMarkdownName(f.name)) continue
          const { id, name, createdTime, modifiedTime, appProperties: props } = f
          // Put there by hand: it goes back to the top level.
          const parentId = props?.[FROM_KEY] ?? rootId
          items.push({ id, name, isFolder, parentId, createdTime, modifiedTime, trashedTime: props?.[AT_KEY] })
        }
        pageToken = data.nextPageToken
      } while (pageToken)
      return items.sort((a, b) => (b.trashedTime ?? '').localeCompare(a.trashedTime ?? ''))
    },

    async restoreItem(rootId, item) {
      const trash = await resolveFolder(rootId, [TRASH_FOLDER], false)
      // Its folder may have been deleted since, or be in .trash itself.
      let to = item.parentId
      if (to !== rootId) {
        const parent: DriveFile | null = await request(`${API}/files/${to}?fields=id,parents,trashed`)
          .then((r) => r.json())
          .catch(() => null)
        if (!parent || parent.trashed || (trash && parent.parents?.includes(trash))) to = rootId
      }
      const params = new URLSearchParams({ addParents: to, fields: 'id' })
      if (trash) params.set('removeParents', trash)
      await request(`${API}/files/${item.id}?${params}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json; charset=UTF-8' },
        body: JSON.stringify({ appProperties: { [FROM_KEY]: null, [AT_KEY]: null } }),
      })
      return to
    },

    async purgeTrash(rootId, before) {
      let purged = 0
      for (const item of await this.listTrash(rootId)) {
        // Put there by hand, so with no time: its days start now.
        const body = !item.trashedTime
          ? { appProperties: { [AT_KEY]: new Date().toISOString() } }
          : item.trashedTime < before
            ? { trashed: true }
            : null
        if (!body) continue
        await request(`${API}/files/${item.id}?fields=id`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json; charset=UTF-8' },
          body: JSON.stringify(body),
        })
        if ('trashed' in body) purged++
      }
      return purged
    },

    async renameItem(id, name) {
      await request(`${API}/files/${id}?fields=id`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json; charset=UTF-8' },
        body: JSON.stringify({ name }),
      })
    },

    async moveItem(id, fromFolderId, toFolderId) {
      const params = new URLSearchParams({ addParents: toFolderId, removeParents: fromFolderId, fields: 'id' })
      await request(`${API}/files/${id}?${params}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json; charset=UTF-8' },
        body: '{}',
      })
    },

    async findText(query) {
      // Drive's full-text index matches whole words and prefixes; the app
      // checks the actual text of what comes back.
      const term = quote(query)
      const ids: string[] = []
      let pageToken: string | undefined
      do {
        const params = new URLSearchParams({
          q: `fullText contains '${term}' and trashed = false and mimeType != '${FOLDER_MIME}'`,
          fields: 'nextPageToken, files(id)',
          pageSize: '1000',
        })
        if (pageToken) params.set('pageToken', pageToken)
        const res = await request(`${API}/files?${params}`)
        const data: { files: { id: string }[]; nextPageToken?: string } = await res.json()
        ids.push(...data.files.map((f) => f.id))
        pageToken = data.nextPageToken
      } while (pageToken)
      return ids
    },

    async listRevisions(id) {
      // Drive keeps a file's past contents itself (merging or expiring old ones
      // after about 30 days unless they are kept forever).
      const revisions: Revision[] = []
      let pageToken: string | undefined
      do {
        const params = new URLSearchParams({ fields: 'nextPageToken, revisions(id, modifiedTime, size)', pageSize: '200' })
        if (pageToken) params.set('pageToken', pageToken)
        const res = await request(`${API}/files/${id}/revisions?${params}`)
        const data: { revisions?: { id: string; modifiedTime?: string; size?: string }[]; nextPageToken?: string } =
          await res.json()
        for (const r of data.revisions ?? [])
          revisions.push({ id: r.id, modifiedTime: r.modifiedTime, size: r.size ? Number(r.size) : undefined })
        pageToken = data.nextPageToken
      } while (pageToken)
      return revisions
    },

    async readRevision(id, revisionId) {
      return (await request(`${API}/files/${id}/revisions/${revisionId}?alt=media`)).text()
    },

    async createNote(folderId, name, markdown) {
      const boundary = `noteit-${crypto.randomUUID()}`
      const metadata = { name, parents: [folderId], mimeType: 'text/markdown' }
      const body =
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
        `${JSON.stringify(metadata)}\r\n` +
        `--${boundary}\r\nContent-Type: text/markdown; charset=UTF-8\r\n\r\n` +
        `${markdown}\r\n--${boundary}--`
      const res = await request(
        `${UPLOAD}/files?uploadType=multipart&fields=id,name,mimeType,createdTime,modifiedTime,headRevisionId,md5Checksum`,
        {
          method: 'POST',
          headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
          body,
        },
      )
      const f: DriveFile = await res.json()
      return {
        item: { id: f.id, name: f.name, isFolder: false, createdTime: f.createdTime, modifiedTime: f.modifiedTime },
        version: contentVersion(f),
      }
    },
  }
}
