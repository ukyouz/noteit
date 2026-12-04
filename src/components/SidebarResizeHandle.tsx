import { useRef, type KeyboardEvent, type PointerEvent } from 'react'
import {
  PANEL_DEFAULT_WIDTH,
  PANEL_MAX_WIDTH,
  PANEL_MIN_WIDTH,
  SIDEBAR_DEFAULT_WIDTH,
  SIDEBAR_MAX_WIDTH,
  SIDEBAR_MIN_WIDTH,
  TAG_PANEL_DEFAULT_WIDTH,
  TOC_DEFAULT_WIDTH,
  TOC_MAX_WIDTH,
  TOC_MIN_WIDTH,
  useSettings,
} from '../settings'
import { useT } from '../i18n'

const KEY_STEP = 16

type Props = {
  label: string
  width: number
  /** The live width: repeated keys can arrive before a re-render. */
  read: () => number
  setWidth: (width: number) => void
  min: number
  max: number
  defaultWidth: number
  /** The edge it sits on: the right one grows rightwards, the left one leftwards. */
  edge: 'left' | 'right'
}

/**
 * Drag handle on a panel's edge (desktop only). Drag to resize, double-click
 * to reset, or focus it and use the arrow keys.
 */
function ResizeHandle({ label, width, read, setWidth, min, max, defaultWidth, edge }: Props) {
  const t = useT()
  const drag = useRef<{ startX: number; startWidth: number } | null>(null)
  const dir = edge === 'right' ? 1 : -1

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { startX: e.clientX, startWidth: width }
    // Keep the resize cursor and stop text selection while dragging.
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
    document.body.dataset.resizing = '' // Panels skip their width transition meanwhile.
  }

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return
    setWidth(drag.current.startWidth + dir * (e.clientX - drag.current.startX))
  }

  const endDrag = () => {
    if (!drag.current) return
    drag.current = null
    document.body.style.cursor = ''
    document.body.style.userSelect = ''
    delete document.body.dataset.resizing
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const width = read()
    if (e.key === 'ArrowLeft') setWidth(width - dir * KEY_STEP)
    else if (e.key === 'ArrowRight') setWidth(width + dir * KEY_STEP)
    else if (e.key === 'Home') setWidth(min)
    else if (e.key === 'End') setWidth(max)
    else return
    e.preventDefault()
  }

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={width}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      title={t('Drag to resize · double-click to reset')}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onLostPointerCapture={endDrag}
      onDoubleClick={() => setWidth(defaultWidth)}
      onKeyDown={onKeyDown}
      className={`group absolute inset-y-0 ${edge === 'right' ? '-right-1.5' : '-left-1.5'} z-30 hidden w-3 cursor-col-resize touch-none outline-none md:block`}
    >
      <div className="mx-auto h-full w-0.5 bg-transparent transition-colors group-hover:bg-sky-500/60 group-focus-visible:bg-sky-500 group-active:bg-sky-500" />
    </div>
  )
}

/** On the sidebar's right edge. */
export function SidebarResizeHandle() {
  const t = useT()
  const width = useSettings((s) => s.sidebarWidth)
  const setWidth = useSettings((s) => s.setSidebarWidth)
  return (
    <ResizeHandle
      label={t('Resize sidebar')}
      width={width}
      read={() => useSettings.getState().sidebarWidth}
      setWidth={setWidth}
      min={SIDEBAR_MIN_WIDTH}
      max={SIDEBAR_MAX_WIDTH}
      defaultWidth={SIDEBAR_DEFAULT_WIDTH}
      edge="right"
    />
  )
}

/** On the left edge of the tags and attributes panel beside the note. */
export function PanelResizeHandle({ tag = false }: { tag?: boolean }) {
  const t = useT()
  const width = useSettings((s) => (tag ? s.tagPanelWidth : s.panelWidth))
  const setWidth = useSettings((s) => (tag ? s.setTagPanelWidth : s.setPanelWidth))
  return (
    <ResizeHandle
      label={t('Resize tags panel')}
      width={width}
      read={() => (tag ? useSettings.getState().tagPanelWidth : useSettings.getState().panelWidth)}
      setWidth={setWidth}
      min={PANEL_MIN_WIDTH}
      max={PANEL_MAX_WIDTH}
      defaultWidth={tag ? TAG_PANEL_DEFAULT_WIDTH : PANEL_DEFAULT_WIDTH}
      edge="left"
    />
  )
}

/** On the right edge of the contents column left of the note. */
export function TocResizeHandle() {
  const t = useT()
  const width = useSettings((s) => s.tocWidth)
  const setWidth = useSettings((s) => s.setTocWidth)
  return (
    <ResizeHandle
      label={t('Resize contents panel')}
      width={width}
      read={() => useSettings.getState().tocWidth}
      setWidth={setWidth}
      min={TOC_MIN_WIDTH}
      max={TOC_MAX_WIDTH}
      defaultWidth={TOC_DEFAULT_WIDTH}
      edge="right"
    />
  )
}
