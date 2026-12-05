import type { State } from './useApp'
import { type LinkMap } from '../notes/noteLinks'
import { type LoadedNote } from '../backends/types'
import { isOffline } from '../offline'
import { t } from '../i18n'

export const message = (e: unknown) => (isOffline(e) ? t('You’re offline. Try again once you’re back online.') : e instanceof Error ? e.message : String(e))


// The open editor registers how to save or drop its pending edits, so the app
// can deal with them before leaving the note or changing account.
export type EditorHandle = {
  isDirty: () => boolean
  flush: () => void
  discard: () => void
  /** Pass every link in the editor through `map` (an edit, when editing). */
  relink: (map: LinkMap) => void
  /** Change the frontmatter the editor holds, after it was changed in storage (not an edit). */
  patchFront: (change: (front: string) => string) => void
}

export const editorRef: { current: EditorHandle | null } = { current: null }
export function registerEditor(handle: EditorHandle | null) {
  editorRef.current = handle
}

// Notes opened this session, so switching back to one shows it instantly. Kept
// up to date by saves; refreshed from storage in the background on open.
export const noteCache = new Map<string, LoadedNote>()


export const versions = new Map<string, string>()


// Saves queued or running, per note id.
export const savingIds = new Map<string, number>()

export const bump = (id: string, by: number) => {
  const n = (savingIds.get(id) ?? 0) + by
  if (n > 0) savingIds.set(id, n)
  else savingIds.delete(id)
}


export function forgetNotes() {
  noteCache.clear()
}


// Notes still being created in the background: temporary id -> real id.
export const pendingCreates = new Map<string, Promise<string>>()

export const TEMP_PREFIX = 'pending:'


/** Folder listings in flight, so a second ask for the same folder waits on the first. */
export const folderLoads = new Map<string, Promise<void>>()


/** The real id for a note, waiting for its creation to finish if needed. */
export async function resolveId(id: string): Promise<string> {
  return pendingCreates.get(id) ?? id
}


export type SetState = (partial: Partial<State> | ((s: State) => Partial<State>)) => void
export type GetState = () => State
