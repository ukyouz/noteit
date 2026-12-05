import { type NoteEntry } from './tree'
import { TEMP_PREFIX, noteCache } from './shared'
import { useApp } from './useApp'

export type TextHit = NoteEntry & { before: string; match: string; after: string }


export const SNIPPET_BEFORE = 40

export const SNIPPET_AFTER = 90

export const MAX_TEXT_READS = 200

export const READ_BATCH = 6


export const squash = (t: string) => t.replace(/\s+/g, ' ')


/** The text around the first match, cut at word boundaries. */
export function snippet(text: string, at: number, length: number): Pick<TextHit, 'before' | 'match' | 'after'> {
  const start = Math.max(0, at - SNIPPET_BEFORE)
  const end = Math.min(text.length, at + length + SNIPPET_AFTER)
  let before = squash(text.slice(start, at)).trimStart()
  if (start > 0) before = `…${before.replace(/^\S*\s/, '')}`
  let after = squash(text.slice(at + length, end)).trimEnd()
  if (end < text.length) after = `${after.replace(/\s\S*$/, '')}…`
  return { before, match: squash(text.slice(at, at + length)), after }
}


/**
 * The notes among `notes` whose text contains `query` (case-insensitive),
 * with their text. Notes opened this session are searched as last seen here;
 * others are read from storage, after the store narrows them down if it can.
 * At most MAX_TEXT_READS notes are checked; `cut` says some were left out.
 */
export async function notesContaining(
  query: string,
  notes: NoteEntry[],
): Promise<{ found: (NoteEntry & { markdown: string })[]; cut: boolean }> {
  const q = query.trim().toLowerCase()
  if (!q) return { found: [], cut: false }
  const { store } = useApp.getState()
  let candidates = notes.filter((n) => !n.item.id.startsWith(TEMP_PREFIX))
  if (store.findText) {
    const ids = new Set(await store.findText(query.trim()))
    candidates = candidates.filter((n) => ids.has(n.item.id) || noteCache.has(n.item.id))
  }
  const cut = candidates.length > MAX_TEXT_READS
  candidates = candidates.slice(0, MAX_TEXT_READS)
  const found: ((NoteEntry & { markdown: string }) | null)[] = new Array(candidates.length).fill(null)
  for (let i = 0; i < candidates.length; i += READ_BATCH) {
    await Promise.all(
      candidates.slice(i, i + READ_BATCH).map(async (n, j) => {
        const markdown =
          noteCache.get(n.item.id)?.markdown ??
          (store.readNoteText ? await store.readNoteText(n.item.id) : (await store.readNote(n.item)).markdown)
        if (markdown.toLowerCase().includes(q)) found[i + j] = { ...n, markdown }
      }),
    )
  }
  return { found: found.filter((f) => f !== null), cut }
}


/** Search the contents of `notes` for `query` (case-insensitive), with the text around the first match. */
export async function searchNoteText(query: string, notes: NoteEntry[]): Promise<TextHit[]> {
  const q = query.trim().toLowerCase()
  return (await notesContaining(query, notes)).found.map(({ markdown, ...n }) => {
    const at = markdown.toLowerCase().indexOf(q)
    return { ...n, ...snippet(markdown, at, q.length) }
  })
}

