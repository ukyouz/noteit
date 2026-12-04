import type { Editor } from '@tiptap/core'
import DragHandle from '@tiptap/extension-drag-handle-react'
import { TextSelection } from '@tiptap/pm/state'
import { useEditorState } from '@tiptap/react'
import { BubbleMenu } from '@tiptap/react/menus'
import { GripVertical } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { inlineTools, listTools } from './editorTools'
import { closed, useSlash } from './slashCommands'
import { useT } from '../i18n'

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
      className="fixed z-50 max-h-72 w-64 overflow-y-auto rounded-lg border border-neutral-200 bg-white p-1 shadow-lg dark:border-neutral-700 dark:bg-neutral-900"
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
      className="flex items-center gap-1 rounded-lg border border-neutral-200 bg-white p-1 shadow-lg dark:border-neutral-700 dark:bg-neutral-900"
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
  const t = useT()
  const pos = useRef(-1)
  // Glide between blocks only while already showing: appearing after being
  // hidden, the handle goes straight to its block instead of sliding there.
  const [glide, setGlide] = useState(false)

  return (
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
        if (dom instanceof HTMLElement) setShift(Math.round(firstLineMiddle(dom) - HANDLE_HEIGHT / 2))
      }}
    >
      {/* The grip sits 12px left of the text, but the space between is part of
          the handle, so moving the mouse left from the text onto it never
          crosses a gap that hides it. */}
      <div className="flex items-start pr-3" style={{ transform: `translateY(${shift}px)` }}>
        <div title={t('Drag to move')} className={`${handleButton} cursor-grab active:cursor-grabbing`}>
          <GripVertical size={16} />
        </div>
      </div>
    </DragHandle>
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
