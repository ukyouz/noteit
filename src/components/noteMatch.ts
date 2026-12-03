import type { NoteEntry } from '../state'

const MAX_NAME_MATCHES = 50
export const displayName = (name: string) => name.replace(/\.(md|markdown)$/i, '')

/** Notes whose folder path and name contain every word of the query; name matches first. */
export function matchNames(notes: NoteEntry[], query: string): NoteEntry[] {
  const q = query.trim().toLowerCase()
  if (!q) return []
  const words = q.split(/\s+/)
  const scored: { entry: NoteEntry; score: number }[] = []
  for (const entry of notes) {
    const name = displayName(entry.item.name).toLowerCase()
    const full = [...entry.path, name].join('/').toLowerCase()
    if (!words.every((w) => full.includes(w))) continue
    scored.push({ entry, score: name.startsWith(q) ? 0 : name.includes(q) ? 1 : 2 })
  }
  // Array sort is stable, so ties keep sidebar order.
  return scored.sort((a, b) => a.score - b.score).slice(0, MAX_NAME_MATCHES).map((s) => s.entry)
}

/** The most recently modified notes: the dropdown's suggestions before anything is typed. */
export function recentNotes(notes: NoteEntry[]): NoteEntry[] {
  const time = (e: NoteEntry) => (e.item.modifiedTime ? Date.parse(e.item.modifiedTime) : 0)
  return [...notes].sort((a, b) => time(b) - time(a)).slice(0, MAX_NAME_MATCHES)
}
