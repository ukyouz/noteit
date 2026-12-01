import type { Editor } from '@tiptap/react'
import {
  Bold,
  Code,
  Italic,
  Link,
  List,
  ListIndentDecrease,
  ListIndentIncrease,
  ListOrdered,
  Strikethrough,
  type LucideIcon,
} from 'lucide-react'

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
  { label: 'Inline code', icon: Code, isActive: (e) => e.isActive('code'), run: (e) => e.chain().focus().toggleCode().run() },
  { label: 'Link', icon: Link, isActive: (e) => e.isActive('link'), run: toggleLink },
]

/** The list item type around the cursor: to-do items nest like list items. */
const itemType = (e: Editor) => (e.isActive('taskItem') ? 'taskItem' : 'listItem')

/** Lists and indenting, shared by the toolbar and the block editor's selection menu. */
export const listTools: Tool[] = [
  { label: 'Bullet list', icon: List, isActive: (e) => e.isActive('bulletList'), run: (e) => e.chain().focus().toggleBulletList().run() },
  { label: 'Numbered list', icon: ListOrdered, isActive: (e) => e.isActive('orderedList'), run: (e) => e.chain().focus().toggleOrderedList().run() },
  {
    label: 'Outdent (Shift+Tab)',
    icon: ListIndentDecrease,
    isActive: () => false,
    can: (e) => e.can().liftListItem(itemType(e)),
    run: (e) => e.chain().focus().liftListItem(itemType(e)).run(),
  },
  {
    label: 'Indent (Tab)',
    icon: ListIndentIncrease,
    isActive: () => false,
    can: (e) => e.can().sinkListItem(itemType(e)),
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
