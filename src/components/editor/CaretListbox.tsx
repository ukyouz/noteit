import { useEffect, useRef, type ReactNode } from 'react'

type Rect = { left: number; top: number; bottom: number }

/**
 * A list of options opened at the cursor ("/" commands, "[[" note links): below
 * the typed text, or above it when there's no room below. Keeps the active
 * option in view and the editor focused.
 */
export function CaretListbox(props: { rect: Rect; label: string; active: number; className: string; children: ReactNode }) {
  const list = useRef<HTMLDivElement>(null)

  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [props.active])

  const { rect } = props
  const below = rect.bottom + 300 < window.innerHeight
  const style = below
    ? { left: rect.left, top: rect.bottom + 6 }
    : { left: rect.left, bottom: window.innerHeight - rect.top + 6 }

  return (
    <div
      ref={list}
      role="listbox"
      aria-label={props.label}
      style={style}
      onMouseDown={(e) => e.preventDefault()}
      className={`fixed z-50 max-h-72 overflow-y-auto rounded-popup border border-neutral-200 bg-white p-1 shadow-lg dark:border-neutral-700 dark:bg-neutral-900 ${props.className}`}
    >
      {props.children}
    </div>
  )
}
