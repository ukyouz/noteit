import { Extension, type Editor, type Range } from '@tiptap/core'
import Suggestion from '@tiptap/suggestion'
import { t } from '../../i18n'
import {
  Heading1,
  Heading2,
  Heading3,
  List,
  ListChecks,
  ImagePlus,
  Images,
  ListOrdered,
  Minus,
  Paperclip,
  Pilcrow,
  Quote,
  SquareCode,
  Table,
  type LucideIcon,
} from 'lucide-react'
import { create } from 'zustand'
import { useSettings } from '../../settings'
import { insertImageFromUrl, openAttachmentBrowser } from './imageExtension'
import { insertTable, toggleList } from './editorTools'
import { FoldTriangle } from './foldIcon'

/* The "/" command menu's commands and plugin. SlashMenu in BlockEditor draws it. */

export type Command = {
  title: string
  hint: string
  icon: LucideIcon
  keywords: string
  run: (e: Editor, range: Range) => void
}

const chain = (e: Editor, range: Range) => e.chain().focus().deleteRange(range)

const commands: Command[] = [
  { title: 'Text', hint: 'Plain paragraph', icon: Pilcrow, keywords: 'paragraph p', run: (e, r) => chain(e, r).setParagraph().run() },
  { title: 'Heading 1', hint: 'Big section heading', icon: Heading1, keywords: 'h1 title', run: (e, r) => chain(e, r).setHeading({ level: 1 }).run() },
  { title: 'Heading 2', hint: 'Medium heading', icon: Heading2, keywords: 'h2 subtitle', run: (e, r) => chain(e, r).setHeading({ level: 2 }).run() },
  { title: 'Heading 3', hint: 'Small heading', icon: Heading3, keywords: 'h3', run: (e, r) => chain(e, r).setHeading({ level: 3 }).run() },
  { title: 'Bullet list', hint: 'Simple list', icon: List, keywords: 'ul unordered', run: (e, r) => { chain(e, r).run(); toggleList(e, 'bulletList') } },
  { title: 'Numbered list', hint: 'List with numbers', icon: ListOrdered, keywords: 'ol ordered', run: (e, r) => { chain(e, r).run(); toggleList(e, 'orderedList') } },
  { title: 'To-do list', hint: 'Track tasks', icon: ListChecks, keywords: 'task todo checkbox', run: (e, r) => { chain(e, r).run(); toggleList(e, 'taskList') } },
  { title: 'Collapsible', hint: 'Section that folds away', icon: FoldTriangle, keywords: 'toggle fold details expand collapse', run: (e, r) => chain(e, r).setDetails().run() },
  { title: 'Quote', hint: 'Quoted text', icon: Quote, keywords: 'blockquote', run: (e, r) => chain(e, r).setBlockquote().run() },
  { title: 'Code block', hint: 'Code snippet', icon: SquareCode, keywords: 'pre', run: (e, r) => chain(e, r).setCodeBlock().run() },
  { title: 'Image or file', hint: 'Upload or drag and drop', icon: Paperclip, keywords: 'image picture photo file attachment upload', run: (e, r) => chain(e, r).insertContent({ type: 'imageUpload' }).run() },
  { title: 'From attachments', hint: 'Reuse an uploaded file', icon: Images, keywords: 'image picture photo file attachment existing browse library', run: (e, r) => { chain(e, r).run(); openAttachmentBrowser(e) } },
  { title: 'Image from URL', hint: 'Show an image from the web', icon: ImagePlus, keywords: 'image picture photo url link web address', run: (e, r) => { chain(e, r).run(); insertImageFromUrl(e) } },
  { title: 'Table', hint: 'Rows and columns', icon: Table, keywords: 'grid rows columns', run: (e, r) => { chain(e, r).run(); insertTable(e) } },
  { title: 'Divider', hint: 'Horizontal line', icon: Minus, keywords: 'hr rule separator', run: (e, r) => chain(e, r).setHorizontalRule().run() },
]

function filter(query: string) {
  const q = query.toLowerCase().trim()
  if (!q) return commands
  return commands.filter((c) => c.title.toLowerCase().includes(q) || t(c.title).toLowerCase().includes(q) || c.keywords.includes(q))
}

/** What the open "/" menu shows; the suggestion plugin writes it, SlashMenu reads it. */
type SlashState = {
  items: Command[]
  index: number
  rect: DOMRect | null
  pick: ((c: Command) => void) | null
}
export const useSlash = create<SlashState>(() => ({ items: [], index: 0, rect: null, pick: null }))
export const closed: SlashState = { items: [], index: 0, rect: null, pick: null }

export const SlashCommands = Extension.create({
  name: 'slashCommands',
  addProseMirrorPlugins() {
    return [
      Suggestion<Command, Command>({
        editor: this.editor,
        char: '/',
        // Only in block style, and not inside code where "/" is just text.
        allow: ({ editor }) =>
          useSettings.getState().editorStyle === 'blocks' && !editor.isActive('codeBlock') && !editor.isActive('code'),
        items: ({ query }) => filter(query),
        command: ({ editor, range, props }) => props.run(editor, range),
        render: () => ({
          onStart: (p) =>
            useSlash.setState({ items: p.items, index: 0, rect: p.clientRect?.() ?? null, pick: (c) => p.command(c) }),
          onUpdate: (p) =>
            useSlash.setState({ items: p.items, index: 0, rect: p.clientRect?.() ?? null, pick: (c) => p.command(c) }),
          onExit: () => useSlash.setState(closed),
          onKeyDown: ({ event }) => {
            const { items, index, pick } = useSlash.getState()
            if (event.key === 'Escape') {
              useSlash.setState(closed)
              return true
            }
            if (!items.length) return false
            if (event.key === 'ArrowDown') {
              useSlash.setState({ index: (index + 1) % items.length })
              return true
            }
            if (event.key === 'ArrowUp') {
              useSlash.setState({ index: (index + items.length - 1) % items.length })
              return true
            }
            if (event.key === 'Enter' || event.key === 'Tab') {
              pick?.(items[index])
              return true
            }
            return false
          },
        }),
      }),
    ]
  },
})

