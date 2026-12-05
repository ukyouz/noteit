import { Columns2, FileCode, History as HistoryIcon, TextCursorInput, type LucideIcon } from 'lucide-react'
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

/**
 * Side by side shows the markdown text beside the formatted note, over either
 * mode: turned off, the editor is back in the mode Plaintext selects.
 */
export function toggleSideBySide() {
  const settings = useSettings.getState()
  settings.setSideBySide(!settings.sideBySide)
}
export function togglePlaintext() {
  const app = useApp.getState()
  app.setRawMode(!app.rawMode)
}

/** Counts Rename picks in the note menu; the note's title opens its rename popup on each. */
export const useRenameRequest = create<{ n: number }>(() => ({ n: 0 }))

/** The menu's items, for inside its floating panel. */
export function NoteMenuItems({ noteId }: { noteId: string }) {
  const t = useT()
  const editing = useApp((s) => s.editing)
  const rawMode = useApp((s) => s.rawMode)
  const historySupported = useApp((s) => !!s.store.listRevisions)
  const sideBySide = useSettings((s) => s.sideBySide)

  const items: { label: string; icon: LucideIcon; run: () => void; disabled?: boolean; pressed?: boolean; separated?: boolean }[] = []
  if (!editing && historySupported) items.push({ label: t('History'), icon: HistoryIcon, run: () => void useHistory.getState().open(noteId) })
  // While editing, the two editing modes, as switches under one heading.
  const modes = editing
    ? [
        { label: t('Side by side'), icon: Columns2, on: sideBySide, toggle: toggleSideBySide },
        { label: t('Plaintext mode'), icon: FileCode, on: rawMode, toggle: togglePlaintext },
      ]
    : []
  items.push({ label: t('Rename note'), icon: TextCursorInput, separated: items.length > 0 || modes.length > 0, run: () => useRenameRequest.setState((s) => ({ n: s.n + 1 })) })

  return (
    <div role="menu" className="-mx-1.5 text-sm">
      {modes.length > 0 && (
        <div role="group" aria-labelledby="note-menu-edit-mode">
          <p id="note-menu-edit-mode" className="px-1.5 pt-1 pb-0.5 text-xs font-medium text-neutral-500">{t('Edit mode')}</p>
          {modes.map((m) => (
            // A switch: the menu stays open, so both can be set at once.
            <button
              key={m.label}
              type="button"
              role="menuitemcheckbox"
              aria-checked={m.on}
              onClick={m.toggle}
              className="flex w-full items-center gap-2.5 rounded-md px-1.5 py-1.5 text-left text-neutral-700 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800"
            >
              <m.icon size={15} className="shrink-0" />
              <span className="flex-1">{m.label}</span>
              <span aria-hidden className={`relative h-4 w-7 shrink-0 rounded-full transition-colors ${m.on ? 'bg-teal-600' : 'bg-neutral-300 dark:bg-neutral-700'}`}>
                <span className={`absolute top-0.5 left-0.5 size-3 rounded-full bg-white shadow transition-transform ${m.on ? 'translate-x-3' : ''}`} />
              </span>
            </button>
          ))}
        </div>
      )}
      {items.map((item) => [
        item.separated && <div key={`${item.label}-separator`} role="separator" className="my-1 border-t border-neutral-200 dark:border-neutral-700" />,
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
