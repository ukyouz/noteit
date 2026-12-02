import { useEditorState, type Editor } from '@tiptap/react'
import {
  FileCode,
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
import { canRun, inlineTools, insertTable, listTools, toggleList, type Tool } from './editorTools'

const tools: Tool[][] = [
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

const LEVELS = [1, 2, 3, 4, 5, 6] as const

/** Paragraph or heading level for the block the cursor is in. */
function HeadingSelect({ editor, disabled }: { editor: Editor; disabled: boolean }) {
  const value = useEditorState({
    editor,
    selector: ({ editor }) => {
      const level = LEVELS.find((l) => editor.isActive('heading', { level: l }))
      if (level) return String(level)
      return editor.isActive('paragraph') ? 'p' : ''
    },
  })
  // Only text blocks can become headings (not code blocks, say).
  const usable = useEditorState({ editor, selector: ({ editor }) => canRun(() => editor.can().setHeading({ level: 1 })) || editor.isActive('heading') })
  return (
    <select
      aria-label="Text style"
      title="Text style"
      value={value}
      disabled={disabled || !usable}
      onChange={(e) => {
        const v = e.target.value
        const chain = editor.chain().focus()
        if (v === 'p') chain.setParagraph().run()
        else chain.setHeading({ level: Number(v) as (typeof LEVELS)[number] }).run()
      }}
      className="mr-1 shrink-0 rounded-md bg-transparent py-1 pr-1 pl-1.5 text-xs text-neutral-600 hover:bg-neutral-100 disabled:opacity-30 disabled:hover:bg-transparent dark:text-neutral-300 dark:hover:bg-neutral-800"
    >
      {/* Shown for blocks that are neither, like a code block. */}
      {value === '' && <option value="">—</option>}
      <option value="p">Normal text</option>
      {LEVELS.map((l) => (
        <option key={l} value={l}>
          Heading {l}
        </option>
      ))}
    </select>
  )
}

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
      <div className="flex items-center border-r border-neutral-200 pr-1 dark:border-neutral-800">
        <HeadingSelect editor={editor} disabled={raw} />
      </div>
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
