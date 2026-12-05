import type { ResolvedPos } from '@tiptap/pm/model'
import { liftListItem } from '@tiptap/pm/schema-list'
import { TextSelection } from '@tiptap/pm/state'
import { CellSelection, TableMap } from '@tiptap/pm/tables'
import type { Editor } from '@tiptap/react'
import {
  Bold,
  Code,
  Highlighter,
  Italic,
  Link,
  List,
  ListIndentDecrease,
  ListIndentIncrease,
  ListOrdered,
  Strikethrough,
  Subscript,
  Superscript,
  Underline,
  type LucideIcon,
} from 'lucide-react'
import { openLinkMenu } from './linkRequest'

/**
 * Whether a command can run now. ProseMirror's checks throw, instead of saying
 * no, when the document around the cursor doesn't fit the schema; these
 * checks run on every update, so a throw there would take down the page.
 */
export function canRun(check: () => boolean): boolean {
  try {
    return check()
  } catch (error) {
    console.warn('Editor command check failed', error)
    return false
  }
}

export type Tool = {
  label: string
  /** A word shown beside the icon. */
  text?: string
  icon: LucideIcon
  isActive: (e: Editor) => boolean
  run: (e: Editor) => void
  /** Whether it can run here; buttons are greyed out when not. Always, if left out. */
  can?: (e: Editor) => boolean
  /** Icon line weight; Bold draws heavier so it reads as bold. */
  strokeWidth?: number
}

/** Formatting for selected text, shared with the block editor's selection menu. */
export const inlineTools: Tool[] = [
  { label: 'Bold', icon: Bold, isActive: (e) => e.isActive('bold'), run: (e) => e.chain().focus().toggleBold().run(), strokeWidth: 3 },
  { label: 'Italic', icon: Italic, isActive: (e) => e.isActive('italic'), run: (e) => e.chain().focus().toggleItalic().run() },
  { label: 'Underline', icon: Underline, isActive: (e) => e.isActive('underline'), run: (e) => e.chain().focus().toggleUnderline().run() },
  { label: 'Strikethrough', icon: Strikethrough, isActive: (e) => e.isActive('strike'), run: (e) => e.chain().focus().toggleStrike().run() },
  { label: 'Highlight', icon: Highlighter, isActive: (e) => e.isActive('highlight'), run: (e) => e.chain().focus().toggleHighlight().run() },
  { label: 'Subscript', icon: Subscript, isActive: (e) => e.isActive('subscript'), run: (e) => e.chain().focus().unsetSuperscript().toggleSubscript().run() },
  { label: 'Superscript', icon: Superscript, isActive: (e) => e.isActive('superscript'), run: (e) => e.chain().focus().unsetSubscript().toggleSuperscript().run() },
  { label: 'Inline code', icon: Code, isActive: (e) => e.isActive('code'), run: (e) => e.chain().focus().toggleCode().run() },
  { label: 'Link', icon: Link, isActive: (e) => e.isActive('link'), run: openLinkMenu },
]

/** The list item type around the cursor: to-do items nest like list items. */
const itemType = (e: Editor) => (e.isActive('taskItem') ? 'taskItem' : 'listItem')

const LISTS = ['bulletList', 'orderedList', 'taskList']
const ITEMS = ['listItem', 'taskItem']

/** The nearest list or list item around a position. */
function closest($pos: ResolvedPos, names: string[]) {
  for (let d = $pos.depth; d > 0; d--) {
    const name = $pos.node(d).type.name
    if (names.includes(name)) return name
  }
  return null
}

/**
 * Take every selected line out of its lists entirely, however deeply nested.
 * (Tiptap's toggle only lifts one level, and wraps any non-list line in the
 * selection in a new list instead.)
 */
function removeLists(e: Editor) {
  const { from, to } = e.state.selection
  const lines: number[] = []
  e.state.doc.nodesBetween(from, to, (node, pos) => {
    if (!node.isTextblock) return true
    if (closest(e.state.doc.resolve(pos + 1), ITEMS)) lines.push(pos + 1)
    return false
  })
  if (!lines.length) return false
  // Lift one level at a time on a working state, collecting the steps into a
  // single transaction so it's one undo step.
  const tr = e.state.tr
  let state = e.state
  for (const line of lines.reverse()) {
    state = state.apply(state.tr.setSelection(TextSelection.create(state.doc, tr.mapping.map(line))))
    for (let level = 0; level < 20; level++) {
      const item = closest(state.selection.$from, ITEMS)
      if (!item) break
      let lifted = false
      liftListItem(state.schema.nodes[item])(state, (step) => {
        step.steps.forEach((s) => tr.step(s))
        state = state.apply(step)
        lifted = true
      })
      if (!lifted) break
    }
  }
  tr.setSelection(TextSelection.create(tr.doc, tr.mapping.map(from), tr.mapping.map(to)))
  e.view.dispatch(tr.scrollIntoView())
  e.view.focus()
  return true
}

/** A list button: in that kind of list it removes the list, otherwise it makes or converts one. */
export function toggleList(e: Editor, list: 'bulletList' | 'orderedList' | 'taskList') {
  if (closest(e.state.selection.$from, LISTS) === list) return removeLists(e)
  const chain = e.chain().focus()
  if (list === 'bulletList') return chain.toggleBulletList().run()
  if (list === 'orderedList') return chain.toggleOrderedList().run()
  return chain.toggleTaskList().run()
}

/** Lists and indenting, shared by the toolbar and the block editor's selection menu. */
export const listTools: Tool[] = [
  { label: 'Bullet list', icon: List, isActive: (e) => e.isActive('bulletList'), run: (e) => toggleList(e, 'bulletList') },
  { label: 'Numbered list', icon: ListOrdered, isActive: (e) => e.isActive('orderedList'), run: (e) => toggleList(e, 'orderedList') },
  {
    label: 'Outdent (Shift+Tab)',
    icon: ListIndentDecrease,
    isActive: () => false,
    can: (e) => canRun(() => e.can().liftListItem(itemType(e))),
    run: (e) => e.chain().focus().liftListItem(itemType(e)).run(),
  },
  {
    label: 'Indent (Tab)',
    icon: ListIndentIncrease,
    isActive: () => false,
    can: (e) => canRun(() => e.can().sinkListItem(itemType(e))),
    run: (e) => e.chain().focus().sinkListItem(itemType(e)).run(),
  },
]



/**
 * A 3×3 table with a header row; markdown tables always have one. Not inside
 * another table, which markdown can't hold.
 */
export const insertTable = (e: Editor) => {
  if (e.isActive('table')) return
  e.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
}

export type Align = 'left' | 'center' | 'right'

/** The table around the cursor, with its position and the cursor's cell. */
function tableAround(e: Editor) {
  const { $from } = e.state.selection
  for (let d = $from.depth; d > 0; d--) {
    if ($from.node(d).type.name === 'table') return { table: $from.node(d), start: $from.start(d), cellPos: $from.before(d + 2) }
  }
  return null
}

/** Alignment of the table column under the cursor; null outside a table. */
export function columnAlign(e: Editor): Align | null {
  const found = tableAround(e)
  if (!found) return null
  const cell = e.state.doc.nodeAt(found.cellPos)
  return (cell?.attrs.align as Align | null) ?? 'left'
}

/**
 * Align whole table columns: markdown stores alignment per column (`:--:`),
 * so every cell in the selected columns gets it.
 */
export function setColumnAlign(e: Editor, align: Align) {
  const found = tableAround(e)
  if (!found) return
  const { table, start } = found
  const map = TableMap.get(table)
  const sel = e.state.selection
  const cells = sel instanceof CellSelection ? [sel.$anchorCell.pos, sel.$headCell.pos] : [found.cellPos]
  const cols = cells.map((pos) => map.findCell(pos - start))
  const left = Math.min(...cols.map((c) => c.left))
  const right = Math.max(...cols.map((c) => c.right))
  const tr = e.state.tr
  for (let row = 0; row < map.height; row++) {
    for (let col = left; col < right; col++) {
      const pos = start + map.map[row * map.width + col]
      const cell = tr.doc.nodeAt(pos)
      // Left is markdown's default; leave it unset so the table saves plainly.
      if (cell) tr.setNodeMarkup(pos, undefined, { ...cell.attrs, align: align === 'left' ? null : align })
    }
  }
  e.view.dispatch(tr)
  e.view.focus()
}
