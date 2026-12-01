import type { Editor } from '@tiptap/react'
import { Bold, Code, Italic, Link, Strikethrough, type LucideIcon } from 'lucide-react'

export type Tool = {
  label: string
  icon: LucideIcon
  isActive: (e: Editor) => boolean
  run: (e: Editor) => void
}

/** Formatting for selected text, shared with the block editor's selection menu. */
export const inlineTools: Tool[] = [
  { label: 'Bold', icon: Bold, isActive: (e) => e.isActive('bold'), run: (e) => e.chain().focus().toggleBold().run() },
  { label: 'Italic', icon: Italic, isActive: (e) => e.isActive('italic'), run: (e) => e.chain().focus().toggleItalic().run() },
  { label: 'Strikethrough', icon: Strikethrough, isActive: (e) => e.isActive('strike'), run: (e) => e.chain().focus().toggleStrike().run() },
  { label: 'Inline code', icon: Code, isActive: (e) => e.isActive('code'), run: (e) => e.chain().focus().toggleCode().run() },
  { label: 'Link', icon: Link, isActive: (e) => e.isActive('link'), run: toggleLink },
]

function toggleLink(e: Editor) {
  if (e.isActive('link')) {
    e.chain().focus().unsetLink().run()
    return
  }
  const href = window.prompt('Link URL', 'https://')
  if (href) e.chain().focus().extendMarkRange('link').setLink({ href }).run()
}

