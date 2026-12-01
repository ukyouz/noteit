import {
  ConflictError,
  isMarkdownName,
  type DriveItem,
  type LoadedNote,
  type NoteStore,
  type SaveResult,
} from './types'

const API = 'https://www.googleapis.com/drive/v3'
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3'
const FOLDER_MIME = 'application/vnd.google-apps.folder'

type DriveFile = { id: string; name: string; mimeType: string; modifiedTime?: string; version?: string }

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
    const res = await request(`${API}/files/${id}?fields=id,name,mimeType,version,modifiedTime`)
    return res.json()
  }

  return {
    async listChildren(folderId) {
      const items: DriveItem[] = []
      let pageToken: string | undefined
      do {
        const params = new URLSearchParams({
          q: `'${folderId}' in parents and trashed = false`,
          fields: 'nextPageToken, files(id, name, mimeType, modifiedTime)',
          orderBy: 'folder,name_natural',
          pageSize: '1000',
        })
        if (pageToken) params.set('pageToken', pageToken)
        const res = await request(`${API}/files?${params}`)
        const data: { files: DriveFile[]; nextPageToken?: string } = await res.json()
        for (const f of data.files) {
          const isFolder = f.mimeType === FOLDER_MIME
          // Drive's name search only matches prefixes, so filter extensions here.
          if (isFolder || isMarkdownName(f.name)) {
            items.push({ id: f.id, name: f.name, isFolder, modifiedTime: f.modifiedTime })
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
        version: meta.version ?? '0',
        modifiedTime: meta.modifiedTime,
      }
      return note
    },

    async saveNote(id, markdown, baseVersion, force = false): Promise<SaveResult> {
      if (!force) {
        const meta = await getMeta(id)
        if (meta.version !== baseVersion) throw new ConflictError(meta.modifiedTime)
      }
      const res = await request(
        `${UPLOAD}/files/${id}?uploadType=media&fields=version,modifiedTime`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'text/markdown; charset=UTF-8' },
          body: markdown,
        },
      )
      const data: { version: string; modifiedTime?: string } = await res.json()
      return { version: data.version, modifiedTime: data.modifiedTime }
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
        `${UPLOAD}/files?uploadType=multipart&fields=id,name,mimeType,modifiedTime`,
        {
          method: 'POST',
          headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
          body,
        },
      )
      const f: DriveFile = await res.json()
      return { id: f.id, name: f.name, isFolder: false, modifiedTime: f.modifiedTime }
    },
  }
}
