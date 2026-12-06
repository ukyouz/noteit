import type { Editor } from '@tiptap/react'
import { useEditorState } from '@tiptap/react'
import { useEffect, useMemo, useState, type RefObject } from 'react'
import { useT } from '../i18n'
import { useSettings } from '../settings'

type Heading = { level: number; text: string; pos: number }

const domOf = (editor: Editor, pos: number) => {
  const dom = editor.view.nodeDOM(pos)
  return dom instanceof HTMLElement ? dom : null
}

/** The note's headings, as links that scroll to them. */
/** `onPick` runs after a heading is picked (a floating list closes then). */
export function Toc({ editor, text, onPick }: { editor: Editor; text?: RefObject<HTMLTextAreaElement | null>; onPick?: () => void }) {
  const t = useT()
  const allHeadings = useEditorState({
    editor,
    selector: ({ editor }) => {
      const list: Heading[] = []
      editor.state.doc.descendants((node, pos) => {
        if (node.type.name !== 'heading') return true
        const text = node.textContent.trim()
        if (text) list.push({ level: node.attrs.level as number, text, pos })
        return false
      })
      return list
    },
  })
  // Only headings down to the depth chosen in Settings (H3 by default).
  const tocDepth = useSettings((s) => s.tocDepth)
  const headings = useMemo(() => allHeadings.filter((h) => h.level <= tocDepth), [allHeadings, tocDepth])
  const [active, setActive] = useState(-1)

  // Mark the heading of the part of the note in view. The note scrolls in its own
  // pane, or with the whole page when the navbar is set to Top.
  const navPosition = useSettings((s) => s.navPosition)
  useEffect(() => {
    const scroller = scrollerOf(editor.view.dom)
    if (!scroller) return
    const update = () => {
      const top = scroller.getBoundingClientRect().top + 80
      let current = -1
      headings.forEach((h, i) => {
        const dom = domOf(editor, h.pos)
        if (dom && dom.getBoundingClientRect().top <= top) current = i
      })
      setActive(current)
    }
    update()
    scroller.addEventListener('scroll', update, { passive: true })
    return () => scroller.removeEventListener('scroll', update)
  }, [editor, headings, navPosition])

  const go = (h: Heading) => {
    // Markdown text mode: the formatted note is hidden, so move the text box's cursor to the heading.
    const box = text?.current
    if (box) {
      const at = headingOffset(box.value, allHeadings.indexOf(h))
      if (at >= 0) {
        box.focus()
        box.setSelectionRange(at, at)
      }
      onPick?.()
      return
    }
    domOf(editor, h.pos)?.scrollIntoView({ block: 'start', behavior: 'smooth' })
    onPick?.()
  }

  const minLevel = Math.min(...headings.map((h) => h.level))

  return (
    <nav aria-label={t('Contents')} className="text-sm">
      {headings.length === 0 ? (
        <p className="text-xs text-neutral-400">{t('No headings')}</p>
      ) : (
        <ul>
          {headings.map((h, i) => (
            <li key={h.pos}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()} // Keep the editor's cursor.
                onClick={() => go(h)}
                title={h.text}
                // The highlight reaches halfway into the panel's side padding; the text stays in line with the heading.
                style={{ paddingLeft: `${0.5 + (h.level - minLevel) * 0.75}rem` }}
                className={`-mx-2 flex w-[calc(100%+1rem)] gap-1.5 rounded py-1 pr-2 text-left ${h.level === 1 ? 'font-semibold ' : ''}${i === active && h.level > 1 ? 'text-teal-700 dark:text-teal-400' : 'text-neutral-900 dark:text-neutral-100'} hover:bg-neutral-100 dark:hover:bg-neutral-800`}
              >
                {/* A dash marks each nested entry, like a markdown list; the top level has none. */}
                {h.level > minLevel && <span aria-hidden className="shrink-0 text-neutral-400 dark:text-neutral-500">-</span>}
                <span className="truncate">{h.text}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </nav>
  )
}

/** The nearest ancestor that scrolls. */
function scrollerOf(el: Element): Element | null {
  for (let node = el.parentElement; node; node = node.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(node).overflowY)) return node
  }
  return null
}

/** Where the n-th heading line starts in markdown text (code fences skipped), or -1. */
function headingOffset(md: string, n: number): number {
  let fence = ''
  let count = 0
  let at = 0
  for (const line of md.split('\n')) {
    const f = /^ {0,3}(`{3,}|~{3,})/.exec(line)
    if (f) {
      if (!fence) fence = f[1][0]
      else if (f[1][0] === fence) fence = ''
    } else if (!fence && /^ {0,3}#{1,6}\s+\S/.test(line) && count++ === n) return at
    at += line.length + 1
  }
  return -1
}
