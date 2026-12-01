import { Extension } from '@tiptap/core'
import type { Node as PMNode } from '@tiptap/pm/model'
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state'

/* Tracks which lines changed since editing started, like a git diff gutter:
   each text block (paragraph, heading, list item text, code block…) is
   compared with the document as it was when the baseline was last reset. */

export type ChangeKind = 'added' | 'modified' | 'deleted'
/** A changed block at doc position `pos`; for 'deleted', the block the removal sits before (or the doc end). */
export type Change = { kind: ChangeKind; pos: number }

type Block = { key: string; pos: number }
type TrackerState = { baseline: Block[]; changes: Change[] }

export const changeTrackerKey = new PluginKey<TrackerState>('changeTracker')

/** Leaf blocks with a key that includes their ancestors, so turning a paragraph into a list item, or ticking a task, counts as a change. */
function blocksOf(doc: PMNode): Block[] {
  const out: Block[] = []
  const walk = (node: PMNode, pos: number, path: string) => {
    node.forEach((child, offset) => {
      const childPos = pos + offset
      if (child.isTextblock || child.isAtom) {
        out.push({ key: path + JSON.stringify(child.toJSON()), pos: childPos })
      } else {
        const attrs = Object.keys(child.attrs).length ? JSON.stringify(child.attrs) : ''
        walk(child, childPos + 1, `${path}${child.type.name}${attrs}/`)
      }
    })
  }
  walk(doc, 0, '')
  return out
}

/** Line-level diff: unmatched new blocks are modified (paired with removed old ones) or added. */
function diff(old: Block[], cur: Block[], docEnd: number): Change[] {
  // Skip the common start and end, then LCS on what's left.
  let start = 0
  while (start < old.length && start < cur.length && old[start].key === cur[start].key) start++
  let endO = old.length
  let endC = cur.length
  while (endO > start && endC > start && old[endO - 1].key === cur[endC - 1].key) {
    endO--
    endC--
  }
  const a = old.slice(start, endO)
  const b = cur.slice(start, endC)
  const n = a.length
  const m = b.length
  const lcs: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1))
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      lcs[i][j] = a[i].key === b[j].key ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1])

  const changes: Change[] = []
  let i = 0
  let j = 0
  let removed = 0
  let inserted: Block[] = []
  const flushGap = () => {
    inserted.forEach((blk, k) => changes.push({ kind: k < removed ? 'modified' : 'added', pos: blk.pos }))
    if (removed > inserted.length) changes.push({ kind: 'deleted', pos: j < m ? b[j].pos : (cur[endC]?.pos ?? docEnd) })
    removed = 0
    inserted = []
  }
  while (i < n || j < m) {
    if (i < n && j < m && a[i].key === b[j].key) {
      flushGap()
      i++
      j++
    } else if (j < m && (i >= n || lcs[i][j + 1] >= lcs[i + 1][j])) {
      inserted.push(b[j++])
    } else {
      removed++
      i++
    }
  }
  flushGap()
  return changes
}

function track(state: EditorState, baseline: Block[]): TrackerState {
  return { baseline, changes: diff(baseline, blocksOf(state.doc), state.doc.content.size) }
}

export const ChangeTracker = Extension.create({
  name: 'changeTracker',
  addProseMirrorPlugins() {
    return [
      new Plugin<TrackerState>({
        key: changeTrackerKey,
        state: {
          init: (_, state) => ({ baseline: blocksOf(state.doc), changes: [] }),
          apply(tr, value, _old, state) {
            if (tr.getMeta(changeTrackerKey) === 'reset') return { baseline: blocksOf(state.doc), changes: [] }
            return tr.docChanged ? track(state, value.baseline) : value
          },
        },
      }),
    ]
  },
})

/** Make the current document the baseline, clearing all markers. */
export function resetChanges(state: EditorState) {
  return state.tr.setMeta(changeTrackerKey, 'reset').setMeta('addToHistory', false)
}
