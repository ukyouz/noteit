import {
  idTitle,
  linesLinkingTo,
  linkedNoteIds,
  noteIdFromTitle,
  parseNoteHref,
  relativeHref,
  resolveRelative,
  type LinkMap,
} from './noteLinks'
import { noteAddress } from './noteUrl'
import { t } from '../i18n'
import {
  allNotes,
  notesContaining,
  onPathsChanged,
  searchNoteText,
  TEMP_PREFIX,
  updateNoteLinks,
  useApp,
  type NoteEntry,
  type TreeSnapshot,
} from '../state'
import type { DriveItem } from '../backends/types'

/*
 * Links between notes, against the folder tree: making them, opening them,
 * and keeping their paths right when notes are renamed or moved. A link's id
 * finds its note wherever it is; the path is what other Markdown tools follow.
 */

const tree = (): TreeSnapshot => {
  const { folder, children, parentOf } = useApp.getState()
  return { folder, children, parentOf }
}

function itemOf(t: TreeSnapshot, id: string): DriveItem | null {
  const parent = t.parentOf[id]
  return (parent && t.children[parent]?.find((i) => i.id === id)) || null
}

/** Folder names from the notes folder down to the item's folder; null if it isn't in the tree. */
function dirOf(t: TreeSnapshot, id: string): string[] | null {
  if (!t.folder) return null
  const names: string[] = []
  for (let cur = t.parentOf[id]; cur !== t.folder.id; cur = t.parentOf[cur]) {
    if (!cur) return null
    const item = itemOf(t, cur)
    if (!item) return null
    names.unshift(item.name)
  }
  return names
}

/** The note's folders, then its file name. */
function pathOf(t: TreeSnapshot, id: string): string[] | null {
  const item = itemOf(t, id)
  const dir = item && dirOf(t, id)
  return dir ? [...dir, item.name] : null
}

/** The note at a path (folders, then file name; the extension may be left off), if it's in the tree. */
function findByPath(t: TreeSnapshot, path: string[]): DriveItem | null {
  if (!t.folder || !path.length) return null
  let folderId = t.folder.id
  for (const name of path.slice(0, -1)) {
    const next = t.children[folderId]?.find((i) => i.isFolder && i.name === name)
    if (!next) return null
    folderId = next.id
  }
  const last = path[path.length - 1]
  const files = (t.children[folderId] ?? []).filter((i) => !i.isFolder)
  const bare = (n: string) => n.replace(/\.(md|markdown)$/i, '')
  return (
    files.find((i) => i.name === last) ??
    files.find((i) => i.name.toLowerCase() === last.toLowerCase()) ??
    files.find((i) => bare(i.name) === bare(last)) ??
    null
  )
}

/** A link from note `fromId` to note `targetId`: its relative path and the id title. */
export function noteLinkTo(fromId: string | null, targetId: string): { href: string; title: string } | null {
  const t = tree()
  const path = pathOf(t, targetId)
  if (!path || targetId.startsWith(TEMP_PREFIX)) return null
  const fromDir = (fromId && dirOf(t, fromId)) || []
  return { href: relativeHref(fromDir, path), title: idTitle(targetId) }
}

/** The note a link points to: by its id first, then by its path from the linking note. */
function findTarget(t: TreeSnapshot, href: string, title: string | null, fromId: string | null): DriveItem | null {
  const segs = parseNoteHref(href)
  if (!segs) return null
  const id = noteIdFromTitle(title)
  const byId = id ? itemOf(t, id) : null
  if (byId && !byId.isFolder) return byId
  const fromDir = fromId ? dirOf(t, fromId) : []
  const path = fromDir && resolveRelative(fromDir, segs)
  return path ? findByPath(t, path) : null
}

/** Open the note a link points to, here or (newTab) in a new tab. False when it isn't a note link. */
export function openNoteLink(href: string, title: string | null, newTab = false): boolean {
  if (!parseNoteHref(href)) return false
  void (async () => {
    const app = useApp.getState()
    const fromId = app.selectedId
    let item = findTarget(tree(), href, title, fromId)
    // Its folder may not be loaded yet.
    if (!item) {
      await app.loadAllFolders()
      item = findTarget(tree(), href, title, fromId)
    }
    if (!item) {
      useApp.setState({ error: t("Couldn't find the linked note “{name}”.", { name: parseNoteHref(href)?.join('/') ?? '' }) })
      return
    }
    if (newTab) {
      const address = noteAddress(item.id)
      if (address) window.open(address, '_blank', 'noopener')
      return
    }
    useApp.getState().revealItem(item.id)
    await useApp.getState().openNote(item)
  })().catch((e: unknown) => useApp.setState({ error: e instanceof Error ? e.message : String(e) }))
  return true
}

/**
 * Fixes the links in a note that was in folder `oldDir` (in tree `before`) and
 * is now in `newDir` (in tree `after`): each note link gets the path from the
 * note's folder to where its target is now. The target is found by the link's
 * id, or else by where its path pointed before. Links to notes not in the tree
 * are left alone.
 */
function relinker(before: TreeSnapshot, after: TreeSnapshot, oldDir: string[], newDir: string[]): LinkMap {
  return (href, title) => {
    const segs = parseNoteHref(href)
    if (!segs) return null
    const id = noteIdFromTitle(title)
    let target = id && itemOf(after, id) ? id : null
    if (!target) {
      const old = resolveRelative(oldDir, segs)
      target = (old && findByPath(before, old)?.id) || null
    }
    const path = target && pathOf(after, target)
    if (!path) return null
    // Already right (perhaps written differently): leave it as it is.
    if (resolveRelative(newDir, segs)?.join('/') === path.join('/')) return null
    return { href: relativeHref(newDir, path), title }
  }
}

// At most this many moved notes are searched for links pointing at them.
const MAX_SEARCHED = 50

/**
 * After a note or folder got a new name or place: fix the links in the notes
 * that moved (their paths start from a new folder), and in notes linking to
 * them, found by searching for their ids.
 */
async function relinkAfterChange(before: TreeSnapshot, changedId: string) {
  await useApp.getState().loadAllFolders()
  const after = tree()
  const moved = allNotes(after)
    .map((n) => n.item.id)
    .filter((id) => {
      for (let cur: string | undefined = id; cur; cur = after.parentOf[cur]) if (cur === changedId) return true
      return false
    })
  const fixes = new Map<string, LinkMap>()
  for (const id of moved) {
    const newDir = dirOf(after, id)
    if (!newDir) continue
    fixes.set(id, relinker(before, after, dirOf(before, id) ?? newDir, newDir))
  }
  const notes = allNotes(after)
  for (const id of moved.slice(0, MAX_SEARCHED)) {
    if (id.startsWith(TEMP_PREFIX)) continue
    for (const hit of await searchNoteText(id, notes)) {
      if (fixes.has(hit.item.id)) continue
      const dir = dirOf(after, hit.item.id)
      if (dir) fixes.set(hit.item.id, relinker(before, after, dir, dir))
    }
  }
  for (const [id, map] of fixes) await updateNoteLinks(id, map)
}

/** A note just opened: if its links' notes were renamed or moved outside the app, fix the paths. */
async function relinkOpened(id: string) {
  const app = useApp.getState()
  if (app.note?.id !== id || id.startsWith(TEMP_PREFIX)) return
  const ids = linkedNoteIds(app.note.markdown)
  if (!ids.length) return
  // A linked note may be in a folder not loaded yet.
  if (ids.some((linked) => !itemOf(tree(), linked))) await app.loadAllFolders()
  const t = tree()
  const dir = dirOf(t, id)
  if (!dir || useApp.getState().note?.id !== id) return
  await updateNoteLinks(id, relinker(t, t, dir, dir))
}

/** A note that links to another: where it is, and the lines (as plain text) with the links. */
export type Backlink = NoteEntry & { lines: string[] }

/**
 * The notes linking to note `id`, by the id in their links (found with a
 * search for the id, so links without one, from other tools, aren't listed).
 * `cut`: there were more notes to check than are read in one go, so some may be missing.
 */
export async function findBacklinks(id: string): Promise<{ links: Backlink[]; cut: boolean }> {
  if (id.startsWith(TEMP_PREFIX)) return { links: [], cut: false }
  await useApp.getState().loadAllFolders()
  const notes = allNotes(tree()).filter((n) => n.item.id !== id)
  const { found, cut } = await notesContaining(id, notes)
  const links = found.flatMap(({ markdown, ...entry }) => {
    const lines = linesLinkingTo(markdown, id)
    return lines.length ? [{ ...entry, lines }] : []
  })
  return { links, cut }
}

let started = false

/** Keep note links' paths up to date; call once at startup. */
export function startNoteLinks() {
  if (started) return
  started = true
  const report = (e: unknown) =>
    useApp.setState({ error: t("Couldn't update links: {message}", { message: e instanceof Error ? e.message : String(e) }) })
  // One at a time, so two renames in a row don't save over each other.
  let chain: Promise<void> = Promise.resolve()
  const queue = (job: () => Promise<void>) => {
    chain = chain.then(job).catch(report)
  }
  onPathsChanged((before, id) => queue(() => relinkAfterChange(before, id)))
  useApp.subscribe((s, prev) => {
    if (s.note && (s.note.id !== prev.note?.id || s.loadKey !== prev.loadKey)) {
      const id = s.note.id
      queue(() => relinkOpened(id))
    }
  })
}
