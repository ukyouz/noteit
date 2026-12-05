import type { LucideIcon } from 'lucide-react'
import { useT } from '../i18n'

export type SegmentOption<T> = { value: T; label: string; icon: LucideIcon; showLabel?: boolean }

const segment = (on: boolean) =>
  `flex items-center justify-center gap-1.5 rounded px-1.5 py-1.5 text-[11px] ${on ? 'bg-white text-neutral-900 shadow-sm dark:bg-neutral-950 dark:text-white' : 'text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200'}`

/** A segmented radio group of icon options (the settings menu's toggles). */
export function SegmentedGroup<T extends string>(props: {
  labelledBy?: string
  ariaLabel?: string
  options: SegmentOption<T>[]
  value: T
  onChange: (value: T) => void
  className?: string
}) {
  const t = useT()
  return (
    <div
      role="radiogroup"
      aria-labelledby={props.labelledBy}
      aria-label={props.ariaLabel}
      className={`flex shrink-0 gap-1 rounded-md bg-neutral-100 p-0.5 dark:bg-neutral-800 ${props.className ?? ''}`}
    >
      {props.options.map(({ value, label, icon: Icon, showLabel }) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={props.value === value}
          onClick={() => props.onChange(value)}
          className={segment(props.value === value)}
          title={t(label)}
          aria-label={t(label)}
        >
          <Icon size={16} />
          {showLabel && t(label)}
        </button>
      ))}
    </div>
  )
}
