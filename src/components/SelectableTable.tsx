import { Check } from 'lucide-react'
import type { KeyboardEvent, ReactNode } from 'react'
import { useT } from '../i18n'

/*
 * The table the attachments and trash dialogs share: a sticky header, rows you
 * click to select (a round mark on the left), and keyboard support.
 */

/** A header cell, and a body cell. */
export const th = 'sticky top-0 z-10 border-b border-neutral-200 bg-white px-1.5 py-1 font-medium dark:border-neutral-800 dark:bg-neutral-900'
export const td = 'px-1.5 py-1'

/** A selectable row: clickable, tinted while selected. */
export const selectableRow = (on: boolean) =>
  `cursor-pointer border-b border-neutral-100 dark:border-neutral-800/60 ${on ? 'bg-teal-50 dark:bg-teal-950/40' : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/50'}`

/** Enter or Space on a focused row does `act`. */
export const rowKeys = (act: () => void) => (e: KeyboardEvent<HTMLTableRowElement>) => {
  if (e.key !== 'Enter' && e.key !== ' ') return
  e.preventDefault()
  act()
}

/** The round mark at a row's start. With `onToggle`, clicking it alone adds or removes that row. */
export function SelectMark({ on, onToggle }: { on: boolean; onToggle?: () => void }) {
  return (
    <span
      onClick={
        onToggle &&
        ((e) => {
          e.stopPropagation()
          onToggle()
        })
      }
      className={`flex size-4 items-center justify-center rounded-full border ${on ? 'border-teal-600 bg-teal-600 text-white' : 'border-neutral-300 text-transparent dark:border-neutral-600'}`}
    >
      <Check size={11} />
    </span>
  )
}

/** The scrolling table: `headers` are the `th` cells after the selection column's. */
export function SelectableTable(props: { label: string; minWidth?: string; headers: ReactNode; children: ReactNode }) {
  const t = useT()
  return (
    <div className="min-h-0 flex-1 overflow-auto">
      <table className={`w-full ${props.minWidth ?? 'min-w-160'} border-collapse text-sm whitespace-nowrap`} aria-label={props.label}>
        <thead className="text-left text-xs text-neutral-500">
          <tr>
            <th className={`${th} w-6`}>
              <span className="sr-only">{t('Selected')}</span>
            </th>
            {props.headers}
          </tr>
        </thead>
        <tbody>{props.children}</tbody>
      </table>
    </div>
  )
}
