import { Upload, X, type LucideIcon } from 'lucide-react'
import { useEffect, useId, useRef, useState, type DragEvent, type FormEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useT } from '../i18n'
import { closeButton } from './barStyles'

/*
 * The one modal every dialog uses. Its frame is fixed: a blurred backdrop and
 * a panel of header (icon, title, actions, close), an optional toolbar, the
 * scrolling body and a footer (info at the start, buttons at the end). All
 * spacing is 12px: around the panel, inside each part and between its items.
 * A dialog fills the slots; it can't restyle the frame.
 */

export const modalButton =
  'flex items-center gap-1.5 rounded-md border border-neutral-300 px-3 py-1.5 text-sm hover:bg-neutral-100 disabled:opacity-40 dark:border-neutral-700 dark:hover:bg-neutral-800'
/** Icon only, as tall as the others (16px icon). Give it a title and aria-label. */
export const modalIconButton =
  'flex items-center justify-center rounded-md border border-neutral-300 p-2 hover:bg-neutral-100 disabled:opacity-40 dark:border-neutral-700 dark:hover:bg-neutral-800'
export const modalDangerIconButton =
  'flex items-center justify-center rounded-md border border-neutral-300 p-2 text-red-600 hover:bg-red-50 disabled:opacity-40 dark:border-neutral-700 dark:text-red-400 dark:hover:bg-red-950/50'
export const modalPrimaryButton =
  'flex items-center gap-1.5 rounded-md bg-teal-600 px-3 py-1.5 text-sm text-white hover:bg-teal-700 disabled:opacity-40 dark:bg-teal-600 dark:hover:bg-teal-500'
export const modalDangerButton =
  'flex items-center gap-1.5 rounded-md bg-red-600 px-3 py-1.5 text-sm text-white hover:bg-red-700 disabled:opacity-40'

// full: the whole screen but the 12px around it; from md up a large dialog, not the whole screen.
// Open modals, newest last: Esc closes only the top one (a confirm over its dialog).
const stack: object[] = []

const widths = { sm: 'max-w-sm', md: 'max-w-md', lg: 'max-w-2xl', full: 'h-full md:h-[min(44rem,100%)] md:max-w-4xl' }

export type ModalProps = {
  title: string
  icon?: LucideIcon
  /** Esc, the close button and a click on the backdrop; left out, the dialog can't be dismissed. */
  onClose?: () => void
  role?: 'dialog' | 'alertdialog'
  /** Read out with the title (an alert's message). */
  describedBy?: string
  size?: keyof typeof widths
  /** Buttons in the header, before the close button. */
  actions?: ReactNode
  /** Above the scrolling body, staying put (a filter box). */
  toolbar?: ReactNode
  children?: ReactNode
  /** The footer's start: a status line. */
  footerStart?: ReactNode
  /** The footer's end: the dialog's buttons. */
  footer?: ReactNode
  /** Makes the panel a form, its submit button submitting it. */
  onSubmit?: (e: FormEvent) => void
  /** Files dropped anywhere on the panel, which is outlined while they're dragged over it. */
  onDropFiles?: (files: File[]) => void
}

export function Modal(props: ModalProps) {
  const { title, icon: Icon, onClose, role = 'dialog', describedBy, size = 'sm', actions, toolbar, children, footerStart, footer, onSubmit, onDropFiles } = props
  const t = useT()
  const titleId = useId()
  const downOnBackdrop = useRef(false)
  const [dragOver, setDragOver] = useState(false)
  const close = useRef(onClose)
  useEffect(() => {
    close.current = onClose
  })

  useEffect(() => {
    const me = {}
    stack.push(me)
    const onKey = (e: KeyboardEvent) => {
      // Skip an Esc something else already handled (like the one that opened this).
      if (e.key !== 'Escape' || e.defaultPrevented || stack[stack.length - 1] !== me || !close.current) return
      e.preventDefault()
      close.current()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      stack.splice(stack.indexOf(me), 1)
      window.removeEventListener('keydown', onKey)
    }
  }, [])

  const hasFiles = (e: DragEvent) => !!onDropFiles && e.dataTransfer.types.includes('Files')
  const Panel = onSubmit ? 'form' : 'div'
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 pt-[max(0.75rem,env(safe-area-inset-top))] pr-[max(0.75rem,env(safe-area-inset-right))] pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[max(0.75rem,env(safe-area-inset-left))] backdrop-blur-sm backdrop-in"
      role={role}
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={describedBy}
      // Closed on click, not mousedown, so a press that started inside (selecting
      // text) and ended out here doesn't close it, nor does the click that opened it.
      onMouseDown={(e) => (downOnBackdrop.current = e.target === e.currentTarget)}
      onClick={(e) => downOnBackdrop.current && e.target === e.currentTarget && onClose?.()}
    >
      <Panel
        onSubmit={
          onSubmit &&
          ((e: FormEvent) => {
            e.preventDefault()
            onSubmit(e)
          })
        }
        onDragOver={(e) => {
          if (!hasFiles(e)) return
          e.preventDefault()
          setDragOver(true)
        }}
        onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setDragOver(false)}
        onDrop={(e) => {
          if (!hasFiles(e)) return
          e.preventDefault()
          setDragOver(false)
          onDropFiles?.([...e.dataTransfer.files])
        }}
        className={`relative flex max-h-full w-full ${widths[size]} flex-col rounded-lg bg-white shadow-xl dark:bg-neutral-900`}
      >
        <DialogHeader titleId={titleId} title={title} icon={Icon} actions={actions} onClose={onClose} />
        {toolbar && <div className="px-3 pt-3">{toolbar}</div>}
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">{children}</div>
        {(footerStart || footer) && (
          <div className="flex items-center gap-3 p-3">
            <div className="flex min-w-0 flex-1 items-center gap-3">{footerStart}</div>
            {footer && <div className="flex shrink-0 flex-wrap justify-end gap-1.5">{footer}</div>}
          </div>
        )}
        {dragOver && (
          // Over everything while files are dragged; lets the drag events through to the panel.
          <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed border-teal-500 bg-white/90 text-teal-700 dark:bg-neutral-900/90 dark:text-teal-300">
            <Upload size={28} />
            <p className="text-sm font-medium">{t('Drop files to upload')}</p>
          </div>
        )}
      </Panel>
    </div>,
    document.body,
  )
}

/**
 * The header of every dialog: icon, title, actions and close button, 44px
 * tall, the close button 6px from the top and right. Modal's own part.
 */
function DialogHeader(props: {
  title: string
  titleId?: string
  icon?: LucideIcon
  actions?: ReactNode
  onClose?: () => void
}) {
  const { title, titleId, icon: Icon, actions, onClose } = props
  const t = useT()
  return (
    <div className="flex min-h-11 items-center gap-3 border-b border-neutral-200 py-1.5 pr-1.5 pl-3 dark:border-neutral-800">
      {Icon && <Icon size={16} className="shrink-0 text-teal-700 dark:text-teal-300" />}
      <h2 id={titleId} className="min-w-0 flex-1 truncate font-semibold text-teal-700 dark:text-teal-300">
        {title}
      </h2>
      {(actions || onClose) && (
        <div className="flex shrink-0 items-center gap-1.5">
          {actions}
          {onClose && (
            <button type="button" onClick={onClose} aria-label={t('Close')} title={t('Close')} className={closeButton}>
              <X size={16} />
            </button>
          )}
        </div>
      )}
    </div>
  )
}
