import { useEditorState, type Editor } from '@tiptap/react'
import {
  ChevronDown,
  List,
  ListChecks,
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
  ListCollapse,
} from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useApp } from '../../state'
import { useT } from '../../i18n'
import { useSettings } from '../../settings'
import { useSplitFocus } from '../noteMenu'
import * as md from '../../editorExtensions/markdownText'
import { canRun, columnAlign, inlineTools, insertTable, listTools, setColumnAlign, toggleList, type Align, type Tool } from '../../editorExtensions/editorTools'

const SUB_SUP = ['Subscript', 'Superscript']

const tools: Tool[][] = [
  [
    { label: 'Undo', icon: Undo2, isActive: () => false, can: (e) => canRun(() => e.can().undo()), run: (e) => e.chain().focus().undo().run() },
    { label: 'Redo', icon: Redo2, isActive: () => false, can: (e) => canRun(() => e.can().redo()), run: (e) => e.chain().focus().redo().run() },
  ],
  // Sub/superscript sit just before the link button.
  [
    ...inlineTools.filter((t) => !SUB_SUP.includes(t.label) && t.label !== 'Link'),
    ...inlineTools.filter((t) => SUB_SUP.includes(t.label)),
    ...inlineTools.filter((t) => t.label === 'Link'),
  ],
  // Indent and outdent; the list types are in a dropdown.
  listTools.slice(2),
  [
    { label: 'Quote', icon: Quote, isActive: (e) => e.isActive('blockquote'), run: (e) => e.chain().focus().toggleBlockquote().run() },
    { label: 'Code block', icon: SquareCode, isActive: (e) => e.isActive('codeBlock'), run: (e) => e.chain().focus().toggleCodeBlock().run() },
    { label: 'Collapsible section', icon: ListCollapse, isActive: (e) => e.isActive('details'), run: (e) => (e.isActive('details') ? e.chain().focus().unsetDetails().run() : e.chain().focus().setDetails().run()) },
    { label: 'Table', icon: Table, isActive: (e) => e.isActive('table'), run: insertTable },
  ],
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
  const menu = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState({ left: 0, top: 0, maxHeight: 0 })

  // Placed before it's painted, so it never shows in the corner first.
  useLayoutEffect(() => {
    if (!open) return
    // Under the button wherever the toolbar goes: it follows the visible area,
    // and slides away while that scrolls, with the keyboard open (App.tsx).
    let frame = 0
    const follow = () => {
      const r = button.current?.getBoundingClientRect()
      if (r) {
        // Within what's visible: above the keyboard, and short of the right edge.
        const vv = window.visualViewport
        const right = vv ? vv.offsetLeft + vv.width : window.innerWidth
        const bottom = vv ? vv.offsetTop + vv.height : window.innerHeight
        const next = {
          left: Math.round(Math.max(4, Math.min(r.left, right - (menu.current?.offsetWidth ?? 0) - 4))),
          top: Math.round(r.bottom + 4),
          maxHeight: Math.round(Math.max(96, bottom - r.bottom - 12)),
        }
        setAt((at) => (at.left === next.left && at.top === next.top && at.maxHeight === next.maxHeight ? at : next))
      }
      frame = requestAnimationFrame(follow)
    }
    follow()
    const close = (e: MouseEvent) => {
      const target = e.target as Node
      if (!button.current?.contains(target) && !menu.current?.contains(target)) setOpen(false)
    }
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', esc)
    return () => {
      cancelAnimationFrame(frame)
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
        onClick={() => setOpen(!open)}
        className="flex items-center gap-0.5 rounded-md py-1.5 pr-1 pl-1.5 text-neutral-500 hover:bg-neutral-100 disabled:opacity-30 disabled:hover:bg-transparent dark:hover:bg-neutral-800"
      >
        <span className="flex h-4 min-w-4 items-center justify-center">{current?.badge ?? '—'}</span>
        <ChevronDown size={12} />
      </button>
      {/* In the page's body: the toolbar scrolls sideways, which would clip a menu
          inside it, and its slide would carry a fixed menu along off its place. */}
      {open && createPortal(
        <div
          ref={menu}
          role="menu"
          style={at}
          className="fixed z-50 min-w-40 overflow-y-auto overscroll-contain rounded-popup border border-neutral-200 bg-white py-1 shadow-lg dark:border-neutral-700 dark:bg-neutral-900"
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
        </div>,
        document.body,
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
function HeadingSelect({ editor, disabled, text }: { editor: Editor; disabled: boolean; text: HTMLTextAreaElement | null }) {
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
      value={text ? md.headingLevel(text) : value}
      disabled={disabled || (!text && !usable)}
      onPick={(v) => {
        if (text) return md.setHeading(text, v === 'p' ? 'p' : Number(v))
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
function ListSelect({ editor, disabled, text }: { editor: Editor; disabled: boolean; text: HTMLTextAreaElement | null }) {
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
      value={text ? md.listKind(text) : value}
      disabled={disabled}
      onPick={(v) => {
        if (text) return md.setList(text, v as md.ListKind)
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

/** What each button does to the markdown text box (plaintext, or side by side with the text focused). */
const TEXT_RUN: Record<string, (ta: HTMLTextAreaElement, editor: Editor) => void> = {
  Undo: (ta) => (ta.focus(), document.execCommand('undo')),
  Redo: (ta) => (ta.focus(), document.execCommand('redo')),
  Bold: (ta) => md.wrap(ta, '**', '**', 'bold'),
  Italic: (ta) => md.wrap(ta, '*', '*', 'italic'),
  Underline: (ta) => md.wrap(ta, '<u>', '</u>', 'text'),
  Strikethrough: (ta) => md.wrap(ta, '~~', '~~', 'text'),
  Highlight: (ta) => md.wrap(ta, '==', '==', 'text'),
  Subscript: (ta) => md.wrap(ta, '<sub>', '</sub>', 'text'),
  Superscript: (ta) => md.wrap(ta, '<sup>', '</sup>', 'text'),
  'Inline code': (ta) => md.wrap(ta, '`', '`', 'code'),
  Link: (ta) => md.link(ta),
  'Outdent (Shift+Tab)': (ta) => md.indent(ta, true),
  'Indent (Tab)': (ta) => md.indent(ta, false),
  Quote: (ta) => md.toggleQuote(ta),
  'Code block': (ta) => md.codeBlock(ta),
  'Collapsible section': (ta) => md.details(ta),
  Table: (ta) => md.table(ta),
}

export function Toolbar({ editor, className = '' }: { editor: Editor; className?: string }) {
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
  const split = useSettings((s) => s.sideBySide)
  const previewFocused = useSplitFocus((s) => s.preview)
  // The buttons apply to the markdown text: in plaintext, or side by side with the text focused.
  const text = split ? !previewFocused : raw
  // Re-render as the text's cursor moves, so the dropdowns show its line.
  const [, setTick] = useState(0)
  useEffect(() => {
    if (!text) return
    const tick = () => setTick((n) => n + 1)
    document.addEventListener('selectionchange', tick)
    return () => document.removeEventListener('selectionchange', tick)
  }, [text])
  const ta = text ? md.markdownBox() : null
  const runText = (fn: (ta: HTMLTextAreaElement) => void) => {
    const box = md.markdownBox()
    if (box) fn(box)
  }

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
        aria-pressed={on && !text}
        disabled={text ? !TEXT_RUN[tool.label] : !enabled}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => (text ? runText((box) => TEXT_RUN[tool.label]?.(box, editor)) : tool.run(editor))}
        className={`flex shrink-0 items-center gap-1 rounded-md p-1.5 text-sm disabled:opacity-30 disabled:hover:bg-transparent ${on && !text ? 'bg-neutral-200 text-neutral-900 dark:bg-neutral-700 dark:text-white' : 'text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800'}`}
      >
        <Icon size={16} strokeWidth={tool.strokeWidth} />
        {tool.text && <span className="pr-0.5 leading-none">{t(tool.text)}</span>}
      </button>
    )
  }
  const group = 'flex shrink-0 items-center gap-0.5 border-r border-neutral-200 pr-1 dark:border-neutral-800'
  return (
    <div className={`note-toolbar ${className} flex h-(--toolbar-h) shrink-0 items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden border-b border-neutral-200 bg-white px-3 dark:border-neutral-800 dark:bg-neutral-950`}>
      <div className={group}>{tools[0].map(button)}</div>
      <div className={group}>{tools[1].map(button)}</div>
      <div className={group}>
        <HeadingSelect editor={editor} disabled={false} text={ta} />
        {tools[3].map(button)}
      </div>
      <div className={group}>
        <ListSelect editor={editor} disabled={false} text={ta} />
        {tools[2].map(button)}
        <AlignSelect editor={editor} disabled={text} />
      </div>
      {tools.slice(4).map((g, i) => (
        <div key={i} className={`${group} last:border-r-0`}>
          {g.map(button)}
        </div>
      ))}
    </div>
  )
}
