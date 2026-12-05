import type { Editor } from '@tiptap/core'
import { useEffect, useState, type RefObject } from 'react'
import { changeTrackerKey, type ChangeKind } from '../../editorExtensions/changeGutter'

type Bar = { kind: ChangeKind; top: number; height: number }

const COLORS: Record<ChangeKind, string> = {
  added: 'bg-emerald-500',
  modified: 'bg-sky-500',
  deleted: 'bg-red-500',
}

/**
 * Colored bars left of lines changed since editing started (green added,
 * blue modified, red where lines were removed), along the left edge of
 * `container`, which must be `position: relative` and hold the editor.
 */
export function ChangeGutter({
  editor,
  container,
}: {
  editor: Editor
  container: RefObject<HTMLElement | null>
}) {
  const [bars, setBars] = useState<Bar[]>([])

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
      setBars(next)
    }
    editor.on('transaction', measure)
    const ro = new ResizeObserver(measure)
    ro.observe(editor.view.dom)
    return () => {
      editor.off('transaction', measure)
      ro.disconnect()
    }
  }, [editor, container])

  return (
    <div aria-hidden className="pointer-events-none absolute inset-y-0 left-0">
      {bars.map((b, i) => (
        <div
          key={i}
          className={`absolute ${COLORS[b.kind]} ${b.kind === 'deleted' ? 'w-[7px]' : 'w-[3px]'}`}
          style={{ top: b.top, height: b.height }}
        />
      ))}
    </div>
  )
}
