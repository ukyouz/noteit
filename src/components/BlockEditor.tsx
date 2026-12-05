import type { Editor } from '@tiptap/core'
import DragHandle from '@tiptap/extension-drag-handle-react'
import { TextSelection } from '@tiptap/pm/state'
import { useEditorState } from '@tiptap/react'
import { BubbleMenu } from '@tiptap/react/menus'
import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  Copy,
  GripVertical,
  Heading1,
  Heading2,
  Heading3,
  List,
  ListChecks,
  ListOrdered,
  Pilcrow,
  Quote,
  SquareCode,
  Trash2,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { inlineTools, listTools, toggleList } from './editorTools'
import { closed, useSlash } from './slashCommands'
import { useT } from '../i18n'
import { FoldTriangle } from './foldIcon'

/* Notion-like editing: "/" commands, a menu over selected text, and drag
   handles to move blocks. Used when the editor style setting is "blocks". */

function SlashMenu() {
  const { items, index, rect, pick } = useSlash()
  const t = useT()
  const list = useRef<HTMLDivElement>(null)

  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [index])

  if (!rect || !pick) return null
  // Open below the "/", or above it when there's no room below.
  const below = rect.bottom + 300 < window.innerHeight
  const style = below
    ? { left: rect.left, top: rect.bottom + 6 }
    : { left: rect.left, bottom: window.innerHeight - rect.top + 6 }

  return (
    <div
      ref={list}
      role="listbox"
      aria-label={t('Insert block')}
      style={style}
      onMouseDown={(e) => e.preventDefault()}
      className="fixed z-50 max-h-72 w-64 overflow-y-auto rounded-popup border border-neutral-200 bg-white p-1 shadow-lg dark:border-neutral-700 dark:bg-neutral-900"
    >
      {items.length === 0 && <p className="px-2 py-1.5 text-sm text-neutral-500">{t('No matches')}</p>}
      {items.map((c, i) => {
        const Icon = c.icon
        return (
          <button
            key={c.title}
            type="button"
            role="option"
            aria-selected={i === index}
            onMouseEnter={() => useSlash.setState({ index: i })}
            onClick={() => pick(c)}
            className={`flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left ${i === index ? 'bg-neutral-100 dark:bg-neutral-800' : ''}`}
          >
            <span className="flex size-8 shrink-0 items-center justify-center rounded border border-neutral-200 bg-white text-neutral-600 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-300">
              <Icon size={16} />
            </span>
            <span className="min-w-0">
              <span className="block text-sm">{t(c.title)}</span>
              <span className="block truncate text-xs text-neutral-500">{t(c.hint)}</span>
            </span>
          </button>
        )
      })}
    </div>
  )
}

function SelectionMenu({ editor }: { editor: Editor }) {
  const tools = [inlineTools, listTools]
  const t = useT()
  const state = useEditorState({
    editor,
    selector: ({ editor }) => tools.flat().map((t) => [t.isActive(editor), t.can?.(editor) ?? true] as const),
  })
  const flat = tools.flat()
  return (
    <BubbleMenu
      editor={editor}
      pluginKey="selectionMenu"
      // Only for selected text: a whole block stays selected after it's
      // dragged, and the menu shouldn't float over it then.
      shouldShow={({ editor, state }) =>
        editor.isEditable &&
        state.selection instanceof TextSelection &&
        !state.selection.empty &&
        !editor.isActive('codeBlock')
      }
      className="flex items-center gap-1 rounded-popup border border-neutral-200 bg-white p-1 shadow-lg dark:border-neutral-700 dark:bg-neutral-900"
    >
      {tools.map((group, g) => (
        <div key={g} className="flex items-center gap-0.5 border-r border-neutral-200 pr-1 last:border-r-0 last:pr-0 dark:border-neutral-700">
          {group.map((tool) => {
            const Icon = tool.icon
            const [on, enabled] = state[flat.indexOf(tool)]
            return (
              <button
                key={tool.label}
                type="button"
                title={t(tool.label)}
                aria-label={t(tool.label)}
                aria-pressed={on}
                disabled={!enabled}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => tool.run(editor)}
                className={`rounded-md p-1.5 disabled:opacity-30 disabled:hover:bg-transparent ${on ? 'bg-neutral-200 text-neutral-900 dark:bg-neutral-700 dark:text-white' : 'text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800'}`}
              >
                <Icon size={16} strokeWidth={tool.strokeWidth} />
              </button>
            )
          })}
        </div>
      ))}
    </BubbleMenu>
  )
}

const HANDLE_HEIGHT = 24

/**
 * How far down from the top of a block its first line's middle is, so the
 * handle lines up with the text: headings and paragraphs have different line
 * heights, and lists and quotes start with padding.
 */
function firstLineMiddle(block: HTMLElement): number {
  const top = block.getBoundingClientRect().top
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT)
  for (let text = walker.nextNode(); text; text = walker.nextNode()) {
    if (!text.textContent?.trim()) continue
    const range = document.createRange()
    range.selectNodeContents(text)
    // Skips text that isn't laid out, like a code block's language menu options.
    const line = range.getClientRects()[0]
    if (line) return line.top + line.height / 2 - top
  }
  // No text (an empty line, an image, a divider): the middle of the first line box.
  const style = getComputedStyle(block)
  const lineHeight = parseFloat(style.lineHeight) || HANDLE_HEIGHT
  return parseFloat(style.paddingTop) + Math.min(lineHeight, block.offsetHeight) / 2
}

const handleButton =
  'flex h-6 w-5 items-center justify-center rounded text-neutral-400 transition-colors hover:bg-neutral-200 hover:text-neutral-700 dark:text-neutral-500 dark:hover:bg-neutral-700 dark:hover:text-neutral-200'

/** The drag grip beside the block under the mouse, on its first line. */
function BlockHandle({ editor }: { editor: Editor }) {
  const [shift, setShift] = useState(0)
  const [height, setHeight] = useState(HANDLE_HEIGHT)
  const t = useT()
  const pos = useRef(-1)
  // Glide between blocks only while already showing: appearing after being
  // hidden, the handle goes straight to its block instead of sliding there.
  const [glide, setGlide] = useState(false)
  const [menu, setMenu] = useState<{ pos: number; x: number; y: number } | null>(null)
  // The handle stays on its block while the menu is open, though the mouse leaves the text.
  const openMenu = (x: number, y: number) => {
    if (pos.current < 0) return
    editor.commands.setMeta('lockDragHandle', true)
    setMenu({ pos: pos.current, x, y })
  }
  const closeMenu = () => {
    editor.commands.setMeta('lockDragHandle', false)
    setMenu(null)
  }

  return (
    <>
    <DragHandle
      editor={editor}
      className={glide ? 'drag-handle drag-handle-glide' : 'drag-handle'}
      onNodeChange={({ pos: at }) => {
        const appearing = pos.current < 0 && at >= 0
        pos.current = at
        if (at < 0) setGlide(false)
        // After it has been placed (positioning is async, and done by the next frame).
        else if (appearing) requestAnimationFrame(() => requestAnimationFrame(() => setGlide(pos.current >= 0)))
        const dom = at >= 0 ? editor.view.nodeDOM(at) : null
        if (dom instanceof HTMLElement) {
          setShift(Math.round(firstLineMiddle(dom) - HANDLE_HEIGHT / 2))
          setHeight(Math.max(dom.offsetHeight, HANDLE_HEIGHT))
        }
      }}
    >
      {/* The handle fills the note's left padding beside the whole block (40px on
          small screens, 56px from md), so a drag anywhere in that gutter moves the
          block, and moving the mouse left from the text never leaves it. The grip
          sits centred in it, on the block's first line. */}
      <div
        className="flex cursor-grab items-start px-2.5 active:cursor-grabbing md:px-[18px]"
        style={{ height }}
        // A click (a press without a drag) opens the block's menu below the grip; a
        // right-click opens it at the mouse.
        onClick={(e) => {
          const grip = e.currentTarget.firstElementChild!.getBoundingClientRect()
          openMenu(grip.left, grip.bottom + 4)
        }}
        onContextMenu={(e) => {
          e.preventDefault()
          openMenu(e.clientX, e.clientY)
        }}
      >
        <div title={t('Drag to move, click for options')} className={handleButton} style={{ transform: `translateY(${shift}px)` }}>
          <GripVertical size={16} />
        </div>
      </div>
    </DragHandle>
    {/* Outside the handle: a portal's clicks still bubble to its React parents. */}
    {menu && <BlockMenu editor={editor} {...menu} onClose={closeMenu} />}
    </>
  )
}

type BlockAction = { label: string; icon: LucideIcon; run: () => void; danger?: boolean }

/** What a block can be turned into: the text kinds from the "/" menu. */
const turnInto: { label: string; icon: LucideIcon; run: (e: Editor) => void }[] = [
  { label: 'Text', icon: Pilcrow, run: (e) => e.chain().clearNodes().run() },
  { label: 'Heading 1', icon: Heading1, run: (e) => e.chain().clearNodes().setHeading({ level: 1 }).run() },
  { label: 'Heading 2', icon: Heading2, run: (e) => e.chain().clearNodes().setHeading({ level: 2 }).run() },
  { label: 'Heading 3', icon: Heading3, run: (e) => e.chain().clearNodes().setHeading({ level: 3 }).run() },
  { label: 'Bullet list', icon: List, run: (e) => { e.chain().clearNodes().run(); toggleList(e, 'bulletList') } },
  { label: 'Numbered list', icon: ListOrdered, run: (e) => { e.chain().clearNodes().run(); toggleList(e, 'orderedList') } },
  { label: 'To-do list', icon: ListChecks, run: (e) => { e.chain().clearNodes().run(); toggleList(e, 'taskList') } },
  { label: 'Quote', icon: Quote, run: (e) => e.chain().clearNodes().setBlockquote().run() },
  { label: 'Collapsible', icon: FoldTriangle, run: (e) => e.chain().clearNodes().setDetails().run() },
  { label: 'Code block', icon: SquareCode, run: (e) => e.chain().clearNodes().setCodeBlock().run() },
]
/** Blocks made only of text, which can change kind; not images, tables or dividers. */
const TURNABLE = new Set(['paragraph', 'heading', 'bulletList', 'orderedList', 'taskList', 'blockquote', 'codeBlock'])

/** The drag handle's menu: change, copy, move or delete the block at pos. */
function BlockMenu({ editor, pos, x, y, onClose }: { editor: Editor; pos: number; x: number; y: number; onClose: () => void }) {
  const t = useT()
  /** Holds the menu and its "Turn into" submenu, for telling clicks outside them. */
  const ref = useRef<HTMLDivElement>(null)
  const main = useRef<HTMLDivElement>(null)
  const subMenu = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null)
  /** Where the open "Turn into" submenu sits, beside its item. */
  const [sub, setSub] = useState<{ left: number; top: number; focus: boolean } | null>(null)

  // Kept inside the window: flipped above the point when there's no room below.
  useLayoutEffect(() => {
    const box = main.current!.getBoundingClientRect()
    const top = y + box.height > window.innerHeight - 8 ? Math.max(8, y - box.height - 8) : y
    setPlace({ left: Math.max(8, Math.min(x, window.innerWidth - box.width - 8)), top })
  }, [x, y])
  // Once shown (a hidden menu can't take focus), for the arrow keys.
  useEffect(() => {
    if (place) main.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()
  }, [place])

  // The submenu opens right of its item, or left of the menu when there's no room,
  // and moves up to fit in the window.
  const openSub = (focus: boolean) => {
    const item = trigger.current!.getBoundingClientRect()
    const menu = main.current!.getBoundingClientRect()
    const width = 176 // w-44
    const left = menu.right + width + 8 > window.innerWidth ? Math.max(8, menu.left - width + 4) : menu.right - 4
    setSub({ left, top: item.top - 5, focus })
  }
  useLayoutEffect(() => {
    if (!sub || !subMenu.current) return
    const box = subMenu.current.getBoundingClientRect()
    const top = Math.max(8, Math.min(sub.top, window.innerHeight - box.height - 8))
    if (top !== sub.top) setSub({ ...sub, top })
    else if (sub.focus) subMenu.current.querySelector<HTMLElement>('[role="menuitem"]')?.focus()
  }, [sub])

  useEffect(() => {
    const onPointer = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose()
    }
    const onKey = (e: KeyboardEvent) => {
      const inSub = !!subMenu.current?.contains(document.activeElement)
      // Esc or Left in the submenu goes back to its item; Right on the item opens it.
      if (inSub && (e.key === 'Escape' || e.key === 'ArrowLeft')) {
        e.preventDefault()
        e.stopPropagation()
        setSub(null)
        trigger.current?.focus()
      } else if (e.key === 'ArrowRight' && document.activeElement === trigger.current) {
        e.preventDefault()
        openSub(true)
      } else if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        onClose()
        editor.commands.focus()
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        const menu = inSub ? subMenu.current! : main.current!
        const items = [...menu.querySelectorAll<HTMLElement>('[role="menuitem"]')]
        const at = items.indexOf(document.activeElement as HTMLElement)
        items[(at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus()
      }
    }
    window.addEventListener('pointerdown', onPointer, true)
    window.addEventListener('keydown', onKey, true)
    document.addEventListener('scroll', onClose, true)
    window.addEventListener('resize', onClose)
    return () => {
      window.removeEventListener('pointerdown', onPointer, true)
      window.removeEventListener('keydown', onKey, true)
      document.removeEventListener('scroll', onClose, true)
      window.removeEventListener('resize', onClose)
    }
  }, [editor, onClose])

  const node = editor.state.doc.nodeAt(pos)
  if (!node) return null
  const end = pos + node.nodeSize
  const index = editor.state.doc.resolve(pos).index()
  const count = editor.state.doc.childCount

  // Swaps the block with the one before or after it.
  const move = (by: -1 | 1) => {
    const other = editor.state.doc.child(index + by)
    const to = by < 0 ? pos - other.nodeSize : pos + other.nodeSize
    const tr = editor.state.tr.delete(pos, end).insert(to, node)
    tr.setSelection(TextSelection.near(tr.doc.resolve(to + 1)))
    editor.view.dispatch(tr.scrollIntoView())
    editor.view.focus()
  }

  const actions: (BlockAction | 'separator')[] = [
    {
      label: 'Duplicate',
      icon: Copy,
      run: () => editor.chain().focus().insertContentAt(end, node.toJSON()).run(),
    },
    ...(index > 0 ? [{ label: 'Move up', icon: ArrowUp, run: () => move(-1) }] : []),
    ...(index < count - 1 ? [{ label: 'Move down', icon: ArrowDown, run: () => move(1) }] : []),
    'separator',
    { label: 'Delete', icon: Trash2, danger: true, run: () => editor.chain().focus().deleteRange({ from: pos, to: end }).run() },
  ]
  // The whole block selected, so changing its kind changes every line in it.
  const select = () => editor.chain().focus().setTextSelection({ from: pos + 1, to: end - 1 }).run()

  const itemClass = 'flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-sm outline-none hover:bg-neutral-100 focus:bg-neutral-100 dark:hover:bg-neutral-800 dark:focus:bg-neutral-800'
  const item = (label: string, Icon: LucideIcon, run: () => void, danger = false, inSub = false) => (
    <button
      key={label}
      type="button"
      role="menuitem"
      // Moving onto another item of the menu closes the submenu.
      onMouseEnter={inSub ? undefined : () => setSub(null)}
      onClick={() => {
        onClose()
        run()
      }}
      className={`${itemClass} ${danger ? 'text-red-600 dark:text-red-400' : 'text-neutral-700 dark:text-neutral-300'}`}
    >
      <Icon size={14} className="shrink-0" />
      {t(label)}
    </button>
  )

  const box = 'fixed z-50 max-h-[calc(100dvh-1rem)] overflow-y-auto rounded-popup border border-neutral-200 bg-white py-1 shadow-lg dark:border-neutral-700 dark:bg-neutral-900'
  // In <body>, as the handle is moved with transforms.
  return createPortal(
    <div ref={ref} onContextMenu={(e) => e.preventDefault()}>
      <div ref={main} role="menu" aria-label={t('Block options')} style={place ?? { left: x, top: y, visibility: 'hidden' }} className={`${box} min-w-44`}>
        {TURNABLE.has(node.type.name) && (
          <>
            <button
              ref={trigger}
              type="button"
              role="menuitem"
              aria-haspopup="menu"
              aria-expanded={!!sub}
              onMouseEnter={() => openSub(false)}
              onClick={() => (sub ? setSub(null) : openSub(true))}
              className={`${itemClass} text-neutral-700 dark:text-neutral-300 ${sub ? 'bg-neutral-100 dark:bg-neutral-800' : ''}`}
            >
              <Pilcrow size={14} className="shrink-0" />
              <span className="flex-1">{t('Turn into')}</span>
              <ChevronRight size={14} className="shrink-0 text-neutral-400" />
            </button>
            <div role="separator" className="my-1 border-t border-neutral-200 dark:border-neutral-700" />
          </>
        )}
        {actions.map((a, i) =>
          a === 'separator' ? (
            <div key={i} role="separator" className="my-1 border-t border-neutral-200 dark:border-neutral-700" />
          ) : (
            item(a.label, a.icon, a.run, a.danger)
          ),
        )}
      </div>
      {sub && (
        <div ref={subMenu} role="menu" aria-label={t('Turn into')} style={{ left: sub.left, top: sub.top }} className={`${box} w-44`}>
          {turnInto.map((k) =>
            item(
              k.label,
              k.icon,
              () => {
                select()
                k.run(editor)
              },
              false,
              true,
            ),
          )}
        </div>
      )}
    </div>,
    document.body,
  )
}

/** Menus for block style; render only while editing. */
export function BlockEditorUI({ editor }: { editor: Editor }) {
  // Close a "/" menu left open when leaving edit mode or switching styles.
  useLayoutEffect(() => () => useSlash.setState(closed), [])
  return (
    <>
      <SelectionMenu editor={editor} />
      <SlashMenu />
      <BlockHandle editor={editor} />
    </>
  )
}
