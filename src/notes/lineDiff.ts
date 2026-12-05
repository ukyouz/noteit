/** A piece of a changed line; `changed` marks the words that differ from the line it pairs with. */
export type LinePart = { text: string; changed: boolean }
/** `parts`: on a changed line paired with the line it replaced (or replaces), its words split by what changed. */
export type DiffLine = { kind: 'same' | 'added' | 'removed'; text: string; parts?: LinePart[] }
/** A diff line, or a run of unchanged lines folded away. */
export type DiffRow = DiffLine | { kind: 'fold'; count: number }

export type Op<T> = { kind: 'same' | 'added' | 'removed'; item: T }

/**
 * Diff two sequences: the common start and end are skipped, then LCS on what's left.
 * Items match when their `key`s are equal (the items themselves by default).
 */
export function diffSeq<T>(old: T[], cur: T[], key: (item: T) => unknown = (item) => item): Op<T>[] {
  const same = (x: T, y: T) => key(x) === key(y)
  let start = 0
  while (start < old.length && start < cur.length && same(old[start], cur[start])) start++
  let endO = old.length
  let endC = cur.length
  while (endO > start && endC > start && same(old[endO - 1], cur[endC - 1])) {
    endO--
    endC--
  }
  const a = old.slice(start, endO)
  const b = cur.slice(start, endC)
  const n = a.length
  const m = b.length
  const lcs: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1))
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--) lcs[i][j] = same(a[i], b[j]) ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1])

  const out: Op<T>[] = old.slice(0, start).map((item) => ({ kind: 'same', item }))
  let i = 0
  let j = 0
  while (i < n || j < m) {
    if (i < n && j < m && same(a[i], b[j])) {
      out.push({ kind: 'same', item: a[i++] })
      j++
    } else if (i < n && (j >= m || lcs[i + 1][j] >= lcs[i][j + 1])) {
      out.push({ kind: 'removed', item: a[i++] })
    } else {
      out.push({ kind: 'added', item: b[j++] })
    }
  }
  for (const item of old.slice(endO)) out.push({ kind: 'same', item })
  return out
}

/** Line-by-line diff of two texts, with the words that changed marked on lines that replace each other. */
export function lineDiff(oldText: string, newText: string): DiffLine[] {
  const lines: DiffLine[] = diffSeq(oldText ? oldText.split('\n') : [], newText ? newText.split('\n') : []).map(
    ({ kind, item }) => ({ kind, text: item }),
  )
  // In each run of changes, the k-th removed line pairs with the k-th added line.
  for (let k = 0; k < lines.length; ) {
    if (lines[k].kind === 'same') {
      k++
      continue
    }
    const removed: DiffLine[] = []
    const added: DiffLine[] = []
    for (; k < lines.length && lines[k].kind !== 'same'; k++) (lines[k].kind === 'removed' ? removed : added).push(lines[k])
    for (let p = 0; p < Math.min(removed.length, added.length); p++) markWords(removed[p], added[p])
  }
  return lines
}

// Words, single CJK characters (those scripts don't space words), runs of spaces, or any other single character.
const TOKEN = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[\p{L}\p{N}_]+|\s+|./gsu

/** Split a removed line and the added line replacing it into parts, marking the words that differ. */
function markWords(old: DiffLine, cur: DiffLine) {
  const a = old.text.match(TOKEN) ?? []
  const b = cur.text.match(TOKEN) ?? []
  if (a.length * b.length > 250_000) return
  const ops = diffSeq(a, b)
  // Lines that share little are rewrites: marking nearly every word would only add noise.
  const kept = ops.filter((o) => o.kind === 'same' && o.item.trim()).length
  const words = Math.max(a.filter((t) => t.trim()).length, b.filter((t) => t.trim()).length)
  if (!kept || kept < words * 0.3) return
  const parts = (side: 'removed' | 'added') => {
    const out: LinePart[] = []
    for (const o of ops) {
      if (o.kind !== 'same' && o.kind !== side) continue
      const changed = o.kind !== 'same'
      const last = out[out.length - 1]
      if (last && last.changed === changed) last.text += o.item
      else out.push({ text: o.item, changed })
    }
    return out
  }
  old.parts = parts('removed')
  cur.parts = parts('added')
}

/** Fold runs of unchanged lines, keeping `context` lines next to each change. */
export function foldUnchanged(lines: DiffLine[], context = 3): DiffRow[] {
  const near = new Uint8Array(lines.length)
  lines.forEach((l, k) => {
    if (l.kind === 'same') return
    for (let d = Math.max(0, k - context); d <= Math.min(lines.length - 1, k + context); d++) near[d] = 1
  })
  const rows: DiffRow[] = []
  let folded = 0
  lines.forEach((l, k) => {
    if (near[k]) {
      if (folded) rows.push({ kind: 'fold', count: folded })
      folded = 0
      rows.push(l)
    } else folded++
  })
  if (folded) rows.push({ kind: 'fold', count: folded })
  return rows
}

/** One row of a side-by-side diff: the old line on the left, the new one on the right (either may be missing). */
export type SideRow =
  | { kind: 'pair'; left?: DiffLine; right?: DiffLine }
  | { kind: 'fold'; count: number }

/** Lay diff rows out in two columns: unchanged lines on both sides, removed lines facing the added lines that replace them. */
export function sideBySide(rows: DiffRow[]): SideRow[] {
  const out: SideRow[] = []
  let removed: DiffLine[] = []
  let added: DiffLine[] = []
  const flush = () => {
    for (let k = 0; k < Math.max(removed.length, added.length); k++) out.push({ kind: 'pair', left: removed[k], right: added[k] })
    removed = []
    added = []
  }
  for (const r of rows) {
    if (r.kind === 'removed') removed.push(r)
    else if (r.kind === 'added') added.push(r)
    else {
      flush()
      out.push(r.kind === 'fold' ? r : { kind: 'pair', left: r, right: r })
    }
  }
  flush()
  return out
}
