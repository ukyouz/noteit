import { Columns2, Eye, FileCode, History as HistoryIcon, TextCursorInput, type LucideIcon } from 'lucide-react'
import { create } from 'zustand'
import { useHistory } from '../notes/history'
import { useSettings } from '../settings'
import { useApp } from '../state'
import { useT } from '../i18n'

/**
 * Below 400px wide, the note bar's less used actions (Edit, History, Rename; Edit
 * plaintext while editing) fold into a menu, shown as a floating panel like the
 * note info. Save and Cancel stay in the bar.
 */
export const useNoteMenu = create<{ open: boolean }>(() => ({ open: false }))
export const closeNoteMenu = () => useNoteMenu.setState({ open: false })

/** Side by side: whether the preview (not the markdown text) was focused last, so the toolbar applies. */
export const useSplitFocus = create<{ preview: boolean }>(() => ({ preview: false }))

export type ViewMode = 'preview' | 'plaintext' | 'side'

/** The editing view: the formatted note, the markdown text, or both beside each other. */
export function useViewMode(): ViewMode {
  const split = useSettings((s) => s.sideBySide)
  const raw = useApp((s) => s.rawMode)
  return split ? 'side' : raw ? 'plaintext' : 'preview'
}
export function setViewMode(mode: ViewMode) {
  useSettings.getState().setSideBySide(mode === 'side')
  useApp.getState().setRawMode(mode === 'plaintext')
}

/** The view modes, in the order they are offered. */
export function useViewModes(): { mode: ViewMode; label: string; icon: LucideIcon }[] {
  const t = useT()
  return [
    { mode: 'preview', label: t('Preview'), icon: Eye },
    { mode: 'plaintext', label: t('Plaintext'), icon: FileCode },
    { mode: 'side', label: t('Side by side'), icon: Columns2 },
  ]
}

/** A radio selector for the view mode, in the note bar. */
export function ViewModeSelect({ labelClassName = '', className = '' }: { labelClassName?: string; className?: string }) {
  const t = useT()
  const current = useViewMode()
  const modes = useViewModes()
  return (
    <div role="radiogroup" aria-label={t('View mode')} className={`flex shrink-0 items-center rounded-md border border-neutral-200 p-0.5 dark:border-neutral-700 ${className}`}>
      {modes.map((m) => (
        <button
          key={m.mode}
          type="button"
          role="radio"
          aria-checked={current === m.mode}
          title={m.label}
          onClick={() => setViewMode(m.mode)}
          className={`flex h-[26px] flex-1 items-center whitespace-nowrap justify-center gap-1.5 rounded px-2 text-sm max-lg:w-7 max-lg:justify-center max-lg:px-0 ${current === m.mode ? 'bg-neutral-200 text-neutral-900 dark:bg-neutral-700 dark:text-white' : 'text-neutral-600 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-800'}`}
        >
          <m.icon size={15} />
          <span className={labelClassName}>{m.label}</span>
        </button>
      ))}
    </div>
  )
}

/** Counts Rename picks in the note menu; the note's title opens its rename popup on each. */
export const useRenameRequest = create<{ n: number }>(() => ({ n: 0 }))

/** The menu's items, for inside its floating panel. */
export function NoteMenuItems({ noteId }: { noteId: string }) {
  const t = useT()
  const editing = useApp((s) => s.editing)
  const historySupported = useApp((s) => !!s.store.listRevisions)

  const items: { label: string; icon: LucideIcon; run: () => void; disabled?: boolean; pressed?: boolean; separated?: boolean }[] = []
  if (!editing && historySupported) items.push({ label: t('History'), icon: HistoryIcon, run: () => void useHistory.getState().open(noteId) })
  items.push({ label: t('Rename note'), icon: TextCursorInput, separated: items.length > 0 || editing, run: () => useRenameRequest.setState((s) => ({ n: s.n + 1 })) })

  return (
    <div role="menu" className="-mx-1.5 text-sm">
      {editing && (
        <div className="flex items-center gap-2.5 pl-1.5">
          <span aria-hidden className="size-[15px] shrink-0" />
          <p className="flex-1 whitespace-nowrap text-neutral-700 dark:text-neutral-300">{t('View mode')}</p>
          <ViewModeSelect labelClassName="max-[400px]:sr-only" />
        </div>
      )}
      {items.map((item) => [
        item.separated && <div key={`${item.label}-separator`} role="separator" className="my-1.5 border-t border-neutral-200 dark:border-neutral-700" />,
        <button
          key={item.label}
          type="button"
          role={item.pressed === undefined ? 'menuitem' : 'menuitemcheckbox'}
          aria-checked={item.pressed}
          disabled={item.disabled}
          onClick={() => {
            closeNoteMenu()
            item.run()
          }}
          className={`flex w-full items-center gap-2.5 rounded-md px-1.5 py-1.5 text-left hover:bg-neutral-100 disabled:opacity-40 dark:hover:bg-neutral-800 ${item.pressed ? 'text-teal-700 dark:text-teal-400' : 'text-neutral-700 dark:text-neutral-300'}`}
        >
          <item.icon size={15} className="shrink-0" />
          {item.label}
        </button>,
      ])}
    </div>
  )
}
