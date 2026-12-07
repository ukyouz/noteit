import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'

/**
 * A panel floating over the note on narrow windows, pointing up at its toggle. A click outside it (except
 * on its toggle, marked `data-panel-toggle={name}`, or in a dialog) closes it, and
 * so does Esc outside edit mode (where Esc cancels editing).
 */
export function FloatingPanel({
  name,
  label,
  side,
  editing,
  onClose,
  hideLabel = false,
  children,
}: {
  name: string
  label: string
  side: 'left' | 'right'
  editing: boolean
  onClose: () => void
  /** Name it only for screen readers (a menu needs no visible title). */
  hideLabel?: boolean
  children: ReactNode
}) {
  const box = useRef<HTMLElement>(null)
  const pointer = useRef<HTMLSpanElement>(null)

  // Line the pointer up with the toggle's middle, kept inside the panel's rounded corners,
  // and its tip with the toggle's bottom.
  useLayoutEffect(() => {
    const place = () => {
      const toggle = document.querySelector(`[data-panel-toggle="${name}"]`)
      if (!toggle || !box.current || !pointer.current) return
      const t = toggle.getBoundingClientRect()
      const b = box.current.getBoundingClientRect()
      // The pointer is placed inside the panel's border, so measure from there.
      const x = t.left + t.width / 2 - b.left - box.current.clientLeft - 6
      // Kept 5px clear of the corners (their radius), so it can reach a toggle at the
      // screen edge (below 400px wide, the bar's end buttons sit 4px from it).
      pointer.current.style.left = `${Math.min(Math.max(x, 5), b.width - 17)}px`
      // Lift the panel so the pointer's tip touches the toggle's bottom edge. Measured
      // from what follows the note bar, which scrolls with the layer, as the bar itself
      // may be stuck at the top of the page.
      const panel = box.current
      const layer = panel.parentElement!
      const bar = toggle.closest('.note-bar')
      const below = bar?.nextElementSibling
      // How far the rotated pointer's tip reaches above the panel (about 7.5px).
      const tipAbove = b.top - pointer.current.getBoundingClientRect().top
      // A toggle inside the note itself (the contents button): hang the panel from it directly.
      if (!bar) {
        const top = layer.getBoundingClientRect().top + parseFloat(getComputedStyle(layer).paddingTop)
        panel.style.marginTop = `${t.bottom - 1 + tipAbove - top}px`
        return
      }
      if (!below) return
      // The tip tucks 1px into the toggle, so the two read as touching.
      const tipBelowBar = t.bottom - 1 - bar.getBoundingClientRect().bottom + tipAbove
      const ownTop = layer.getBoundingClientRect().top + parseFloat(getComputedStyle(layer).paddingTop)
      panel.style.marginTop = `${below.getBoundingClientRect().top + tipBelowBar - ownTop}px`
      // When the page scrolls as a whole, it sticks at the same gap below the stuck bar.
      // The bar sticks below a navbar that stays at the top (its own sticky `top`), so add that.
      if (panel.closest('.nav-top')) {
        const barTop = parseFloat(getComputedStyle(bar).top) || 0
        panel.style.top = `${barTop + bar.getBoundingClientRect().height + tipBelowBar}px`
      }
    }
    place()
    const observer = new ResizeObserver(place)
    // The layer resizes when the toolbar above it comes or goes.
    if (box.current) observer.observe(box.current)
    if (box.current?.parentElement) observer.observe(box.current.parentElement)
    window.addEventListener('resize', place)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', place)
    }
  }, [name])

  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const target = e.target instanceof Element ? e.target : null
      if (!target || box.current?.contains(target)) return
      if (target.closest(`[data-panel-toggle="${name}"], [role="dialog"], [role="alertdialog"]`)) return
      onClose()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !editing) onClose()
    }
    window.addEventListener('pointerdown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [name, editing, onClose])

  return (
    // A layer over the note: the panel sits just below its top edge, at the left or
    // right, and (when the page scrolls as a whole) sticks below the note's bars.
    // Its side gap lines up with the end toggles' backgrounds: 12px from the pane edge
    // (the bar's 16px padding less 4px), 4px below 400px wide.
    <div className={`pointer-events-none absolute inset-0 z-50 flex flex-col px-3 py-2 max-[400px]:px-1 ${side === 'left' ? 'items-start' : 'items-end'}`}>
    <section
      ref={box}
      aria-label={label}
      className="floating-panel pointer-events-auto sticky flex max-h-full w-72 max-w-full flex-col max-[400px]:w-full rounded-popup border border-neutral-200 bg-white shadow-lg dark:border-neutral-700 dark:bg-neutral-900"
    >
      {/* Points up at the panel's toggle in the note bar. */}
      <span
        ref={pointer}
        aria-hidden
        className="absolute -top-1.5 size-3 rotate-45 border-t border-l border-neutral-200 bg-white dark:border-neutral-700 dark:bg-neutral-900"
      />
      {!hideLabel && <h2 className="shrink-0 px-4 pt-3 max-[400px]:px-3 text-xs font-medium tracking-wide text-neutral-500 uppercase">{label}</h2>}
      <div className={`min-h-0 overflow-y-auto px-4 max-[400px]:px-3 ${hideLabel ? 'py-1.5' : 'pt-2 pb-3'}`}>{children}</div>
    </section>
    </div>
  )
}
