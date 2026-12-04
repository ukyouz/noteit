import { X } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'
import { useT } from '../i18n'

/**
 * A panel floating over the note on narrow windows. A click outside it (except
 * on its toggle, marked `data-panel-toggle={name}`, or in a dialog) closes it, and
 * so does Esc outside edit mode (where Esc cancels editing).
 */
export function FloatingPanel({
  name,
  label,
  side,
  editing,
  onClose,
  children,
}: {
  name: string
  label: string
  side: 'left' | 'right'
  editing: boolean
  onClose: () => void
  children: ReactNode
}) {
  const t = useT()
  const box = useRef<HTMLElement>(null)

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
    <section
      ref={box}
      aria-label={label}
      className={`absolute top-2 z-20 flex max-h-[calc(100%-1rem)] w-72 max-w-[calc(100%-1rem)] flex-col rounded-lg border border-neutral-200 bg-white shadow-lg dark:border-neutral-700 dark:bg-neutral-900 ${side === 'left' ? 'left-2' : 'right-2'}`}
    >
      <div className="flex shrink-0 items-center justify-between pt-2 pr-2 pl-4">
        <h2 className="text-xs font-medium tracking-wide text-neutral-500 uppercase">{label}</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('Close {name}', { name: label })}
          className="rounded p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
        >
          <X size={14} />
        </button>
      </div>
      <div className="min-h-0 overflow-y-auto px-4 pt-2 pb-3">{children}</div>
    </section>
  )
}
