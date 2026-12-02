import { FileCode, FileText, Loader2, Pencil, Save, Trash2, X } from 'lucide-react'
import { useEffect } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { isModKey, modLabel } from '../shortcuts'
import { useSettings } from '../settings'
import { pathOf, useApp } from '../state'
import { NoteEditor } from './NoteEditor'
import { useSlash } from './slashCommands'


export function NotePane() {
  const note = useApp((s) => s.note)
  const loadKey = useApp((s) => s.loadKey)
  const noteLoading = useApp((s) => s.noteLoading)
  const editing = useApp((s) => s.editing)
  const setEditing = useApp((s) => s.setEditing)
  const cancelEditing = useApp((s) => s.cancelEditing)
  const rawMode = useApp((s) => s.rawMode)
  const setRawMode = useApp((s) => s.setRawMode)
  // The toolbar has its own Markdown switch; block style has no toolbar, so it goes here.
  const headerRawSwitch = useSettings((s) => s.editorStyle === 'blocks')
  const path = useApp(useShallow((s) => (s.note ? pathOf(s.note.id, s) : [])))
  const hasNote = !!note

  // Cmd/Ctrl+E enters edit mode (Cmd/Ctrl+S saves and leaves it).
  useEffect(() => {
    if (!hasNote) return
    const onKey = (e: KeyboardEvent) => {
      if (!isModKey(e, 'e')) return
      e.preventDefault()
      useApp.getState().setEditing(true)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [hasNote])

  // Esc cancels editing. It's caught before the editor sees it (the editor
  // marks every Esc as handled), except when something else needs it: the "/"
  // menu, a dialog, a form field, or an input method composing text.
  useEffect(() => {
    if (!editing) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing || e.keyCode === 229) return
      const target = e.target instanceof Element ? e.target : null
      if (target?.closest('input, textarea:not([data-raw-markdown]), select, [role="dialog"], [role="alertdialog"]')) return
      if (document.querySelector('[aria-modal="true"]') || useSlash.getState().rect) return
      e.preventDefault()
      e.stopPropagation()
      void useApp.getState().cancelEditing()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [editing])

  if (!note) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center text-neutral-500">
        {noteLoading ? (
          <Loader2 className="animate-spin" />
        ) : (
          <>
            <FileText size={32} strokeWidth={1.5} />
            <p className="font-medium text-neutral-700 dark:text-neutral-300">Open a note</p>
            <p className="text-sm">Pick a markdown file from the sidebar, or create a new one.</p>
          </>
        )}
      </div>
    )
  }

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <div className="flex items-center gap-3 border-b border-neutral-200 px-4 py-2 dark:border-neutral-800">
        <h2 className="mr-auto min-w-0 truncate text-xs" title={[...path, note.name].join('/')}>
          {path.length > 0 && <span className="text-neutral-400">{path.join('/')}/</span>}
          <span className="text-neutral-900 dark:text-neutral-100">{note.name}</span>
        </h2>
        {/* Edit switches to edit mode; Save saves and switches back to view mode;
            Cancel switches back without saving. */}
        {editing && headerRawSwitch && (
          <button
            type="button"
            onClick={() => setRawMode(!rawMode)}
            aria-pressed={rawMode}
            title={rawMode ? 'Back to the formatted editor' : 'Edit the markdown text'}
            className={`flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1 text-sm ${rawMode ? 'bg-neutral-200 text-neutral-900 dark:bg-neutral-700 dark:text-white' : 'text-neutral-600 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-800'}`}
          >
            <FileCode size={15} />
            Edit plaintext
          </button>
        )}
        {editing && (
          <button
            type="button"
            onClick={() => void cancelEditing()}
            title="Cancel (Esc)"
            className="flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1 text-sm text-neutral-600 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-800"
          >
            <X size={15} />
            Cancel
          </button>
        )}
        <button
          type="button"
          onClick={() => setEditing(!editing)}
          title={editing ? `Save (${modLabel}S)` : `Edit (${modLabel}E)`}
          // Teal: the main action (Edit, then Save). Delete beside it is red.
          className="flex shrink-0 items-center gap-1.5 rounded-md border border-teal-600 bg-teal-600 px-3 py-1 text-sm text-white hover:border-teal-700 hover:bg-teal-700 dark:border-teal-600 dark:bg-teal-600 dark:hover:border-teal-500 dark:hover:bg-teal-500"
        >
          {editing ? <Save size={15} /> : <Pencil size={15} />}
          {editing ? 'Save' : 'Edit'}
        </button>
        {!editing && (
          <button
            type="button"
            onClick={() => void useApp.getState().deleteNote()}
            title="Delete note"
            aria-label="Delete note"
            // An icon in a red button as tall as Edit beside it (a 20px line, like its text).
            className="flex shrink-0 items-center rounded-md border border-red-300 px-2 py-1 text-red-600 hover:bg-red-50 hover:text-red-700 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-950/50"
          >
            <span className="flex h-5 items-center">
              <Trash2 size={15} />
            </span>
          </button>
        )}
        {noteLoading && <Loader2 size={14} className="animate-spin text-neutral-400" />}
      </div>
      {/* Keyed by load, not id: a new note's temporary id becomes its real id
          without remounting the editor (which would drop what was typed). */}
      <NoteEditor key={loadKey} note={note} />
    </div>
  )
}
