// Tags as notes. Each tag has a tag note, tags/<tag>.md, whose frontmatter
// holds the tag's fields and `notes:`, the ids of the notes with the tag.
//
// The lists are only changed by the app, through a journal: saving a note
// whose tags changed records what to update before the note is saved, and a
// background worker applies the records, retrying until they succeed. The
// journal is kept in this browser (so it survives a closed tab or going
// offline) and copied to Drive as .noteit/journal/<device>.json, so another
// device can finish what this one couldn't.

import { create } from 'zustand'
import {
  readFields,
  readNoteIds,
  readTags,
  RESERVED_KEYS,
  sameTag,
  setEntries,
  renameEntry,
  splitFrontmatter,
  type FieldKind,
  type Fields,
} from './frontmatter'
import { isOffline, outbox } from '../offline'
import { t } from '../i18n'
import {
  afterSaves,
  findTagNote,
  flushOutbox,
  inTree,
  heldNote,
  loadFolderOnce,
  onPathsChanged,
  patchFront,
  readNoteCached,
  showCreated,
  TAGS_DIR,
  tagHooks,
  tagNotes,
  tagOfItem,
  useApp,
  type TreeSnapshot,
} from '../state'
import type { DriveItem, LoadedNote } from '../storage/types'

type Base = { id: string; noteId: string; at: number }
export type JournalEntry =
  /** Set the note's place in the tag's list from the note's own tags; `add` is what it's expected to be. */
  | (Base & { kind: 'sync'; tag: string; add: boolean })
  /** Rename a tag in the note's tags. */
  | (Base & { kind: 'renameTag'; from: string; to: string })
  /** Rename a field's key in the note. */
  | (Base & { kind: 'renameField'; from: string; to: string })
  /** Remove a field's value from the note. */
  | (Base & { kind: 'dropField'; field: string })

type NewEntry = JournalEntry extends infer E ? (E extends JournalEntry ? Omit<E, 'id' | 'at'> : never) : never

const DEVICE_KEY = 'noteit.deviceId'
const journalKey = (root: string) => `noteit.tagJournal:${root}`
const appliedKey = (root: string) => `noteit.tagJournal.applied:${root}`
/** Other devices' journals as last read in full: file name -> its modified time. */
const seenKey = (root: string) => `noteit.tagJournal.seen:${root}`
const JOURNAL_DIR = ['.noteit', 'journal']

function deviceId(): string {
  let id = localStorage.getItem(DEVICE_KEY)
  if (!id) {
    id = crypto.randomUUID()
    localStorage.setItem(DEVICE_KEY, id)
  }
  return id
}

const readJson = <T>(key: string, fallback: T): T => {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

/** This device's journal, for the UI (spinners, pending changes in lists). */
export const useJournal = create<{ entries: JournalEntry[] }>(() => ({ entries: [] }))

const root = () => useApp.getState().folder?.id

function load(r: string): JournalEntry[] {
  return readJson<JournalEntry[]>(journalKey(r), [])
}

function store(r: string, entries: JournalEntry[]) {
  localStorage.setItem(journalKey(r), JSON.stringify(entries))
  if (r === root()) useJournal.setState({ entries })
  uploadSoon()
}

/** Record changes to make, then start the worker. */
export function record(changes: NewEntry[]) {
  const r = root()
  if (!r || !changes.length) return
  const at = Date.now()
  store(r, [...load(r), ...changes.map((c) => ({ ...c, id: crypto.randomUUID(), at }) as JournalEntry)])
  kick()
}

// --- The Drive copy of the journal -----------------------------------------

let uploadTimer: number | undefined
let uploadNeeded = false
function uploadSoon() {
  uploadNeeded = true
  window.clearTimeout(uploadTimer)
  uploadTimer = window.setTimeout(() => void upload(), 300)
}

async function upload() {
  const r = root()
  if (!r || !uploadNeeded) return
  uploadNeeded = false
  try {
    const blob = new Blob([JSON.stringify(load(r))], { type: 'application/json' })
    await useApp.getState().store.putFile(r, [...JOURNAL_DIR, `${deviceId()}.json`], blob)
  } catch {
    uploadNeeded = true // Tried again on the next run of the worker.
  }
}

/**
 * Entries other devices left in their journals that this device hasn't applied
 * yet, and each journal's modified time, to save once they're all applied.
 * A journal unchanged since then isn't downloaded again.
 */
async function othersEntries(r: string): Promise<{ entries: JournalEntry[]; seen: Record<string, string> }> {
  const { store: s } = useApp.getState()
  const files = s.listFolderFiles ? await s.listFolderFiles(r, JOURNAL_DIR) : await s.listAttachments(r, JOURNAL_DIR[0])
  const applied = new Set(readJson<string[]>(appliedKey(r), []))
  const before = readJson<Record<string, string>>(seenKey(r), {})
  const seen: Record<string, string> = {}
  const mine = `${deviceId()}.json`
  const out: JournalEntry[] = []
  for (const f of files) {
    if (f.path.length !== 3 || f.path[1] !== JOURNAL_DIR[1] || f.path[2] === mine) continue
    const name = f.path[2]
    if (f.modifiedTime && before[name] === f.modifiedTime) {
      seen[name] = f.modifiedTime
      continue
    }
    try {
      const list = JSON.parse(await (await s.readAttachment(r, f.path)).text()) as JournalEntry[]
      out.push(...list.filter((e) => !applied.has(e.id)))
      if (f.modifiedTime) seen[name] = f.modifiedTime
    } catch {
      // A journal that can't be read is left for its own device.
    }
  }
  return { entries: out, seen }
}

function markApplied(r: string, ids: string[]) {
  const applied = readJson<string[]>(appliedKey(r), [])
  // Only the newest are kept: older ones are long gone from their journals.
  localStorage.setItem(appliedKey(r), JSON.stringify([...applied, ...ids].slice(-2000)))
}

// --- The worker ---------------------------------------------------------------

let running: Promise<void> | null = null
let again = false
let retryTimer: number | undefined
let backoff = 2000
let checkOthers = true

/** Run the worker now (or again right after the current run). */
export function kick() {
  window.clearTimeout(retryTimer)
  if (running) {
    again = true
    return
  }
  running = work().finally(() => {
    running = null
    if (again) {
      again = false
      kick()
    }
  })
}

async function work() {
  const r = root()
  if (!r || !navigator.onLine) return
  try {
    if (uploadNeeded) await upload()
    let entries = load(r)
    while (entries.length) {
      const batch = nextBatch(entries)
      await apply(batch)
      // Entries recorded meanwhile stay.
      entries = load(r).filter((e) => !batch.some((b) => b.id === e.id))
      store(r, entries)
    }
    if (checkOthers) {
      const { entries: others, seen } = await othersEntries(r)
      while (others.length) {
        const batch = nextBatch(others)
        await apply(batch)
        markApplied(r, batch.map((e) => e.id))
        others.splice(0, others.length, ...others.filter((e) => !batch.includes(e)))
      }
      // All applied: these journals needn't be read again until they change.
      localStorage.setItem(seenKey(r), JSON.stringify(seen))
      checkOthers = false
    }
    if (uploadNeeded) await upload()
    backoff = 2000
  } catch (e) {
    if (!isOffline(e)) console.warn('Tag lists not updated yet:', e)
    retryTimer = window.setTimeout(kick, backoff)
    backoff = Math.min(backoff * 2, 60_000)
  }
}

/** The first entry, with every other sync of the same tag (one write of its list). */
function nextBatch(entries: JournalEntry[]): JournalEntry[] {
  const first = entries[0]
  if (first.kind !== 'sync') return [first]
  return entries.filter((e) => e.kind === 'sync' && sameTag(e.tag, first.tag))
}

async function apply(batch: JournalEntry[]) {
  const first = batch[0]
  if (first.kind === 'sync') return applySync(first.tag, [...new Set(batch.map((e) => e.noteId))])
  // The note may be gone; nothing to change then.
  // Not in the loaded folders: read it by id (null if gone), and patch that copy.
  let read: LoadedNote | undefined
  if (!inTree(first.noteId, useApp.getState())) {
    const live = await readIfLive(first.noteId)
    if (!live) return
    read = live
  }
  if (first.kind === 'renameTag') {
    await patchFront(first.noteId, (f) => {
      const tags = readTags(f)
      if (!tags.some((t) => sameTag(t, first.from))) return f
      return setEntries(f, { tags: tags.map((t) => (sameTag(t, first.from) ? first.to : t)), tag: null })
    }, read)
  } else if (first.kind === 'renameField') {
    await patchFront(first.noteId, (f) => renameEntry(f, first.from, first.to), read)
  } else {
    await patchFront(first.noteId, (f) => setEntries(f, { [first.field]: null }), read)
  }
}

/** Put each note in or out of the tag's list, by the tags the note has now. */
async function applySync(tag: string, noteIds: string[]) {
  // The note's own save goes first, so its stored tags are the ones to follow.
  await afterSaves()
  const kept = new Set((await outbox(root() ?? '')).map((e) => e.id))
  if (noteIds.some((id) => kept.has(id))) throw new TypeError('A note’s save is still waiting on this device.')
  const want = new Map<string, boolean>()
  for (const id of noteIds) {
    // Just saved by this device, as it still knows it: no need to read it back.
    const held = inTree(id, useApp.getState()) ? heldNote(id) : undefined
    const note = held ?? (await readIfLive(id))
    // Deleted: out of the list.
    want.set(id, !!note && readTags(splitFrontmatter(note.markdown).front).some((t) => sameTag(t, tag)))
  }
  await loadTagsFolder()
  let tagNote = findTagNote(tag, useApp.getState())
  if (!tagNote) {
    if (![...want.values()].some(Boolean)) return
    tagNote = await ensureTagNote(tag)
  }
  await patchFront(tagNote.id, (f) => {
    const ids = readNoteIds(f).filter((id) => want.get(id) !== false)
    for (const [id, yes] of want) if (yes && !ids.includes(id)) ids.push(id)
    return setEntries(f, { notes: ids })
  })
}

/**
 * The note as stored, or null when it's deleted (or in the workspace's .trash).
 * Asked by id where the store can; otherwise every folder is loaded to look.
 */
async function readIfLive(id: string): Promise<LoadedNote | null> {
  const app = useApp.getState()
  const r = root()
  if (app.store.readLiveNote && r) return app.store.readLiveNote(r, id)
  if (!inTree(id, useApp.getState())) await app.loadAllFolders()
  const item = itemOf(id, useApp.getState())
  return item ? app.store.readNote(item) : null
}

/** Load the tags folder and every folder under it (all tag notes are there), not the rest. */
async function loadTagsFolder() {
  const app = useApp.getState()
  const r = app.folder?.id
  if (!r) return
  await loadFolderOnce(r)
  const walk = async (id: string): Promise<void> => {
    await loadFolderOnce(id)
    const folders = (useApp.getState().children[id] ?? []).filter((i) => i.isFolder)
    await Promise.all(folders.map((f) => walk(f.id)))
  }
  const tags = useApp.getState().children[r]?.find((i) => i.isFolder && i.name.toLowerCase() === TAGS_DIR)
  if (tags) await walk(tags.id)
}

function itemOf(id: string, s: TreeSnapshot): DriveItem | undefined {
  const parent = s.parentOf[id]
  return parent ? s.children[parent]?.find((i) => i.id === id) : undefined
}

// --- Tag notes -------------------------------------------------------------------

let creating: Promise<unknown> = Promise.resolve()

/** The tag's note, created (with the folders on its path) when it doesn't exist yet. */
export function ensureTagNote(tag: string): Promise<DriveItem> {
  const step = creating.then(async () => {
    const app = useApp.getState()
    await loadTagsFolder()
    const found = findTagNote(tag, useApp.getState())
    if (found) return found
    const r = useApp.getState().folder?.id
    if (!r) throw new Error(t('No notes folder is open.'))
    const parts = tag.split('/')
    let folderId = r
    for (const name of [TAGS_DIR, ...parts.slice(0, -1)]) {
      const existing = useApp.getState().children[folderId]?.find((i) => i.isFolder && i.name.toLowerCase() === name.toLowerCase())
      const folder = existing ?? (await app.store.createFolder(folderId, name))
      if (!existing) showCreated(folderId, folder)
      folderId = folder.id
      await loadFolderOnce(folderId)
    }
    const leaf = parts[parts.length - 1]
    const { item } = await app.store.createNote(folderId, `${leaf}.md`, `---\nfields: {}\n---\n\n# ${leaf}\n`)
    showCreated(folderId, item)
    return item
  })
  creating = step.catch(() => {})
  return step
}

/** Open a tag's note, creating it first when there's none. */
export async function openTag(tag: string) {
  try {
    const item = await ensureTagNote(tag)
    useApp.getState().revealItem(item.id)
    await useApp.getState().openNote(item)
  } catch (e) {
    useApp.setState({ error: t("Couldn't open the tag “{name}”: {message}", { name: tag, message: e instanceof Error ? e.message : String(e) }) })
  }
}

/** A tag note's frontmatter, as last seen or read. */
async function tagFront(item: DriveItem): Promise<string> {
  return splitFrontmatter((await readNoteCached(item)).markdown).front
}

/** Each tag's fields (none for a tag without a note). */
export async function fieldsOf(tags: string[]): Promise<Record<string, Fields>> {
  const s = useApp.getState()
  const out: Record<string, Fields> = {}
  await Promise.all(
    tags.map(async (tag) => {
      const item = findTagNote(tag, s)
      out[tag] = item ? readFields(await tagFront(item).catch(() => '')) : []
    }),
  )
  return out
}

const sameKind = (a: FieldKind, b: FieldKind) =>
  Array.isArray(a) && Array.isArray(b) ? a.join('\u0000') === b.join('\u0000') : a === b

const kindName = (k: FieldKind) => (Array.isArray(k) ? `a choice of ${k.join(', ')}` : k)

/** Why a tag can't have field `name` of `kind`, or null. */
async function fieldProblem(tagNoteId: string, name: string, kind: FieldKind): Promise<string | null> {
  if (!name.trim()) return 'A field needs a name.'
  if (RESERVED_KEYS.includes(name.toLowerCase())) return `“${name}” is used by the app; pick another name.`
  if (/[:#[\]{},]|^\s|\s$/.test(name)) return 'A field name can’t have “:”, “#”, “,” or brackets.'
  if (Array.isArray(kind) && !kind.length) return 'A choice needs at least one option.'
  await loadTagsFolder()
  for (const { item, tag } of tagNotes(useApp.getState())) {
    if (item.id === tagNoteId) continue
    const other = readFields(await tagFront(item).catch(() => '')).find(([n]) => n === name)
    if (other && !sameKind(other[1], kind)) {
      return `The tag “${tag}” already has a field “${name}” (${kindName(other[1])}). Use the same kind, or another name.`
    }
  }
  return null
}

const fieldMap = (fields: Fields) => Object.fromEntries(fields.map(([n, k]) => [n, k])) as Record<string, string | string[]>

/** The ids in a tag note's list that are still notes. */
async function listedNotes(tagNote: DriveItem): Promise<string[]> {
  const ids = readNoteIds(await tagFront(tagNote))
  const { store } = useApp.getState()
  const r = root()
  if (!store.isLive || !r) {
    await useApp.getState().loadAllFolders()
    const s = useApp.getState()
    return ids.filter((id) => inTree(id, s))
  }
  // Those in the loaded folders exist; the rest are asked about by id, a few at a time.
  const isLive = store.isLive.bind(store)
  const live = new Set(ids.filter((id) => inTree(id, useApp.getState())))
  const rest = ids.filter((id) => !live.has(id))
  for (let i = 0; i < rest.length; i += 6) {
    const batch = rest.slice(i, i + 6)
    const found = await Promise.all(batch.map((id) => isLive(r, id)))
    batch.forEach((id, j) => found[j] && live.add(id))
  }
  return ids.filter((id) => live.has(id))
}

export async function addField(tagNote: DriveItem, name: string, kind: FieldKind): Promise<string | null> {
  const problem = await fieldProblem(tagNote.id, name.trim(), kind)
  if (problem) return problem
  const fields = readFields(await tagFront(tagNote))
  if (fields.some(([n]) => n === name.trim())) return `There’s already a field “${name.trim()}”.`
  await patchFront(tagNote.id, (f) => setEntries(f, { fields: fieldMap([...readFields(f), [name.trim(), kind]]) }))
  return null
}

export async function renameField(tagNote: DriveItem, from: string, to: string): Promise<string | null> {
  to = to.trim()
  if (to === from) return null
  const fields = readFields(await tagFront(tagNote))
  const kind = fields.find(([n]) => n === from)?.[1]
  if (!kind) return null
  if (fields.some(([n]) => n === to)) return `There’s already a field “${to}”.`
  const problem = await fieldProblem(tagNote.id, to, kind)
  if (problem) return problem
  await patchFront(tagNote.id, (f) =>
    setEntries(f, { fields: fieldMap(readFields(f).map(([n, k]) => [n === from ? to : n, k])) }),
  )
  record((await listedNotes(tagNote)).map((noteId) => ({ kind: 'renameField', noteId, from, to })))
  return null
}

export async function removeField(tagNote: DriveItem, name: string, dropValues: boolean) {
  await patchFront(tagNote.id, (f) => setEntries(f, { fields: fieldMap(readFields(f).filter(([n]) => n !== name)) }))
  if (dropValues) record((await listedNotes(tagNote)).map((noteId) => ({ kind: 'dropField', noteId, field: name })))
}

// --- Following what happens to notes -------------------------------------------

/** Tag notes' tags by id, in a tree as it stood. */
const tagMap = (s: TreeSnapshot) => new Map(tagNotes(s).map(({ item, tag }) => [item.id, tag]))

let started = false

/** Keep tag lists up to date; call once at startup. */
export function startTags() {
  if (started) return
  started = true

  tagHooks.saving = (id, before, after) => {
    const was = before === undefined ? null : readTags(splitFrontmatter(before).front)
    const now = readTags(splitFrontmatter(after).front)
    // Unknown before (a note not opened here): make sure each tag it has now lists it.
    const changes: NewEntry[] = []
    for (const t of now) if (!was?.some((w) => sameTag(w, t))) changes.push({ kind: 'sync', tag: t, noteId: id, add: true })
    for (const t of was ?? []) if (!now.some((n) => sameTag(n, t))) changes.push({ kind: 'sync', tag: t, noteId: id, add: false })
    record(changes)
  }

  tagHooks.trashed = (id, markdown) => {
    if (markdown === undefined) return
    record(readTags(splitFrontmatter(markdown).front).map((tag) => ({ kind: 'sync', tag, noteId: id, add: false })))
  }

  tagHooks.blockDelete = async (id) => {
    const s = useApp.getState()
    const inside = (itemId: string) => {
      for (let cur: string | undefined = itemId; cur; cur = s.parentOf[cur]) if (cur === id) return true
      return false
    }
    const affected = tagNotes(s).filter(({ item }) => inside(item.id))
    if (!affected.length) return null
    for (const { item, tag } of affected) {
      const n = (await listedNotes(item)).length
      if (n) return `Remove the tag “${tag}” from its ${n} note${n === 1 ? '' : 's'} first.`
    }
    return null
  }

  // A tag note renamed or moved: its notes get the new tag name.
  onPathsChanged((before, id) => {
    const was = tagMap(before)
    const now = tagMap(useApp.getState())
    void (async () => {
      for (const [noteId, from] of was) {
        const to = now.get(noteId)
        if (!to || to === from) continue
        const item = itemOf(noteId, useApp.getState())
        if (!item) continue
        const notes = await listedNotes(item)
        record(notes.map((n) => ({ kind: 'renameTag', noteId: n, from, to })))
      }
    })().catch((e: unknown) => console.warn('Tag rename not recorded:', e, id))
  })

  const resume = () => {
    const r = root()
    useJournal.setState({ entries: r ? load(r) : [] })
    checkOthers = true
    void flushOutbox().then(kick)
  }
  window.addEventListener('online', resume)
  useApp.subscribe((s, prev) => {
    if (s.folder?.id !== prev.folder?.id && s.folder) resume()
    // Opening a tag note looks for other devices' unfinished changes.
    if (s.note && s.note.id !== prev.note?.id && tagOfItem(s.note.id, s) !== null) {
      checkOthers = true
      kick()
    }
  })
  if (root()) resume()
}

/** The open tag note's pending list changes on this device: note id -> in the list or not. */
export function pendingFor(tag: string, entries: JournalEntry[]): Map<string, boolean> {
  const out = new Map<string, boolean>()
  for (const e of entries) if (e.kind === 'sync' && sameTag(e.tag, tag)) out.set(e.noteId, e.add)
  return out
}
