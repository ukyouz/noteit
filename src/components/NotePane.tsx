import { FileCode, FileText, Loader2, ListTree, Info, Pencil, Save, X } from 'lucide-react'
import { useEffect, useState, type CSSProperties } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { isModKey, modLabel } from '../shortcuts'
import { useSettings } from '../settings'
import { pathOf, useApp } from '../state'
import { useWide } from '../useWide'
import { NoteEditor } from './NoteEditor'
import { useNoteSuggest } from './noteSuggest'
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
  const wide = useWide()
  const tocOpen = useSettings((s) => (wide ? s.tocOpen : s.tocFloating))
  const setTocOpen = useSettings((s) => (wide ? s.setTocOpen : s.setTocFloating))
  // Wide windows keep the panel beside the note (remembered); narrow ones float it.
  const panelOpen = useSettings((s) => (wide ? s.panelOpen : s.panelFloating))
  const setPanelOpen = useSettings((s) => (wide ? s.setPanelOpen : s.setPanelFloating))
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
      if (document.querySelector('[aria-modal="true"]') || useSlash.getState().rect || useNoteSuggest.getState().rect) return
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
        <button
          type="button"
          data-panel-toggle="toc"
          onClick={() => setTocOpen(!tocOpen)}
          aria-pressed={tocOpen}
          title={tocOpen ? 'Hide contents' : 'Show contents'}
          aria-label={tocOpen ? 'Hide contents' : 'Show contents'}
          className={`-ml-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-md ${tocOpen ? 'bg-neutral-200 text-neutral-900 dark:bg-neutral-700 dark:text-white' : 'text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100'}`}
        >
          <ListTree size={16} />
        </button>
        <NoteTitle key={note.id} path={path} name={note.name} />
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
          // Teal: the main action (Edit, then Save).
          className="flex shrink-0 items-center gap-1.5 rounded-md border border-teal-600 bg-teal-600 px-3 py-1 text-sm text-white hover:border-teal-700 hover:bg-teal-700 dark:border-teal-600 dark:bg-teal-600 dark:hover:border-teal-500 dark:hover:bg-teal-500"
        >
          {editing ? <Save size={15} /> : <Pencil size={15} />}
          {editing ? 'Save' : 'Edit'}
        </button>
        <button
          type="button"
          data-panel-toggle="panel"
          onClick={() => setPanelOpen(!panelOpen)}
          aria-pressed={panelOpen}
          title={panelOpen ? 'Hide tags and attributes' : 'Show tags and attributes'}
          aria-label={panelOpen ? 'Hide tags and attributes' : 'Show tags and attributes'}
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md ${panelOpen ? 'bg-neutral-200 text-neutral-900 dark:bg-neutral-700 dark:text-white' : 'text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100'}`}
        >
          <Info size={16} />
        </button>
        {noteLoading && <Loader2 size={14} className="animate-spin text-neutral-400" />}
      </div>
      {/* Keyed by load, not id: a new note's temporary id becomes its real id
          without remounting the editor (which would drop what was typed). */}
      <NoteEditor key={loadKey} note={note} />
    </div>
  )
}

const NOTE_EXT = /\.(md|markdown)$/i

/** The note's folder path and file name, with a pencil button to rename it in place. */
function NoteTitle({ path, name }: { path: string[]; name: string }) {
  // The name being typed (without its extension), while renaming.
  const [draft, setDraft] = useState<string | null>(null)
  const ext = name.match(NOTE_EXT)?.[0] ?? ''

  const commit = () => {
    if (draft === null) return
    // A name that can't be used keeps the box open to fix it (the error says why).
    if (useApp.getState().renameNote(draft)) setDraft(null)
  }

  return (
    <div className="mr-auto flex min-w-0 items-center gap-1">
      <h2 className="flex min-w-0 items-center text-xs" title={[...path, name].join('/')}>
        {path.length > 0 && <span className="shrink-0 text-neutral-400">{path.join('/')}/</span>}
        {draft === null ? (
          <span className="truncate text-neutral-900 dark:text-neutral-100">{name}</span>
        ) : (
          <span className="flex min-w-0 items-center text-neutral-900 dark:text-neutral-100">
            <input
              autoFocus
              aria-label="Note name"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onFocus={(e) => e.currentTarget.select()}
              onBlur={commit}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return
                if (e.key === 'Enter') {
                  e.preventDefault()
                  commit()
                } else if (e.key === 'Escape') {
                  // Keep Esc from also cancelling edit mode.
                  e.preventDefault()
                  e.stopPropagation()
                  setDraft(null)
                }
              }}
              style={{ fieldSizing: 'content' } as CSSProperties}
              className="max-w-80 min-w-16 rounded bg-neutral-100 px-1 py-0.5 outline-none focus:ring-1 focus:ring-teal-600 dark:bg-neutral-800"
            />
            <span className="text-neutral-400">{ext}</span>
          </span>
        )}
      </h2>
      {draft === null && (
        <button
          type="button"
          onClick={() => setDraft(name.replace(NOTE_EXT, ''))}
          title="Rename note"
          aria-label="Rename note"
          className="shrink-0 rounded p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
        >
          <Pencil size={12} />
        </button>
      )}
    </div>
  )
}
