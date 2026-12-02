import type { Editor } from '@tiptap/core'
import { useEffect, useState, type RefObject } from 'react'
import { changeTrackerKey, type ChangeKind } from './changeGutter'

type Bar = { kind: ChangeKind; top: number; height: number }

const COLORS: Record<ChangeKind, string> = {
  added: 'bg-emerald-500',
  modified: 'bg-sky-500',
  deleted: 'bg-red-500',
}

/**
 * Colored bars left of lines changed since editing started (green added,
 * blue modified, red where lines were removed). Positioned over `container`,
 * which must be `position: relative` and hold the editor.
 */
export function ChangeGutter({
  editor,
  container,
  offset = 47,
}: {
  editor: Editor
  container: RefObject<HTMLElement | null>
  /** How far left of the text the bars sit, in px; clear of anything else there, like drag handles. */
  offset?: number
}) {
  const [bars, setBars] = useState<Bar[]>([])
  const [left, setLeft] = useState(0)

  // Re-measure after every transaction and whenever the text reflows (the
  // observer also fires once right away).
  useEffect(() => {
    const measure = () => {
      const box = container.current
      if (!box) return
      const changes = changeTrackerKey.getState(editor.state)?.changes ?? []
      const origin = box.getBoundingClientRect()
      const domRect = editor.view.dom.getBoundingClientRect()
      const next: Bar[] = []
      for (const c of changes) {
        const el = c.pos >= editor.state.doc.content.size ? null : editor.view.nodeDOM(c.pos)
        if (c.kind === 'deleted') {
          const top = el instanceof HTMLElement ? el.getBoundingClientRect().top : domRect.bottom
          next.push({ kind: c.kind, top: top - origin.top - 3, height: 6 })
        } else if (el instanceof HTMLElement) {
          const r = el.getBoundingClientRect()
          next.push({ kind: c.kind, top: r.top - origin.top, height: Math.max(r.height, 4) })
        }
      }
      setLeft(domRect.left - origin.left - offset)
      setBars(next)
    }
    editor.on('transaction', measure)
    const ro = new ResizeObserver(measure)
    ro.observe(editor.view.dom)
    return () => {
      editor.off('transaction', measure)
      ro.disconnect()
    }
  }, [editor, container, offset])

  return (
    <div aria-hidden className="pointer-events-none absolute inset-y-0" style={{ left }}>
      {bars.map((b, i) => (
        <div
          key={i}
          className={`absolute rounded-full ${COLORS[b.kind]} ${b.kind === 'deleted' ? 'w-[7px] -translate-x-[2px]' : 'w-[3px]'}`}
          style={{ top: b.top, height: b.height }}
        />
      ))}
    </div>
  )
}
