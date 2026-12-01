import { useRef, type KeyboardEvent, type PointerEvent } from 'react'
import {
  SIDEBAR_DEFAULT_WIDTH,
  SIDEBAR_MAX_WIDTH,
  SIDEBAR_MIN_WIDTH,
  useSettings,
} from '../settings'

const KEY_STEP = 16

/**
 * Drag handle on the sidebar's right edge (desktop only). Drag to resize,
 * double-click to reset, or focus it and use the arrow keys.
 */
export function SidebarResizeHandle() {
  const width = useSettings((s) => s.sidebarWidth)
  const setWidth = useSettings((s) => s.setSidebarWidth)
  const drag = useRef<{ startX: number; startWidth: number } | null>(null)

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { startX: e.clientX, startWidth: width }
    // Keep the resize cursor and stop text selection while dragging.
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
  }

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return
    setWidth(drag.current.startWidth + e.clientX - drag.current.startX)
  }

  const endDrag = () => {
    if (!drag.current) return
    drag.current = null
    document.body.style.cursor = ''
    document.body.style.userSelect = ''
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    // Read the live value: repeated keys can arrive before a re-render.
    const width = useSettings.getState().sidebarWidth
    if (e.key === 'ArrowLeft') setWidth(width - KEY_STEP)
    else if (e.key === 'ArrowRight') setWidth(width + KEY_STEP)
    else if (e.key === 'Home') setWidth(SIDEBAR_MIN_WIDTH)
    else if (e.key === 'End') setWidth(SIDEBAR_MAX_WIDTH)
    else return
    e.preventDefault()
  }

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize sidebar"
      aria-valuenow={width}
      aria-valuemin={SIDEBAR_MIN_WIDTH}
      aria-valuemax={SIDEBAR_MAX_WIDTH}
      tabIndex={0}
      title="Drag to resize · double-click to reset"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onLostPointerCapture={endDrag}
      onDoubleClick={() => setWidth(SIDEBAR_DEFAULT_WIDTH)}
      onKeyDown={onKeyDown}
      className="group absolute inset-y-0 -right-1.5 z-30 hidden w-3 cursor-col-resize touch-none outline-none md:block"
    >
      <div className="mx-auto h-full w-0.5 bg-transparent transition-colors group-hover:bg-sky-500/60 group-focus-visible:bg-sky-500 group-active:bg-sky-500" />
    </div>
  )
}
