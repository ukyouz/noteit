import { useEditorState, type Editor } from '@tiptap/react'
import {
  ChevronDown,
  FileCode,
  ImagePlus,
  Images,
  List,
  ListChecks,
  Link2,
  ListOrdered,
  Quote,
  Redo2,
  SquareCode,
  Table,
  TextAlignCenter,
  TextAlignEnd,
  TextAlignStart,
  Undo2,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useApp } from '../../state'
import { useT } from '../../i18n'
import { insertImageFromUrl, openAttachmentBrowser } from '../../editorExtensions/imageExtension'
import { insertImageUpload } from './imageUpload'
import { canRun, columnAlign, inlineTools, insertTable, listTools, setColumnAlign, toggleList, type Align, type Tool } from '../../editorExtensions/editorTools'
import { FoldTriangle } from '../../editorExtensions/foldIcon'

const SUB_SUP = ['Subscript', 'Superscript']

const tools: Tool[][] = [
  [
    { label: 'Undo', icon: Undo2, isActive: () => false, can: (e) => canRun(() => e.can().undo()), run: (e) => e.chain().focus().undo().run() },
    { label: 'Redo', icon: Redo2, isActive: () => false, can: (e) => canRun(() => e.can().redo()), run: (e) => e.chain().focus().redo().run() },
  ],
  // Sub/superscript get their own group at the end.
  inlineTools.filter((t) => !SUB_SUP.includes(t.label)),
  // Indent and outdent; the list types are in a dropdown.
  listTools.slice(2),
  [
    { label: 'Quote', icon: Quote, isActive: (e) => e.isActive('blockquote'), run: (e) => e.chain().focus().toggleBlockquote().run() },
    { label: 'Code block', icon: SquareCode, isActive: (e) => e.isActive('codeBlock'), run: (e) => e.chain().focus().toggleCodeBlock().run() },
    { label: 'Collapsible section', icon: FoldTriangle, isActive: (e) => e.isActive('details'), run: (e) => (e.isActive('details') ? e.chain().focus().unsetDetails().run() : e.chain().focus().setDetails().run()) },
    { label: 'Table', icon: Table, isActive: (e) => e.isActive('table'), run: insertTable },
  ],
  [
    { label: 'Add image or file', text: 'Add', icon: ImagePlus, isActive: () => false, run: insertImageUpload },
    { label: 'Insert from attachments', icon: Images, isActive: () => false, run: openAttachmentBrowser },
    { label: 'Image from URL', icon: Link2, isActive: () => false, run: insertImageFromUrl },
  ],
  inlineTools.filter((t) => SUB_SUP.includes(t.label)),
]

type Option = { value: string; label: string; badge: ReactNode }

/** A compact dropdown whose button shows the current option's badge. */
function Dropdown({
  title,
  options,
  value,
  disabled,
  onPick,
}: {
  title: string
  options: Option[]
  value: string
  disabled: boolean
  onPick: (value: string) => void
}) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const [at, setAt] = useState({ left: 0, top: 0 })

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      if (!button.current?.parentElement?.contains(e.target as Node)) setOpen(false)
    }
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', esc)
    }
  }, [open])

  const current = options.find((o) => o.value === value)
  return (
    <div className="shrink-0">
      <button
        ref={button}
        type="button"
        title={t(title)}
        aria-label={t(title)}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          // The toolbar scrolls sideways, which would clip a menu inside it.
          const r = button.current!.getBoundingClientRect()
          setAt({ left: r.left, top: r.bottom + 4 })
          setOpen(!open)
        }}
        className="flex items-center gap-0.5 rounded-md py-1.5 pr-1 pl-1.5 text-neutral-500 hover:bg-neutral-100 disabled:opacity-30 disabled:hover:bg-transparent dark:hover:bg-neutral-800"
      >
        <span className="flex h-4 min-w-4 items-center justify-center">{current?.badge ?? '—'}</span>
        <ChevronDown size={12} />
      </button>
      {open && (
        <div
          role="menu"
          style={{ left: at.left, top: at.top }}
          className="fixed z-50 min-w-40 rounded-popup border border-neutral-200 bg-white py-1 shadow-lg dark:border-neutral-700 dark:bg-neutral-900"
        >
          {options.map((o) => (
            <button
              key={o.value}
              type="button"
              role="menuitemradio"
              aria-checked={o.value === value}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setOpen(false)
                onPick(o.value)
              }}
              className={`flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-sm hover:bg-neutral-100 dark:hover:bg-neutral-800 ${o.value === value ? 'text-neutral-900 dark:text-white' : 'text-neutral-600 dark:text-neutral-300'}`}
            >
              <span className="flex w-6 justify-center text-neutral-500">{o.badge}</span>
              {t(o.label)}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

const letter = (text: string) => <span className="text-xs leading-none font-bold">{text}</span>
const icon = (Icon: LucideIcon) => <Icon size={16} />

const LEVELS = [1, 2, 3, 4, 5, 6] as const
const STYLE_OPTIONS: Option[] = [
  { value: 'p', label: 'Normal text', badge: letter('P') },
  ...LEVELS.map((l) => ({ value: String(l), label: `Heading ${l}`, badge: letter(`H${l}`) })),
]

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
    <Dropdown
      title="Text style"
      options={STYLE_OPTIONS}
      value={value}
      disabled={disabled || !usable}
      onPick={(v) => {
        const chain = editor.chain().focus()
        if (v === 'p') chain.setParagraph().run()
        else chain.setHeading({ level: Number(v) as (typeof LEVELS)[number] }).run()
      }}
    />
  )
}

const LIST_OPTIONS: Option[] = [
  { value: 'none', label: 'No list', badge: letter('—') },
  { value: 'bulletList', label: 'Bullet list', badge: icon(List) },
  { value: 'orderedList', label: 'Numbered list', badge: icon(ListOrdered) },
  { value: 'taskList', label: 'Task list', badge: icon(ListChecks) },
]

/** The kind of list the cursor is in; picking one converts, "No list" removes it. */
function ListSelect({ editor, disabled }: { editor: Editor; disabled: boolean }) {
  // The innermost list wins when lists nest.
  const value = useEditorState({
    editor,
    selector: ({ editor }) => {
      const { $from } = editor.state.selection
      for (let d = $from.depth; d > 0; d--) {
        const name = $from.node(d).type.name
        if (LIST_OPTIONS.some((o) => o.value === name)) return name
      }
      return 'none'
    },
  })
  return (
    <Dropdown
      title="List"
      options={LIST_OPTIONS}
      value={value}
      disabled={disabled}
      onPick={(v) => {
        if (v === value) return
        if (v === 'none') toggleList(editor, value as 'bulletList')
        else toggleList(editor, v as 'bulletList' | 'orderedList' | 'taskList')
      }}
    />
  )
}

const ALIGN_OPTIONS: Option[] = [
  { value: 'left', label: 'Align left', badge: icon(TextAlignStart) },
  { value: 'center', label: 'Align center', badge: icon(TextAlignCenter) },
  { value: 'right', label: 'Align right', badge: icon(TextAlignEnd) },
]

/** Column alignment; markdown can only store alignment for table columns. */
function AlignSelect({ editor, disabled }: { editor: Editor; disabled: boolean }) {
  const value = useEditorState({ editor, selector: ({ editor }) => columnAlign(editor) })
  return (
    <Dropdown
      title={value ? 'Align column' : 'Align column (in tables)'}
      options={ALIGN_OPTIONS}
      value={value ?? 'left'}
      disabled={disabled || !value}
      onPick={(v) => setColumnAlign(editor, v as Align)}
    />
  )
}

export function Toolbar({ editor }: { editor: Editor }) {
  const t = useT()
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
  const button = (tool: Tool) => {
    const on = active[flat.indexOf(tool)]
    const enabled = usable[flat.indexOf(tool)]
    const Icon = tool.icon
    return (
      <button
        key={tool.label}
        type="button"
        title={t(tool.label)}
        aria-label={t(tool.label)}
        aria-pressed={on}
        disabled={raw || !enabled}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => tool.run(editor)}
        className={`flex shrink-0 items-center gap-1 rounded-md p-1.5 text-sm disabled:opacity-30 disabled:hover:bg-transparent ${on && !raw ? 'bg-neutral-200 text-neutral-900 dark:bg-neutral-700 dark:text-white' : 'text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800'}`}
      >
        <Icon size={16} strokeWidth={tool.strokeWidth} />
        {tool.text && <span className="pr-0.5 leading-none">{t(tool.text)}</span>}
      </button>
    )
  }
  const group = 'flex shrink-0 items-center gap-0.5 border-r border-neutral-200 pr-1 dark:border-neutral-800'
  return (
    <div className="note-toolbar flex h-(--toolbar-h) shrink-0 items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden border-b border-neutral-200 bg-white px-3 dark:border-neutral-800 dark:bg-neutral-950">
      <div className={group}>{tools[0].map(button)}</div>
      <div className={group}>
        <HeadingSelect editor={editor} disabled={raw} />
        {tools[3].map(button)}
      </div>
      <div className={group}>{tools[1].map(button)}</div>
      <div className={group}>
        <ListSelect editor={editor} disabled={raw} />
        {tools[2].map(button)}
        <AlignSelect editor={editor} disabled={raw} />
      </div>
      {tools.slice(4).map((g, i) => (
        <div key={i} className={`${group} last:border-r-0`}>
          {g.map(button)}
        </div>
      ))}
      <button
        type="button"
        title={raw ? t('Back to the formatted editor') : t('Edit the markdown text')}
        aria-pressed={raw}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setRawMode(!raw)}
        className={`ml-auto flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-xs ${raw ? 'bg-neutral-200 text-neutral-900 dark:bg-neutral-700 dark:text-white' : 'text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800'}`}
      >
        <FileCode size={16} />
        {t('Plaintext mode')}
      </button>
    </div>
  )
}
