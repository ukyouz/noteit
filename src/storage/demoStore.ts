import { ConflictError, type AttachmentFile, type DriveItem, type NoteStore } from './types'

// In-memory store used when no Google client ID is configured, so the UI can be
// developed and tried without Google credentials. Changes are lost on reload.

type Entry = DriveItem & { parent: string; markdown?: string; version: number }

export const DEMO_ROOT = { id: 'demo-root', name: 'Demo notes' }

const seed: Array<Omit<Entry, 'version'>> = [
  { id: 'projects', name: 'projects', isFolder: true, parent: DEMO_ROOT.id },
  { id: 'journal', name: 'journal', isFolder: true, parent: DEMO_ROOT.id },
  {
    id: 'plan',
    name: 'noteit-plan.md',
    isFolder: false,
    parent: 'projects',
    markdown: `# Noteit plan

A **markdown-first** notes app with files stored in your *Google Drive*.

## Goals

- Read mode by default
- Same rendered look while editing
- Plain \`.md\` files that other tools can open

## Tasks

- [x] Scaffold the app
- [ ] Connect Google Drive
- [ ] Add search across folders

> Tip: click **Edit** to change this note, then **Save** when you're finished.

\`\`\`ts
const answer = 42
\`\`\`
`,
  },
  {
    id: 'ideas',
    name: 'ideas.md',
    isFolder: false,
    parent: 'projects',
    markdown: '# Ideas\n\n1. Tags stored in Firebase\n2. Backlinks between notes\n3. Offline cache\n',
  },
  {
    id: 'today',
    name: '2026-12-01.md',
    isFolder: false,
    parent: 'journal',
    markdown: '# Monday\n\nStarted building *noteit*.\n',
  },
  {
    id: 'inbox',
    name: 'inbox.md',
    isFolder: false,
    parent: DEMO_ROOT.id,
    markdown: '# Inbox\n\nQuick thoughts go here.\n',
  },
]

export function createDemoStore(): NoteStore {
  const entries = new Map<string, Entry>(
    seed.map((e) => [e.id, { ...e, version: 1, modifiedTime: new Date().toISOString() }]),
  )
  const attachments = new Map<string, { file: Blob; modifiedTime: string }>()
  const delay = () => new Promise((r) => setTimeout(r, 120))
  const toItem = ({ id, name, isFolder, modifiedTime }: Entry): DriveItem => ({
    id,
    name,
    isFolder,
    modifiedTime,
  })

  return {
    async listChildren(folderId) {
      await delay()
      return [...entries.values()]
        .filter((e) => e.parent === folderId)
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
      e.markdown = markdown
      e.version += 1
      e.modifiedTime = new Date().toISOString()
      return { version: String(e.version), modifiedTime: e.modifiedTime }
    },
    async createFolder(parentId, name) {
      await delay()
      const e: Entry = {
        id: crypto.randomUUID(),
        name,
        isFolder: true,
        parent: parentId,
        version: 1,
        modifiedTime: new Date().toISOString(),
      }
      entries.set(e.id, e)
      return toItem(e)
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
    async createNote(folderId, name, markdown) {
      await delay()
      const e: Entry = {
        id: crypto.randomUUID(),
        name,
        isFolder: false,
        parent: folderId,
        markdown,
        version: 1,
        modifiedTime: new Date().toISOString(),
      }
      entries.set(e.id, e)
      return { item: toItem(e), version: String(e.version) }
    },
  }
}
