import type { NoteEntry } from '../../state'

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

/** Splits text into runs, flagging the runs that match any word of the query (case-insensitive). */
export function matchRuns(text: string, query: string): { text: string; hit: boolean }[] {
  const lower = text.toLowerCase()
  const hit = new Array<boolean>(text.length).fill(false)
  for (const w of query.trim().toLowerCase().split(/\s+/)) {
    if (!w) continue
    for (let i = lower.indexOf(w); i !== -1; i = lower.indexOf(w, i + 1)) hit.fill(true, i, i + w.length)
  }
  const runs: { text: string; hit: boolean }[] = []
  for (let i = 0; i < text.length; i++) {
    const last = runs[runs.length - 1]
    if (last && last.hit === hit[i]) last.text += text[i]
    else runs.push({ text: text[i], hit: hit[i] })
  }
  return runs
}
