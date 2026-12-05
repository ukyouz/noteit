import { loadFolderOnce, useApp } from '../state'
import type { DriveItem } from '../backends/types'
import { t } from '../i18n'

/*
 * The open note's place in the notes folder lives in the URL hash, like
 * #/journal/2026-12-01, so a copied link (or a reload, or back and forward)
 * opens the same note. Names rather than ids: demo notes have no lasting ids,
 * and the address stays readable. A hash works on any static host.
 */

const NOTE_EXT = /\.(md|markdown)$/i

/** Folder names from the notes folder down to the item, then its own name; null if not in the loaded tree. */
function pathOf(id: string): string[] | null {
  const { folder, parentOf, children } = useApp.getState()
  if (!folder) return null
  const names: string[] = []
  for (let cur = id; cur !== folder.id; ) {
    const parent = parentOf[cur]
    const item = parent ? children[parent]?.find((i) => i.id === cur) : undefined
    if (!parent || !item) return null
    names.unshift(item.name)
    cur = parent
  }
  return names
}

/** The hash for a note's path; the extension is left off. */
function hashFor(names: string[]): string {
  return '#/' + names.map((n, i) => encodeURIComponent(i === names.length - 1 ? n.replace(NOTE_EXT, '') : n)).join('/')
}

/** The app's address for a note, to open it in a new tab; null if it isn't in the loaded tree. */
export function noteAddress(id: string): string | null {
  const names = pathOf(id)
  return names ? location.pathname + location.search + hashFor(names) : null
}

function parseHash(hash: string): string[] {
  return hash
    .replace(/^#\/?/, '')
    .split('/')
    .filter(Boolean)
    .map((part) => {
      try {
        return decodeURIComponent(part)
      } catch {
        return part
      }
    })
}

/** The note at a path, loading the folders on the way. */
async function findByPath(names: string[]): Promise<DriveItem | null> {
  const app = useApp.getState()
  if (!app.folder || !names.length) return null
  let folderId = app.folder.id
  const listOf = async (id: string) => {
    await loadFolderOnce(id)
    return useApp.getState().children[id] ?? []
  }
  for (const name of names.slice(0, -1)) {
    const next = (await listOf(folderId)).find((i) => i.isFolder && i.name === name)
    if (!next) return null
    folderId = next.id
  }
  const last = names[names.length - 1]
  const files = (await listOf(folderId)).filter((i) => !i.isFolder)
  return files.find((i) => i.name.replace(NOTE_EXT, '') === last) ?? files.find((i) => i.name === last) ?? null
}

/** Set the address to the open note: a new history entry when switching notes, else in place. */
function writeUrl(push: boolean) {
  const { selectedId } = useApp.getState()
  const names = selectedId ? pathOf(selectedId) : null
  // Not in the loaded tree (yet): leave the address as it is.
  if (selectedId && !names) return
  const hash = names ? hashFor(names) : ''
  if (hash === location.hash) return
  const url = hash || location.pathname + location.search
  if (push) history.pushState(null, '', url)
  else history.replaceState(null, '', url)
}

/** Open the note the address names. */
async function openFromUrl() {
  const names = parseHash(location.hash)
  if (!names.length) {
    void useApp.getState().closeNote()
    return
  }
  // The note pane shows it loading meanwhile, under its name from the address.
  useApp.setState({ pendingNote: names })
  try {
    await openPath(names)
  } finally {
    useApp.setState({ pendingNote: null })
  }
}

async function openPath(names: string[]) {
  const item = await findByPath(names)
  if (!item) {
    useApp.setState({ error: t("Couldn't find the note “{name}”.", { name: names.join('/') }) })
    writeUrl(false)
    return
  }
  useApp.getState().revealItem(item.id)
  await useApp.getState().openNote(item)
  // The open note may be another one, if leaving the last was cancelled.
  writeUrl(false)
}

let started = false

/** Keep the address and the open note in step; call once at startup. */
export function startNoteUrl() {
  if (started) return
  started = true
  // A note in the address shows as loading from the start, while signing in
  // and listing the folders on the way to it.
  const initial = parseHash(location.hash)
  if (initial.length) useApp.setState({ pendingNote: initial })
  let following = false
  // Once the notes folder's top level is listed, open the note in the address,
  // then follow the open note from there.
  const begin = async () => {
    await openFromUrl()
    following = true
    writeUrl(false)
  }
  let begun = false
  let workspace: string | null = null
  useApp.subscribe((s, prev) => {
    if (s.mode === 'ready' && s.folder && s.children[s.folder.id]) {
      if (!begun || workspace !== s.folder.id) {
        // A new workspace (another folder or account): its notes, its addresses.
        const first = !begun
        begun = true
        workspace = s.folder.id
        following = false
        if (first) void begin()
        else {
          following = true
          writeUrl(false)
        }
        return
      }
    }
    if (!following) return
    if (s.selectedId !== prev.selectedId) {
      // A note still being created swaps its temporary id for the real one: same note.
      const sameNote = prev.selectedId && s.selectedId && pathOf(s.selectedId)?.join('/') === pathOf(prev.selectedId)?.join('/')
      // A note that's gone (deleted) gets no history entry to go back to.
      const prevGone = prev.selectedId !== null && !pathOf(prev.selectedId)
      writeUrl(!sameNote && !prevGone && prev.selectedId !== null)
    } else if (s.children !== prev.children || s.parentOf !== prev.parentOf) {
      // Moved, or its folder just loaded.
      writeUrl(false)
    }
  })
  // Back, forward, or an address typed in.
  window.addEventListener('hashchange', () => {
    if (!following) return
    void openFromUrl()
  })
}
