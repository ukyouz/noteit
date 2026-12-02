import type { ResolvedPos } from '@tiptap/pm/model'
import { liftListItem } from '@tiptap/pm/schema-list'
import { TextSelection } from '@tiptap/pm/state'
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
  type LucideIcon,
} from 'lucide-react'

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
  icon: LucideIcon
  isActive: (e: Editor) => boolean
  run: (e: Editor) => void
  /** Whether it can run here; buttons are greyed out when not. Always, if left out. */
  can?: (e: Editor) => boolean
}

/** Formatting for selected text, shared with the block editor's selection menu. */
export const inlineTools: Tool[] = [
  { label: 'Bold', icon: Bold, isActive: (e) => e.isActive('bold'), run: (e) => e.chain().focus().toggleBold().run() },
  { label: 'Italic', icon: Italic, isActive: (e) => e.isActive('italic'), run: (e) => e.chain().focus().toggleItalic().run() },
  { label: 'Strikethrough', icon: Strikethrough, isActive: (e) => e.isActive('strike'), run: (e) => e.chain().focus().toggleStrike().run() },
  { label: 'Highlight', icon: Highlighter, isActive: (e) => e.isActive('highlight'), run: (e) => e.chain().focus().toggleHighlight().run() },
  { label: 'Inline code', icon: Code, isActive: (e) => e.isActive('code'), run: (e) => e.chain().focus().toggleCode().run() },
  { label: 'Link', icon: Link, isActive: (e) => e.isActive('link'), run: toggleLink },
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

function toggleLink(e: Editor) {
  if (e.isActive('link')) {
    e.chain().focus().unsetLink().run()
    return
  }
  const href = window.prompt('Link URL', 'https://')
  if (href) e.chain().focus().extendMarkRange('link').setLink({ href }).run()
}


/**
 * A 3×3 table with a header row; markdown tables always have one. Not inside
 * another table, which markdown can't hold.
 */
export const insertTable = (e: Editor) => {
  if (e.isActive('table')) return
  e.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
}
