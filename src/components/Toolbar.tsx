import { useEditorState, type Editor } from '@tiptap/react'
import {
  Bold,
  Code,
  Heading1,
  Heading2,
  Italic,
  Link,
  List,
  ListChecks,
  ListOrdered,
  Quote,
  SquareCode,
  Strikethrough,
  type LucideIcon,
} from 'lucide-react'
import { useApp, type SaveStatus } from '../state'

type Tool = {
  label: string
  icon: LucideIcon
  isActive: (e: Editor) => boolean
  run: (e: Editor) => void
}

const tools: Tool[][] = [
  [
    { label: 'Heading 1', icon: Heading1, isActive: (e) => e.isActive('heading', { level: 1 }), run: (e) => e.chain().focus().toggleHeading({ level: 1 }).run() },
    { label: 'Heading 2', icon: Heading2, isActive: (e) => e.isActive('heading', { level: 2 }), run: (e) => e.chain().focus().toggleHeading({ level: 2 }).run() },
  ],
  [
    { label: 'Bold', icon: Bold, isActive: (e) => e.isActive('bold'), run: (e) => e.chain().focus().toggleBold().run() },
    { label: 'Italic', icon: Italic, isActive: (e) => e.isActive('italic'), run: (e) => e.chain().focus().toggleItalic().run() },
    { label: 'Strikethrough', icon: Strikethrough, isActive: (e) => e.isActive('strike'), run: (e) => e.chain().focus().toggleStrike().run() },
    { label: 'Inline code', icon: Code, isActive: (e) => e.isActive('code'), run: (e) => e.chain().focus().toggleCode().run() },
    { label: 'Link', icon: Link, isActive: (e) => e.isActive('link'), run: toggleLink },
  ],
  [
    { label: 'Bullet list', icon: List, isActive: (e) => e.isActive('bulletList'), run: (e) => e.chain().focus().toggleBulletList().run() },
    { label: 'Numbered list', icon: ListOrdered, isActive: (e) => e.isActive('orderedList'), run: (e) => e.chain().focus().toggleOrderedList().run() },
    { label: 'Task list', icon: ListChecks, isActive: (e) => e.isActive('taskList'), run: (e) => e.chain().focus().toggleTaskList().run() },
  ],
  [
    { label: 'Quote', icon: Quote, isActive: (e) => e.isActive('blockquote'), run: (e) => e.chain().focus().toggleBlockquote().run() },
    { label: 'Code block', icon: SquareCode, isActive: (e) => e.isActive('codeBlock'), run: (e) => e.chain().focus().toggleCodeBlock().run() },
  ],
]

function toggleLink(e: Editor) {
  if (e.isActive('link')) {
    e.chain().focus().unsetLink().run()
    return
  }
  const href = window.prompt('Link URL', 'https://')
  if (href) e.chain().focus().extendMarkRange('link').setLink({ href }).run()
}

const statusText: Record<SaveStatus, string> = {
  idle: '',
  unsaved: 'Unsaved changes',
  saving: 'Saving…',
  saved: 'Saved',
  error: 'Not saved',
}

export function Toolbar({ editor }: { editor: Editor }) {
  const saveStatus = useApp((s) => s.saveStatus)
  // Re-render on selection changes so active states stay current.
  const active = useEditorState({
    editor,
    selector: ({ editor }) => tools.flat().map((t) => t.isActive(editor)),
  })

  const flat = tools.flat()
  return (
    <div className="flex items-center gap-1 overflow-x-auto border-b border-neutral-200 px-3 py-1 dark:border-neutral-800">
      {tools.map((group, g) => (
        <div key={g} className="flex items-center gap-0.5 border-r border-neutral-200 pr-1 last:border-r-0 dark:border-neutral-800">
          {group.map((tool) => {
            const on = active[flat.indexOf(tool)]
            const Icon = tool.icon
            return (
              <button
                key={tool.label}
                type="button"
                title={tool.label}
                aria-label={tool.label}
                aria-pressed={on}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => tool.run(editor)}
                className={`rounded-md p-1.5 ${on ? 'bg-neutral-200 text-neutral-900 dark:bg-neutral-700 dark:text-white' : 'text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800'}`}
              >
                <Icon size={16} />
              </button>
            )
          })}
        </div>
      ))}
      <span
        className={`ml-auto shrink-0 pl-3 text-xs ${saveStatus === 'error' ? 'text-red-600' : 'text-neutral-400'}`}
        aria-live="polite"
      >
        {statusText[saveStatus]}
      </span>
    </div>
  )
}
