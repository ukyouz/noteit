export type DiffLine = { kind: 'same' | 'added' | 'removed'; text: string }
/** A diff line, or a run of unchanged lines folded away. */
export type DiffRow = DiffLine | { kind: 'fold'; count: number }

/** Line-by-line diff of two texts: the common start and end are skipped, then LCS on what's left. */
export function lineDiff(oldText: string, newText: string): DiffLine[] {
  const old = oldText ? oldText.split('\n') : []
  const cur = newText ? newText.split('\n') : []
  let start = 0
  while (start < old.length && start < cur.length && old[start] === cur[start]) start++
  let endO = old.length
  let endC = cur.length
  while (endO > start && endC > start && old[endO - 1] === cur[endC - 1]) {
    endO--
    endC--
  }
  const a = old.slice(start, endO)
  const b = cur.slice(start, endC)
  const n = a.length
  const m = b.length
  const lcs: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1))
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--) lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1])

  const out: DiffLine[] = old.slice(0, start).map((text) => ({ kind: 'same', text }))
  let i = 0
  let j = 0
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) {
      out.push({ kind: 'same', text: a[i++] })
      j++
    } else if (i < n && (j >= m || lcs[i + 1][j] >= lcs[i][j + 1])) {
      out.push({ kind: 'removed', text: a[i++] })
    } else {
      out.push({ kind: 'added', text: b[j++] })
    }
  }
  for (const text of old.slice(endO)) out.push({ kind: 'same', text })
  return out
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
