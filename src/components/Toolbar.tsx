import { useEditorState, type Editor } from '@tiptap/react'
import {
  FileCode,
  Heading1,
  Heading2,
  ListChecks,
  ImagePlus,
  Images,
  Paperclip,
  Quote,
  SquareCode,
  Table,
} from 'lucide-react'
import { useApp } from '../state'
import { attachFromPicker, insertImageFromUrl, openAttachmentBrowser } from './attachments'
import { inlineTools, insertTable, listTools, toggleList, type Tool } from './editorTools'

const tools: Tool[][] = [
  [
    { label: 'Heading 1', icon: Heading1, isActive: (e) => e.isActive('heading', { level: 1 }), run: (e) => e.chain().focus().toggleHeading({ level: 1 }).run() },
    { label: 'Heading 2', icon: Heading2, isActive: (e) => e.isActive('heading', { level: 2 }), run: (e) => e.chain().focus().toggleHeading({ level: 2 }).run() },
  ],
  inlineTools,
  [
    ...listTools.slice(0, 2),
    { label: 'Task list', icon: ListChecks, isActive: (e) => e.isActive('taskList'), run: (e) => toggleList(e, 'taskList') },
    ...listTools.slice(2),
  ],
  [
    { label: 'Quote', icon: Quote, isActive: (e) => e.isActive('blockquote'), run: (e) => e.chain().focus().toggleBlockquote().run() },
    { label: 'Code block', icon: SquareCode, isActive: (e) => e.isActive('codeBlock'), run: (e) => e.chain().focus().toggleCodeBlock().run() },
    { label: 'Table', icon: Table, isActive: (e) => e.isActive('table'), run: insertTable },
  ],
  [
    { label: 'Upload image or file', icon: Paperclip, isActive: () => false, run: attachFromPicker },
    { label: 'Insert from attachments', icon: Images, isActive: () => false, run: openAttachmentBrowser },
    { label: 'Image from URL', icon: ImagePlus, isActive: () => false, run: insertImageFromUrl },
  ],
]

export function Toolbar({ editor }: { editor: Editor }) {
  // Re-render on selection changes so active states stay current.
  const active = useEditorState({
    editor,
    selector: ({ editor }) => tools.flat().map((t) => t.isActive(editor)),
  })
  const usable = useEditorState({
    editor,
    selector: ({ editor }) => tools.flat().map((t) => t.can?.(editor) ?? true),
  })

  // In markdown mode the formatting buttons don't apply; only the switch back does.
  const raw = useApp((s) => s.rawMode)
  const setRawMode = useApp((s) => s.setRawMode)

  const flat = tools.flat()
  return (
    <div className="flex items-center gap-1 overflow-x-auto border-b border-neutral-200 px-3 py-1 dark:border-neutral-800">
      {tools.map((group, g) => (
        <div key={g} className="flex items-center gap-0.5 border-r border-neutral-200 pr-1 last:border-r-0 dark:border-neutral-800">
          {group.map((tool) => {
            const on = active[flat.indexOf(tool)]
            const enabled = usable[flat.indexOf(tool)]
            const Icon = tool.icon
            return (
              <button
                key={tool.label}
                type="button"
                title={tool.label}
                aria-label={tool.label}
                aria-pressed={on}
                disabled={raw || !enabled}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => tool.run(editor)}
                className={`rounded-md p-1.5 disabled:opacity-30 disabled:hover:bg-transparent ${on && !raw ? 'bg-neutral-200 text-neutral-900 dark:bg-neutral-700 dark:text-white' : 'text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800'}`}
              >
                <Icon size={16} />
              </button>
            )
          })}
        </div>
      ))}
      <button
        type="button"
        title={raw ? 'Back to the formatted editor' : 'Edit the markdown text'}
        aria-pressed={raw}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setRawMode(!raw)}
        className={`ml-auto flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-xs ${raw ? 'bg-neutral-200 text-neutral-900 dark:bg-neutral-700 dark:text-white' : 'text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800'}`}
      >
        <FileCode size={16} />
        Edit plaintext
      </button>
    </div>
  )
}
